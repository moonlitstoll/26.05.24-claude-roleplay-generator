// The model is made up: nothing is sent out, nothing is paid. Time runs on a fake clock.
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { GEMINI_REQUEST_TIMEOUT_MS, classifyGeminiError, generateContentWithRetry, parseModelJson } from '../gemini';

let sent: number;
let answer: (n: number, signal?: AbortSignal | null) => Promise<Response>;
beforeEach(() => {
  sent = 0;
  vi.useFakeTimers();
  for (const m of ['warn', 'error'] as const) vi.spyOn(console, m).mockImplementation(() => {});
  vi.stubGlobal('fetch', (_url: string, init: RequestInit) => answer(++sent, init.signal));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const model = () => new GoogleGenerativeAI('made-up').getGenerativeModel({ model: 'm' }, { timeout: GEMINI_REQUEST_TIMEOUT_MS });
const says = (text: string) => Response.json({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] });
const later = (ms: number, signal?: AbortSignal | null) => new Promise<void>((ok, no) => {
  const t = setTimeout(ok, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); no(new DOMException('The operation was aborted', 'AbortError')); });
});
/** Runs to the end; gives what was thrown (if anything) and the seconds it took. */
async function run() {
  const startedAt = Date.now();
  let end: { error?: unknown; seconds: number } | undefined;
  const done = (error?: unknown) => { end = { error, seconds: (Date.now() - startedAt) / 1000 }; };
  generateContentWithRetry(model(), 'x', { validate: r => parseModelJson(r) }).then(() => done(), done);
  while (!end) await vi.advanceTimersByTimeAsync(250);
  return end;
}

describe('refused for what it says', () => {
  const refusals: [string, object][] = [
    ...['RECITATION', 'SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII'].map((r): [string, object] => [r, { candidates: [{ finishReason: r }] }]),
    ['the prompt itself', { promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } }],
  ];
  it.each(refusals)('%s: one request, and the input is what to change', async (_name, body) => {
    answer = async () => Response.json(body);
    const { error } = await run();
    expect(sent).toBe(1);
    expect(classifyGeminiError(error)).toMatchObject({ reason: 'blocked', retryable: false, status: 400 });
  });
  it('a broken answer is still asked for again', async () => {
    answer = async n => says(n === 1 ? '{' : '{"a":1}');
    expect((await run()).error).toBeUndefined();
    expect(sent).toBe(2);
  });
});

describe('the 150 seconds of the server', () => {
  const answers = (...seconds: number[]) => {
    answer = async (n, signal) => { await later(seconds[n - 1] * 1000, signal); return says(n < seconds.length ? '{' : '{"a":1}'); };
  };
  it('one slow answer is waited for: cut off earlier, it was paid for nothing', async () => {
    answers(110);
    expect((await run()).error).toBeUndefined();
  });
  it('a slow broken answer, then a slow good one', async () => {
    answers(60, 60);
    expect((await run()).error).toBeUndefined();
    expect(sent).toBe(2);
  });
  it('a slow broken answer, then one that does not come: given up in time', async () => {
    answers(70, 500);
    const { error, seconds } = await run();
    expect(error).toBeDefined();
    expect(sent).toBe(2);
    expect(seconds).toBeLessThan(145);
  });
  it('too little time left for another answer: not asked for', async () => {
    answers(100, 1);
    expect((await run()).error).toBeDefined();
    expect(sent).toBe(1);
  });
});
