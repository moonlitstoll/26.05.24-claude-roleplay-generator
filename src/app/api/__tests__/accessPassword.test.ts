// Who may use the key kept on the server. Google's answers are made up here; any other address throws.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as script } from '../generate-script/route';
import { POST as analysis } from '../generate-analysis/route';
import { POST as audio } from '../generate-audio/route';

vi.mock('node-edge-tts', () => ({ EdgeTTS: class { async *streamAudio() { yield Buffer.from('free'); } } }));

const SERVER = 'server-key';
const OWN = 'own-key';
const PASSWORD = 'made-up for this test';

let keys: (string | null)[];
beforeEach(() => {
  keys = [];
  vi.stubEnv('GEMINI_API_KEY', SERVER);
  vi.stubEnv('APP_PASSWORD', PASSWORD);
  for (const m of ['log', 'warn', 'error'] as const) vi.spyOn(console, m).mockImplementation(() => {});
  vi.stubGlobal('fetch', async (url: string | URL, init: RequestInit) => {
    if (!String(url).startsWith('https://generativelanguage.googleapis.com')) throw new Error('outside address: ' + url);
    keys.push(new Headers(init.headers).get('x-goog-api-key'));
    const answer = {
      speakers: {}, script: [{ speaker: 'A', text: 'Xin chào', translation: '안녕하세요' }],
      items: [{ index: 0, word_analysis: [{ word: 'chào', meaning: '인사', grammar: '' }] }],
    };
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [
      String(url).includes('-tts') ? { inlineData: { data: 'AAAA', mimeType: 'audio/mpeg' } } : { text: JSON.stringify(answer) },
    ] } }] });
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

const ROUTES = [
  ['script', script, { input: 'hi', count: 0 }],
  ['word notes', analysis, { lines: [{ index: 0, speaker: 'A', text: 'chào' }], targets: [0] }],
  ['paid voice', audio, { engine: 'gemini', language: 'English', segments: [{ idx: 0, text: 'hi', speaker: 'A' }] }],
] as const;

for (const [name, route, body] of ROUTES) {
  const ask = async (extra: object) => {
    const res = await route(new NextRequest('http://localhost/api', { method: 'POST', body: JSON.stringify({ ...body, ...extra }) }));
    return { status: res.status, data: await res.json() };
  };
  describe(name, () => {
    it('no password: refused, nothing is asked of Google', async () => {
      expect(await ask({})).toMatchObject({ status: 401, data: { reason: 'password_missing', retryable: false } });
      expect(keys).toEqual([]);
    });
    it('wrong password: refused, nothing is asked of Google', async () => {
      for (const password of ['wrong', PASSWORD + 'x', PASSWORD.slice(0, -1)]) {
        expect(await ask({ password })).toMatchObject({ status: 401, data: { reason: 'password_wrong', retryable: false } });
      }
      expect(keys).toEqual([]);
    });
    it('right password: the server key is used', async () => {
      expect((await ask({ password: ` ${PASSWORD} ` })).status).toBe(200);
      expect(keys).toEqual([SERVER]);
    });
    it('only a key of one\'s own: that key is used', async () => {
      expect((await ask({ apiKey: OWN })).status).toBe(200);
      expect((await ask({ apiKey: OWN, password: 'wrong' })).status).toBe(200);
      expect(keys).toEqual([OWN, OWN]);
    });
    it('no password set on the server: its key is never used', async () => {
      for (const unset of ['', '   ']) {
        vi.stubEnv('APP_PASSWORD', unset);
        await ask({});
        await ask({ password: unset });
        await ask({ password: 'anything' });
      }
      expect(keys).toEqual([]);
      expect((await ask({ apiKey: OWN })).status).toBe(200);
      expect(keys).toEqual([OWN]);
    });
  });
}

it('free voices need no password', async () => {
  const res = await audio(new NextRequest('http://localhost/api', {
    method: 'POST', body: JSON.stringify({ ...ROUTES[2][2], engine: 'free' }),
  }));
  expect(res.status).toBe(200);
  expect((await res.json()).segments[0].audioContent).not.toBe('');
  expect(keys).toEqual([]);
});
