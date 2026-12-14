// How the script is shown is kept on the phone, so the app opens as it was left, also after it was
// closed (2026-12-14 user's request): the eye button's state, the cloze drill on or off, the tool bar open.
// The drill's own eye still starts with the sentence only each time: starting open would give the answers away.

export const VIEW_ANALYSIS_KEY = 'roleplay_view_analysis';
export const VIEW_BREAKDOWN_KEY = 'roleplay_view_breakdown';
export const DRILL_MODE_KEY = 'roleplay_drill_mode';
export const TOOLBAR_OPEN_KEY = 'roleplay_toolbar_open';

export const encodeFlag = (on: boolean) => (on ? '1' : '0');

/** A stored on/off value; anything else (nothing stored yet) gives `fallback`. */
export const decodeFlag = (value: string | null | undefined, fallback: boolean): boolean =>
  value === '1' ? true : value === '0' ? false : fallback;
