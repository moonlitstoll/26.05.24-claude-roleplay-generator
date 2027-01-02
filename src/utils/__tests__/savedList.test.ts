import { describe, it, expect } from 'vitest';
import { decodeIds, findByTitle, matchesTitle, orderSaved, toggleFavorite, touchRecent } from '../savedList';
import { sessionSubtitle, sessionTitle } from '../sessionTitle';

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

describe('scripts made on one topic', () => {
  const topic = '카페에서 주문하기';
  const say = (translation: string) => [{ translation }];
  const first = { id: '1', input: topic, sets: [{ situation: '우산을 두고 간 손님', script: say('저기요') }] };
  const second = { id: '2', input: topic, sets: [{ situation: '첫 출근한 점원', script: say('어서 오세요') }] };
  const old = { id: '3', input: topic, sets: [{ script: say('따뜻한 걸로\\n주세요') }] };

  it('are told apart by the line under the name: the scene, or the first line when there is none', () => {
    expect([first, second, old].map(sessionSubtitle)).toEqual(['우산을 두고 간 손님', '첫 출근한 점원', '따뜻한 걸로 주세요']);
  });
  it('has no line that only repeats the name, and none when there is nothing to show', () => {
    expect(sessionSubtitle({ input: 'Random Topic', sets: [{ situation: '옥상 빨래', script: say('네') }] })).toBe('');
    expect(sessionSubtitle({ input: '밥 먹었어?', sets: [{ script: say('밥 먹었어?') }] })).toBe('');
    expect(sessionSubtitle({ input: topic, sets: [] })).toBe('');
  });
  it('are found by that line too', () => {
    expect(findByTitle([first, second, old], '출근').map(s => s.id)).toEqual(['2']);
    expect(findByTitle([first, second, old], '카페').map(s => s.id)).toEqual(['1', '2', '3']);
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
