import { describe, it, expect } from 'vitest';
import { DEFAULT_MODEL, MODELS, resolveModel } from '../models';
import { modelTuning } from '../../utils/gemini';

describe('models', () => {
  it('uses the cheap one unless another offered one was chosen', () => {
    expect(DEFAULT_MODEL).toBe('gemini-3.1-flash-lite');
    expect(MODELS.map(m => m.id)).toEqual(['gemini-3.1-flash-lite', 'gemini-3.8-flash']);
    expect(resolveModel('gemini-3.8-flash')).toBe('gemini-3.8-flash');
  });
  it('turns names saved before into the default', () => {
    for (const old of ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash', '', null, undefined]) {
      expect(resolveModel(old)).toBe('gemini-3.1-flash-lite');
    }
  });
  it('keeps 3.8 Flash at low thinking, and sends temperature only where it works', () => {
    expect(modelTuning('gemini-3.8-flash', 1.2)).toEqual({ thinkingConfig: { thinkingLevel: 'low' } });
    expect(modelTuning('gemini-3.1-flash-lite', 1.2)).toEqual({ temperature: 1.2 });
  });
});
