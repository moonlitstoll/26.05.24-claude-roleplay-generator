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
    // Free voices are asked for twice, and nothing else can be opened meanwhile: no more than about a minute each.
    asked = 0;
    const ended = vi.fn();
    postJsonWithRetry('/x', {}, { free: true, retries: 1 }).catch(ended);
    await vi.advanceTimersByTimeAsync(150000);
    expect(ended).toHaveBeenCalled();
    expect(asked).toBe(2);
  });
});

describe('an answer that takes long', () => {
  const answerAfter = (ms: number) => { reply = () => new Promise(ok => setTimeout(() => ok(Response.json({})), ms)); };
  it('is said once after half a minute, and still taken after two', async () => {
    const onSlow = vi.fn();
    answerAfter(140000);
    const result = postJsonWithRetry('/x', {}, { onSlow });
    await vi.advanceTimersByTimeAsync(29000);
    expect(onSlow).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(120000);
    expect(onSlow).toHaveBeenCalledTimes(1);
    expect(await result).toEqual({});
  });
  it('a usual answer: nothing is said', async () => {
    const onSlow = vi.fn();
    answerAfter(12000);
    await send({ onSlow });
    expect(onSlow).not.toHaveBeenCalled();
  });
});

describe('a phone that stops the page while another app is open', () => {
  // On waking up, a timer that is overdue fires once, however long the page stood still; then the waiting answer is read.
  let clock: number;
  let timers: { id: number; at: number; every?: number; run: () => void }[];
  let arrive: (res: Response) => void;
  const pass = (ms: number) => {
    clock += ms;
    for (const t of [...timers].filter(t => t.at <= clock)) {
      if (t.every) t.at = clock + t.every;
      else timers = timers.filter(o => o !== t);
      t.run();
    }
  };
  const add = (every: boolean) => (run: () => void, ms: number) => {
    timers.push({ id: timers.length + 1, at: clock + ms, every: every ? ms : undefined, run });
    return timers.length;
  };
  const drop = (id: number) => { timers = timers.filter(t => t.id !== id); };
  beforeEach(() => {
    vi.useRealTimers();
    clock = 0;
    timers = [];
    vi.stubGlobal('setTimeout', add(false));
    vi.stubGlobal('setInterval', add(true));
    vi.stubGlobal('clearTimeout', drop);
    vi.stubGlobal('clearInterval', drop);
    vi.stubGlobal('fetch', (_: string, init: RequestInit) => new Promise((ok, no) => {
      arrive = ok;
      init.signal?.addEventListener('abort', () => no(new DOMException('aborted', 'AbortError')));
    }));
  });

  it('an answer that came meanwhile is kept, even after ten minutes away', async () => {
    const answer = postJsonWithRetry('/x', {}).catch(e => e);
    for (let s = 0; s < 5; s++) pass(1000);
    pass(600000);
    arrive(Response.json({ script: 'here' }));
    expect(await answer).toEqual({ script: 'here' });
    expect(timers).toEqual([]);
  });
  it('the time the page does run still counts, so a dead connection ends', async () => {
    const answer = postJsonWithRetry('/x', {}).catch(e => e);
    pass(600000);
    for (let s = 0; s < 300; s++) pass(1000);
    expect((await answer as ApiError).reason).toBe('timeout');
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
