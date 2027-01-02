// Whose key pays: a deployed server never uses its own. Google's answers are made up here; any other address throws.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as script } from '../generate-script/route';
import { POST as analysis } from '../generate-analysis/route';
import { POST as audio } from '../generate-audio/route';
import { API_KEY_MESSAGE, ApiError, userMessage } from '../../../utils/apiRetry';

vi.mock('node-edge-tts', () => ({ EdgeTTS: class { async *streamAudio() { yield Buffer.from('free'); } } }));

const SERVER = 'server-key';
const OWN = 'own-key';

let keys: (string | null)[];
beforeEach(() => {
  keys = [];
  vi.stubEnv('GEMINI_API_KEY', SERVER);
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
    it('deployed: the server key is never used, with or without a key of one\'s own', async () => {
      for (const env of ['production', 'test', '']) {
        vi.stubEnv('NODE_ENV', env);
        await ask({});
        await ask({ apiKey: '' });
      }
      expect(keys).toEqual([]);
    });
    it('deployed: the key typed in the app is used', async () => {
      vi.stubEnv('NODE_ENV', 'production');
      expect((await ask({ apiKey: OWN })).status).toBe(200);
      expect(keys).toEqual([OWN]);
    });
    it('run on the PC for development: the key kept there is used', async () => {
      vi.stubEnv('NODE_ENV', 'development');
      expect((await ask({})).status).toBe(200);
      expect(keys).toEqual([SERVER]);
    });
  });
}

it('no key in the app: the page is told to add one in the settings', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  for (const [, route, body] of ROUTES.slice(0, 2)) {
    const res = await route(new NextRequest('http://localhost/api', { method: 'POST', body: JSON.stringify(body) }));
    expect(res.status).toBe(400);
    const { details, reason, retryable } = await res.json();
    expect(userMessage(new ApiError(details, reason, retryable))).toBe(API_KEY_MESSAGE);
  }
});
