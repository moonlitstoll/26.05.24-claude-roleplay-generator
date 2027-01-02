// Draws the settings to text (no browser) and reads which model lists are there.
import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import AdvancedSettings from '../AdvancedSettings';

const nothing = () => {};
const draw = (voiceEngine: 'free' | 'gemini', voiceModel = 'gemini-3.8-flash-lite-tts', modelType = 'gemini-3.1-flash-lite') =>
  renderToStaticMarkup(createElement(AdvancedSettings, {
    apiKey: '', accessPassword: '', modelType, voiceEngine, voiceRegion: 'north', voiceModel, lineGap: 0.2,
    floatOn: false, floatX: 100, floatTop: 60, floatAlpha: 20, theme: 'dark',
    onApiKeyChange: nothing, onAccessPasswordChange: nothing, onModelChange: nothing, onVoiceEngineChange: nothing, onVoiceRegionChange: nothing,
    onVoiceModelChange: nothing, onLineGapChange: nothing, onFloatOnChange: nothing, onFloatXChange: nothing,
    onFloatTopChange: nothing, onFloatAlphaChange: nothing, onThemeChange: nothing, onClose: nothing,
  }));
const lists = (html: string) => [...html.matchAll(/role="radiogroup" aria-label="([^"]+)"/g)].map(m => m[1]);
const chosen = (html: string) => [...html.matchAll(/role="radio" aria-checked="true".*?<\/svg>([^<]+)</g)].map(m => m[1]);

describe('model lists in the settings', () => {
  it('free voices: only the text model', () => {
    expect(lists(draw('free'))).toEqual(['대화 글']);
    expect(draw('free')).not.toContain('TTS');
  });
  it('paid voices: the voice model comes after it', () => {
    expect(lists(draw('gemini'))).toEqual(['대화 글', '목소리']);
    expect(chosen(draw('gemini'))).toEqual(['Gemini 3.1 Flash Lite', 'Gemini 3.8 Flash Lite TTS']);
    expect(chosen(draw('gemini', 'gemini-3.8-flash-tts', 'gemini-3-flash-preview'))).toEqual(['Gemini 3 Flash', 'Gemini 3.8 Flash TTS']);
  });
});
