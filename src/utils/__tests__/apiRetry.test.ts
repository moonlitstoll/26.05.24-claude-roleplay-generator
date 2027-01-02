import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { API_KEY_MESSAGE, ApiError, canTryAgain, postJsonWithRetry, userMessage } from '../apiRetry';

let asked: number;
let reply: () => Promise<Response>;
beforeEach(() => {
  asked = 0;
  vi.useFakeTimers();
  vi.stubGlobal('fetch', () => { asked++; return reply(); });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const send = async (options = {}) => {
  const error = postJsonWithRetry('/x', {}, options).then(() => null, e => e);
  await vi.advanceTimersByTimeAsync(300000);
  return (await error)?.reason;
};
const dropped = () => Promise.reject(new TypeError('Failed to fetch'));
const gateway = async () => new Response('<html>', { status: 504 });

describe('asking again by itself', () => {
  it('not after a dropped connection or a late answer: it may be paid for already', async () => {
    reply = dropped;
    expect(await send()).toBe('network');
    expect(asked).toBe(1);
    reply = gateway;
    expect(await send()).toBe('timeout');
    expect(asked).toBe(2);
  });
  it('still does when the request costs nothing (free voices)', async () => {
    reply = dropped;
    await send({ free: true, retries: 1 });
    expect(asked).toBe(2);
  });
});

describe('an answer that never comes', () => {
  it('is given up after a while, and the cost of another try is said', async () => {
    vi.stubGlobal('fetch', (_: string, init: RequestInit) => {
      asked++;
      return new Promise((_ok, no) => init.signal?.addEventListener('abort', () => no(new DOMException('aborted', 'AbortError'))));
    });
    expect(await send()).toBe('timeout');
    expect(asked).toBe(1);
  });
});

describe('what the user is told', () => {
  const said = (reason: string, message = 'made up') => userMessage(new ApiError(message, reason as never, false));
  it('names the real cause, not the text that was typed', () => {
    expect(said('no_credit')).toContain('크레딧');
    expect(said('no_credit', 'Your API key has no credits left')).toContain('크레딧');
    expect(said('bad_key')).toBe(API_KEY_MESSAGE);
    expect(said('no_model')).toContain('모델');
    expect(said('blocked')).toContain('글을 바꿔');
  });
  it('[다시 시도] only where the same request can work the next time', () => {
    const again = (reason: string) => canTryAgain(new ApiError('x', reason as never, false));
    expect(['no_credit', 'timeout', 'network', 'bad_output', 'rate_limit', 'other'].map(again)).not.toContain(false);
    expect(['bad_key', 'no_model', 'blocked', 'bad_request'].map(again)).not.toContain(true);
    expect(canTryAgain(new ApiError('API key not valid', 'bad_request', false))).toBe(false);
  });
});
