// The two looks of the transport buttons (bottom row / one-hand buttons).
// What the buttons do is in TransportButtons.tsx; the two places differ only in this file.
import type { RepeatMode } from '../utils/playlist';

export interface TransportLook {
  iconSm: string;
  iconMd: string;
  iconLg: string;
  analysis: (s: { showAnalysis: boolean; showBreakdown: boolean }) => string;
  step: string;
  play: string;
  repeat: (mode: RepeatMode) => string;
  repeatTag: string;
}

// Bottom row: sizes use min(vw, px) so everything stays on one line on narrow phones and when zoomed.
const SMALL_BTN = 'flex items-center justify-center shrink-0 min-w-[min(9vw,44px)] min-h-[min(11vw,44px)]';
const REPEAT_COLOR: Record<RepeatMode, string> = {
  all: 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800',
  favorites: 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800',
  session: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800',
  sentence: 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800',
};

export const BAR_LOOK: TransportLook = {
  iconSm: 'w-[min(4.4vw,18px)] h-[min(4.4vw,18px)]',
  iconMd: 'w-[min(5vw,20px)] h-[min(5vw,20px)]',
  iconLg: 'w-[min(5vw,20px)] h-[min(5vw,20px)]',
  analysis: ({ showAnalysis, showBreakdown }) => `${SMALL_BTN} rounded-lg border transition-all ${!showAnalysis
    ? 'bg-white dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-slate-700'
    : showBreakdown
      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
      : 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border-indigo-100 dark:border-indigo-900'}`,
  step: `${SMALL_BTN} select-none touch-manipulation text-slate-400 dark:text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors`,
  play: 'w-[min(10vw,44px)] h-[min(10vw,44px)] shrink-0 bg-indigo-600 hover:bg-indigo-700 text-white rounded-full flex items-center justify-center shadow-lg shadow-indigo-200 dark:shadow-black/40 transition-transform active:scale-95',
  repeat: (mode) => `${SMALL_BTN} relative rounded-lg border transition-all shadow-sm ${REPEAT_COLOR[mode]}`,
  repeatTag: 'pointer-events-none absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-1 rounded bg-inherit border border-current text-[9px] leading-[12px] font-bold whitespace-nowrap',
};

// One-hand buttons: round discs. The whole set is faint (FloatingTransport sets the strength), so the
// disc colour is the opposite of the background (dark discs on a light screen, light on dark) to stay
// findable. Size comes from --fs, set by the set (smaller when room is short).
const FLOAT_DISC = 'select-none touch-manipulation relative flex items-center justify-center shrink-0 w-[var(--fs)] h-[var(--fs)] rounded-full shadow-md';
const FLOAT_PLAIN = `${FLOAT_DISC} bg-slate-900 text-white dark:bg-white dark:text-slate-900`;
const FLOAT_REPEAT: Record<RepeatMode, string> = {
  all: `${FLOAT_DISC} bg-indigo-500 text-white`,
  favorites: `${FLOAT_DISC} bg-rose-500 text-white`,
  session: `${FLOAT_DISC} bg-emerald-500 text-white`,
  sentence: `${FLOAT_DISC} bg-amber-500 text-white`,
};

export const FLOAT_LOOK: TransportLook = {
  iconSm: 'w-[18px] h-[18px]',
  iconMd: 'w-5 h-5',
  iconLg: 'w-5 h-5',
  analysis: () => FLOAT_PLAIN,
  step: FLOAT_PLAIN,
  play: `${FLOAT_DISC} bg-indigo-600 text-white`,
  repeat: (mode) => FLOAT_REPEAT[mode],
  repeatTag: 'pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 px-0.5 rounded bg-white text-slate-900 text-[8px] leading-[10px] font-bold whitespace-nowrap',
};
