// Single source of truth for selectable Gemini models (settings UI + API routes).
// Google has answered "gemini-2.5-flash" with 3.5 Flash Lite since 2026-12-01, so the 2.5 names are gone from here.
// `now` / `jan`: measured cost of one 6-line dialogue (2026-12-28), today and from 2027-01-01.
export interface ModelChoice { id: string; label: string; now: string; jan: string }

/** Writes the dialogue and the word analysis. */
export const MODELS: readonly ModelChoice[] = [
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite', now: '약 8원', jan: '1월에도 같음' },
  { id: 'gemini-3-flash-preview', label: 'Gemini 3 Flash', now: '약 14원', jan: '1월에도 같음' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', now: '약 22원', jan: '1월부터 약 43원' },
];
export const MODEL_HINT = '대화와 단어 풀이를 만들어요. 한 편은 6줄 대화의 글 값이고 음성 값은 따로예요. 1월 값은 2027년 1월 1일부터예요.';

/** Reads the lines when the paid voices are chosen: English, North and South alike. */
export const VOICE_MODELS: readonly ModelChoice[] = [
  { id: 'gemini-3.8-flash-lite-tts', label: 'Gemini 3.8 Flash Lite TTS', now: '약 7원', jan: '1월부터 약 14~15원' },
  { id: 'gemini-3.8-flash-tts', label: 'Gemini 3.8 Flash TTS', now: '약 11원', jan: '1월부터 약 21~22원' },
];
export const VOICE_MODEL_HINT = '영어·북부·남부에 모두 쓰여요. 1월 값은 2027년 1월 1일부터예요.';

export const DEFAULT_MODEL = 'gemini-3.1-flash-lite';
export const DEFAULT_VOICE_MODEL = 'gemini-3.8-flash-lite-tts';

// Unknown or retired ids (e.g. a stale value in localStorage) fall back to the default.
export function resolveModel(id?: string | null): string {
  return MODELS.some(m => m.id === id) ? (id as string) : DEFAULT_MODEL;
}

export function resolveVoiceModel(id?: string | null): string {
  return VOICE_MODELS.some(m => m.id === id) ? (id as string) : DEFAULT_VOICE_MODEL;
}
