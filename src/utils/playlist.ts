// Listening on the move: what plays after what. Every caller (the end of a script, the ⏮⏭ buttons,
// the lock screen) goes through these functions, so they cannot disagree about the order.
import { RATE_MAX, RATE_MIN, clampRate } from './playbackRates';

/**
 * all = every saved script one after another; favorites = the starred ones one after another;
 * session = this script only; sentence = this line only. The button goes from many to one.
 */
export type RepeatMode = 'all' | 'favorites' | 'session' | 'sentence';
export const REPEAT_MODES: RepeatMode[] = ['all', 'favorites', 'session', 'sentence'];
export const DEFAULT_REPEAT_MODE: RepeatMode = 'all';

export const nextRepeatMode = (mode: RepeatMode): RepeatMode =>
  REPEAT_MODES[(REPEAT_MODES.indexOf(mode) + 1) % REPEAT_MODES.length];

export const normalizeRepeatMode = (value: string | null | undefined): RepeatMode =>
  REPEAT_MODES.includes(value as RepeatMode) ? (value as RepeatMode) : DEFAULT_REPEAT_MODE;

export const REPEAT_MODE_NOTICE: Record<RepeatMode, string> = {
  all: '전체 대본을 이어서 반복해요',
  favorites: '즐겨찾기한 대본만 이어서 반복해요',
  session: '이 대본만 반복해요',
  sentence: '한 문장만 반복해요',
};
export const NO_FAVORITES_NOTICE = '들을 수 있는 즐겨찾기가 없어서 이 대본만 반복해요';

/** Whether the end of a script leads on to another one. */
export const playsOn = (mode: RepeatMode) => mode === 'all' || mode === 'favorites';

/** Where a press of ⏮ or ⏭ goes: another line of this script, or the previous or next script. */
export type LineMove = { line: number } | { roleplay: 1 | -1 } | null;

/**
 * One line back or on, skipping lines without a voice; the app's short press and the lock screen both use it.
 * Past either end it wraps to the other end of this script ('session', 'sentence'), or moves to the previous or
 * next script when the end of a script leads on ('all', 'favorites'). In 'sentence' the new line is then repeated.
 * null: no line has a voice.
 */
export function stepLine(current: number, total: number, voiced: (index: number) => boolean, mode: RepeatMode, step: 1 | -1): LineMove {
  for (let k = 1; k <= total; k++) {
    const index = (((current + step * k) % total) + total) % total;
    if (!voiced(index)) continue;
    const wrapped = step === 1 ? index <= current : index >= current;
    return wrapped && playsOn(mode) ? { roleplay: step } : { line: index };
  }
  return null;
}

/** The scripts ⏮⏭ and listening on go through. `ordered`: the saved list as it is on screen. */
export const playlistFor = <T extends { id: string }>(mode: RepeatMode, ordered: T[], favorites: string[]): T[] =>
  (mode === 'favorites' ? ordered.filter(s => favorites.includes(s.id)) : ordered);

/** Silence between two lines, in seconds: room to repeat the line aloud. */
export const LINE_GAPS = [0, 0.2, 0.5, 1] as const;
export type LineGap = (typeof LINE_GAPS)[number];
// 0.2s by default (2026-12-08 user's choice: 0.5s felt slow).
export const DEFAULT_LINE_GAP: LineGap = 0.2;
export const LINE_GAP_LABEL: Record<LineGap, string> = { 0: '없음', 0.2: '0.2초', 0.5: '0.5초', 1: '1초' };

export const normalizeLineGap = (value: string | null | undefined): LineGap => {
  const n = Number(value);
  return value != null && value !== '' && LINE_GAPS.includes(n as LineGap) ? (n as LineGap) : DEFAULT_LINE_GAP;
};

/** Silence after the last line, so a change of roleplay can be heard. */
export const ROLEPLAY_GAP = 2;

/** A saved speed: kept if it is within the range of the speed picker, else 1x. */
export const normalizeSpeed = (value: string | null | undefined): number => {
  const n = Number(value);
  return value && Number.isFinite(n) && n >= RATE_MIN && n <= RATE_MAX ? clampRate(n) : 1.0;
};

interface PlayableSession<A> {
  id: string;
  language: string;
  lastAccent?: 'north' | 'south';
  audioMap?: Record<number, A>;
  audioMapSouth?: Record<number, A>;
  sets: { script: unknown[] }[];
}

const isSouth = (s: Pick<PlayableSession<unknown>, 'language' | 'lastAccent'>) =>
  s.language === 'Vietnamese' && (s.lastAccent || 'north') === 'south';

/**
 * The voices a saved roleplay plays with: the accent it was voiced in, and the other accent's voice for a line
 * that has none in it, as opening it does.
 */
export function sessionAudio<A>(s: PlayableSession<A>): Record<number, A> {
  const north = s.audioMap ?? {};
  const south = s.audioMapSouth ?? {};
  return isSouth(s) ? { ...north, ...south } : { ...south, ...north };
}

export const lineCount = (s: Pick<PlayableSession<unknown>, 'sets'>) =>
  s.sets.reduce((sum, set) => sum + set.script.length, 0);

export const hasVoice = (s: PlayableSession<unknown>) => Object.keys(sessionAudio(s)).length > 0;

/**
 * Names one finished merge of a roleplay's voices. The same name means the same sound file, so a merge
 * made ahead of time can be used as it is, and nothing is merged twice.
 */
export const mergeKey = (id: string, south: boolean, voices: number, gap: number) =>
  `${id}|${south ? 'south' : 'north'}|${voices}|${gap}`;

export const sessionMergeKey = (s: PlayableSession<unknown>, gap: number) =>
  mergeKey(s.id, isSouth(s), Object.keys(sessionAudio(s)).length, gap);

/**
 * The roleplay `step` places from `currentId` in list order that has a voice, wrapping around at the ends.
 * The current one is never returned: null means there is no other roleplay to go to.
 * When the current one is not in the list (still being saved, deleted, or without a star while only the starred
 * ones play), next is the first one and previous the last.
 */
export function neighborRoleplay<T extends { id: string }>(
  list: T[], currentId: string | undefined, step: 1 | -1, playable: (item: T) => boolean,
): T | null {
  const n = list.length;
  const at = list.findIndex(item => item.id === currentId);
  for (let k = 1; k <= n; k++) {
    const i = at < 0 ? (step === 1 ? k - 1 : n - k) : (((at + step * k) % n) + n) % n;
    const item = list[i];
    if (item.id !== currentId && playable(item)) return item;
  }
  return null;
}

/** Where the current roleplay is among the ones that can play: "3 of 12". Null when it is not in the list. */
export function playlistPosition<T extends { id: string }>(
  list: T[], currentId: string | undefined, playable: (item: T) => boolean,
): { position: number; count: number } | null {
  const playing = list.filter(playable);
  const at = playing.findIndex(item => item.id === currentId);
  return at < 0 ? null : { position: at + 1, count: playing.length };
}
