// How many requests reach Google for one tap: the page's helper and the route together, on a fake clock.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as script, maxDuration as scriptLimit } from '../generate-script/route';
import { POST as analysis, maxDuration as analysisLimit } from '../generate-analysis/route';
import { maxDuration as audioLimit } from '../generate-audio/route';
import { GIVE_UP_SECONDS, postJsonWithRetry, userMessage } from '../../../utils/apiRetry';
import { ANSWER_BY_MS } from '../../../utils/gemini';
import vercel from '../../../../vercel.json';

const ROUTES: Record<string, (req: NextRequest) => Promise<Response>> = { '/api/generate-script': script, '/api/generate-analysis': analysis };
const say = (answer: unknown) => Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(answer) }] } }] });
const refuse = (status: number) => Response.json({ error: { message: 'made up' } }, { status });
const script1 = (text: string) => ({ situation: 'x', speakers: {}, script: [{ speaker: 'A', text, translation: '안녕' }] });
const good = script1('Xin chào');
const mixed = script1('"안녕" nghĩa là gì?');

let google: number;
let server: number;
let answer: (n: number, signal?: AbortSignal | null) => Response | Promise<Response>;
let lost: boolean;
beforeEach(() => {
  google = server = 0;
  lost = false;
  vi.useFakeTimers();
  vi.stubEnv('GEMINI_API_KEY', '');
  for (const m of ['log', 'warn', 'error'] as const) vi.spyOn(console, m).mockImplementation(() => {});
  vi.stubGlobal('fetch', async (url: string | URL, init: RequestInit) => {
    const route = ROUTES[String(url)];
    if (route) {
      server++;
      const res = await route(new NextRequest('http://localhost' + url, { method: 'POST', body: init.body as string }));
      if (lost) throw new TypeError('Failed to fetch');
      return res;
    }
    if (!String(url).startsWith('https://generativelanguage.googleapis.com')) throw new Error('outside address: ' + url);
    return answer(++google, init.signal);
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

const tap = async (url: string, body: object) => {
  const result = postJsonWithRetry<unknown>(url, { apiKey: 'own-key', ...body }).then(data => ({ data, error: undefined }), error => ({ data: undefined, error }));
  await vi.advanceTimersByTimeAsync(300000);
  return result;
};
const makeScript = (body: object = {}) => tap('/api/generate-script', { input: 'hi', ...body });

describe('a script', () => {
  it('a good answer: once', async () => {
    answer = () => say(good);
    expect((await makeScript()).data).toBeTruthy();
    expect([server, google]).toEqual([1, 1]);
  });
  it('answers that cannot be used: twice at most, and the page does not start over', async () => {
    answer = () => say(mixed);
    expect(userMessage((await makeScript()).error)).toContain('AI 답을 읽지 못했어요');
    expect([server, google]).toEqual([1, 2]);
  });
  it('a bad answer and then a missing expression: still twice', async () => {
    answer = n => say(n === 1 ? mixed : good);
    expect((await makeScript({ expressions: ['bó tay'] })).data).toBeTruthy();
    expect([server, google]).toEqual([1, 2]);
  });
  it('an expression left out of a good answer: one more, as before', async () => {
    answer = () => say(good);
    await makeScript({ expressions: ['bó tay'] });
    expect([server, google]).toEqual([1, 2]);
  });
  it('the answer is lost on the way: not made again by itself, and the cost is said', async () => {
    answer = () => say(good);
    lost = true;
    expect(userMessage((await makeScript()).error)).toMatch(/연결이 끊겼어요.*요금/);
    expect([server, google]).toEqual([1, 1]);
  });
  it('Google is busy or over the limit (nothing is charged): the page waits and asks, three times in all', async () => {
    for (const status of [429, 503]) {
      google = server = 0;
      answer = () => refuse(status);
      await makeScript();
      expect([server, google]).toEqual([3, 3]);
    }
  });
  it('a bad answer and then a busy Google: the page does not start over', async () => {
    answer = n => (n % 2 ? say(mixed) : refuse(503));
    await makeScript();
    expect([server, google]).toEqual([1, 2]);
  });
});

describe('a slow Google', () => {
  const after = (seconds: number, res: () => Response, signal?: AbortSignal | null) => new Promise<Response>((ok, no) => {
    const t = setTimeout(() => ok(res()), seconds * 1000);
    signal?.addEventListener('abort', () => { clearTimeout(t); no(new DOMException('The operation was aborted', 'AbortError')); });
  });
  it('a script after 100 seconds still reaches the page', async () => {
    answer = (_n, signal) => after(100, () => say(good), signal);
    expect((await makeScript()).data).toBeTruthy();
    expect([server, google]).toEqual([1, 1]);
  });
  it('a second script for a missing expression does not come in time: the first one is shown', async () => {
    for (const seconds of [8, 20]) {
      google = server = 0;
      answer = (n, signal) => after(n === 1 ? seconds : 500, () => say(good), signal);
      const from = Date.now();
      let shown = 0;
      const made = postJsonWithRetry('/api/generate-script', { apiKey: 'own-key', input: 'hi', expressions: ['bó tay'] }).then(data => { shown = Date.now() - from; return data; });
      await vi.advanceTimersByTimeAsync(300000);
      expect(await made).toBeTruthy();
      expect([server, google]).toEqual([1, 2]);
      expect(shown).toBeLessThan(57000);
    }
  });
  it('no second script is paid for when it could not be ready in time', async () => {
    for (const seconds of [30, 80, 110]) {
      google = server = 0;
      answer = (_n, signal) => after(seconds, () => say(good), signal);
      expect((await makeScript({ expressions: ['bó tay'] })).data).toBeTruthy();
      expect([server, google]).toEqual([1, 1]);
    }
  });
  it('the page waits longer than the server lives, and every place names the same limit', () => {
    expect([scriptLimit, analysisLimit, audioLimit, vercel.functions['src/app/api/**/*'].maxDuration]).toEqual(Array(4).fill(150));
    expect(ANSWER_BY_MS).toBeLessThan(scriptLimit * 1000);
    expect(GIVE_UP_SECONDS).toBeGreaterThan(scriptLimit);
  });
});

it('word notes that cannot be read: twice at most', async () => {
  answer = () => Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"items": [' }] } }] });
  await tap('/api/generate-analysis', { lines: [{ index: 0, speaker: 'A', text: 'chào' }], targets: [0] });
  expect([server, google]).toEqual([1, 2]);
});

describe('what the page says when Google refuses', () => {
  it('no credit, a key that may not do this, a model that is gone: each its own sentence, asked once', async () => {
    for (const [status, words] of [[402, '크레딧'], [403, 'API 키'], [404, '모델']] as const) {
      google = server = 0;
      answer = () => refuse(status);
      expect(userMessage((await makeScript()).error)).toContain(words);
      expect([server, google]).toEqual([1, 1]);
    }
  });
  it('no credit reported as a rate limit is not waited out', async () => {
    answer = () => Response.json({ error: { message: 'Your prepayment credits are depleted.' } }, { status: 429 });
    expect(userMessage((await makeScript()).error)).toContain('크레딧');
    expect([server, google]).toEqual([1, 1]);
  });
});

it('sentence analysis: text that came back changed is reported', async () => {
  answer = () => say(good);
  const ask = (input: string) => makeScript({ input, mode: 'analysis', count: 0 });
  expect((await ask('Xin chào. Tạm biệt!')).data).toMatchObject({ altered: ['Tạm biệt'] });
  expect((await ask('Xin chào')).data).not.toHaveProperty('altered');
});
