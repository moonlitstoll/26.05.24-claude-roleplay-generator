import { describe, it, expect } from 'vitest';
import { decodeIds, findByTitle, matchesTitle, orderSaved, toggleFavorite, touchRecent } from '../savedList';
import { sessionTitle } from '../sessionTitle';

const list = [
  { id: 'a', input: '편의점에서 주먹밥 사기' },
  { id: 'b', input: 'Đi uống Café buổi sáng' },
  { id: 'c', input: 'Random Topic' },
];
const made = { id: 'd', input: 'Random Topic', sets: [{ situation: '옥상 빨래를 두고 다투는 이웃' }] };
const ids = (favorites: string[], recent: string[] = []) => orderSaved(list, favorites, recent).map(s => s.id);
const find = (query: string) => findByTitle(list, query).map(s => s.id);

describe('saved list on screen', () => {
  it('keeps the order without stars, and puts starred ones first', () => {
    expect(ids([])).toEqual(['a', 'b', 'c']);
    expect(ids(['c', 'b'])).toEqual(['b', 'c', 'a']);
    expect(list.map(s => s.id)).toEqual(['a', 'b', 'c']);
  });
  it('puts the latest opened first within each group, and leaves the others as they were', () => {
    expect(ids([], ['c'])).toEqual(['c', 'a', 'b']);
    expect(ids(['a', 'b'], ['c', 'b'])).toEqual(['b', 'a', 'c']);
    expect(ids(['c'], ['b', 'gone'])).toEqual(['c', 'b', 'a']);
  });
  it('moves a script to the front when the user opens, makes or stars it', () => {
    expect(touchRecent(['a', 'b'], 'b')).toEqual(['b', 'a']);
    expect(touchRecent(['a'], 'new')).toEqual(['new', 'a']);
    expect(ids(toggleFavorite(['a'], 'c'), touchRecent(['a'], 'c'))).toEqual(['c', 'a', 'b']);
  });
  it('finds by name, without tone marks or capitals, also by the name shown for an empty topic', () => {
    expect(find('편의점')).toEqual(['a']);
    expect(find(' di uong cafe BUOI ')).toEqual(['b']);
    expect(find('임의')).toEqual(['c']);
    expect(find('없는 이름')).toEqual([]);
    expect(matchesTitle('', '')).toBe(true);
  });
});

describe('title of a script made without a topic', () => {
  it('shows the scene, and the old placeholder when there is none', () => {
    expect(sessionTitle('Random Topic', '옥상 빨래를 두고 다투는 이웃')).toBe('옥상 빨래를 두고 다투는 이웃');
    expect(sessionTitle('Random', ' ')).toBe('임의 주제');
    expect(sessionTitle('Random Topic')).toBe('임의 주제');
    expect(sessionTitle('편의점에서 주먹밥 사기', '다른 말')).toBe('편의점에서 주먹밥 사기');
  });
  it('is found by the title on screen', () => {
    const found = (query: string) => findByTitle([...list, made], query).map(s => s.id);
    expect(found('옥상')).toEqual(['d']);
    expect(found('임의')).toEqual(['c']);
  });
});

describe('stars', () => {
  it('turns on and off', () => {
    expect(toggleFavorite(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggleFavorite(['a', 'b'], 'a')).toEqual(['b']);
  });
  it('reads a missing or broken value as none', () => {
    expect([null, '', '{', '{"a":1}', '["a",3]'].map(decodeIds)).toEqual([[], [], [], [], ['a']]);
  });
});
