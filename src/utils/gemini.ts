import { GenerativeModel, GenerateContentResult } from '@google/generative-ai';

export type GeminiFailReason =
    | 'rate_limit'
    | 'overloaded'
    | 'timeout'
    | 'network'
    | 'bad_output'
    | 'bad_request'
    | 'no_credit'
    | 'bad_key'
    | 'no_model'
    | 'blocked'
    | 'other';

export interface GeminiFailure {
    reason: GeminiFailReason;
    retryable: boolean;
    /** HTTP status the route should answer with. */
    status: number;
    message: string;
}

/** Thrown when the model answered but the answer could not be used (e.g. broken JSON). */
export class BadModelOutputError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'BadModelOutputError';
    }
}

// Everything here ends inside the 150s a route may run (`maxDuration`), so the route still answers by itself.
// How long one answer is waited for. A late one is not asked for again, so stopping early only loses what was paid for.
export const GEMINI_REQUEST_TIMEOUT_MS = 120000;
// A second request waits only until this long after the first one began.
export const ANSWER_BY_MS = 140000;
// Later than this a second request is not worth starting: it would have under a minute.
const SECOND_REQUEST_BY_MS = 80000;

/**
 * Sorts a Gemini failure into "worth retrying" (rate limit, server overload, network, timeout,
 * unusable output) and "retrying will not help" (bad key, bad request).
 */
export function classifyGeminiError(error: unknown): GeminiFailure {
    const message = error instanceof Error ? error.message : String(error);
    const name = error instanceof Error ? error.name : '';
    const statusFromError = (error as { status?: unknown } | null)?.status;
    const statusFromMessage = message.match(/\[(\d{3})\b/)?.[1];
    const status = typeof statusFromError === 'number'
        ? statusFromError
        : (statusFromMessage ? Number(statusFromMessage) : 0);

    if (error instanceof BadModelOutputError) {
        return { reason: 'bad_output', retryable: true, status: 502, message };
    }
    // Refused for its content: the same text is refused again, so the user has to change it.
    if (/\bwas blocked\b/.test(message)) {
        return { reason: 'blocked', retryable: false, status: 400, message };
    }
    // Before the rate limit: waiting does not bring credit back.
    if (status === 402 || /credits? (?:are|is|has been|have been) (?:depleted|exhausted)/i.test(message)) {
        return { reason: 'no_credit', retryable: false, status: 402, message };
    }
    if (status === 401 || status === 403) {
        return { reason: 'bad_key', retryable: false, status: 403, message };
    }
    if (status === 404) {
        return { reason: 'no_model', retryable: false, status: 404, message };
    }
    if (status === 429 || /Resource exhausted|Too Many Requests/i.test(message)) {
        return { reason: 'rate_limit', retryable: true, status: 429, message };
    }
    if (status >= 500 && status <= 599) {
        return { reason: 'overloaded', retryable: true, status: 503, message };
    }
    if (name === 'AbortError' || /aborted|timed? ?out/i.test(message)) {
        return { reason: 'timeout', retryable: true, status: 504, message };
    }
    if (/fetch failed|ECONNRESET|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|network/i.test(message)) {
        return { reason: 'network', retryable: true, status: 503, message };
    }
    if (status >= 400 && status <= 499) {
        return { reason: 'bad_request', retryable: false, status: 400, message };
    }
    return { reason: 'other', retryable: false, status: 500, message };
}

/**
 * Settings that differ by model.
 * 3.8 Flash thinks at "medium" unless told otherwise (slower, and thinking is billed); "low" is its lowest level.
 * It also ignores temperature, and Google asks for it to be left out.
 * 3 Flash thinks at "high" unless told otherwise; its price in the settings is for "minimal". It follows temperature.
 * 3.1 Flash Lite already thinks as little as it can, and still follows temperature.
 */
export function modelTuning(modelName: string, temperature: number): Record<string, unknown> {
    if (modelName === 'gemini-3.8-flash') return { thinkingConfig: { thinkingLevel: 'low' } };
    if (modelName === 'gemini-3-flash-preview') return { temperature, thinkingConfig: { thinkingLevel: 'minimal' } };
    return { temperature };
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Calls Gemini, and once more when the answer came but could not be used. Nothing else is asked again here:
 * a busy Google or the rate limit is waited out by the browser, so the two do not multiply (it was 3 x 3 requests),
 * and a dropped or late answer may be paid for already, so the user decides.
 * `validate` lets the caller turn an unusable answer into a retryable failure by throwing BadModelOutputError.
 */
export async function generateContentWithRetry<T = GenerateContentResult>(
    model: GenerativeModel,
    prompt: string,
    options: {
        maxRetries?: number;
        initialDelay?: number;
        /** Do not start another attempt once this much time has passed. */
        budgetMs?: number;
        validate?: (result: GenerateContentResult) => T;
    } = {}
): Promise<T> {
    const { maxRetries = 1, initialDelay = 1500, budgetMs = SECOND_REQUEST_BY_MS, validate } = options;
    const modelName = (model as unknown as { model?: string }).model || 'unknown-model';
    const startedAt = Date.now();
    let unusable: unknown;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
            const result = await model.generateContent(prompt, attempt > 0
                ? { timeout: Math.min(GEMINI_REQUEST_TIMEOUT_MS, ANSWER_BY_MS - (Date.now() - startedAt)) }
                : undefined);
            return validate ? validate(result) : (result as unknown as T);
        } catch (error: unknown) {
            const failure = classifyGeminiError(error);
            const delay = initialDelay * Math.pow(2, attempt) + Math.random() * 1000;
            const outOfTime = Date.now() - startedAt + delay > budgetMs;

            if (failure.reason !== 'bad_output' || attempt >= maxRetries || outOfTime) {
                console.error(`[Gemini][${modelName}] Failed after ${attempt + 1} attempt(s) (${failure.reason}):`, failure.message);
                // After a paid answer, a busy Google is not reported as such: the browser would start over and pay again.
                throw unusable ?? error;
            }
            unusable = error;

            console.warn(`[Gemini][${modelName}] Attempt ${attempt + 1} failed (${failure.reason}). Retrying in ${Math.round(delay)}ms...`);
            await sleep(delay);
        }
    }

    throw unusable;
}

// The SDK throws for SAFETY, RECITATION and LANGUAGE by itself ("... was blocked due to ..."), but reads these as an empty answer.
const BLOCKED_FINISHES = ['PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII'];

/** Parses the model's JSON answer; a broken answer becomes a retryable BadModelOutputError. */
export function parseModelJson<T>(result: GenerateContentResult): T {
    const finish = String(result.response.candidates?.[0]?.finishReason);
    if (BLOCKED_FINISHES.includes(finish)) throw new Error(`Candidate was blocked due to ${finish}`);
    let text = result.response.text();
    if (text.includes('```')) {
        text = text.replace(/```json|```/g, '').trim();
    }
    try {
        return JSON.parse(text) as T;
    } catch {
        throw new BadModelOutputError('Model returned invalid JSON');
    }
}
