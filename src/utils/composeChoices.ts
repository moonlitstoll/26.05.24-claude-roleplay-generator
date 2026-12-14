// The choices on the compose screen (kind, language, number of exchanges) are kept on the phone,
// so the form opens with what was picked last, also after the app was closed (2026-12-14 user's request).

export type ComposeMode = 'roleplay' | 'analysis';
export type ComposeLanguage = 'Vietnamese' | 'English';

export const COMPOSE_MODE_KEY = 'roleplay_compose_mode';
export const COMPOSE_LANGUAGE_KEY = 'roleplay_compose_language';
export const TURN_COUNT_KEY = 'roleplay_turn_count';

export const DEFAULT_COMPOSE_MODE: ComposeMode = 'roleplay';
export const DEFAULT_COMPOSE_LANGUAGE: ComposeLanguage = 'Vietnamese';
export const DEFAULT_TURN_COUNT = 3;
/** 0 = monologue. */
export const TURN_COUNTS = [0, 1, 2, 3, 4, 5];

export const normalizeComposeMode = (value: string | null | undefined): ComposeMode =>
  value === 'roleplay' || value === 'analysis' ? value : DEFAULT_COMPOSE_MODE;

export const normalizeComposeLanguage = (value: string | null | undefined): ComposeLanguage =>
  value === 'Vietnamese' || value === 'English' ? value : DEFAULT_COMPOSE_LANGUAGE;

export const normalizeTurnCount = (value: string | null | undefined): number => {
  if (value == null || value.trim() === '') return DEFAULT_TURN_COUNT;
  const n = Number(value);
  return TURN_COUNTS.includes(n) ? n : DEFAULT_TURN_COUNT;
};
