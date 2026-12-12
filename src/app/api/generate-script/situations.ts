// Scenes for scripts made without a topic. The code picks one (not the model), so scenes stay varied
// and the last ones do not come back. Ages, genders and who speaks first are drawn each time too.

/** In the ties marked "B older", the second role of a cast is the older or higher one. */
type Tie =
  | 'stranger' | 'regular' | 'friend' | 'date' | 'couple' | 'spouse'
  | 'senior' | 'teacher' | 'sibling' | 'parent' | 'grandparent'; // B older

type Cast = [tie: Tie, roleA: string, roleB: string];
interface Situation { scene: string; casts: Cast[] }

export interface Person { role: string; age: number; gender: 'male' | 'female' }
export interface Picked { group: string; scene: string; tie: Tie; a: Person; b: Person }

const s = (scene: string, ...casts: Cast[]): Situation => ({ scene, casts });

// Saved scripts remember the scene by its text: rewording one only means it may come up again sooner.
export const SITUATIONS: Record<string, Situation[]> = {
  '시장·가게': [
    s('시장에서 옷값을 깎는다', ['stranger', '손님', '옷 가게 주인'], ['regular', '단골손님', '옷 가게 주인']),
    s('과일을 고르며 잘 익었는지, 어떻게 먹는지 묻는다', ['stranger', '손님', '과일 장수'], ['regular', '단골손님', '과일 장수']),
    s('며칠 전에 산 물건이 고장 나서 바꿔 달라고 한다', ['stranger', '손님', '전자제품 가게 직원']),
    s('함께 선물을 고르는데 의견이 갈린다', ['friend', '친구', '친구'], ['sibling', '동생', '윗형제'], ['couple', '애인', '애인']),
    s('계산이 맞지 않아 거스름돈을 다시 세어 본다', ['stranger', '손님', '편의점 직원']),
  ],
  '식당·카페': [
    s('음식을 주문하며 덜 맵게 해 달라, 뭘 빼 달라 부탁한다', ['stranger', '손님', '식당 직원'], ['regular', '단골손님', '식당 주인']),
    s('주문한 것과 다른 음식이 나왔다', ['stranger', '손님', '식당 직원']),
    s('서로 자기가 밥값을 내겠다고 실랑이한다', ['friend', '친구', '친구'], ['senior', '후배', '선배']),
    s('카페에서 가방만 놓인 자리에 앉아도 되는지 묻는다', ['stranger', '자리를 찾는 손님', '옆자리 손님']),
    s('뭘 먹을지 못 정하고 나오는 말마다 퇴짜를 놓는다', ['couple', '애인', '애인'], ['friend', '친구', '친구'], ['spouse', '배우자', '배우자']),
  ],
  '병원·약국': [
    s('배탈이 나서 진료를 받으며 어제 먹은 것을 설명한다', ['stranger', '환자', '의사']),
    s('약국에서 감기약을 사며 먹는 법을 묻는다', ['stranger', '손님', '약사'], ['regular', '단골손님', '약사']),
    s('치과에 가기 무서워서 핑계를 대며 미룬다', ['parent', '자녀', '부모'], ['spouse', '배우자', '배우자'], ['friend', '친구', '친구']),
    s('예약 시간이 지났는데 왜 안 부르는지 접수처에 묻는다', ['stranger', '환자', '접수 직원']),
    s('입원한 사람에게 병문안을 간다', ['friend', '문병 온 친구', '입원한 친구'], ['senior', '문병 온 부하 직원', '입원한 상사'], ['regular', '문병 온 이웃', '입원한 이웃']),
  ],
  '은행·돈': [
    s('은행에서 계좌를 새로 만든다', ['stranger', '손님', '은행 직원']),
    s('현금인출기가 카드를 삼켰다', ['stranger', '손님', '은행 직원']),
    s('빌려준 돈을 언제 갚을 건지 어렵게 말을 꺼낸다', ['friend', '돈을 빌려준 친구', '돈을 빌린 친구'], ['sibling', '돈을 빌려준 동생', '돈을 빌린 윗형제']),
    s('환전하며 환율과 수수료를 따져 본다', ['stranger', '손님', '환전소 직원']),
    s('생활비를 어디서 줄일지 의논한다', ['spouse', '배우자', '배우자'], ['friend', '룸메이트', '룸메이트']),
  ],
  '집 구하기': [
    s('셋방을 보러 가서 월세와 전기·수도 요금을 묻는다', ['stranger', '방을 보러 온 사람', '집주인'], ['stranger', '방을 보러 온 사람', '부동산 중개인']),
    s('에어컨이 고장 나서 빨리 고쳐 달라고 재촉한다', ['regular', '세입자', '집주인']),
    s('이사 나가며 보증금을 돌려받으려 한다', ['regular', '세입자', '집주인']),
    s('방을 같이 쓸 사람을 만나 생활 규칙을 맞춰 본다', ['stranger', '살고 있는 사람', '새로 들어올 사람']),
    s('물이 새서 수리 기사를 불렀는데 값이 생각보다 비싸다', ['stranger', '집에 사는 사람', '수리 기사']),
  ],
  '직장': [
    s('급한 일이 생겨 하루 쉬겠다고 말한다', ['senior', '직원', '팀장']),
    s('마감을 못 지켜서 사정을 설명한다', ['senior', '직원', '팀장']),
    s('첫 출근 날 회사 분위기와 점심 맛집을 알려 준다', ['senior', '새 직원', '선배 직원'], ['stranger', '새 직원', '동료 직원']),
    s('자기 일을 자꾸 떠넘기는 동료에게 한마디 한다', ['regular', '참아 온 동료', '일을 떠넘기는 동료']),
    s('면접에서 전 직장을 그만둔 까닭을 답한다', ['stranger', '지원자', '면접관']),
  ],
  '이웃': [
    s('밤마다 노랫소리가 커서 줄여 달라고 한다', ['regular', '잠 못 자는 이웃', '노래하는 이웃'], ['stranger', '새로 이사 온 이웃', '노래하는 이웃']),
    s('이사 와서 먹을 것을 들고 옆집에 인사한다', ['stranger', '새로 온 이웃', '옆집 이웃']),
    s('집 앞을 막은 오토바이나 차를 빼 달라고 한다', ['stranger', '집에 사는 사람', '차 주인']),
    s('집을 비우는 동안 화분과 고양이를 부탁한다', ['regular', '집을 비우는 이웃', '옆집 이웃'], ['friend', '집을 비우는 친구', '부탁받은 친구']),
    s('동네에 떠도는 소문을 주고받는다', ['regular', '이웃', '이웃'], ['friend', '동네 친구', '동네 친구']),
  ],
  '연애': [
    s('답장이 늦었다고 서운해한다', ['couple', '애인', '애인']),
    s('소개로 처음 만나 어색하게 서로를 알아 간다', ['date', '소개받은 사람', '소개받은 사람']),
    s('주말에 어디 갈지 정하며 티격태격한다', ['couple', '애인', '애인']),
    s('오래 알고 지낸 친구에게 좋아한다고 말한다', ['friend', '고백하는 친구', '고백받는 친구']),
    s('애인의 휴대폰에서 낯선 이름의 메시지를 봤다', ['couple', '의심하는 애인', '해명하는 애인']),
  ],
  '가족': [
    s('연락도 없이 늦게 들어왔다가 잔소리를 듣는다', ['parent', '자녀', '부모'], ['spouse', '늦게 온 배우자', '기다린 배우자']),
    s('설거지와 빨래를 누가 할지 서로 미룬다', ['sibling', '동생', '윗형제'], ['spouse', '배우자', '배우자']),
    s('휴대폰으로 사진 보내는 법을 알려 준다', ['grandparent', '손주', '조부모'], ['parent', '자녀', '부모']),
    s('다니던 일을 그만두고 다른 길로 가겠다고 말을 꺼낸다', ['parent', '자녀', '부모'], ['spouse', '배우자', '배우자']),
    s('부모님 생신을 어떻게 챙길지 의논한다', ['sibling', '동생', '윗형제'], ['spouse', '배우자', '배우자']),
  ],
  '전화': [
    s('식당에 전화해 자리를 예약했다가 인원을 바꾼다', ['stranger', '손님', '식당 직원']),
    s('잘못 걸린 전화인데 상대가 자꾸 아는 사람인 줄 안다', ['stranger', '전화한 사람', '전화받은 사람']),
    s('인터넷이 끊겨 고객센터에 전화한다', ['stranger', '고객', '상담원']),
    s('경품에 당첨됐다는 수상한 전화를 받는다', ['stranger', '전화한 사람', '의심하는 사람']),
    s('오랜만에 안부 전화를 한다', ['parent', '자녀', '부모'], ['grandparent', '손주', '조부모'], ['friend', '친구', '친구']),
  ],
  '관공서': [
    s('서류를 빠뜨려 창구에서 다시 오라는 말을 듣는다', ['stranger', '민원인', '창구 직원']),
    s('거주지 등록을 하러 가서 절차를 묻는다', ['stranger', '민원인', '창구 직원']),
    s('잃어버린 지갑을 신고한다', ['stranger', '신고하는 사람', '경찰']),
    s('교통 단속에 걸려 사정을 설명한다', ['stranger', '운전자', '교통경찰']),
    s('줄에서 새치기한 사람에게 따진다', ['stranger', '기다리던 사람', '새치기한 사람']),
  ],
  '길·교통': [
    s('택시가 돌아가는 것 같아 길을 확인한다', ['stranger', '승객', '택시 기사']),
    s('길을 잃어 지나가는 사람에게 묻는다', ['stranger', '길을 잃은 사람', '지나가던 사람']),
    s('길에서 가볍게 부딪쳐 누구 잘못인지 따진다', ['stranger', '운전자', '상대 운전자']),
    s('버스에서 내릴 곳을 지나친 것 같다', ['stranger', '승객', '옆자리 승객'], ['stranger', '승객', '버스 기사']),
    s('오토바이 타이어에 구멍이 나서 수리점에 끌고 간다', ['stranger', '운전자', '수리점 주인']),
  ],
  '배달·온라인 쇼핑': [
    s('배달 기사가 집을 못 찾아 전화한다', ['stranger', '배달 기사', '손님']),
    s('배달 온 음식에서 하나가 빠졌다', ['stranger', '손님', '음식점 주인']),
    s('택배를 대신 받아 달라고 부탁한다', ['regular', '부탁하는 이웃', '옆집 이웃'], ['senior', '후배', '선배']),
    s('온라인에서 산 옷이 안 맞아 바꾸려 한다', ['stranger', '손님', '온라인 판매자']),
    s('중고 물건을 직접 만나 살펴보고 산다', ['stranger', '사는 사람', '파는 사람']),
  ],
  '학교·학원': [
    s('수업에 빠진 까닭을 말하고 과제를 늦게 내게 해 달라고 한다', ['teacher', '학생', '선생님']),
    s('학원에 등록하며 반과 수강료를 묻는다', ['stranger', '수강생', '학원 직원']),
    s('조별 과제에서 아무것도 안 한 조원에게 따진다', ['friend', '화난 조원', '안 한 조원']),
    s('시험이 끝나고 답을 맞춰 보다 절망한다', ['friend', '같은 반 학생', '같은 반 학생']),
    s('외국어가 늘지 않아 공부 방법을 상담한다', ['teacher', '학생', '선생님'], ['senior', '후배', '선배']),
  ],
  '친구·모임': [
    s('약속에 한 시간 늦게 나타난다', ['friend', '늦은 친구', '기다린 친구']),
    s('오랜만에 만나 서로 못 알아볼 뻔한다', ['friend', '옛 친구', '옛 친구'], ['teacher', '졸업한 제자', '선생님']),
    s('모임에 못 간다고 핑계를 대는데 안 믿어 준다', ['friend', '친구', '친구'], ['senior', '후배', '선배']),
    s('노래방에서 서로 먼저 부르라고 떠민다', ['friend', '친구', '친구'], ['regular', '동료', '동료']),
    s('요즘 만나는 사람 이야기를 털어놓는다', ['friend', '친구', '친구'], ['sibling', '동생', '윗형제']),
  ],
  '미용·운동': [
    s('미용실에서 원하는 머리 모양을 설명한다', ['stranger', '손님', '미용사'], ['regular', '단골손님', '미용사']),
    s('머리가 생각보다 너무 짧게 잘렸다', ['stranger', '손님', '미용사']),
    s('헬스장에서 기구 쓰는 법을 배운다', ['stranger', '회원', '트레이너']),
    s('같이 운동하자고 꼬드기는데 상대는 귀찮아한다', ['friend', '친구', '친구'], ['spouse', '배우자', '배우자'], ['couple', '애인', '애인']),
    s('마사지를 받으며 세기를 조절해 달라고 한다', ['stranger', '손님', '마사지사']),
  ],
  '여행·숙박': [
    s('호텔에 도착했는데 예약이 안 되어 있다고 한다', ['stranger', '손님', '호텔 직원']),
    s('방이 시끄러워서 다른 방으로 바꿔 달라고 한다', ['stranger', '손님', '호텔 직원']),
    s('오토바이를 빌리며 보증금과 흠집을 확인한다', ['stranger', '손님', '대여점 주인']),
    s('사진을 찍어 달라고 부탁하다가 말을 튼다', ['stranger', '여행객', '다른 여행객']),
    s('짐이 무거워 공항에서 추가 요금을 내라고 한다', ['stranger', '승객', '항공사 직원']),
  ],
  '명절·경조사': [
    s('명절에 결혼은 언제 하느냐는 말을 듣는다', ['parent', '결혼 안 한 자녀', '부모'], ['grandparent', '결혼 안 한 손주', '조부모']),
    s('결혼식 축의금을 얼마 낼지 의논한다', ['friend', '친구', '친구'], ['spouse', '배우자', '배우자'], ['regular', '동료', '동료']),
    s('상대의 생일을 깜빡 잊었다', ['couple', '생일을 잊은 애인', '생일인 애인'], ['friend', '생일을 잊은 친구', '생일인 친구']),
    s('장례식장에서 위로의 말을 건넨다', ['friend', '조문 온 친구', '상을 당한 친구'], ['senior', '조문 온 부하 직원', '상을 당한 상사']),
    s('새집에 놀러 가서 선물을 건네고 집을 구경한다', ['friend', '놀러 온 친구', '집들이하는 친구'], ['senior', '놀러 온 후배', '집들이하는 선배']),
  ],
};

const TIE_LABEL: Record<Tie, string> = {
  stranger: '처음 본 사이',
  regular: '얼굴을 아는 사이',
  friend: '동갑 친구',
  date: '소개로 처음 만난 사이',
  couple: '연인',
  spouse: '부부',
  senior: '윗사람과 아랫사람',
  teacher: '선생님과 제자',
  sibling: '형제자매',
  parent: '부모와 자녀',
  grandparent: '조부모와 손주',
};

// Age of the first role, and how many years older the second one is. No gap: both ages are drawn on their own.
const TIE_AGES: Record<Tie, { age: [number, number]; gap?: [number, number] }> = {
  stranger: { age: [20, 60] },
  regular: { age: [20, 60] },
  friend: { age: [20, 45], gap: [0, 0] },
  date: { age: [22, 35], gap: [0, 5] },
  couple: { age: [20, 35], gap: [0, 5] },
  spouse: { age: [28, 58], gap: [0, 6] },
  senior: { age: [22, 38], gap: [5, 14] },
  teacher: { age: [18, 24], gap: [10, 30] },
  sibling: { age: [18, 35], gap: [2, 8] },
  parent: { age: [18, 35], gap: [23, 33] },
  grandparent: { age: [18, 28], gap: [45, 55] },
};

// Jobs and parts that would be odd at any age.
const ROLE_AGES: Record<string, [number, number]> = {
  '의사': [30, 60], '약사': [26, 60], '집주인': [32, 60], '부동산 중개인': [25, 60], '수리 기사': [24, 60],
  '식당 주인': [28, 60], '음식점 주인': [28, 60], '옷 가게 주인': [25, 60], '수리점 주인': [25, 60], '대여점 주인': [25, 60],
  '택시 기사': [25, 60], '버스 기사': [28, 60], '경찰': [24, 55], '교통경찰': [24, 55], '트레이너': [22, 40],
  '편의점 직원': [18, 35], '상담원': [21, 45], '항공사 직원': [23, 45],
  '지원자': [22, 35], '면접관': [35, 60], '새 직원': [22, 32],
  // Close enough in age to say anh/chị and em, as people at one company do.
  '동료': [24, 38], '동료 직원': [24, 36], '참아 온 동료': [24, 38], '일을 떠넘기는 동료': [24, 38],
  '화난 조원': [19, 24], '같은 반 학생': [18, 24], '졸업한 제자': [24, 35],
  '결혼 안 한 자녀': [25, 35], '결혼 안 한 손주': [25, 30],
};

type Random = () => number;
const between = ([min, max]: [number, number], random: Random) => min + Math.floor(random() * (max - min + 1));
const oneOf = <T,>(list: T[], random: Random): T => list[Math.floor(random() * list.length)];

// A group rests for this many picks after it was used.
const GROUP_REST = 12;

/** Picks a scene and its two people. `recent`: scenes used before, newest first; they are avoided. */
export function pickSituation(recent: string[] = [], random: Random = Math.random): Picked {
  const used = new Set(recent);
  const resting = new Set(recent.slice(0, GROUP_REST));
  const groups = Object.entries(SITUATIONS).map(([group, all]) => ({
    group,
    fresh: all.filter(x => !used.has(x.scene)),
    resting: all.some(x => resting.has(x.scene)),
  })).filter(g => g.fresh.length > 0);
  // Every scene is in `recent`: then any scene will do.
  if (groups.length === 0) return pickSituation([], random);

  const rested = groups.filter(g => !g.resting);
  const open = rested.length > 0 ? rested : groups;
  // The groups with the most scenes left were used least, so all groups come round evenly.
  const most = Math.max(...open.map(g => g.fresh.length));
  const { group, fresh } = oneOf(open.filter(g => g.fresh.length === most), random);
  const { scene, casts } = oneOf(fresh, random);
  const [tie, roleA, roleB] = oneOf(casts, random);

  const { age, gap } = TIE_AGES[tie];
  const ageA = between(ROLE_AGES[roleA] ?? age, random);
  const ageB = gap ? ageA + between(gap, random) : between(ROLE_AGES[roleB] ?? age, random);
  const gender = (): Person['gender'] => (random() < 0.5 ? 'male' : 'female');
  let a: Person = { role: roleA, age: ageA, gender: gender() };
  let b: Person = { role: roleB, age: ageB, gender: gender() };
  if (tie === 'couple' || tie === 'date' || tie === 'spouse') {
    // anh/em between lovers: a man and a woman, the man not younger. Either one may have either part.
    const [roleF, roleM] = random() < 0.5 ? [roleA, roleB] : [roleB, roleA];
    a = { role: roleF, age: ageA, gender: 'female' };
    b = { role: roleM, age: ageB, gender: 'male' };
  }
  // Either one may speak first.
  if (random() < 0.5) [a, b] = [b, a];
  return { group, scene, tie, a, b };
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

  // The police are "anh/chị" even when they are the younger ones, and answer in kind.
  const police = [self, other].find(p => /경찰$/.test(p.role));
  const citizen = police === self ? other : self;
  if (police && police.age - citizen.age < 3) return { self: 'tôi', other: brotherSister(male) };

  // Everyone else goes by the age gap.
  const byAge =
    older >= 30 ? { self: 'cháu 또는 con', other: 'bác' }
    : older >= 15 ? { self: 'cháu 또는 con', other: uncleAunt(male) }
    : older >= 3 ? { self: 'em', other: brotherSister(male) }
    : older > -3 ? (Math.min(self.age, other.age) < 30 ? { self: 'mình', other: 'bạn' } : { self: 'tôi', other: brotherSister(male) })
    : older > -15 ? { self: brotherSister(selfMale), other: 'em' }
    : older > -30 ? { self: uncleAunt(selfMale), other: 'cháu 또는 con' }
    : { self: 'bác', other: 'cháu 또는 con' };
  return other.role === '의사' ? { ...byAge, other: 'bác sĩ' } : byAge;
}

const describe = (p: Person) => `${p.role}, ${p.age}세 ${p.gender === 'male' ? '남성' : '여성'}`;

/** The scene as the "input" of the dialogue prompt. */
export function situationPrompt({ scene, tie, a, b }: Picked, language: string): string {
  const lines = [
    `${scene}.`,
    `A는 ${describe(a)}. B는 ${describe(b)}. 사이: ${TIE_LABEL[tie]}. 역할·나이·성별·사이를 이대로 지키고, 말투도 여기에 맞춘다.`,
  ];
  if (language === 'Vietnamese') {
    const ab = vietnameseCall(a, b, tie);
    const ba = vietnameseCall(b, a, tie);
    lines.push(`호칭: A는 자기를 ${ab.self}, 상대를 ${ab.other}라고 한다. B는 자기를 ${ba.self}, 상대를 ${ba.other}라고 한다. '또는'이 있으면 하나를 골라 두 사람이 짝을 맞추고(tao-mày, tớ-cậu, mình-bạn) 끝까지 바꾸지 않는다.`);
  }
  lines.push('장소·물건·제도는 이 말을 쓰는 나라의 실제 생활에 맞추고, 구체적인 사정과 두 사람의 성격은 새로 지어낸다. 다정해도 되고 다투어도 된다. 교과서 말투가 아니라 현지인이 실제로 쓰는 표현과 슬랭, 자연스러운 흐름으로 쓴다.');
  return lines.join(' ');
}
