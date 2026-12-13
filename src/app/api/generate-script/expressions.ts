// The words the user wants to learn: how the model is asked for them, and whether the script really has them.
import { SchemaType } from '@google/generative-ai';
import { UsedExpression, findExpression, isEnglish, isKorean } from '../../../utils/expressions';

/** What the model says it wrote for the expressions given in Korean. */
export interface ExpressionReport { number?: number; used?: string }
/** What the model settled before the lines, without a topic (withExpressionPlan). */
export interface ExpressionPlan { number?: number; words?: string }

const REPORT_SCHEMA = {
  type: SchemaType.ARRAY,
  description: 'One item for each expression marked (한국어)',
  items: {
    type: SchemaType.OBJECT,
    properties: {
      number: { type: SchemaType.INTEGER, description: 'The number of the expression in the list' },
      used: { type: SchemaType.STRING, description: 'The words used for it, copied exactly from the script' },
    },
    required: ['number', 'used'],
  },
};

/**
 * Expressions written in the language itself are looked up in the script, so nothing more is asked of the model.
 * For the ones written in Korean it also has to say which words it chose, after writing the lines.
 */
export function withExpressionReport<T extends { properties: object; required: string[]; propertyOrdering?: string[] }>(
  schema: T, expressions: string[],
): T {
  if (!expressions.some(isKorean)) return schema;
  return {
    ...schema,
    properties: { ...schema.properties, expressions: REPORT_SCHEMA },
    required: [...schema.required, 'expressions'],
    propertyOrdering: [...(schema.propertyOrdering ?? schema.required), 'expressions'],
  };
}

const text = (description: string) => ({ type: SchemaType.STRING, description });

/**
 * Without a topic the model settles things in this order: what each expression means and when people say it,
 * a few scenes where that happens, the two people, and only then the lines. Asked only afterwards which words it had
 * used for Korean, it named words that meant something else (trial of 2026-12-12).
 */
export function withExpressionPlan<T extends { properties: object; required: string[]; propertyOrdering?: string[] }>(
  schema: T, monologue = false,
): T {
  const plan = {
    plan: {
      type: SchemaType.ARRAY,
      description: 'One item for every expression, settled before anything else',
      items: {
        type: SchemaType.OBJECT,
        properties: {
          number: { type: SchemaType.INTEGER, description: 'The number of the expression in the list' },
          when: text('Who says it to whom, about what, with what feeling. In Korean'),
          words: text('The words to use in the script, in the target language'),
          meaning: text('What those words really mean, in Korean'),
        },
        required: ['number', 'when', 'words', 'meaning'],
        propertyOrdering: ['number', 'when', 'words', 'meaning'],
      },
    },
    candidates: { type: SchemaType.ARRAY, description: `${SCENES} different scenes, a short Korean phrase each`, items: { type: SchemaType.STRING } },
    ...(!monologue && { people: text('The two people and how they address each other, one line in Korean') }),
  };
  const first = Object.keys(plan);
  return {
    ...schema,
    properties: { ...plan, ...schema.properties },
    required: [...first, ...schema.required],
    propertyOrdering: [...first, ...(schema.propertyOrdering ?? schema.required)],
  };
}

const SCENES = 4;
/**
 * Which of the scenes the model thinks of is written this time. The first one that comes to mind is nearly always
 * the same, and a hint drawn here could clash with the expressions; a place in the model's own list cannot.
 */
export const drawScene = (random: () => number = Math.random) => 1 + Math.floor(random() * SCENES);

const stepRules = (scene: number, monologue: boolean) => [
  '`plan`: 대사를 떠올리기 전에 표현마다 하나씩 먼저 정한다. `when`에는 그 말을 본디 누가 누구에게, 어떤 일이 있을 때, 어떤 마음으로 하는지 적는다. 관용구는 어떤 때 쓰고 어떤 때는 안 쓰는지까지 적는다. `words`에는 대사에 쓸 말을, `meaning`에는 그 말의 실제 뜻을 한국어로 적는다.',
  '`words`: 외국어로 적힌 표현은 적힌 그대로 쓴다. (한국어)라고 표시한 것은 현지인이 실제로 하는 말 가운데 뜻이 가장 가까운 것을 고른다. 누가 무엇을 하는지, 하는 쪽인지 당하는 쪽인지, 좋은 느낌인지 나쁜 느낌인지까지 적힌 한국어와 같아야 한다.',
  `\`candidates\`: 표현이 모두 \`when\`대로 저절로 나올 상황을 ${SCENES}가지 떠올려 20자 안쪽으로 적는다. ${monologue ? '말하는 사람과 이야깃거리가' : '두 사람의 사이와 장소와 용건이'} 서로 뚜렷이 달라야 한다. 이번 대본은 그중 ${scene}번째로 쓴다.`,
  ...(monologue ? [] : ['`people`: 그 상황의 두 사람을 한 줄로 정한다. 나이, 성별, 사이와 서로 부르는 호칭을 적고 대사에서 그대로 지킨다.']),
  '대사에서는 표현을 `when`에 적은 때에만, `words`에 정한 말로 쓴다.',
];

/**
 * The part of the request about the expressions; empty when there are none. `scene`: there is no topic, and the model
 * writes this one of the scenes it thinks of (drawScene). `missed`: left out of the last try.
 */
export function expressionPrompt(
  expressions: string[], { scene, monologue = false, missed = [] }: { scene?: number; monologue?: boolean; missed?: string[] } = {},
): string {
  if (expressions.length === 0) return '';
  const rules = [
    ...(scene ? stepRules(scene, monologue) : []),
    '사용자가 외우려고 적은 말이다. 하나도 빠짐없이 대사(`text`)에 적어도 한 번씩 쓴다. 한 줄에 둘 이상 몰아넣지 않는다. 대사에서 그 말의 뜻을 설명하지 않는다.',
    '표현을 문장에 끼워 맞추지 말고, 현지인이 그 말을 실제로 하는 순간을 만들어 그 자리에 쓴다. 평서문인 표현을 묻는 문장 속에 넣지 않는다. 그것만으로 한마디가 되는 표현은 앞뒤에 말을 붙이지 않고 따로 말하게 한다. 앞뒤 말과 이어졌을 때 문법과 뜻이 맞아야 한다.',
    expressions.some(isEnglish)
      // "I finally make up my mind": told to keep the tense, the model broke the grammar (trial of 2026-12-13).
      ? '적힌 뜻과 모양을 그대로 쓴다. 낱말, 순서, 성조를 바꾸지 않고 한 대사 안에 이어서 쓴다. 첫 글자의 대문자와 문장 부호만 달라도 된다. 영어 동사만은 문법에 맞게 시제와 인칭에 따라 바꾼다(make → made, makes). `~`나 `...`, `one\'s`, `sb`, `sth`, 맨 앞의 `be`처럼 사전에서 쓰는 자리 표시만 장면에 맞는 말로 바꾼다.'
      : '적힌 뜻과 모양을 그대로 쓴다. 낱말, 순서, 성조, 시제를 바꾸지 않고 한 대사 안에 이어서 쓴다. 첫 글자의 대문자와 문장 부호만 달라도 된다. `~`나 `...`, `one\'s`, `sb`, `sth`, 맨 앞의 `be`처럼 사전에서 쓰는 자리 표시만 장면에 맞는 말로 바꾼다.',
    '호칭이나 지역 말씨가 이 대화와 달라도 적힌 말을 고치지 않는다. 표현이 다른 규칙과 부딪치면 표현이 먼저다. 다른 지역 말이면 그 말을 하는 사람을 그 지역 출신으로 한다.',
    '번역(`translation`)에는 표현의 실제 뜻이 드러나게 한다.',
  ];
  // "mày điên à" from a passenger to the driver: the words were there, the talk made no sense (trial of 2026-12-12).
  const quoted = '상대에게 던지지 말고, 다른 사람이 한 말을 옮기거나 다른 사람에게 할 말로 꺼낸다.';
  rules.push(scene && !monologue
    ? `모든 표현을 서로에게 할 수 있는 사이로 정한다. 그런 사이가 없으면 가장 많이 맞는 사이로 정하고, 남은 표현은 ${quoted}`
    : `상대에게 할 수 없는 말이면(손님이 점원에게 하는 욕이나 사랑 고백) ${quoted}`);
  if (monologue) rules.push('표현이 없는 문장이 더 많아야 한다. 표현의 수와 상관없이 8~12줄을 쓴다.');
  if (expressions.some(isKorean)) {
    rules.push(
      '(한국어)라고 표시한 것은 한국어를 그대로 쓰지 말고, 그 뜻으로 현지인이 실제로 하는 말로 바꿔 쓴다. 외국어와 한국어가 함께 적혀 있으면 한국어는 뜻풀이이니 외국어 쪽을 쓴다.',
      '적힌 한국어를 번역에 그대로 붙이지 말고 그 대사의 말투에 맞춘다.',
      '`expressions`: (한국어)라고 표시한 것마다 번호(`number`)와, 그 뜻으로 대사에 쓴 말(`used`)을 대사에서 그대로 베껴 적는다. 문장 전체가 아니라 그 뜻에 해당하는 말만 적는다.',
    );
  }
  if (missed.length > 0) rules.push(`앞서 만든 대본에는 다음이 빠져 있었다. 이번에는 반드시 넣는다: ${missed.map(m => `"${m}"`).join(', ')}`);

  return `
    **[넣을 표현]**
${expressions.map((e, i) => `    ${i + 1}. "${e}"${isKorean(e) ? ' (한국어)' : ''}`).join('\n')}

${rules.map(r => `    - ${r}`).join('\n')}
  `;
}

/**
 * Which expressions the script has. What was typed in the language itself is looked up as typed. Korean cannot be,
 * so there the model's word for the meaning is taken, but the words it names must really be in a line. The words it
 * settled before the lines come first: the report it writes after them once listed every expression, so each Korean
 * one was matched with the next one's words (trial of 2026-12-13). Words that are another typed expression are not
 * taken for a Korean one either, unless they are written beside it ("bó tay: 두 손 들다").
 */
export function checkExpressions(
  expressions: string[], script: { text: string }[], report: ExpressionReport[] | undefined, plan?: ExpressionPlan[],
): UsedExpression[] {
  const inScript = (words: string) => script.some(line => findExpression(line.text, words));
  const typed = expressions.filter(e => !isKorean(e));
  const isOther = (words: string, given: string) => !findExpression(given, words) && typed.some(e => findExpression(words, e));
  const said = (list: { number?: number; words?: string; used?: string }[] | undefined, n: number) =>
    (Array.isArray(list) ? list : []).filter(r => r?.number === n).map(r => (r.words ?? r.used)?.trim());
  return expressions.map((given, i) => {
    const used = isKorean(given)
      ? [...said(plan, i + 1), ...said(report, i + 1)].find(w => w && !isKorean(w) && !isOther(w, given) && inScript(w))
      : given;
    return used && !isKorean(used) && inScript(used) ? { given, used } : { given };
  });
}

export const missedOf = (checked: UsedExpression[]) => checked.filter(e => !e.used).map(e => e.given);
