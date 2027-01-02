import { describe, it, expect } from 'vitest';
import { AREAS, CLOSE_SPEECH, ELDER_SPEECH, KINDS, LOCAL, PURPOSES } from '../materials';
import { Direction, Person, TIES, Tie, cleanSituation, drawDirection, expressionScenePrompt, isMixed, scenePrompt, topicScenePrompt, drawTurn, gendersInTopic, tiesInTopic, vietnameseCall } from '../scene';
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
const DRAWS = Array.from({ length: 12000 }, (_, i) => drawDirection(i % 2 ? 'English' : 'Vietnamese', random));
const TOPICS = DRAWS.flatMap(d => d.topic ?? []);
const count = (list: string[]) => list.reduce<Record<string, number>>((m, k) => { m[k] = (m[k] ?? 0) + 1; return m; }, {});

describe('the direction drawn for a script without a topic', () => {
  it('holds only broad words, no finished scene', () => {
    for (const words of [AREAS, PURPOSES, CLOSE_SPEECH, ELDER_SPEECH, ...Object.values(LOCAL), ...Object.values(KINDS).map(k => k.words)]) {
      for (const word of words) {
        expect(word.length).toBeLessThanOrEqual(12);
        expect(word).not.toMatch(/다$/);
      }
      expect(new Set(words).size).toBe(words.length);
    }
    for (const { words } of Object.values(KINDS)) expect(words.length).toBeGreaterThanOrEqual(20);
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
      expect(Math.max(...Object.values(times))).toBeLessThan(even * 1.6);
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
    expect(Object.keys(ties)).toHaveLength(Object.keys(TIES).length);
    expect(Math.max(...Object.values(ties))).toBeLessThan(DRAWS.length * 0.08);
    const ages = DRAWS.flatMap(d => [d.a.age, d.b.age]);
    expect(Math.min(...ages)).toBe(18);
    expect(Math.max(...ages)).toBeGreaterThan(75);
    const elderFirst = DRAWS.filter(d => d.a.age > d.b.age).length / DRAWS.filter(d => d.a.age !== d.b.age).length;
    expect(elderFirst).toBeGreaterThan(0.45);
    expect(elderFirst).toBeLessThan(0.55);
  });
});

describe('the extra hints', () => {
  const group = (kind: string) => (kind === '현지 생활' ? 'stuff' : KINDS[kind].group);
  const person = (d: Direction, who?: 'A' | 'B') => (who === 'A' ? [d.a, d.b] : [d.b, d.a]);

  it('are one or sometimes two, never of the same group, and none when the model is left free', () => {
    const sizes = count(DRAWS.filter(d => d.topic).map(d => `${d.hints.length}`));
    expect(Object.keys(sizes).sort()).toEqual(['1', '2']);
    expect(sizes['2'] / TOPICS.length).toBeGreaterThan(0.3);
    expect(sizes['2'] / TOPICS.length).toBeLessThan(0.37);
    for (const { topic, hints } of DRAWS) {
      if (!topic) expect(hints).toEqual([]);
      expect(new Set(hints.map(h => group(h.kind))).size).toBe(hints.length);
      for (const h of hints) expect(Boolean(h.who)).toBe(Boolean(KINDS[h.kind]?.personal));
    }
  });
  it('use every kind and every word', () => {
    const hints = DRAWS.flatMap(d => d.hints);
    expect(new Set(hints.map(h => h.kind)).size).toBe(Object.keys(KINDS).length + 1);
    const seen = new Set(hints.map(h => `${h.kind}|${h.word}`));
    for (const [kind, { words }] of Object.entries(KINDS)) for (const word of words) expect(seen).toContain(`${kind}|${word}`);
    for (const word of Object.values(LOCAL).flat()) expect(seen).toContain(`현지 생활|${word}`);
  });
  it('fit the two people and the language', () => {
    for (const [i, d] of DRAWS.entries()) {
      for (const { kind, word, who } of d.hints) {
        const [self, other] = person(d, who);
        const { known, work } = TIES[d.tie];
        if (kind === '직업') expect([work, self.age >= 24 && self.age <= 60]).toEqual([undefined, true]);
        if (kind === '지난 일') expect(known).toBeTruthy();
        if (CLOSE_SPEECH.includes(word)) expect(known).toBe('close');
        if (ELDER_SPEECH.includes(word)) expect([Boolean(known), self.age > other.age]).toEqual([true, true]);
        if (kind === '현지 생활') expect(LOCAL[i % 2 ? 'English' : 'Vietnamese']).toContain(word);
      }
    }
  });
});

describe('Vietnamese address', () => {
  const p = (age: number, gender: Person['gender'], part?: string): Person => ({ age, gender, part });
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
  it('follows rank, not years, between relatives and at school or work', () => {
    expect(call(p(22, 'male'), p(23, 'female'), 'schoolSenior')).toBe('em → chị');
    expect(call(p(22, 'male'), p(24, 'male'), 'cousin')).toBe('em → anh');
    expect(call(p(30, 'female'), p(24, 'male'), 'siblingInLaw')).toBe('chị → em');
    expect(call(p(36, 'male'), p(24, 'female'), 'interview')).toBe('anh → em');
    expect(call(p(22, 'male'), p(40, 'female'), 'uncle')).toBe('cháu → dì');
    expect(call(p(40, 'male'), p(22, 'female'), 'uncle')).toBe('chú → cháu');
    expect(call(p(28, 'female'), p(55, 'female'), 'parentInLaw')).toBe('con → mẹ');
    expect(call(p(55, 'male'), p(28, 'male'), 'parentInLaw')).toBe('bố → con');
  });
  it('calls doctors and class teachers by their work', () => {
    expect(call(p(22, 'male', '환자'), p(45, 'male', '의사'), 'doctor')).toBe('cháu → bác sĩ');
    expect(call(p(60, 'male', '환자'), p(35, 'female', '의사'), 'doctor')).toBe('tôi → bác sĩ');
    expect(call(p(35, 'female', '의사'), p(60, 'male', '환자'), 'doctor')).toBe('cháu → chú');
    expect(call(p(29, 'female', '환자'), p(30, 'female', '의사'), 'doctor')).toBe('tôi → bác sĩ');
    expect(call(p(30, 'female', '의사'), p(29, 'female', '환자'), 'doctor')).toBe('tôi → chị');
    expect(call(p(35, 'female', '학부모'), p(28, 'male', '담임 선생님'), 'homeroom')).toBe('tôi → thầy');
    expect(call(p(28, 'male', '담임 선생님'), p(35, 'female', '학부모'), 'homeroom')).toBe('tôi → chị');
  });
  it('names each relative rightly for who they are', () => {
    const names = (tie: Tie) => new Set(DRAWS.filter(d => d.tie === tie)
      .map(d => [d.a, d.b].sort((x, y) => x.age - y.age).map(x => `${x.gender === 'male' ? '남' : '여'} ${x.part}`).join(' / ')));
    expect(names('siblingInLaw')).toEqual(new Set(['남 처남 / 남 매형', '남 시동생 / 여 형수', '여 처제 / 남 형부', '여 시누이 / 여 새언니']));
    expect(names('parentInLaw')).toEqual(new Set(['남 사위 / 남 장인', '남 사위 / 여 장모', '여 며느리 / 남 시아버지', '여 며느리 / 여 시어머니']));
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
      const kind = TIES[tie].call;
      if (kind === 'friend' || kind === 'plain') expect(ab).toEqual(ba);
      else if (kind === 'homeroom') expect([ab.self, ba.self]).toEqual(['tôi', 'tôi']);
      else if (kind === 'doctor') expect([ab.other, ba.other]).toContain('bác sĩ');
      else if (ab.self === 'mình') expect([ab.other, ba.self, ba.other]).toEqual(['bạn', 'mình', 'bạn']);
      else if (ab.self === 'tôi') expect([ba.self, ab.other, ba.other]).toEqual(['tôi', b.gender === 'male' ? 'anh' : 'chị', a.gender === 'male' ? 'anh' : 'chị']);
      else expect([ab.other, ba.other]).toEqual([ba.self, ab.self]);
    }
  });
});

describe('the request for a new scene', () => {
  const direction: Direction = {
    topic: { area: '이웃과 동네', purpose: '부탁' }, tie: 'stranger', a: { age: 27, gender: 'female' }, b: { age: 48, gender: 'male' }, rough: false,
    hints: [{ kind: '장소', word: '옥상' }, { kind: '기분', word: '민망함', who: 'B' }],
  };
  const free = { ...direction, topic: undefined, hints: [] };
  it('gives the direction as a hint, and the address only for Vietnamese', () => {
    const vi = scenePrompt(direction, [], 'Vietnamese');
    expect(vi).toContain('생활 분야는 "이웃과 동네", 대화에서 하는 일은 "부탁", 장소: "옥상", B의 기분: "민망함". 실마리는');
    expect(vi).toContain('어긋나면 실마리를 버린다');
    expect(vi).toContain('A는 27세 여성, B는 48세 남성. 사이: 처음 본 사이.');
    expect(vi).toContain('A는 자기를 cháu, 상대를 chú라고 한다. B는 자기를 chú, 상대를 cháu라고 한다.');
    expect(vi).toContain('북부(하노이) 말로 통일');
    const south = scenePrompt(direction, [], 'Vietnamese', 'south');
    expect(south).toContain('A는 자기를 con, 상대를 chú라고 한다.');
    expect(south).toContain('남부(호찌민) 말로 통일');
    expect(south).toContain('Vâng이 아니라 Dạ');
    expect(vi).not.toContain('Vâng');
    expect(vi).not.toContain('최근에 나온 상황');
    expect(scenePrompt(direction, [], 'English')).not.toContain('호칭');
  });
  it('lists the recent scenes, with or without a direction', () => {
    for (const d of [direction, free]) {
      expect(scenePrompt(d, ['가 상황', '나 상황'], 'Vietnamese')).toContain('쓰지 않는다.\n      - 가 상황\n      - 나 상황\n');
    }
  });
  it('gives the people and the address even without a direction', () => {
    const text = scenePrompt(free, [], 'Vietnamese');
    expect(text).toContain('모두 자유롭게 정한다');
    expect(text).toContain('A는 자기를 cháu, 상대를 chú라고 한다.');
    expect(text).not.toContain('이번 실마리');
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

describe('a scene made up from expressions alone', () => {
  it('gives nobody and no hint: the model finds them from the words', () => {
    for (const language of ['Vietnamese', 'English']) {
      const text = expressionScenePrompt([], language);
      expect(text).not.toMatch(/실마리|\d+세|A는 자기를|사이: /);
      expect(text).toContain('[넣을 표현]에서 출발해');
    }
  });
  it('keeps the rules of every made-up scene', () => {
    const shared = (text: string) => text.split('\n').filter(l => /무대는|구체적인 까닭|분위기는|말씨:|번역에는|최근에|- 가 상황|`situation`/.test(l));
    const direction = drawDirection('Vietnamese', seeded(3));
    for (const region of ['north', 'south'] as const) {
      const lines = shared(expressionScenePrompt(['가 상황'], 'Vietnamese', region));
      expect(lines).toEqual(shared(scenePrompt(direction, ['가 상황'], 'Vietnamese', region)));
      expect(lines.length).toBe(8);
    }
  });
  it('guides the address in the speech of the region, and leaves the choice open', () => {
    expect(expressionScenePrompt([], 'Vietnamese', 'south')).toContain('ba·mẹ와 con');
    expect(expressionScenePrompt([], 'Vietnamese', 'south')).not.toMatch(/cháu|bố|tớ/);
    expect(expressionScenePrompt([], 'Vietnamese', 'north')).toContain('cháu');
    expect(expressionScenePrompt([], 'English')).not.toContain('호칭');
  });
  it('keeps friends\' words out of a shop, and the north out of the south', () => {
    const south = expressionScenePrompt([], 'Vietnamese', 'south'), north = expressionScenePrompt([], 'Vietnamese', 'north');
    for (const text of [south, north]) expect(text).toContain('손님과 점원은 친구가 아니다');
    expect(south).toContain('nhé 대신 nha');
    expect(north).not.toContain('nhé 대신');
    expect(expressionScenePrompt([], 'English')).not.toContain('점원');
  });
});

describe('a conversation on a typed topic', () => {
  const direction = drawDirection('Vietnamese', seeded(5));
  const TURN = drawTurn(seeded(7));
  it('always gives a turn of events that changes the story', () => {
    const draw = seeded(8);
    const kinds = new Set(Array.from({ length: 200 }, () => drawTurn(draw).kind));
    expect([...kinds].sort()).toEqual(['끝나는 모양', '뜻밖의 일', '숨은 속마음', '처한 형편']);
    expect(topicScenePrompt('주제', direction, TURN, [], 'Vietnamese')).toContain(`이번 전개: ${TURN.who ? `${TURN.who}의 ` : ''}${TURN.kind}: "${TURN.word}"`);
  });
  it('keeps the topic and brings the two people drawn this time', () => {
    const text = topicScenePrompt('식당에서 앞치마 요청', direction, TURN, [], 'Vietnamese');
    expect(text).toContain('주제는 "식당에서 앞치마 요청"이다');
    expect(text).toContain(`사이: ${TIES[direction.tie].label}`);
    expect(text).toContain(`A는 ${direction.a.age}세`);
    expect(text).toContain('A는 자기를');
    expect(text).toContain('`situation`');
    expect(text).not.toContain('전에 만든 장면');
  });
  it('lists the scenes made before on the same topic', () => {
    expect(topicScenePrompt('주제', direction, TURN, ['가 장면', '나 장면'], 'Vietnamese')).toContain('겹치지 않게 한다.\n      - 가 장면\n      - 나 장면');
  });
  it('has no Vietnamese forms of address in English', () => {
    expect(topicScenePrompt('topic', drawDirection('English', seeded(6)), TURN, [], 'English')).not.toContain('호칭');
  });
  it('gives other people from one request to the next', () => {
    const draw = seeded(9);
    const ties = new Set(Array.from({ length: 20 }, () => drawDirection('Vietnamese', draw).tie));
    expect(ties.size).toBeGreaterThan(10);
  });
});

describe('the scenes sent back with a request', () => {
  const saved = [
    { input: '식당', sets: [{ situation: '식당 1' }] },
    { input: '', sets: [{ situation: '빈 주제 1' }] },
    { input: 'Random', sets: [{ situation: '빈 주제 2' }] },
    { input: '병원', sets: [{ situation: '병원 1' }] },
    { input: ' 식당 ', sets: [{ situation: '식당 2' }] },
  ];
  it('are those of the same topic when one is typed', () => {
    expect(recentSituations(saved, '식당')).toEqual(['식당 1', '식당 2']);
  });
  it('are those made without a topic when none is typed', () => {
    expect(recentSituations(saved)).toEqual(['빈 주제 1', '빈 주제 2']);
    expect(recentSituations(saved, '  ')).toEqual(['빈 주제 1', '빈 주제 2']);
  });
});

describe('a topic that says who the two people are', () => {
  const drawn = (topic: string) => new Set(Array.from({ length: 300 }, (_, i) => drawDirection('Vietnamese', seeded(i), tiesInTopic(topic)).tie));
  it('close friends are always friends', () => {
    for (const tie of drawn('친한 친구 둘이 주말 계획 세우기')) expect(TIES[tie].call).toBe('friend');
  });
  it('each word gives its own tie, the longer word first', () => {
    const only = (topic: string) => [...drawn(topic)];
    expect(only('엄마와 아들이 저녁 메뉴 정하기')).toEqual(['parent']);
    expect(only('시어머니와 며느리의 명절 준비')).toEqual(['parentInLaw']);
    expect(only('남자친구와 기념일 계획')).toEqual(['couple']);
    expect(only('부부가 이사할 집 고르기')).toEqual(['spouse']);
    expect(only('직장 동료와 점심 고르기')).toEqual(['coworker']);
    expect(only('친구의 부모님께 인사드리기')).toEqual(['friendParent']);
  });
  it('a topic that only mentions someone, or nobody, still gives all kinds of people', () => {
    expect(tiesInTopic('친구 생일 선물 고르기')).toBeUndefined();
    expect(tiesInTopic('식당에서 앞치마 요청')).toBeUndefined();
    expect(tiesInTopic('엄마가 좋아하는 꽃 사기')).toBeUndefined();
    expect(tiesInTopic('친구에게 줄 선물 고르기')).toBeUndefined();
    expect(tiesInTopic('친구가 추천한 식당 예약하기')).toBeUndefined();
    expect(tiesInTopic('친구들이 여행 계획 짜기')).toBeDefined();
    expect(drawn('세탁소에 옷 맡기기').size).toBeGreaterThan(20);
  });
  it('a longer word that holds a shorter one, and two different ties, fix nothing wrong', () => {
    for (const topic of ['학부모와 담임 선생님 상담', '학부모끼리 대화', '큰아버지와 명절 대화', '남자친구 부모님께 인사드리기', '여자친구 아버지와 첫 만남',
      '엄마들이 카페에서 수다', '엄마들끼리 수다', '남자친구랑 헤어진 친구 위로하기', '시어머니와 싸운 이야기를 친구에게 하기']) {
      expect([topic, tiesInTopic(topic)]).toEqual([topic, undefined]);
    }
    expect(tiesInTopic('조부모님과 손주의 저녁')).toEqual(['grandparent']);
    expect(tiesInTopic('친구 부모님과 저녁 식사')).toEqual(['friendParent']);
    expect(tiesInTopic('친구 어머니와 통화')).toEqual(['friendParent']);
  });
  it('the man or woman the topic names is the one drawn', () => {
    const pairs = (topic: string) => new Set(Array.from({ length: 200 }, (_, i) => {
      const { a, b } = drawDirection('Vietnamese', seeded(i), tiesInTopic(topic), gendersInTopic(topic));
      return [a, b].sort((x, y) => x.age - y.age).map(p => p.gender[0]).join('');
    }));
    const sorted = (topic: string) => [...pairs(topic)].sort();
    expect(sorted('시험 할머니께 스마트폰 사용법 알려 드리기')).toEqual(['ff', 'mf']);
    expect(sorted('외할아버지와 손녀의 낚시')).toEqual(['fm']);
    expect(sorted('엄마와 아들이 저녁 메뉴 정하기')).toEqual(['mf']);
    expect(sorted('아빠와 딸기 사러 가기')).toEqual(['fm', 'mm']);
    expect(sorted('시어머니와 며느리의 명절 준비')).toEqual(['ff']);
    expect(sorted('장모님과 통화')).toEqual(['mf']);
    expect(sorted('시아버지와 통화')).toEqual(['fm']);
    expect(sorted('친구 어머니와 통화')).toEqual(['ff', 'mf']);
    expect(sorted('자매끼리 옷 고르기')).toEqual(['ff']);
    expect(sorted('남매가 청소 나누기')).toEqual(['fm', 'mf']);
    expect(sorted('조부모님과 손주의 저녁')).toHaveLength(4);
    expect(sorted('엄마와 아빠 생일 선물 고르기')).toHaveLength(4);
  });
  it('the request tells the model to keep the people of the topic', () => {
    const text = topicScenePrompt('친한 친구 둘이 주말 계획 세우기', drawDirection('Vietnamese', seeded(3)), drawTurn(seeded(4)), [], 'Vietnamese');
    expect(text).toContain('주제에 두 사람의 사이나 나이, 성별이 적혀 있으면 그것이 먼저다');
  });
});
