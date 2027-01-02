import { describe, it, expect } from 'vitest';
import { DEFAULT_MODEL, DEFAULT_VOICE_MODEL, MODELS, MODEL_HINT, VOICE_MODELS, VOICE_MODEL_HINT, resolveModel, resolveVoiceModel } from '../models';
import { VOICE_ENGINE_HINT } from '../voices';
import { modelTuning } from '../../utils/gemini';

describe('models', () => {
  it('uses the cheap one unless another offered one was chosen', () => {
    expect(DEFAULT_MODEL).toBe('gemini-3.1-flash-lite');
    expect(MODELS.map(m => m.id)).toEqual(['gemini-3.1-flash-lite', 'gemini-3-flash-preview', 'gemini-3.8-flash']);
    for (const m of MODELS) expect(resolveModel(m.id)).toBe(m.id);
  });
  it('turns names saved before into the default', () => {
    for (const old of ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash', '', null, undefined]) {
      expect(resolveModel(old)).toBe('gemini-3.1-flash-lite');
    }
  });
  it('sets thinking per model, and sends temperature only where it works', () => {
    expect(modelTuning('gemini-3.8-flash', 1.2)).toEqual({ thinkingConfig: { thinkingLevel: 'low' } });
    expect(modelTuning('gemini-3-flash-preview', 0.3)).toEqual({ temperature: 0.3, thinkingConfig: { thinkingLevel: 'minimal' } });
    expect(modelTuning('gemini-3.1-flash-lite', 1.2)).toEqual({ temperature: 1.2 });
  });
});

describe('prices shown in the settings', () => {
  it('are those since 2027-01-01, with nothing left to announce', () => {
    const price = Object.fromEntries([...MODELS, ...VOICE_MODELS].map(m => [m.id, m.now]));
    expect(price).toEqual({
      'gemini-3.1-flash-lite': '약 8원', 'gemini-3-flash-preview': '약 14원', 'gemini-3.8-flash': '약 43원',
      'gemini-3.8-flash-lite-tts': '약 14~15원', 'gemini-3.8-flash-tts': '약 21~22원',
    });
    expect(JSON.stringify([MODELS, VOICE_MODELS, MODEL_HINT, VOICE_MODEL_HINT])).not.toContain('1월');
    expect(VOICE_ENGINE_HINT.gemini).toContain('약 12원');
  });
});

describe('voice models', () => {
  it('Lite unless the other offered one was chosen', () => {
    expect(DEFAULT_VOICE_MODEL).toBe('gemini-3.8-flash-lite-tts');
    expect(VOICE_MODELS.map(m => m.id)).toEqual(['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts']);
    for (const m of VOICE_MODELS) expect(resolveVoiceModel(m.id)).toBe(m.id);
  });
  it('takes no other name, not even a text model', () => {
    for (const id of ['gemini-2.5-pro-preview-tts', 'gemini-3.8-flash', '../x', '', null, undefined]) {
      expect(resolveVoiceModel(id)).toBe('gemini-3.8-flash-lite-tts');
    }
  });
});
