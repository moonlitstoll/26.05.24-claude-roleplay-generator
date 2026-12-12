// Single source of truth for selectable Gemini models (settings UI + API routes).
// Google has answered "gemini-2.5-flash" with 3.5 Flash Lite since 2026-12-01, so the 2.5 names are gone from here.
// `price`: estimated text cost of one 6-line dialogue, without voices (2026-12-12).
export const MODELS = [
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite', price: '한 편 약 7원' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', price: '한 편 약 21원' },
] as const;

export const MODEL_PRICE_HINT = '한 편은 6줄 대화의 글 값이고 음성 값은 따로예요. 3.8 Flash는 2027년 1월 1일부터 약 43원이에요.';

export const DEFAULT_MODEL = 'gemini-3.1-flash-lite';

// Unknown or retired ids (e.g. a stale value in localStorage) fall back to the default.
export function resolveModel(id?: string | null): string {
  return MODELS.some(m => m.id === id) ? (id as string) : DEFAULT_MODEL;
}
