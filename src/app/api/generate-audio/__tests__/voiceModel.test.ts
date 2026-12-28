// The whole audio request with a stand-in for Google's answer: nothing is sent out.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '../route';
import { REGION_VOICES } from '../../../../utils/speech';

const LITE = 'gemini-3.8-flash-lite-tts';
const FLASH = 'gemini-3.8-flash-tts';

let calls: { model: string; voice: string }[];
let refuseMade: boolean;

beforeEach(() => {
  calls = [];
  refuseMade = false;
  vi.stubEnv('GEMINI_API_KEY', 'test-key');
  vi.stubGlobal('fetch', async (url: string, init: { body: string }) => {
    const { voiceConfig } = JSON.parse(init.body).generationConfig.speechConfig;
    calls.push({ model: String(url).match(/models\/([^:]+):/)![1], voice: voiceConfig.voice ?? voiceConfig.prebuiltVoiceConfig.voiceName });
    if (refuseMade && voiceConfig.voice) return Response.json({ error: { message: 'voice not found' } }, { status: 404 });
    return Response.json({ candidates: [{ content: { parts: [{ inlineData: { data: 'AAAA', mimeType: 'audio/mpeg' } }] } }] });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const ask = async (body: object) => {
  const res = await POST(new NextRequest('http://localhost/api/generate-audio', {
    method: 'POST',
    body: JSON.stringify({ segments: [{ idx: 0, text: 'Chào em', speaker: 'A' }], speakers: { A: { gender: 'female' } }, engine: 'gemini', ...body }),
  }));
  expect(res.status).toBe(200);
  return (await res.json()).segments[0];
};

const READERS = [
  ['English', { language: 'English' }, 'Kore'],
  ['North', { language: 'Vietnamese', region: 'north' }, REGION_VOICES.north.female[0]],
  ['South', { language: 'Vietnamese', region: 'south' }, REGION_VOICES.south.female[0]],
] as const;

describe('the chosen voice model reads every line', () => {
  for (const [name, body, voice] of READERS) {
    it(name, async () => {
      await ask({ ...body, voiceModel: FLASH });
      await ask({ ...body, voiceModel: LITE });
      expect(calls).toEqual([{ model: FLASH, voice }, { model: LITE, voice }]);
    });
    it(`${name}: Lite when none, or an unknown one, is named`, async () => {
      await ask(body);
      await ask({ ...body, voiceModel: 'gemini-2.5-pro-preview-tts' });
      expect(calls.map(c => c.model)).toEqual([LITE, LITE]);
    });
  }
  it('a refused regional voice: the plain voice reads, with the same model', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    refuseMade = true;
    const line = await ask({ language: 'Vietnamese', region: 'south', voiceModel: FLASH });
    expect(calls).toEqual([{ model: FLASH, voice: REGION_VOICES.south.female[0] }, { model: FLASH, voice: 'Kore' }]);
    expect(line).toMatchObject({ audioContent: 'AAAA', regional: false, spare: false });
  });
});
