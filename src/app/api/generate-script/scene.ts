// Scripts made without a topic: the model makes up the scene. Left alone it tends to come back to the same few
// (ordering food, asking the way), so the code adds a loose direction drawn at random and the list of recent scenes.
// Keep the words here broad. A finished scene in this file would put a fence around what can come up.

type Tie =
  | 'stranger' | 'regular' | 'friend' | 'date' | 'couple' | 'spouse'
  | 'senior' | 'teacher' | 'sibling' | 'parent' | 'grandparent';

export interface Person { age: number; gender: 'male' | 'female'; part?: string }
export interface Direction { area: string; purpose: string; tie: Tie; a: Person; b: Person }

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

// One script in five gets no direction at all.
const FREE_SHARE = 0.2;

type Random = () => number;
const between = ([min, max]: [number, number], random: Random) => min + Math.floor(random() * (max - min + 1));
const oneOf = <T,>(list: readonly T[], random: Random): T => list[Math.floor(random() * list.length)];

/** A loose direction for the next scene, or null when the model is left entirely free. */
export function drawDirection(random: Random = Math.random): Direction | null {
  if (random() < FREE_SHARE) return null;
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
  return { area: oneOf(AREAS, random), purpose: oneOf(PURPOSES, random), tie, a, b };
}

/** How `self` speaks of themselves and to `other` in Vietnamese. */
export function vietnameseCall(self: Person, other: Person, tie: Tie): { self: string; other: string } {
  const male = other.gender === 'male';
  const selfMale = self.gender === 'male';
  const older = other.age - self.age; // above 0: the other one is older
  const brotherSister = (m: boolean) => (m ? 'anh' : 'chị');
  const uncleAunt = (m: boolean) => (m ? 'chú' : 'cô');

  switch (tie) {
    case 'friend':
      return { self: 'tao 또는 tớ 또는 mình', other: 'mày 또는 cậu 또는 bạn' };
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
        ? { self: 'con', other: male ? 'bố 또는 ba' : 'mẹ' }
        : { self: selfMale ? 'bố 또는 ba' : 'mẹ', other: 'con' };
    case 'grandparent':
      return older > 0
        ? { self: 'cháu 또는 con', other: male ? 'ông' : 'bà' }
        : { self: selfMale ? 'ông' : 'bà', other: 'cháu 또는 con' };
  }

  // Everyone else goes by the age gap.
  if (older >= 30) return { self: 'cháu 또는 con', other: 'bác' };
  if (older >= 15) return { self: 'cháu 또는 con', other: uncleAunt(male) };
  if (older >= 3) return { self: 'em', other: brotherSister(male) };
  if (older > -3) {
    return Math.min(self.age, other.age) < 30 ? { self: 'mình', other: 'bạn' } : { self: 'tôi', other: brotherSister(male) };
  }
  if (older > -15) return { self: brotherSister(selfMale), other: 'em' };
  if (older > -30) return { self: uncleAunt(selfMale), other: 'cháu 또는 con' };
  return { self: 'bác', other: 'cháu 또는 con' };
}

/** Stands where a typed topic would be; the rules themselves come once, from scenePrompt. */
export const SCENE_INPUT = '아래 [상황 정하기]에 따라 새로 지어낸 상황';

/** The part of the request that asks for a new scene. `recent`: scenes made before, newest first. */
export function scenePrompt(direction: Direction | null, recent: string[], language: string): string {
  const vietnamese = language === 'Vietnamese';
  const rules = [
    '사용자가 상황을 적지 않았다. 대사를 쓰기 전에 상황을 새로 지어내고, 그 상황으로 대화를 쓴다.',
    '사용자는 되도록 다양한 상황에서 현지인이 실제로 하는 말을 배우려 한다. 이 말을 쓰는 나라의 사람이 실제로 겪을 만한 일로, 장소와 사정을 구체적으로 정한다. 맨 먼저 떠오르는 흔한 상황은 버리고 다른 것을 고르되, 억지로 별나게 꾸미지 않는다.',
    '분위기는 자유다. 다정해도 되고 다투어도 된다.',
  ];
  if (direction) {
    const { area, purpose, tie, a, b } = direction;
    const who = (p: Person) => `${p.age}세 ${p.gender === 'male' ? '남성' : '여성'}${p.part ? `(${p.part})` : ''}`;
    rules.push(
      `이번 방향: 생활 분야는 "${area}", 대화에서 하는 일은 "${purpose}". 방향은 실마리일 뿐이다. 서로 어울리지 않거나 더 좋은 상황이 떠오르면 바꾸거나 버려도 된다.`,
      `두 사람: A는 ${who(a)}, B는 ${who(b)}. 사이: ${TIES[tie].label}. 나이·성별·사이는 지키고, 하는 일과 성격은 상황에 맞게 정한다.`,
    );
    if (vietnamese) {
      const ab = vietnameseCall(a, b, tie);
      const ba = vietnameseCall(b, a, tie);
      const choice = `${ab.self}${ab.other}${ba.self}${ba.other}`.includes('또는')
        ? ` '또는'이 있으면 하나만 골라 두 사람이 짝을 맞춘다${tie === 'friend' ? '(tao-mày, tớ-cậu, mình-bạn)' : ''}.`
        : '';
      rules.push(`호칭: A는 자기를 ${ab.self}, 상대를 ${ab.other}라고 한다. B는 자기를 ${ba.self}, 상대를 ${ba.other}라고 한다.${choice} 끝까지 바꾸지 않는다. 의사(bác sĩ)처럼 직업으로 부르는 것이 자연스러운 상대만 그렇게 부른다.`);
    }
  } else {
    rules.push('이번에는 정해 준 방향이 없다. 생활 분야, 두 사람의 나이와 사이까지 모두 자유롭게 정한다.');
    if (vietnamese) rules.push('호칭은 정한 나이와 사이에 맞는 짝(em-anh, cháu-cô, tao-mày 등)으로 쓰고 끝까지 바꾸지 않는다.');
  }
  if (recent.length > 0) {
    rules.push(`최근에 나온 상황은 아래와 같다. 장소나 용건이 이것들과 비슷한 상황은 쓰지 않는다.\n${recent.map(r => `      - ${r}`).join('\n')}`);
  }
  rules.push('`situation`: 지어낸 상황을 저장 목록의 제목으로 쓸 한국어 한 줄. 누가 어디서 무엇 때문에 이야기하는지 알 수 있게 30자 안쪽으로 쓰고, 따옴표와 마침표는 붙이지 않는다.');

  return `
    **[상황 정하기]**
${rules.map(r => `    - ${r}`).join('\n')}
  `;
}

/** The model's scene line as a title: one line, no quotes or full stop. Undefined when there is nothing to show. */
export function cleanSituation(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const line = raw.replace(/\s+/g, ' ').trim().replace(/^["'“‘]+|["'”’.]+$/g, '').trim();
  return line.slice(0, 80) || undefined;
}
