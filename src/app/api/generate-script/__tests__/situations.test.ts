import { describe, it, expect } from 'vitest';
import { Person, Picked, SITUATIONS, pickSituation, situationPrompt, vietnameseCall } from '../situations';
import { RECENT_SITUATIONS, recentSituations } from '../../../../utils/recentSituations';

// Same numbers every run (mulberry32).
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Makes `n` scripts one after another, the way the page does: each one remembers the ones before it. */
function draw(n: number, seed: number): Picked[] {
  const random = seeded(seed);
  const sessions: { sets: { situation?: string }[] }[] = [];
  return Array.from({ length: n }, () => {
    const picked = pickSituation(recentSituations(sessions), random);
    sessions.unshift({ sets: [{ situation: picked.scene }] });
    return picked;
  });
}
const count = (list: string[]) => list.reduce<Record<string, number>>((m, k) => ({ ...m, [k]: (m[k] ?? 0) + 1 }), {});
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

describe('scenes for an empty topic', () => {
  it('has no scene twice', () => {
    const all = Object.values(SITUATIONS).flat().map(s => s.scene);
    expect(new Set(all).size).toBe(all.length);
    expect(Object.keys(SITUATIONS)).toHaveLength(18);
    expect(all).toHaveLength(90);
  });

  it('spreads 100 picks evenly over the groups', () => {
    for (const seed of SEEDS) {
      const perGroup = Object.values(count(draw(100, seed).map(p => p.group)));
      // 100 / 18 groups = 5.6 each
      expect(perGroup).toHaveLength(18);
      expect(Math.min(...perGroup)).toBeGreaterThanOrEqual(4);
      expect(Math.max(...perGroup)).toBeLessThanOrEqual(8);
    }
  });

  it('never repeats one of the last 50 scenes, nor a group of the last 12', () => {
    for (const seed of SEEDS) {
      const picks = draw(100, seed);
      picks.forEach((p, i) => {
        expect(picks.slice(Math.max(0, i - RECENT_SITUATIONS), i).map(x => x.scene)).not.toContain(p.scene);
        expect(picks.slice(Math.max(0, i - 12), i).map(x => x.group)).not.toContain(p.group);
      });
    }
  });

  it('changes ages and ties too', () => {
    const picks = draw(100, 7);
    expect(Object.keys(count(picks.map(p => p.tie))).length).toBeGreaterThanOrEqual(8);
    const ages = picks.flatMap(p => [p.a.age, p.b.age]);
    expect(Math.min(...ages)).toBeLessThan(22);
    expect(Math.max(...ages)).toBeGreaterThan(55);
    expect(picks.some(p => p.a.age > p.b.age) && picks.some(p => p.a.age < p.b.age)).toBe(true);
  });

  it('still picks when every scene is recent or the names are unknown', () => {
    const all = Object.values(SITUATIONS).flat().map(s => s.scene);
    expect(all).toContain(pickSituation(all, seeded(1)).scene);
    expect(all).toContain(pickSituation(['예전에 지운 장면'], seeded(1)).scene);
  });
});

describe('recent scenes', () => {
  it('reads them from saved scripts and skips those made with a topic', () => {
    expect(recentSituations([{ sets: [{ situation: '가' }] }, { sets: [{}] }, { sets: [{ situation: '나' }] }])).toEqual(['가', '나']);
    expect(recentSituations(Array.from({ length: 70 }, (_, i) => ({ sets: [{ situation: `${i}` }] })))).toHaveLength(RECENT_SITUATIONS);
  });
});

describe('Vietnamese address', () => {
  const p = (age: number, gender: Person['gender'], role = '손님'): Person => ({ role, age, gender });
  const call = (a: Person, b: Person, tie: Picked['tie'] = 'stranger') => {
    const x = vietnameseCall(a, b, tie);
    return `${x.self} → ${x.other}`;
  };

  it('follows the age gap between strangers', () => {
    expect(call(p(24, 'female'), p(25, 'male'))).toBe('mình → bạn');
    expect(call(p(45, 'male'), p(46, 'female'))).toBe('tôi → chị');
    expect(call(p(25, 'male'), p(33, 'female'))).toBe('em → chị');
    expect(call(p(33, 'female'), p(25, 'male'))).toBe('chị → em');
    expect(call(p(25, 'male'), p(45, 'male'))).toBe('cháu 또는 con → chú');
    expect(call(p(45, 'male'), p(25, 'male'))).toBe('chú → cháu 또는 con');
    expect(call(p(22, 'male'), p(58, 'female'))).toBe('cháu 또는 con → bác');
  });
  it('follows the tie for family, lovers, teachers and friends', () => {
    expect(call(p(20, 'female'), p(48, 'male'), 'parent')).toBe('con → bố 또는 ba');
    expect(call(p(70, 'female'), p(20, 'male'), 'grandparent')).toBe('bà → cháu 또는 con');
    expect(call(p(25, 'female'), p(27, 'male'), 'sibling')).toBe('em → anh');
    expect(call(p(25, 'female'), p(25, 'male'), 'couple')).toBe('em → anh');
    expect(call(p(40, 'female'), p(20, 'male'), 'teacher')).toBe('cô → em');
    expect(call(p(25, 'female'), p(25, 'male'), 'friend')).toContain('mày');
  });
  it('speaks to a doctor and to the police with respect at any age', () => {
    expect(call(p(50, 'male'), p(35, 'female', '의사'))).toBe('chú → bác sĩ');
    expect(call(p(50, 'male'), p(30, 'male', '교통경찰'))).toBe('tôi → anh');
    expect(call(p(30, 'male', '교통경찰'), p(50, 'male'))).toBe('tôi → anh');
  });

  it('gives both people matching forms for every pick', () => {
    const pairs: Record<string, string> = {
      'mình': 'bạn', 'tôi': 'anh|chị|bác sĩ', 'em': 'anh|chị|thầy|cô|bác sĩ', 'anh': 'em|bác sĩ', 'chị': 'em|bác sĩ', 'thầy': 'em',
      'cô': 'em|cháu 또는 con|bác sĩ', 'chú': 'cháu 또는 con|bác sĩ', 'bác': 'cháu 또는 con|bác sĩ', 'ông': 'cháu 또는 con', 'bà': 'cháu 또는 con',
      'con': 'bố 또는 ba|mẹ', 'bố 또는 ba': 'con', 'mẹ': 'con', 'cháu 또는 con': 'cô|chú|bác|ông|bà|bác sĩ',
      'tao 또는 tớ 또는 mình': 'mày 또는 cậu 또는 bạn',
    };
    for (const { a, b, tie } of SEEDS.flatMap(seed => draw(100, seed))) {
      const ab = vietnameseCall(a, b, tie);
      const ba = vietnameseCall(b, a, tie);
      expect(pairs[ab.self]?.split('|')).toContain(ab.other);
      // What one is called is what they call themselves (except "tôi", "bạn", "bác sĩ" and the friend set).
      if (!/tôi|bạn|bác sĩ/.test(`${ab.self}${ab.other}${ba.self}`)) expect(ab.other).toBe(ba.self);
    }
  });
});

describe('the request sent for a scene', () => {
  const picked: Picked = {
    group: '시장·가게', scene: '시장에서 옷값을 깎는다', tie: 'stranger',
    a: { role: '손님', age: 27, gender: 'female' }, b: { role: '옷 가게 주인', age: 48, gender: 'male' },
  };
  it('names the people, and the address only for Vietnamese', () => {
    const vi = situationPrompt(picked, 'Vietnamese');
    expect(vi).toContain('A는 손님, 27세 여성. B는 옷 가게 주인, 48세 남성. 사이: 처음 본 사이.');
    expect(vi).toContain('A는 자기를 cháu 또는 con, 상대를 chú라고 한다. B는 자기를 chú, 상대를 cháu 또는 con라고 한다.');
    expect(situationPrompt(picked, 'English')).not.toContain('호칭');
  });
});
