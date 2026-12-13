import { describe, expect, it } from 'vitest';
import {
  hasVoice, mergeKey, neighborRoleplay, nextRepeatMode, normalizeLineGap, normalizeRepeatMode, normalizeSpeed,
  playlistFor, playlistPosition, playsOn, sessionAudio, sessionMergeKey, stepLine,
} from '../playlist';
import type { LineMove, RepeatMode } from '../playlist';
import { buildTimeline } from '../audioMerge';
import { orderSaved, touchRecent } from '../savedList';

type S = { id: string; voiced: boolean };
const list: S[] = [
  { id: 'a', voiced: true },
  { id: 'b', voiced: true },
  { id: 'c', voiced: false },
  { id: 'd', voiced: true },
];
const playable = (s: S) => s.voiced;

describe('neighborRoleplay', () => {
  it('goes to the next one in list order', () => {
    expect(neighborRoleplay(list, 'a', 1, playable)?.id).toBe('b');
  });
  it('skips a roleplay without a voice', () => {
    expect(neighborRoleplay(list, 'b', 1, playable)?.id).toBe('d');
    expect(neighborRoleplay(list, 'd', -1, playable)?.id).toBe('b');
  });
  it('wraps around at both ends', () => {
    expect(neighborRoleplay(list, 'd', 1, playable)?.id).toBe('a');
    expect(neighborRoleplay(list, 'a', -1, playable)?.id).toBe('d');
  });
  it('never returns the current one', () => {
    expect(neighborRoleplay([{ id: 'a', voiced: true }, { id: 'c', voiced: false }], 'a', 1, playable)).toBeNull();
    expect(neighborRoleplay([], 'a', 1, playable)).toBeNull();
  });
  it('starts from the top when the current one is not saved yet', () => {
    expect(neighborRoleplay(list, 'new', 1, playable)?.id).toBe('a');
    expect(neighborRoleplay(list, 'new', -1, playable)?.id).toBe('d');
  });
});

describe('playlistPosition', () => {
  it('counts only roleplays that can play', () => {
    expect(playlistPosition(list, 'd', playable)).toEqual({ position: 3, count: 3 });
    expect(playlistPosition(list, 'c', playable)).toBeNull();
  });
});

describe('repeat mode', () => {
  it('cycles all → starred → this script → one line → all', () => {
    expect(nextRepeatMode('all')).toBe('favorites');
    expect(nextRepeatMode('favorites')).toBe('session');
    expect(nextRepeatMode('session')).toBe('sentence');
    expect(nextRepeatMode('sentence')).toBe('all');
  });
  it('starts with all, and ignores unknown stored values', () => {
    expect(normalizeRepeatMode(null)).toBe('all');
    expect(normalizeRepeatMode('loop')).toBe('all');
    for (const stored of ['all', 'session', 'sentence', 'favorites']) expect(normalizeRepeatMode(stored)).toBe(stored);
  });
});

describe('listening on follows the list on screen', () => {
  const saved = ['a', 'b', 'c', 'd', 'e'].map(id => ({ id }));
  const all = () => true;
  /** The scripts heard one after another from `start`, for `n` changes. `touched`: what if each counted as opened. */
  const heard = (mode: 'all' | 'favorites', start: string, n: number, stars: string[], recent: string[], step: 1 | -1 = 1, touched = false) => {
    const ids = [start];
    for (let i = 0; i < n; i++) {
      const next = neighborRoleplay(playlistFor(mode, orderSaved(saved, stars, recent), stars), ids[ids.length - 1], step, all);
      ids.push(next ? next.id : ids[ids.length - 1]);
      if (touched && next) recent = touchRecent(recent, next.id);
    }
    return ids.join('');
  };

  it('goes down the whole list and round again', () => {
    expect(orderSaved(saved, ['d', 'b'], ['e', 'd']).map(s => s.id).join('')).toBe('dbeac');
    expect(heard('all', 'd', 5, ['d', 'b'], ['e', 'd'])).toBe('dbeacd');
    expect(heard('all', 'd', 5, ['d', 'b'], ['e', 'd'], -1)).toBe('dcaebd');
  });
  it('would get stuck between two scripts if listening on counted as opening', () => {
    expect(new Set(heard('all', 'e', 12, [], ['e'], 1, true)).size).toBeLessThan(5);
    expect(new Set(heard('all', 'e', 12, [], ['e'])).size).toBe(5);
  });
  it('stays within the starred ones', () => {
    expect(heard('favorites', 'd', 4, ['d', 'b'], ['e', 'd'])).toBe('dbdbd');
    // From one without a star: the first starred one (the last one going back).
    expect(heard('favorites', 'a', 3, ['d', 'b'], ['e', 'd'])).toBe('adbd');
    expect(heard('favorites', 'a', 1, ['d', 'b'], ['e', 'd'], -1)).toBe('ab');
  });
  it('repeats the same script with one star, or with none', () => {
    expect(heard('favorites', 'b', 3, ['b'], [])).toBe('bbbb');
    expect(heard('favorites', 'a', 3, [], [])).toBe('aaaa');
  });
  it('counts places in the list that plays', () => {
    const ordered = orderSaved(saved, ['d', 'b'], ['e', 'd']);
    expect(playlistPosition(playlistFor('all', ordered, ['d', 'b']), 'a', all)).toEqual({ position: 4, count: 5 });
    expect(playlistPosition(playlistFor('session', ordered, ['d', 'b']), 'a', all)).toEqual({ position: 4, count: 5 });
    expect(playlistPosition(playlistFor('favorites', ordered, ['d', 'b']), 'b', all)).toEqual({ position: 2, count: 2 });
    expect(playlistPosition(playlistFor('favorites', ordered, ['d', 'b']), 'a', all)).toBeNull();
  });
  it('leads on to another script only in two of the four', () => {
    expect((['all', 'favorites', 'session', 'sentence'] as const).map(playsOn)).toEqual([true, true, false, false]);
  });
});

describe('stored settings', () => {
  it('line gap: 0.2s unless a known value is stored', () => {
    expect(normalizeLineGap(null)).toBe(0.2);
    expect(normalizeLineGap('')).toBe(0.2);
    expect(normalizeLineGap('0')).toBe(0);
    expect(normalizeLineGap('0.2')).toBe(0.2);
    expect(normalizeLineGap('0.5')).toBe(0.5);
    expect(normalizeLineGap('1')).toBe(1);
    expect(normalizeLineGap('3')).toBe(0.2);
  });
  it('speed: kept within 0.5-2.0', () => {
    expect(normalizeSpeed('1.3')).toBe(1.3);
    expect(normalizeSpeed('5')).toBe(1);
    expect(normalizeSpeed(null)).toBe(1);
  });
});

describe('voices of a saved roleplay', () => {
  const base = { id: 'x', sets: [{ script: [1, 2, 3] }], audioMap: { 0: 'n0', 1: 'n1', 2: 'n2' }, audioMapSouth: { 0: 's0' } };
  it('plays the accent it was voiced in, and the other accent where a line has none', () => {
    expect(sessionAudio({ ...base, language: 'Vietnamese', lastAccent: 'south' as const })).toEqual({ 0: 's0', 1: 'n1', 2: 'n2' });
    expect(sessionAudio({ ...base, language: 'Vietnamese' })).toEqual(base.audioMap);
    expect(sessionAudio({ ...base, language: 'English', lastAccent: 'south' as const })).toEqual(base.audioMap);
    // Voiced in the South only: still plays when opened as North.
    expect(sessionAudio({ ...base, language: 'Vietnamese', audioMap: {} })).toEqual({ 0: 's0' });
  });
  it('a roleplay without voices cannot play', () => {
    expect(hasVoice({ ...base, language: 'Vietnamese', audioMap: {}, audioMapSouth: {} })).toBe(false);
  });
  it('a merge made ahead has the same name as the one made on opening', () => {
    expect(sessionMergeKey({ ...base, language: 'Vietnamese' }, 0.5)).toBe(mergeKey('x', false, 3, 0.5));
  });
});

describe('buildTimeline', () => {
  it('puts the gap after each line, and ends a line where its voice ends', () => {
    expect(buildTimeline([1, 2, 1.5], 0.5)).toEqual([
      { start: 0, end: 1, index: 0 },
      { start: 1.5, end: 3.5, index: 1 },
      { start: 4, end: 5.5, index: 2 },
    ]);
  });
  it('without a gap the lines follow on directly', () => {
    expect(buildTimeline([1, 2])).toEqual([{ start: 0, end: 1, index: 0 }, { start: 1, end: 3, index: 1 }]);
  });
});

describe('stepLine: ⏮⏭ one line (app short press, lock screen, headset)', () => {
  const all = () => true;
  // Five lines, 0..4.
  const cases: [RepeatMode, LineMove, LineMove][] = [
    // mode, ⏭ on the last line, ⏮ on the first line
    ['all', { roleplay: 1 }, { roleplay: -1 }],
    ['favorites', { roleplay: 1 }, { roleplay: -1 }],
    ['session', { line: 0 }, { line: 4 }],
    ['sentence', { line: 0 }, { line: 4 }],
  ];
  for (const [mode, pastLast, beforeFirst] of cases) {
    it(`${mode}: ⏭ in the middle goes to the next line`, () => {
      expect(stepLine(2, 5, all, mode, 1)).toEqual({ line: 3 });
    });
    it(`${mode}: ⏮ in the middle goes to the line before`, () => {
      expect(stepLine(2, 5, all, mode, -1)).toEqual({ line: 1 });
    });
    it(`${mode}: ⏭ on the last line`, () => {
      expect(stepLine(4, 5, all, mode, 1)).toEqual(pastLast);
    });
    it(`${mode}: ⏮ on the first line`, () => {
      expect(stepLine(0, 5, all, mode, -1)).toEqual(beforeFirst);
    });
  }
  it('skips lines without a voice', () => {
    const voiced = (i: number) => i !== 3;
    expect(stepLine(2, 5, voiced, 'session', 1)).toEqual({ line: 4 });
    expect(stepLine(4, 5, voiced, 'session', -1)).toEqual({ line: 2 });
  });
  it('a last voiced line counts as the end', () => {
    const voiced = (i: number) => i <= 2;
    expect(stepLine(2, 5, voiced, 'all', 1)).toEqual({ roleplay: 1 });
    expect(stepLine(2, 5, voiced, 'session', 1)).toEqual({ line: 0 });
  });
  it('nothing to play without a voice', () => {
    expect(stepLine(0, 5, () => false, 'session', 1)).toBeNull();
    expect(stepLine(0, 0, all, 'session', 1)).toBeNull();
  });
  it('before any line was played, ⏭ starts at the first line', () => {
    expect(stepLine(-1, 5, all, 'all', 1)).toEqual({ line: 0 });
  });
});
