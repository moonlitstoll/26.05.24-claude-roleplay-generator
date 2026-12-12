import { describe, it, expect } from 'vitest';
import { AREAS, Direction, PURPOSES, Person, cleanSituation, drawDirection, isMixed, scenePrompt, vietnameseCall } from '../scene';
import { SCENE_DIALOGUE_SCHEMA, getBaseInstruction } from '../prompts';
import { RECENT_SITUATIONS, recentSituations } from '../../../../utils/recentSituations';

// Same numbers every run (mulberry32).
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const random = seeded(1);
const DRAWS = Array.from({ length: 4000 }, () => drawDirection(random));
const TOPICS = DRAWS.flatMap(d => d.topic ?? []);
const count = (list: string[]) => list.reduce<Record<string, number>>((m, k) => { m[k] = (m[k] ?? 0) + 1; return m; }, {});

describe('the direction drawn for a script without a topic', () => {
  it('holds only broad words, no finished scene', () => {
    for (const word of [...AREAS, ...PURPOSES]) {
      expect(word.length).toBeLessThanOrEqual(10);
      expect(word).not.toMatch(/다$/);
    }
    expect(new Set(AREAS).size).toBe(AREAS.length);
    expect(new Set(PURPOSES).size).toBe(PURPOSES.length);
  });

  it('leaves the model free about one time in five', () => {
    const free = 1 - TOPICS.length / DRAWS.length;
    expect(free).toBeGreaterThan(0.17);
    expect(free).toBeLessThan(0.23);
  });

  it('draws every area and purpose about equally often', () => {
    for (const [words, key] of [[AREAS, 'area'], [PURPOSES, 'purpose']] as const) {
      const times = count(TOPICS.map(t => t[key]));
      const even = TOPICS.length / words.length;
      expect(Object.keys(times)).toHaveLength(words.length);
      expect(Math.min(...Object.values(times))).toBeGreaterThan(even * 0.5);
      expect(Math.max(...Object.values(times))).toBeLessThan(even * 1.5);
    }
  });

  it('hardly ever gives the same direction twice', () => {
    // On average over many runs of 100, at most one direction in a hundred comes back.
    const names = DRAWS.filter(d => d.topic).map(d => `${d.topic?.area}|${d.topic?.purpose}|${d.tie}`);
    const runs = Array.from({ length: Math.floor(names.length / 100) }, (_, i) => new Set(names.slice(i * 100, (i + 1) * 100)).size);
    expect(runs.length).toBeGreaterThanOrEqual(30);
    expect(runs.reduce((sum, n) => sum + n, 0) / runs.length).toBeGreaterThanOrEqual(99);
  });

  it('changes ages, ties and who speaks first', () => {
    const ties = count(DRAWS.map(d => d.tie));
    expect(Object.keys(ties)).toHaveLength(11);
    expect(Math.max(...Object.values(ties))).toBeLessThan(DRAWS.length * 0.3);
    const ages = DRAWS.flatMap(d => [d.a.age, d.b.age]);
    expect(Math.min(...ages)).toBe(18);
    expect(Math.max(...ages)).toBeGreaterThan(75);
    const elderFirst = DRAWS.filter(d => d.a.age > d.b.age).length / DRAWS.filter(d => d.a.age !== d.b.age).length;
    expect(elderFirst).toBeGreaterThan(0.45);
    expect(elderFirst).toBeLessThan(0.55);
  });
});

describe('Vietnamese address', () => {
  const p = (age: number, gender: Person['gender']): Person => ({ age, gender });
  const call = (a: Person, b: Person, tie: Direction['tie'] = 'stranger') => {
    const x = vietnameseCall(a, b, tie);
    return `${x.self} → ${x.other}`;
  };

  it('follows the age gap between strangers', () => {
    expect(call(p(24, 'female'), p(25, 'male'))).toBe('mình → bạn');
    expect(call(p(45, 'male'), p(46, 'female'))).toBe('tôi → chị');
    expect(call(p(25, 'male'), p(33, 'female'))).toBe('em → chị');
    expect(call(p(33, 'female'), p(25, 'male'))).toBe('chị → em');
    expect(call(p(25, 'male'), p(45, 'male'))).toBe('cháu → chú');
    expect(call(p(45, 'male'), p(25, 'male'))).toBe('chú → cháu');
    expect(call(p(22, 'male'), p(58, 'female'))).toBe('cháu → bác');
  });
  it('follows the tie for family, lovers, teachers and friends', () => {
    expect(call(p(20, 'female'), p(48, 'male'), 'parent')).toBe('con → bố');
    expect(call(p(70, 'female'), p(20, 'male'), 'grandparent')).toBe('bà → cháu');
    expect(call(p(25, 'female'), p(27, 'male'), 'sibling')).toBe('em → anh');
    expect(call(p(25, 'female'), p(25, 'male'), 'couple')).toBe('em → anh');
    expect(call(p(40, 'female'), p(20, 'male'), 'teacher')).toBe('cô → em');
    expect(call(p(25, 'female'), p(25, 'male'), 'friend')).toBe('tớ → cậu');
  });
  it('uses southern forms for the southern accent, and tao/mày between rough friends', () => {
    expect(vietnameseCall(p(25, 'male'), p(45, 'male'), 'stranger', 'south')).toEqual({ self: 'con', other: 'chú' });
    expect(vietnameseCall(p(20, 'female'), p(48, 'male'), 'parent', 'south')).toEqual({ self: 'con', other: 'ba' });
    expect(vietnameseCall(p(25, 'male'), p(25, 'male'), 'friend', 'south')).toEqual({ self: 'mình', other: 'bạn' });
    expect(vietnameseCall(p(25, 'male'), p(25, 'male'), 'friend', 'south', true)).toEqual({ self: 'tao', other: 'mày' });
  });
  it('gives both people matching forms in every draw', () => {
    for (const [i, { a, b, tie, rough }] of DRAWS.entries()) {
      const region = i % 2 ? 'north' : 'south';
      const ab = vietnameseCall(a, b, tie, region, rough);
      const ba = vietnameseCall(b, a, tie, region, rough);
      expect(`${ab.self}${ab.other}`).not.toContain('또는');
      // What one is called is what they call themselves; people of the same age use a set of their own.
      if (tie === 'friend') expect([ab, ba]).toEqual([ba, ab]);
      else if (ab.self === 'mình') expect([ab.other, ba.self, ba.other]).toEqual(['bạn', 'mình', 'bạn']);
      else if (ab.self === 'tôi') expect([ba.self, ab.other, ba.other]).toEqual(['tôi', b.gender === 'male' ? 'anh' : 'chị', a.gender === 'male' ? 'anh' : 'chị']);
      else expect([ab.other, ba.other]).toEqual([ba.self, ab.self]);
    }
  });
});

describe('the request for a new scene', () => {
  const direction: Direction = {
    topic: { area: '이웃과 동네', purpose: '부탁' }, tie: 'stranger', a: { age: 27, gender: 'female' }, b: { age: 48, gender: 'male' }, rough: false,
  };
  it('gives the direction as a hint, and the address only for Vietnamese', () => {
    const vi = scenePrompt(direction, [], 'Vietnamese');
    expect(vi).toContain('생활 분야는 "이웃과 동네", 대화에서 하는 일은 "부탁". 방향은 실마리일 뿐이다.');
    expect(vi).toContain('A는 27세 여성, B는 48세 남성. 사이: 처음 본 사이.');
    expect(vi).toContain('A는 자기를 cháu, 상대를 chú라고 한다. B는 자기를 chú, 상대를 cháu라고 한다.');
    expect(vi).toContain('북부(하노이) 말로 통일');
    const south = scenePrompt(direction, [], 'Vietnamese', 'south');
    expect(south).toContain('A는 자기를 con, 상대를 chú라고 한다.');
    expect(south).toContain('남부(호찌민) 말로 통일');
    expect(vi).not.toContain('최근에 나온 상황');
    expect(scenePrompt(direction, [], 'English')).not.toContain('호칭');
  });
  it('lists the recent scenes, with or without a direction', () => {
    for (const d of [direction, { ...direction, topic: undefined }]) {
      expect(scenePrompt(d, ['가 상황', '나 상황'], 'Vietnamese')).toContain('쓰지 않는다.\n      - 가 상황\n      - 나 상황\n');
    }
  });
  it('gives the people and the address even without a direction', () => {
    const free = scenePrompt({ ...direction, topic: undefined }, [], 'Vietnamese');
    expect(free).toContain('모두 자유롭게 정한다');
    expect(free).toContain('A는 자기를 cháu, 상대를 chú라고 한다.');
    expect(free).not.toContain('이번 방향');
  });
  it('sets the scene in a country of that language', () => {
    expect(scenePrompt(direction, [], 'Vietnamese')).toContain('무대는 한국이 아니라 베트남이고');
    expect(scenePrompt(direction, [], 'English')).toContain('무대는 한국이 아니라 영어를 쓰는 나라');
  });
  it('asks for the scene before the lines', () => {
    expect(SCENE_DIALOGUE_SCHEMA.propertyOrdering).toEqual(['situation', 'speakers', 'script']);
    expect(Object.keys(SCENE_DIALOGUE_SCHEMA.properties).sort()).toEqual([...SCENE_DIALOGUE_SCHEMA.required].sort());
  });
  it('leaves out the sample personas only when the model makes up the scene', () => {
    expect(getBaseInstruction('roleplay', 3, 'Vietnamese', 'x')).toContain('human relationships (e.g., a weary retail worker');
    expect(getBaseInstruction('roleplay', 3, 'Vietnamese', 'x', false)).toContain('human relationships. The permutations');
  });
});

describe('two languages in one line', () => {
  it('is found in the line and in the translation', () => {
    expect(isMixed({ text: 'lớp 바이올린 buổi tối', translation: '저녁 바이올린 수업' })).toBe(true);
    expect(isMixed({ text: 'cháu phải chịu thêm', translation: '추가 요금은 cháu가 내야 해요' })).toBe(true);
    expect(isMixed({ text: 'lớp violin buổi tối', translation: '저녁 바이올린 수업, VIN 번호' })).toBe(false);
    expect(isMixed(undefined)).toBe(false);
  });
});

describe('the scene line that comes back', () => {
  it('becomes a one-line title, or nothing', () => {
    expect(cleanSituation(' "옥상 빨래를 두고\n 다투는 이웃." ')).toBe('옥상 빨래를 두고 다투는 이웃');
    expect(cleanSituation('가'.repeat(300))).toHaveLength(80);
    for (const empty of [undefined, null, 3, '', ' ', '"."']) expect(cleanSituation(empty)).toBeUndefined();
  });
  it('is read back from saved scripts, newest first, without those made with a topic', () => {
    expect(recentSituations([{ sets: [{ situation: '가' }] }, { sets: [{}] }, { sets: [{ situation: '나' }] }])).toEqual(['가', '나']);
    expect(recentSituations(Array.from({ length: 70 }, (_, i) => ({ sets: [{ situation: `${i}` }] })))).toHaveLength(RECENT_SITUATIONS);
  });
});
