import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { postJsonWithRetry } from '../apiRetry';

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
