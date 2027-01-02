// Scripts made without a topic: the model makes up the scene. Left alone it tends to come back to the same few
// (ordering food, asking the way), so the code adds a few loose hints drawn at random (materials.ts) and the list of recent scenes.
import { AREAS, CLOSE_SPEECH, ELDER_SPEECH, KINDS, LOCAL, PURPOSES, type Kind } from './materials';

type Gender = 'male' | 'female';
export interface Person { age: number; gender: Gender; part?: string }

/** Which set of Vietnamese forms of address the two use (see vietnameseCall). */
type Call =
  | 'age' | 'friend' | 'plain' | 'lovers' | 'elder' | 'teacher' | 'homeroom' | 'doctor'
  | 'parent' | 'grandparent' | 'uncle';

interface TieInfo {
  label: string;
  call: Call;
  /** Age of the first person. The second one is `gap` years older, or drawn alone from `ageB` (or `age`). */
  age: [number, number];
  gap?: [number, number];
  ageB?: [number, number];
  /** Who they are to each other, first and second person. */
  parts?: [string, string] | ((a: Gender, b: Gender) => [string, string]);
  /** Drawn this many times as often (1 if unset). */
  weight?: number;
  /** How well they know each other: family, lovers and friends are close. Unset: not at all, or only through the job. */
  known?: 'close' | 'some';
  /** The tie already says what they do, so no job is drawn. */
  work?: true;
}

// Only ties whose forms of address are settled. Police officers and monks were left out for that reason.
const TIE_INFO = {
  stranger: { label: '처음 본 사이', call: 'age', age: [20, 60], weight: 2 },
  regular: { label: '얼굴을 아는 사이', call: 'age', age: [20, 60], known: 'some' },
  neighbor: { label: '이웃', call: 'age', age: [22, 60], known: 'some' },
  club: { label: '같은 동호회 회원', call: 'age', age: [20, 55], known: 'some' },
  parents: { label: '아이가 같은 반인 학부모', call: 'age', age: [30, 43], known: 'some' },
  // 친구와 또래
  friend: { label: '동갑 친구', call: 'friend', age: [18, 45], gap: [0, 0], weight: 2, known: 'close' },
  classmate: { label: '같은 반 학생', call: 'friend', age: [18, 23], gap: [0, 0], known: 'close' },
  roommate: { label: '동갑 룸메이트', call: 'friend', age: [19, 28], gap: [0, 0], known: 'close' },
  reunion: { label: '오랜만에 만난 동창', call: 'friend', age: [24, 50], gap: [0, 0], known: 'close' },
  online: { label: '온라인에서 알게 된 또래', call: 'plain', age: [18, 32], gap: [0, 2] },
  // 연인과 부부
  date: { label: '서로 호감을 알아 가는 사이', call: 'lovers', age: [22, 35], gap: [0, 5] },
  couple: { label: '연인', call: 'lovers', age: [20, 35], gap: [0, 5], known: 'close' },
  spouse: { label: '부부', call: 'lovers', age: [28, 58], gap: [0, 6], known: 'close' },
  ex: { label: '헤어진 옛 연인', call: 'lovers', age: [23, 38], gap: [0, 5], known: 'some' },
  // 가족과 친척
  sibling: { label: '형제자매', call: 'elder', age: [18, 35], gap: [2, 8], parts: ['동생', '윗형제'], known: 'close' },
  cousin: { label: '사촌', call: 'elder', age: [18, 35], gap: [2, 10], parts: ['손아래 사촌', '손위 사촌'], known: 'close' },
  siblingInLaw: {
    label: '형제자매의 배우자', call: 'elder', age: [20, 36], gap: [3, 10], known: 'some',
    parts: (a, b) => (a === 'male'
      ? (b === 'male' ? ['처남', '매형'] : ['시동생', '형수'])
      : (b === 'male' ? ['처제', '형부'] : ['시누이', '새언니'])),
  },
  parent: { label: '부모와 자녀', call: 'parent', age: [18, 35], gap: [23, 33], parts: ['자녀', '부모'], known: 'close' },
  parentInLaw: {
    label: '배우자의 부모', call: 'parent', age: [25, 40], gap: [23, 32], known: 'some',
    parts: (a, b) => (a === 'male' ? ['사위', b === 'male' ? '장인' : '장모'] : ['며느리', b === 'male' ? '시아버지' : '시어머니']),
  },
  grandparent: { label: '조부모와 손주', call: 'grandparent', age: [18, 28], gap: [45, 55], parts: ['손주', '조부모'], known: 'close' },
  uncle: {
    label: '조카와 삼촌·이모', call: 'uncle', age: [18, 28], gap: [15, 22], known: 'close',
    parts: (_, b) => ['조카', b === 'male' ? '삼촌, 아버지의 남동생' : '이모, 어머니의 여동생'],
  },
  friendParent: { label: '친구의 부모', call: 'age', age: [18, 26], gap: [24, 33], parts: ['자녀의 친구', '친구의 부모'], known: 'some' },
  // 일과 학교
  senior: { label: '윗사람과 아랫사람', call: 'elder', age: [22, 38], gap: [5, 14], parts: ['아랫사람', '윗사람'], weight: 2, known: 'some', work: true },
  coworker: { label: '직장 동료', call: 'age', age: [24, 38], weight: 2, known: 'some' },
  business: { label: '거래처 담당자끼리', call: 'age', age: [30, 44], known: 'some', work: true },
  interview: { label: '지원자와 면접관', call: 'elder', age: [22, 32], gap: [5, 14], parts: ['지원자', '면접관'], work: true },
  schoolSenior: { label: '학교 선후배', call: 'elder', age: [18, 23], gap: [1, 4], parts: ['후배', '선배'], known: 'some' },
  teacher: { label: '선생님과 제자', call: 'teacher', age: [18, 24], gap: [10, 30], parts: ['제자', '선생님'], known: 'some', work: true },
  homeroom: { label: '학부모와 아이의 담임', call: 'homeroom', age: [28, 45], ageB: [26, 50], parts: ['학부모', '담임 선생님'], work: true },
  coach: { label: '회원과 강사', call: 'age', age: [20, 50], ageB: [24, 40], parts: ['회원', '강사'], work: true },
  // 가게와 서비스
  shop: { label: '손님과 점원', call: 'age', age: [20, 60], parts: ['손님', '점원'], weight: 2, work: true },
  landlord: { label: '세입자와 집주인', call: 'age', age: [20, 40], ageB: [35, 60], parts: ['세입자', '집주인'], work: true },
  doctor: { label: '환자와 의사', call: 'doctor', age: [20, 60], ageB: [30, 58], parts: ['환자', '의사'], work: true },
  driver: { label: '승객과 기사', call: 'age', age: [20, 60], ageB: [25, 58], parts: ['승객', '기사'], work: true },
  courier: { label: '받는 사람과 배달 기사', call: 'age', age: [20, 60], ageB: [20, 45], parts: ['받는 사람', '배달 기사'], work: true },
  repair: { label: '집에 사는 사람과 수리 기사', call: 'age', age: [22, 60], ageB: [24, 58], parts: ['집에 사는 사람', '수리 기사'], work: true },
  clerk: { label: '민원인과 창구 직원', call: 'age', age: [20, 60], ageB: [24, 55], parts: ['민원인', '창구 직원'], work: true },
} satisfies Record<string, TieInfo>;
export type Tie = keyof typeof TIE_INFO;
export const TIES: Record<Tie, TieInfo> = TIE_INFO;
const TIE_DRAW = (Object.keys(TIES) as Tie[]).flatMap(tie => Array<Tie>(TIES[tie].weight ?? 1).fill(tie));

/** One extra hint. `who`: the person it is about. */
export interface Hint { kind: string; word: string; who?: 'A' | 'B' }
/** Without `topic` there are no hints either: the model picks everything but the two people itself. */
export interface Direction { topic?: { area: string; purpose: string }; hints: Hint[]; tie: Tie; a: Person; b: Person; rough: boolean }
export type Region = 'north' | 'south';

// One script in five gets only the two people. Even then they are drawn here: left to itself the model mixed up
// its own forms of address (a son calling himself "em" to his mother, trial of 2026-12-12).
const FREE_SHARE = 0.2;

type Random = () => number;
const between = ([min, max]: [number, number], random: Random) => min + Math.floor(random() * (max - min + 1));
const oneOf = <T,>(list: readonly T[], random: Random): T => list[Math.floor(random() * list.length)];

/**
 * One extra hint, or two one time in three, that fit these two people and never share a group.
 * With up to three the model squeezed them all in and the story stopped making sense (3 of 12, trial of 2026-12-12).
 */
function drawHints(language: string, tie: Tie, a: Person, b: Person, random: Random): Hint[] {
  const { known, work } = TIES[tie];
  let left: [string, Kind][] = [
    ...Object.entries(KINDS),
    ['현지 생활', { group: 'stuff', words: LOCAL[language === 'English' ? 'English' : 'Vietnamese'] }],
  ];
  const wanted = random() < 1 / 3 ? 2 : 1;
  const hints: Hint[] = [];
  while (hints.length < wanted) {
    const who = random() < 0.5 ? 'A' : 'B';
    const [self, other] = who === 'A' ? [a, b] : [b, a];
    const fitting = left.filter(([kind]) =>
      (kind !== '지난 일' || known) && (kind !== '직업' || (!work && self.age >= 24 && self.age <= 60)));
    const [kind, { group, personal, words }] = oneOf(fitting, random);
    const speech = kind !== '말투' ? [] : [
      ...(known === 'close' ? CLOSE_SPEECH : []),
      ...(known && self.age > other.age ? ELDER_SPEECH : []),
    ];
    hints.push({ kind, word: oneOf([...words, ...speech], random), who: personal && who });
    left = left.filter(([, k]) => k.group !== group);
  }
  return hints;
}

// Words in a typed topic that say who the two are. Longer ones first, and each is taken out of the topic before the
// next is looked for: 남자친구 is no 친구, and 친구 어머니 no 어머니. `[]`: known, but no tie here fits.
const PARENT = '(?:부모님?|엄마|아빠|어머니|아버지)';
const family = (words: string) => `(?<![가-힣])(?:${words})(?!들)`;
const TIE_WORDS: [string, Tie[]][] = [
  [`(?:남자 ?친구|여자 ?친구|남친|여친|애인|연인)(?:의|네)? ?${PARENT}`, []],
  [`친구(?:의|네)? ?${PARENT}`, ['friendParent']],
  ['남자 ?친구|여자 ?친구|남친|여친|애인|연인|커플', ['couple']],
  [family('시어머니|시아버지|시부모님?|장모님?|장인(?: ?어른)?|며느리|사위'), ['parentInLaw']],
  [family('부부|남편|아내|와이프'), ['spouse']],
  [family('조부모님?|외?할머니|외?할아버지'), ['grandparent']],
  [family(PARENT), ['parent']],
  ['사촌', ['cousin']],
  ['형제|자매|남매', ['sibling']],
  ['룸메이트|룸메', ['roommate']],
  ['동창', ['reunion']],
  ['친구', ['friend', 'classmate', 'roommate']],
  ['동료', ['coworker']],
  ['이웃', ['neighbor']],
];
// The word has to name one of the two ("친구와", "친구 둘이"), not just come up ("친구 생일 선물", "엄마가 좋아하는 꽃").
// A word for two people at once ("부부") may also simply be the subject.
const ONE_OF_TWO = '(?:(?:들)?(?:이랑|끼리|사이|와|과|랑|하고|(?:에게|한테|께)(?! ?(?:줄|드릴))|의 대화| ?(?:둘|두 ?명|두 ?사람))|들이|(?<=부부|연인|커플|형제|자매|남매)(?:가|이|의))';

/** The ties a typed topic asks for; undefined when it leaves the two people open, or names more than one tie. */
export function tiesInTopic(topic: string): Tie[] | undefined {
  let rest = topic;
  let named = false;
  const found: Tie[][] = [];
  for (const [words, ties] of TIE_WORDS) {
    if (!new RegExp(words).test(rest)) continue;
    found.push(ties);
    named ||= new RegExp(`(?:${words})${ONE_OF_TWO}`).test(rest);
    rest = rest.replace(new RegExp(words, 'g'), '|');
  }
  return named && found.length === 1 && found[0].length > 0 ? found[0] : undefined;
}

/** The younger and the older person as man or woman, where a topic that names their tie also says which ("할머니께"). */
type NamedGenders = [Gender | undefined, Gender | undefined];
export function gendersInTopic(topic: string, random: Random = Math.random): NamedGenders {
  const tie = tiesInTopic(topic)?.[0];
  const pick = (female: string, male: string): Gender | undefined => {
    const [f, m] = [female, male].map(words => new RegExp(family(words)).test(topic));
    return f === m ? undefined : f ? 'female' : 'male';
  };
  switch (tie) {
    case 'grandparent': return [pick('손녀', '손자'), pick('외?할머니', '외?할아버지')];
    case 'parent': return [pick('딸(?!기)', '아들'), pick('엄마|어머니', '아빠|아버지')];
    case 'friendParent': return [undefined, pick('친구(?:의|네)? ?(?:엄마|어머니)', '친구(?:의|네)? ?(?:아빠|아버지)')];
    // A wife's parents have a son-in-law, a husband's a daughter-in-law.
    case 'parentInLaw': return [pick('며느리|시어머니|시아버지|시부모', '사위|장모|장인'), pick('시어머니|장모', '시아버지|장인')];
    case 'sibling': {
      if (topic.includes('남매')) return random() < 0.5 ? ['female', 'male'] : ['male', 'female'];
      const both = pick('자매', '형제');
      return [both, both];
    }
    default: return [undefined, undefined];
  }
}

/** Two people for the next scene and, four times in five, loose hints. `ties`, `genders`: only these, when the topic names them. */
export function drawDirection(language = 'Vietnamese', random: Random = Math.random, ties?: Tie[], genders?: NamedGenders): Direction {
  const tie = oneOf(ties ?? TIE_DRAW, random);
  const { call, age, gap, ageB: ownAgeB, parts } = TIES[tie];
  const ageA = between(age, random);
  const ageB = gap ? ageA + between(gap, random) : between(ownAgeB ?? age, random);
  // anh/em between lovers: a man and a woman, the man not younger.
  const gender = (): Gender => (random() < 0.5 ? 'male' : 'female');
  const [drawnA, drawnB]: Gender[] = call === 'lovers' ? ['female', 'male'] : [gender(), gender()];
  const genderA = genders?.[0] ?? drawnA;
  const genderB = genders?.[1] ?? drawnB;
  const [partA, partB] = (typeof parts === 'function' ? parts(genderA, genderB) : parts) ?? [];
  let a: Person = { age: ageA, gender: genderA, part: partA };
  let b: Person = { age: ageB, gender: genderB, part: partB };
  // Either one may speak first.
  if (random() < 0.5) [a, b] = [b, a];
  const free = random() < FREE_SHARE;
  return {
    topic: free ? undefined : { area: oneOf(AREAS, random), purpose: oneOf(PURPOSES, random) },
    hints: free ? [] : drawHints(language, tie, a, b, random),
    tie, a, b, rough: random() < 0.5,
  };
}

/**
 * How `self` speaks of themselves and to `other` in Vietnamese. Always one form each: given a choice of two,
 * the model used both in one script. `rough`: friends say tao/mày instead of the gentler pair.
 */
export function vietnameseCall(
  self: Person, other: Person, tie: Tie, region: Region = 'north', rough = false,
): { self: string; other: string } {
  const south = region === 'south';
  const young = south ? 'con' : 'cháu';
  const father = south ? 'ba' : 'bố';
  const male = other.gender === 'male';
  const selfMale = self.gender === 'male';
  const older = other.age - self.age; // above 0: the other one is older
  const brotherSister = (m: boolean) => (m ? 'anh' : 'chị');
  const uncleAunt = (m: boolean) => (m ? 'chú' : 'cô');

  const byAge = () => {
    if (older >= 30) return { self: young, other: 'bác' };
    if (older >= 15) return { self: young, other: uncleAunt(male) };
    if (older >= 3) return { self: 'em', other: brotherSister(male) };
    if (older > -3) {
      return Math.min(self.age, other.age) < 30 ? { self: 'mình', other: 'bạn' } : { self: 'tôi', other: brotherSister(male) };
    }
    if (older > -15) return { self: brotherSister(selfMale), other: 'em' };
    if (older > -30) return { self: uncleAunt(selfMale), other: young };
    return { self: 'bác', other: young };
  };

  switch (TIES[tie].call) {
    case 'age':
      return byAge();
    case 'friend':
      if (rough) return { self: 'tao', other: 'mày' };
      return south ? { self: 'mình', other: 'bạn' } : { self: 'tớ', other: 'cậu' };
    case 'plain':
      return { self: 'mình', other: 'bạn' };
    case 'lovers':
      return selfMale ? { self: 'anh', other: 'em' } : { self: 'em', other: 'anh' };
    case 'elder': // by rank, whatever the years between them
      return older > 0
        ? { self: 'em', other: brotherSister(male) }
        : { self: brotherSister(selfMale), other: 'em' };
    case 'teacher':
      return older > 0
        ? { self: 'em', other: male ? 'thầy' : 'cô' }
        : { self: selfMale ? 'thầy' : 'cô', other: 'em' };
    case 'homeroom':
      return { self: 'tôi', other: self.part === '학부모' ? (male ? 'thầy' : 'cô') : brotherSister(male) };
    case 'doctor':
      // The patient says "doctor", and "tôi" unless clearly younger. The doctor goes by age, but never mình/bạn.
      if (other.part === '의사') return { self: older >= 3 ? byAge().self : 'tôi', other: 'bác sĩ' };
      return Math.abs(older) < 3 ? { self: 'tôi', other: brotherSister(male) } : byAge();
    case 'parent':
      return older > 0
        ? { self: 'con', other: male ? father : 'mẹ' }
        : { self: selfMale ? father : 'mẹ', other: 'con' };
    case 'grandparent':
      return older > 0
        ? { self: young, other: male ? 'ông' : 'bà' }
        : { self: selfMale ? 'ông' : 'bà', other: young };
    case 'uncle': // the father's younger brother, the mother's younger sister
      return older > 0
        ? { self: young, other: male ? 'chú' : 'dì' }
        : { self: selfMale ? 'chú' : 'dì', other: young };
  }
}

/** Stands where a typed topic would be; the rules themselves come once, from scenePrompt. */
export const SCENE_INPUT = '아래 [상황 정하기]에 따라 새로 지어낸 상황';

// --- Rules every made-up scene shares ---

const stageRule = (vietnamese: boolean) =>
  `사용자는 되도록 다양한 상황에서 현지인이 실제로 하는 말을 배우려 한다. 무대는 한국이 아니라 ${vietnamese ? '베트남' : '영어를 쓰는 나라(미국, 영국, 호주 등)'}이고, 두 사람도 그 나라 사람이다. 이름, 장소, 물건, 돈, 제도를 모두 그 나라에 맞춘다.`;
const REASON_RULE = '대화가 시작될 구체적인 까닭이 있어야 한다: 바라는 것, 전할 소식, 궁금한 일, 우스운 일, 곤란한 일처럼 무엇이든 좋다. 우연히 마주쳐 안부나 덕담만 나누는 장면은 쓰지 않는다. 맨 먼저 떠오르는 흔한 상황은 버리고 다른 것을 고르되, 억지로 별나게 꾸미지 않는다.';
const MOOD_RULE = '분위기는 자유다. 다정해도, 웃겨도, 다투어도 된다. 사과나 항의 쪽으로만 몰지 않고, 끝에서 꼭 좋게 마무리하지 않아도 된다.';
const speechRule = (region: Region) =>
  `말씨: ${region === 'south' ? '남부(호찌민)' : '북부(하노이)'} 말로 통일하고 다른 지역 말을 섞지 않는다.${region === 'south' ? ' 공손한 대답은 Vâng이 아니라 Dạ로 한다.' : ''}`;
const TRANSLATION_RULE = '번역에는 호칭을 베트남어 그대로 남기지 않는다. 한국 사람이 그 사이에서 쓰는 말로 옮기거나 뺀다.';
/** What was made before, and the title line; they close every list of rules. */
const closingRules = (recent: string[]) => [
  ...(recent.length > 0
    ? [`최근에 나온 상황은 아래와 같다. 장소나 용건이 이것들과 비슷한 상황은 쓰지 않는다.\n${recent.map(r => `      - ${r}`).join('\n')}`]
    : []),
  '`situation`: 지어낸 상황을 저장 목록의 제목으로 쓸 한국어 한 줄. 무슨 일인지 바로 알 수 있게 용건을 중심으로 25자 안쪽으로 짧게 쓴다. 대화에 나온 일만 적고, 그 나라 물건이나 명절을 한국 것으로 바꿔 부르지 않는다. 나라 이름은 넣지 않고, 따옴표와 마침표는 붙이지 않는다.',
];
const sceneBlock = (rules: string[]) => `
    **[상황 정하기]**
${rules.map(r => `    - ${r}`).join('\n')}
  `;

/** The part of the request that asks for a new scene. `recent`: scenes made before, newest first. */
export function scenePrompt(
  { topic, hints, tie, a, b, rough }: Direction, recent: string[], language: string, region: Region = 'north',
): string {
  const vietnamese = language === 'Vietnamese';
  const who = (p: Person) => `${p.age}세 ${p.gender === 'male' ? '남성' : '여성'}${p.part ? `(${p.part})` : ''}`;
  const rules = [
    '사용자가 상황을 적지 않았다. 대사를 쓰기 전에 상황을 새로 지어내고, 그 상황으로 대화를 쓴다.',
    stageRule(vietnamese),
    REASON_RULE,
    MOOD_RULE,
    topic
      ? `이번 실마리: 생활 분야는 "${topic.area}", 대화에서 하는 일은 "${topic.purpose}"${hints.map(h => `, ${h.who ? `${h.who}의 ` : ''}${h.kind}: "${h.word}"`).join('')}. 실마리는 이야기를 떠올리는 데만 쓴다. 이야기의 중심이 될 것을 하나 고르고, 거기에 저절로 이어지는 것만 더한다. 나머지는 대사에도 제목에도 넣지 않는다. 실마리를 다 쓰는 것보다 앞뒤가 맞는 것이 중요하다.`
      : '이번에는 정해 준 실마리가 없다. 생활 분야와 용건을 모두 자유롭게 정한다.',
    `두 사람: A는 ${who(a)}, B는 ${who(b)}. 사이: ${TIES[tie].label}. 나이·성별·사이는 지키고, 나머지는 그 나이의 생활에 맞게 정한다. 실마리가 두 사람의 나이나 사이와 어긋나면 실마리를 버린다.`,
  ];
  if (vietnamese) {
    const ab = vietnameseCall(a, b, tie, region, rough);
    const ba = vietnameseCall(b, a, tie, region, rough);
    rules.push(
      `호칭: A는 자기를 ${ab.self}, 상대를 ${ab.other}라고 한다. B는 자기를 ${ba.self}, 상대를 ${ba.other}라고 한다. 처음 말을 걸 때부터 끝까지 바꾸지 않는다. 의사(bác sĩ)처럼 직업으로 부르는 것이 자연스러운 상대만 그렇게 부른다.`,
      speechRule(region),
      TRANSLATION_RULE,
    );
  }
  return sceneBlock([...rules, ...closingRules(recent)]);
}

/** Forms of address for when the model picks the two people itself. */
const addressGuide = (south: boolean) => [
  `호칭: 두 사람의 나이와 사이를 정한 다음, A와 B가 자기를 부르는 말과 상대를 부르는 말을 하나씩 정한다. 처음 말을 걸 때부터 끝까지 그것만 쓰고, 같은 상대를 두 가지로 부르지 않는다. 표현에 호칭이 들어 있으면 그 호칭을 쓰는 사이로 정한다. 부모와 자녀는 ${south ? 'ba' : 'bố'}·mẹ와 con, 나이 차가 큰 어른과 젊은 사람은 ông·bà·bác·cô·chú와 ${south ? 'con' : 'cháu'}, 손위와 손아래는 anh·chị와 em, 연인과 부부는 anh과 em, 친구는 ${south ? 'mình과 bạn' : 'tớ와 cậu'}, 아주 허물없는 친구는 tao와 mày로 부른다.`,
  // A customer and the barista called each other tớ and cậu (trial of 2026-12-13): the guide named only family and friends.
  `가게·식당·카페에서 손님과 점원은 친구가 아니다. 점원은 손님을 나이에 따라 anh·chị 또는 ${south ? 'cô·chú' : 'bác·cô·chú'}로 부르고 자기를 em이라 하며, 손님은 점원을 em이라 부르고 자기를 anh·chị${south ? '' : '·tôi'}라고 한다. 처음 만난 어른에게는 ${south ? 'cô·chú와 con을' : 'bác·cô·chú와 cháu를'} 쓴다. ${south ? 'mình·bạn과' : 'tớ·cậu와'} tao·mày는 친구 사이에만 쓴다.`,
];

/**
 * The same when the user gave no topic but words to use. Nobody and nothing is drawn here: told to drop what did not
 * fit the words, the model kept it and forced the words in (trials of 2026-12-12). The scene comes from the words.
 * The usual pairs of address stand here as a guide, because the model mixed them up when it chose the two people alone.
 */
export function expressionScenePrompt(recent: string[], language: string, region: Region = 'north'): string {
  const vietnamese = language === 'Vietnamese';
  const south = region === 'south';
  return sceneBlock([
    '사용자가 상황은 적지 않고 외우고 싶은 말만 적었다. 정해 준 사람도 상황도 없다. 아래 [넣을 표현]에서 출발해, 현지인이 그 말을 실제로 주고받을 나이·성별·사이와 상황을 스스로 지어낸다.',
    stageRule(vietnamese),
    REASON_RULE,
    MOOD_RULE,
    ...(vietnamese ? [
      ...addressGuide(south),
      speechRule(region),
      ...(south ? ['남부 말로 쓴다: đấy 대신 đó, nhé 대신 nha, thế 대신 vậy, 문장 끝의 này 대신 nè, Vâng 대신 Dạ.'] : []),
      TRANSLATION_RULE,
    ] : []),
    ...closingRules(recent),
  ]);
}

/** Korean inside a Vietnamese or English line (the voice cannot read it), or Vietnamese left in the translation. */
export const isMixed = (line: { text?: string; translation?: string } | undefined) =>
  /[가-힣]/.test(line?.text ?? '') || /[à-ỹđ]/i.test((line?.translation ?? '').normalize('NFC'));

/** The model's scene line as a title: one line, no quotes or full stop. Undefined when there is nothing to show. */
export function cleanSituation(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const line = raw.replace(/\s+/g, ' ').trim().replace(/^["'“‘]+|["'”’.]+$/g, '').trim();
  return line.slice(0, 80) || undefined;
}

/** Hints that change how the story goes; one of them is always given with a typed topic. */
const TURN_KINDS = ['뜻밖의 일', '끝나는 모양', '숨은 속마음', '처한 형편'] as const;

/** One turn of events for a typed topic: something unexpected, how it ends, a hidden wish or one's situation. */
export function drawTurn(random: Random = Math.random): Hint {
  const kind = oneOf(TURN_KINDS, random);
  const { personal, words } = KINDS[kind];
  return { kind, word: oneOf(words, random), who: personal && (random() < 0.5 ? 'A' : 'B') };
}

/**
 * A typed topic: the topic stays, but two people and a turn of events are drawn each time, with the scenes made before
 * for the same topic, so that asking for one topic again and again gives other people and another story
 * (2026-12-14 user's request: scripts on one topic came out alike). The tie gives way when it cannot fit the topic.
 * In the first trial of 20 (2026-12-14) the people changed but the story did not (worried about a stain, asks, thanks),
 * and four scripts mixed up forms of address or had a guest talk like the staff: hence the turn and the role rules.
 */
export function topicScenePrompt(
  topic: string, { hints, tie, a, b, rough }: Direction, turn: Hint, recent: string[], language: string,
  region: Region = 'north',
): string {
  const vietnamese = language === 'Vietnamese';
  const south = region === 'south';
  const who = (p: Person) => `${p.age}세 ${p.gender === 'male' ? '남성' : '여성'}${p.part ? `(${p.part})` : ''}`;
  const hint = (h: Hint) => `${h.who ? `${h.who}의 ` : ''}${h.kind}: "${h.word}"`;
  // One more hint at most, and none that would pull the story another way than the turn.
  const extra = hints.find(h => !['shape', 'inner'].includes(KINDS[h.kind]?.group ?? ''));
  const rules = [
    `사용자가 적은 주제는 "${topic.replace(/"/g, "'")}"이다. 주제는 반드시 지킨다. 같은 주제로 여러 번 만들기 때문에, 그 주제에서 맨 먼저 떠오르는 뻔한 장면을 그대로 쓰지 말고 이번 사람과 전개로 다른 장면을 만든다. 억지로 별나게 꾸미지는 않는다.`,
    `두 사람: A는 ${who(a)}, B는 ${who(b)}. 사이: ${TIES[tie].label}. 이 사람들로 주제를 풀어 본다. 단, 주제에 두 사람의 사이나 나이, 성별이 적혀 있으면 그것이 먼저다. 위 설정에서 그것과 다른 것은 버린다. 주제가 정해 놓은 사람(예: 주제에 손님과 점원, 엄마와 아들이 나오면)과 어긋나 도저히 맞지 않을 때만 이 사이를 버리고 주제에 맞는 사람을 정하되, 그때도 나이·성격·사정을 흔하지 않게 정한다. 일로 맺어진 사이가 일터 밖에서 만나면 둘이 왜 함께 있는지 대사에 자연스럽게 드러낸다.`,
    `이번 전개: ${hint(turn)}. 이 전개가 대화의 중심이다. 이 일 때문에 대화가 흘러가고 끝나야 하며, "걱정 → 부탁 → 고맙다"처럼 밋밋하게 흘러가지 않는다. 전개가 주제와 도저히 맞지 않으면 비슷한 무게의 다른 전개로 바꾼다.`,
    extra ? `곁들일 실마리: ${hint(extra)}. 이야기를 떠올리는 데만 쓰고, 주제나 전개와 어긋나면 버린다.` : '',
    'A와 B는 정해진 사람 그대로 말한다. 그 자리의 직원 같은 다른 사람의 역할을 대신하지 않는다. 그런 사람은 대사 밖에 있다고 치거나, A나 B가 그 사람에게 말을 거는 것으로만 나온다.',
    MOOD_RULE,
  ].filter(Boolean);
  if (vietnamese) {
    const ab = vietnameseCall(a, b, tie, region, rough);
    const ba = vietnameseCall(b, a, tie, region, rough);
    rules.push(
      `호칭: 위 사이를 그대로 쓰면 A는 자기를 ${ab.self}, 상대를 ${ab.other}라고 하고 B는 자기를 ${ba.self}, 상대를 ${ba.other}라고 한다. 사이나 성별을 바꿨으면 아래 안내대로 정한다. 어느 쪽이든 A와 B가 서로 말할 때 자기를 부르는 말과 상대를 부르는 말은 처음 정한 하나씩만 끝까지 쓴다. cô였다가 chị가 되거나 tôi였다가 em이 되는 식으로 중간에 바꾸지 않는다. 직원처럼 다른 사람에게 말할 때만 그 사람에게 맞는 호칭을 따로 쓴다.`,
      ...addressGuide(south),
      speechRule(region),
      ...(south ? ['남부 말로 쓴다: đấy 대신 đó, nhé 대신 nha, thế 대신 vậy, 문장 끝의 này 대신 nè, Vâng 대신 Dạ.'] : []),
      TRANSLATION_RULE,
    );
  }
  if (recent.length > 0) {
    rules.push(`이 주제로 전에 만든 장면은 아래와 같다. 두 사람의 사이도, 일이 흘러가는 모양(무슨 일이 생기고 어떻게 끝나는지)도 이것들과 겹치지 않게 한다.\n${recent.map(r => `      - ${r}`).join('\n')}`);
  }
  rules.push('`situation`: 이번 장면을 한국어 한 줄로. 누구와 누구 사이에 무슨 일이 생기는지 드러나게 30자 안쪽으로 짧게 쓴다. 따옴표와 마침표는 붙이지 않는다.');
  return sceneBlock(rules);
}
