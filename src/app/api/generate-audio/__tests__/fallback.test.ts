// The paid voice was chosen but could not read: the answer says which voice read instead, and why.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '../route';

vi.mock('node-edge-tts', () => ({
  EdgeTTS: class { async *streamAudio() { yield Buffer.from('free'); } },
}));

let status: number;
beforeEach(() => {
  status = 402;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubEnv('GEMINI_API_KEY', '');
  vi.stubGlobal('fetch', async () => (status === 200
    ? Response.json({ candidates: [{ content: { parts: [{ inlineData: { data: 'AAAA', mimeType: 'audio/mpeg' } }] } }] })
    : Response.json({ error: { message: 'made up' } }, { status })));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

const ask = async (body: object = {}) => {
  const res = await POST(new NextRequest('http://localhost/api/generate-audio', {
    method: 'POST',
    body: JSON.stringify({ segments: [{ idx: 0, text: 'Hi', speaker: 'A' }], speakers: { A: { gender: 'female' } }, language: 'English', engine: 'gemini', apiKey: 'own-key', ...body }),
  }));
  return (await res.json()).segments[0];
};

describe('a line the paid voice could not read', () => {
  it('no credit: the free voice reads, and it is said', async () => {
    expect(await ask()).toMatchObject({ spare: false, instead: 'no_credit' });
  });
  it('no key at all: the same', async () => {
    expect(await ask({ apiKey: '' })).toMatchObject({ spare: false, instead: 'bad_key' });
  });
  it('nothing to say when the paid voice read it, or the free voice was the choice', async () => {
    status = 200;
    expect((await ask()).instead).toBeUndefined();
    expect((await ask({ engine: 'free' })).instead).toBeUndefined();
  });
});
