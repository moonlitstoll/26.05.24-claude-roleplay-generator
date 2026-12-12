import { describe, it, expect } from 'vitest';
import { decodeFavorites, listForScreen, matchesTitle, toggleFavorite } from '../savedList';

const list = [
  { id: 'a', input: '편의점에서 주먹밥 사기' },
  { id: 'b', input: 'Đi uống Café buổi sáng' },
  { id: 'c', input: 'Random Topic' },
];
const ids = (favorites: string[], query = '') => listForScreen(list, favorites, query).map(s => s.id);

describe('saved list on screen', () => {
  it('keeps the order without stars, and puts starred ones first', () => {
    expect(ids([])).toEqual(['a', 'b', 'c']);
    expect(ids(['c', 'b'])).toEqual(['b', 'c', 'a']);
    expect(list.map(s => s.id)).toEqual(['a', 'b', 'c']);
  });
  it('finds by name, without tone marks or capitals, also by the name shown for an empty topic', () => {
    expect(ids([], '편의점')).toEqual(['a']);
    expect(ids([], ' di uong cafe BUOI ')).toEqual(['b']);
    expect(ids([], '임의')).toEqual(['c']);
    expect(ids(['a'], '없는 이름')).toEqual([]);
    expect(matchesTitle(undefined, '')).toBe(true);
  });
});

describe('stars', () => {
  it('turns on and off', () => {
    expect(toggleFavorite(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggleFavorite(['a', 'b'], 'a')).toEqual(['b']);
  });
  it('reads a missing or broken value as no stars', () => {
    expect([null, '', '{', '{"a":1}', '["a",3]'].map(decodeFavorites)).toEqual([[], [], [], [], ['a']]);
  });
});
