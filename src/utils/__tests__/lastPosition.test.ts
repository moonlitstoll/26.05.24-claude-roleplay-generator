import { describe, it, expect } from 'vitest';
import {
  LINE_POS_LIMIT, decodeLastPosition, decodeLinePositions, encodeLastPosition, rememberLine, resumeIndex, startLine,
} from '../lastPosition';

describe('where the user was listening', () => {
  it('round-trips a roleplay and a line', () => {
    expect(decodeLastPosition(encodeLastPosition('s-1', 3))).toEqual({ id: 's-1', index: 3 });
  });
  it('nothing to remember without a roleplay or before the first line', () => {
    expect(encodeLastPosition(undefined, 2)).toBeNull();
    expect(encodeLastPosition('s-1', -1)).toBeNull();
  });
  it('broken saved values are ignored', () => {
    for (const bad of [null, '', 'x', '{}', '{"id":"s","index":-2}', '{"id":"","index":1}', '{"id":"s","index":1.5}']) {
      expect(decodeLastPosition(bad), String(bad)).toBeNull();
    }
  });
  it('opens at the first line if the roleplay is now shorter', () => {
    expect(resumeIndex({ id: 's', index: 2 }, 4)).toBe(2);
    expect(resumeIndex({ id: 's', index: 4 }, 4)).toBe(0);
  });
});

describe('the line a roleplay opens at when the user moves to it', () => {
  const all = () => true;
  it('the line last highlighted in it', () => {
    expect(startLine(3, 8, all)).toBe(3);
    expect(startLine(0, 8, all)).toBe(0);
  });
  it('the first line when it was heard to the end', () => {
    expect(startLine(7, 8, all)).toBe(0);
  });
  it('the first line when it was never opened', () => {
    expect(startLine(undefined, 8, all)).toBe(0);
  });
  it('the first line when the saved line is no longer in it', () => {
    expect(startLine(9, 8, all)).toBe(0);
    expect(startLine(-1, 8, all)).toBe(0);
  });
  it('lines without a voice: heard to the end means the last line with a voice', () => {
    const voiced = (i: number) => i >= 1 && i <= 5; // 0, 6 and 7 have no voice
    expect(startLine(undefined, 8, voiced)).toBe(1);
    expect(startLine(5, 8, voiced)).toBe(1);
    expect(startLine(6, 8, voiced)).toBe(1);
    expect(startLine(4, 8, voiced)).toBe(4);
    expect(startLine(0, 8, voiced)).toBe(1);
  });
  it('a saved line without a voice gives the next one with a voice', () => {
    const voiced = (i: number) => i !== 2;
    expect(startLine(2, 6, voiced)).toBe(3);
  });
  it('a roleplay with no voice at all opens at its first line', () => {
    expect(startLine(3, 6, () => false)).toBe(0);
    expect(startLine(undefined, 0, all)).toBe(0);
  });
});

describe('the last line of each roleplay', () => {
  it('round-trips through storage', () => {
    const map = rememberLine(rememberLine({}, 'a', 3), 'b', 0);
    expect(decodeLinePositions(JSON.stringify(map))).toEqual({ a: 3, b: 0 });
  });
  it('broken saved values are ignored', () => {
    for (const bad of [null, '', 'x', '[]', '3', 'null']) expect(decodeLinePositions(bad), String(bad)).toEqual({});
    expect(decodeLinePositions('{"a":2,"b":-1,"c":1.5,"d":"x","":4}')).toEqual({ a: 2 });
  });
  it('nothing to remember without a roleplay or a line', () => {
    const map = { a: 1 };
    expect(rememberLine(map, undefined, 2)).toBe(map);
    expect(rememberLine(map, 'a', -1)).toBe(map);
  });
  it('the same line again changes nothing', () => {
    const map = { a: 1 };
    expect(rememberLine(map, 'a', 1)).toBe(map);
  });
  it('keeps the most recent roleplays', () => {
    let map = {};
    for (let i = 0; i < LINE_POS_LIMIT + 5; i++) map = rememberLine(map, `s${i}`, 1);
    expect(Object.keys(map)).toHaveLength(LINE_POS_LIMIT);
    expect(map).not.toHaveProperty('s0');
    expect(map).toHaveProperty(`s${LINE_POS_LIMIT + 4}`);
    // Listening to an old one again keeps it.
    map = rememberLine(map, 's5', 2);
    map = rememberLine(map, 'new', 0);
    expect(map).toHaveProperty('s5', 2);
    expect(map).not.toHaveProperty('s6');
  });
  it('moving away and back: the line it was left at, or the top once heard to the end', () => {
    const all = () => true;
    let map = {};
    // a: up to line 3, then ⏭ (long press) to b; b: heard to the end (line 5 of 6), on to c.
    map = rememberLine(map, 'a', 3);
    map = rememberLine(map, 'b', 5);
    map = rememberLine(map, 'c', 0);
    expect(startLine(decodeLinePositions(JSON.stringify(map)).a, 6, all)).toBe(3);
    expect(startLine(decodeLinePositions(JSON.stringify(map)).b, 6, all)).toBe(0);
    expect(startLine(decodeLinePositions(JSON.stringify(map)).d, 6, all)).toBe(0);
  });
});
