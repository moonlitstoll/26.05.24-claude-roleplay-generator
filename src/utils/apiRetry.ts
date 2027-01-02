// Browser-side POST helper. It asks again by itself only when nothing was charged (rate limit, busy server).
// A dropped connection or a late answer may be paid for already, and the server has asked twice for an answer
// it could not use: those are left to the user's [다시 시도].

export type FailReason =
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

export class ApiError extends Error {
  reason: FailReason;
  retryable: boolean;

  constructor(message: string, reason: FailReason, retryable: boolean) {
    super(message);
    this.name = 'ApiError';
    this.reason = reason;
    this.retryable = retryable;
  }
}

// Short labels shown to the user while a retry is waiting.
export const FAIL_REASON_LABEL: Record<FailReason, string> = {
  rate_limit: '요청 한도 초과',
  overloaded: '서버 혼잡',
  timeout: '응답 지연',
  network: '연결 끊김',
  bad_output: '답 형식 오류',
  bad_request: '요청 오류',
  no_credit: '크레딧 없음',
  bad_key: 'API 키 문제',
  no_model: '모델 없음',
  blocked: '내용 거절',
  other: '오류',
};

export const API_KEY_MESSAGE = 'API 키가 없거나 맞지 않아요. 설정에서 넣어 주세요.';
export const NO_MODEL_MESSAGE = '고른 모델을 지금 쓸 수 없어요. 설정에서 다른 모델을 골라 주세요.';

const FAIL_REASON_MESSAGE: Record<FailReason, string> = {
  rate_limit: '요청 한도를 넘었어요. 잠시 뒤 다시 해 주세요.',
  overloaded: 'AI 서버가 붐벼요. 잠시 뒤 다시 해 주세요.',
  timeout: '응답이 너무 늦어요. 다시 하면 요금이 한 번 더 나갈 수 있어요.',
  network: '연결이 끊겼어요. 다시 하면 요금이 한 번 더 나갈 수 있어요.',
  bad_output: 'AI 답을 읽지 못했어요. 다시 해 주세요.',
  bad_request: '요청을 처리하지 못했어요. 입력 내용을 확인해 주세요.',
  no_credit: '제미나이 크레딧이 떨어졌어요. 구글 AI 스튜디오에서 충전한 뒤 다시 해 주세요.',
  bad_key: API_KEY_MESSAGE,
  no_model: NO_MODEL_MESSAGE,
  blocked: '구글이 이 내용으로는 만들 수 없다고 했어요. 글을 바꿔 주세요.',
  other: '문제가 생겼어요. 다시 해 주세요.',
};

/** The sentence shown to the user for a failed request. Raw server text stays in the console. */
export function userMessage(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  if (e instanceof ApiError && e.reason === 'no_credit') return FAIL_REASON_MESSAGE.no_credit;
  if (/api.?key/i.test(raw)) return API_KEY_MESSAGE;
  return FAIL_REASON_MESSAGE[e instanceof ApiError ? e.reason : 'other'];
}

/** Whether the same request can work the next time, so [다시 시도] is worth showing. */
export function canTryAgain(e: unknown): boolean {
  if (userMessage(e) === API_KEY_MESSAGE) return false;
  return !(e instanceof ApiError && ['bad_request', 'no_model', 'blocked'].includes(e.reason));
}

export interface RetryInfo {
  reason: FailReason;
  /** 1 for the first retry. */
  attempt: number;
  waitMs: number;
}

const NOT_CHARGED: readonly FailReason[] = ['rate_limit', 'overloaded'];

// Wait before retry N (index 0 = first retry). Rate limits need a longer pause to clear.
const RETRY_WAITS_MS: Record<'rate_limit' | 'default', number[]> = {
  rate_limit: [8000, 20000],
  default: [2000, 5000],
};

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// The server answers or is cut off within 150s (`maxDuration` of the routes); past this the connection itself is dead.
// Counted second by second, not with one long timer: a phone stops the page while another app is open, and on waking
// up the overdue timer ran before the answer that had come meanwhile was read, and threw it away. A stopped page
// counts as one second at most.
export const GIVE_UP_SECONDS = 160;
// What costs nothing (free voices, usually seconds) is asked for again, so it is given up sooner.
const FREE_GIVE_UP_SECONDS = 70;
// Past this the user is told that it is still being made.
const SLOW_SECONDS = 30;

async function postJsonOnce<T>(url: string, body: unknown, limit: number, onSlow?: () => void): Promise<T> {
  const giveUp = new AbortController();
  let seconds = 0;
  const timer = setInterval(() => {
    seconds++;
    if (seconds === SLOW_SECONDS) onSlow?.();
    if (seconds >= limit) giveUp.abort();
  }, 1000);
  try {
    return await postJson<T>(url, body, giveUp.signal);
  } catch (e) {
    throw giveUp.signal.aborted ? new ApiError('No answer in time.', 'timeout', true) : e;
  } finally {
    clearInterval(timer);
  }
}

async function postJson<T>(url: string, body: unknown, signal: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  } catch {
    throw new ApiError('Network connection failed.', 'network', true);
  }

  if (res.ok) {
    try {
      return await res.json() as T;
    } catch {
      throw new ApiError('Server returned an unreadable response.', 'bad_output', true);
    }
  }

  let errData: { error?: string; details?: string; reason?: FailReason; retryable?: boolean } | null = null;
  try { errData = await res.json(); } catch { /* not JSON: gateway error page */ }

  if (!errData) {
    // The hosting gateway answered instead of our route (e.g. function timeout).
    const gatewayRetryable = res.status === 429 || res.status >= 500;
    throw new ApiError(
      `Server did not answer in time (${res.status}). The request may have taken too long.`,
      res.status === 429 ? 'rate_limit' : 'timeout',
      gatewayRetryable
    );
  }

  throw new ApiError(
    errData.details || errData.error || `Request failed (${res.status})`,
    errData.reason || (res.status === 429 ? 'rate_limit' : 'other'),
    errData.retryable ?? (res.status === 429 || res.status >= 500)
  );
}

export async function postJsonWithRetry<T>(
  url: string,
  body: unknown,
  options: {
    retries?: number;
    /** The request costs nothing (free voices), so any passing failure is tried again. */
    free?: boolean;
    onRetry?: (info: RetryInfo) => void;
    /** The answer is taking long (once per request sent). */
    onSlow?: () => void;
    /** Checked before each retry; return true to give up quietly (e.g. the user started a new generation). */
    isCancelled?: () => boolean;
  } = {}
): Promise<T> {
  const { retries = 2, free = false, onRetry, onSlow, isCancelled } = options;

  for (let attempt = 0; ; attempt++) {
    try {
      return await postJsonOnce<T>(url, body, free ? FREE_GIVE_UP_SECONDS : GIVE_UP_SECONDS, onSlow);
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(String(e), 'other', false);
      const again = free ? err.retryable : NOT_CHARGED.includes(err.reason);
      if (!again || attempt >= retries || isCancelled?.()) throw err;

      const waits = err.reason === 'rate_limit' ? RETRY_WAITS_MS.rate_limit : RETRY_WAITS_MS.default;
      const waitMs = waits[Math.min(attempt, waits.length - 1)] + Math.random() * 1000;
      onRetry?.({ reason: err.reason, attempt: attempt + 1, waitMs });
      await sleep(waitMs);
      if (isCancelled?.()) throw err;
    }
  }
}
