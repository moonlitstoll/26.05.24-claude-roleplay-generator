import { describe, expect, it } from 'vitest';
import {
  hasVoice, mergeKey, neighborRoleplay, nextRepeatMode, normalizeLineGap, normalizeRepeatMode, normalizeSpeed,
  playlistPosition, sessionAudio, sessionMergeKey,
} from '../playlist';
import { buildTimeline } from '../audioMerge';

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
  it('cycles all → this roleplay → one line → all', () => {
    expect(nextRepeatMode('all')).toBe('session');
    expect(nextRepeatMode('session')).toBe('sentence');
    expect(nextRepeatMode('sentence')).toBe('all');
  });
  it('starts with all, and ignores unknown stored values', () => {
    expect(normalizeRepeatMode(null)).toBe('all');
    expect(normalizeRepeatMode('loop')).toBe('all');
    expect(normalizeRepeatMode('sentence')).toBe('sentence');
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
