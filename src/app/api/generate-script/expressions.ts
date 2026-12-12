// The words the user wants to learn: how the model is asked for them, and whether the script really has them.
import { SchemaType } from '@google/generative-ai';
import { UsedExpression, findExpression, isKorean } from '../../../utils/expressions';

/** What the model says it wrote for the expressions given in Korean. */
export interface ExpressionReport { number?: number; used?: string }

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

/** The part of the request about the expressions; empty when there are none. `missed`: left out of the last try. */
export function expressionPrompt(expressions: string[], { makesScene = false, monologue = false, missed = [] as string[] } = {}): string {
  if (expressions.length === 0) return '';
  const rules = [
    '사용자가 외우려고 적은 말이다. 하나도 빠짐없이 대사(`text`)에 적어도 한 번씩 쓴다. 한 줄에 둘 이상 몰아넣지 않는다. 대사에서 그 말의 뜻을 설명하지 않는다.',
    '표현을 문장에 끼워 맞추지 말고, 현지인이 그 말을 실제로 하는 순간을 만들어 그 자리에 쓴다. 평서문인 표현을 묻는 문장 속에 넣지 않는다. 그것만으로 한마디가 되는 표현은 앞뒤에 말을 붙이지 않고 따로 말하게 한다. 앞뒤 말과 이어졌을 때 문법과 뜻이 맞아야 한다.',
    '적힌 뜻과 모양을 그대로 쓴다. 낱말, 순서, 성조, 시제를 바꾸지 않고 한 대사 안에 이어서 쓴다. 첫 글자의 대문자와 문장 부호만 달라도 된다. `~`나 `...`, `one\'s`, `sb`, `sth`, 맨 앞의 `be`처럼 사전에서 쓰는 자리 표시만 장면에 맞는 말로 바꾼다.',
    '호칭이나 지역 말씨가 이 대화와 달라도 적힌 말을 고치지 않는다. 표현이 다른 규칙과 부딪치면 표현이 먼저다. 다른 지역 말이면 그 말을 하는 사람을 그 지역 출신으로 한다.',
    '번역(`translation`)에는 표현의 실제 뜻이 드러나게 한다.',
  ];
  // "mày điên à" from a passenger to the driver: the words were there, the talk made no sense (trial of 2026-12-12).
  const quoted = '상대에게 던지지 말고, 다른 사람이 한 말을 옮기거나 다른 사람에게 할 말로 꺼낸다.';
  rules.push(makesScene
    ? `표현이 정해 준 두 사람의 사이나 나이에서 나올 수 없는 말이면, 그 말이 자연스러운 사이와 나이로 바꾸고 호칭도 거기에 맞춰 하나로 정해 끝까지 지킨다. 그래도 상대에게 할 수 없는 표현이 남으면 ${quoted}`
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
 * so there the model's word for the meaning is taken, but the words it names must really be in a line.
 */
export function checkExpressions(
  expressions: string[], script: { text: string }[], report: ExpressionReport[] | undefined,
): UsedExpression[] {
  const inScript = (words: string) => script.some(line => findExpression(line.text, words));
  return expressions.map((given, i) => {
    const used = isKorean(given)
      ? (Array.isArray(report) ? report : []).find(r => r?.number === i + 1)?.used?.trim()
      : given;
    return used && !isKorean(used) && inScript(used) ? { given, used } : { given };
  });
}

export const missedOf = (checked: UsedExpression[]) => checked.filter(e => !e.used).map(e => e.given);
