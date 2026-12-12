// Scripts made without a topic: the model makes up the scene. Left alone it tends to come back to the same few
// (ordering food, asking the way), so the code adds a loose direction drawn at random and the list of recent scenes.
// Keep the words here broad. A finished scene in this file would put a fence around what can come up.

type Tie =
  | 'stranger' | 'regular' | 'friend' | 'date' | 'couple' | 'spouse'
  | 'senior' | 'teacher' | 'sibling' | 'parent' | 'grandparent';

export interface Person { age: number; gender: 'male' | 'female'; part?: string }
/** Without `topic` the model picks the area and purpose itself; the two people are always given. */
export interface Direction { topic?: { area: string; purpose: string }; tie: Tie; a: Person; b: Person; rough: boolean }
export type Region = 'north' | 'south';

export const AREAS = [
  '장보기', '먹고 마시기', '요리', '몸과 건강', '돈', '사는 집', '이사', '집안일', '일터', '일자리 찾기', '장사와 부업',
  '이웃과 동네', '연애', '결혼', '가족', '아이 키우기', '친구', '모임과 술자리', '전화와 메시지', '인터넷과 휴대폰',
  '관공서와 서류', '길과 교통', '오토바이와 차', '배달과 택배', '온라인 쇼핑', '공부와 학교', '외국어', '외모와 옷',
  '운동', '여행', '명절과 풍습', '경조사', '날씨와 계절', '동물', '취미', '음악과 영상', '고장과 수리', '잃어버린 물건',
  '안전과 사고', '고향과 추억', '미신과 운세', '앞날의 계획',
];

export const PURPOSES = [
  '부탁', '거절', '사과', '따지기', '흥정', '위로', '축하', '자랑', '놀리기', '고민 털어놓기', '조언', '설득', '변명', '소문 나누기',
  '오해 풀기', '약속 잡기', '약속 바꾸기', '설명해 주기', '걱정', '칭찬', '불평', '의견 다툼', '들킨 비밀', '첫인사', '작별',
  '제안', '재촉', '감사', '농담', '확인하기', '결정 못 하기', '화해', '경고', '도움 주기',
];

// `age`: the first person's. `gap`: how many years older the second one is; without it both ages are drawn alone.
const TIES: Record<Tie, { weight: number; label: string; age: [number, number]; gap?: [number, number]; parts?: [string, string] }> = {
  stranger: { weight: 5, label: '처음 본 사이', age: [20, 60] },
  friend: { weight: 3, label: '동갑 친구', age: [18, 45], gap: [0, 0] },
  senior: { weight: 3, label: '윗사람과 아랫사람', age: [22, 38], gap: [5, 14], parts: ['아랫사람', '윗사람'] },
  regular: { weight: 2, label: '얼굴을 아는 사이', age: [20, 60] },
  date: { weight: 1, label: '서로 호감을 알아 가는 사이', age: [22, 35], gap: [0, 5] },
  couple: { weight: 1, label: '연인', age: [20, 35], gap: [0, 5] },
  spouse: { weight: 1, label: '부부', age: [28, 58], gap: [0, 6] },
  teacher: { weight: 1, label: '선생님과 제자', age: [18, 24], gap: [10, 30], parts: ['제자', '선생님'] },
  sibling: { weight: 1, label: '형제자매', age: [18, 35], gap: [2, 8], parts: ['동생', '윗형제'] },
  parent: { weight: 1, label: '부모와 자녀', age: [18, 35], gap: [23, 33], parts: ['자녀', '부모'] },
  grandparent: { weight: 1, label: '조부모와 손주', age: [18, 28], gap: [45, 55], parts: ['손주', '조부모'] },
};
const TIE_DRAW = (Object.keys(TIES) as Tie[]).flatMap(tie => Array<Tie>(TIES[tie].weight).fill(tie));

// One script in five gets only the two people. Even then they are drawn here: left to itself the model mixed up
// its own forms of address (a son calling himself "em" to his mother, trial of 2026-12-12).
const FREE_SHARE = 0.2;

type Random = () => number;
const between = ([min, max]: [number, number], random: Random) => min + Math.floor(random() * (max - min + 1));
const oneOf = <T,>(list: readonly T[], random: Random): T => list[Math.floor(random() * list.length)];

/** Two people for the next scene and, four times in five, a loose direction. */
export function drawDirection(random: Random = Math.random): Direction {
  const tie = oneOf(TIE_DRAW, random);
  const { age, gap, parts } = TIES[tie];
  const ageA = between(age, random);
  const ageB = gap ? ageA + between(gap, random) : between(age, random);
  // anh/em between lovers: a man and a woman, the man not younger.
  const lovers = tie === 'couple' || tie === 'date' || tie === 'spouse';
  const gender = (): Person['gender'] => (random() < 0.5 ? 'male' : 'female');
  let a: Person = { age: ageA, gender: lovers ? 'female' : gender(), part: parts?.[0] };
  let b: Person = { age: ageB, gender: lovers ? 'male' : gender(), part: parts?.[1] };
  // Either one may speak first.
  if (random() < 0.5) [a, b] = [b, a];
  const topic = random() < FREE_SHARE ? undefined : { area: oneOf(AREAS, random), purpose: oneOf(PURPOSES, random) };
  return { topic, tie, a, b, rough: random() < 0.5 };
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

  switch (tie) {
    case 'friend':
      if (rough) return { self: 'tao', other: 'mày' };
      return south ? { self: 'mình', other: 'bạn' } : { self: 'tớ', other: 'cậu' };
    case 'date':
    case 'couple':
    case 'spouse':
      return selfMale ? { self: 'anh', other: 'em' } : { self: 'em', other: 'anh' };
    case 'sibling':
      return older > 0
        ? { self: 'em', other: brotherSister(male) }
        : { self: brotherSister(selfMale), other: 'em' };
    case 'teacher':
      return older > 0
        ? { self: 'em', other: male ? 'thầy' : 'cô' }
        : { self: selfMale ? 'thầy' : 'cô', other: 'em' };
    case 'parent':
      return older > 0
        ? { self: 'con', other: male ? father : 'mẹ' }
        : { self: selfMale ? father : 'mẹ', other: 'con' };
    case 'grandparent':
      return older > 0
        ? { self: young, other: male ? 'ông' : 'bà' }
        : { self: selfMale ? 'ông' : 'bà', other: young };
  }

  // Everyone else goes by the age gap.
  if (older >= 30) return { self: young, other: 'bác' };
  if (older >= 15) return { self: young, other: uncleAunt(male) };
  if (older >= 3) return { self: 'em', other: brotherSister(male) };
  if (older > -3) {
    return Math.min(self.age, other.age) < 30 ? { self: 'mình', other: 'bạn' } : { self: 'tôi', other: brotherSister(male) };
  }
  if (older > -15) return { self: brotherSister(selfMale), other: 'em' };
  if (older > -30) return { self: uncleAunt(selfMale), other: young };
  return { self: 'bác', other: young };
}

/** Stands where a typed topic would be; the rules themselves come once, from scenePrompt. */
export const SCENE_INPUT = '아래 [상황 정하기]에 따라 새로 지어낸 상황';

/** The part of the request that asks for a new scene. `recent`: scenes made before, newest first. */
export function scenePrompt(
  { topic, tie, a, b, rough }: Direction, recent: string[], language: string, region: Region = 'north',
): string {
  const vietnamese = language === 'Vietnamese';
  const who = (p: Person) => `${p.age}세 ${p.gender === 'male' ? '남성' : '여성'}${p.part ? `(${p.part})` : ''}`;
  const rules = [
    '사용자가 상황을 적지 않았다. 대사를 쓰기 전에 상황을 새로 지어내고, 그 상황으로 대화를 쓴다.',
    `사용자는 되도록 다양한 상황에서 현지인이 실제로 하는 말을 배우려 한다. 무대는 한국이 아니라 ${vietnamese ? '베트남' : '영어를 쓰는 나라(미국, 영국, 호주 등)'}이고, 두 사람도 그 나라 사람이다. 이름, 장소, 물건, 돈, 제도를 모두 그 나라에 맞춘다.`,
    '대화가 시작될 구체적인 까닭이 있어야 한다: 바라는 것, 전할 소식, 궁금한 일, 우스운 일, 곤란한 일처럼 무엇이든 좋다. 우연히 마주쳐 안부나 덕담만 나누는 장면은 쓰지 않는다. 맨 먼저 떠오르는 흔한 상황은 버리고 다른 것을 고르되, 억지로 별나게 꾸미지 않는다.',
    '분위기는 자유다. 다정해도, 웃겨도, 다투어도 된다. 사과나 항의 쪽으로만 몰지 않고, 끝에서 꼭 좋게 마무리하지 않아도 된다.',
    topic
      ? `이번 방향: 생활 분야는 "${topic.area}", 대화에서 하는 일은 "${topic.purpose}". 방향은 실마리일 뿐이다. 서로 어울리지 않거나 더 좋은 상황이 떠오르면 바꾸거나 버려도 된다.`
      : '이번에는 정해 준 방향이 없다. 생활 분야와 용건을 모두 자유롭게 정한다.',
    `두 사람: A는 ${who(a)}, B는 ${who(b)}. 사이: ${TIES[tie].label}. 나이·성별·사이는 지키고, 하는 일과 성격은 상황에 맞게 정한다.`,
  ];
  if (vietnamese) {
    const ab = vietnameseCall(a, b, tie, region, rough);
    const ba = vietnameseCall(b, a, tie, region, rough);
    rules.push(
      `호칭: A는 자기를 ${ab.self}, 상대를 ${ab.other}라고 한다. B는 자기를 ${ba.self}, 상대를 ${ba.other}라고 한다. 끝까지 바꾸지 않는다. 의사(bác sĩ)처럼 직업으로 부르는 것이 자연스러운 상대만 그렇게 부른다.`,
      `말씨: ${region === 'south' ? '남부(호찌민)' : '북부(하노이)'} 말로 통일하고 다른 지역 말을 섞지 않는다.`,
      '번역에는 호칭을 베트남어 그대로 남기지 않는다. 한국 사람이 그 사이에서 쓰는 말로 옮기거나 뺀다.',
    );
  }
  if (recent.length > 0) {
    rules.push(`최근에 나온 상황은 아래와 같다. 장소나 용건이 이것들과 비슷한 상황은 쓰지 않는다.\n${recent.map(r => `      - ${r}`).join('\n')}`);
  }
  rules.push('`situation`: 지어낸 상황을 저장 목록의 제목으로 쓸 한국어 한 줄. 무슨 일인지 바로 알 수 있게 용건을 중심으로 25자 안쪽으로 짧게 쓴다. 나라 이름은 넣지 않고, 따옴표와 마침표는 붙이지 않는다.');

  return `
    **[상황 정하기]**
${rules.map(r => `    - ${r}`).join('\n')}
  `;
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
