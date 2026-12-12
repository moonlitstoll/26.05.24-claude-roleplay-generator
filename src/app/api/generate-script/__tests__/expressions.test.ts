import { describe, it, expect } from 'vitest';
import { DIALOGUE_SCHEMA, SCENE_DIALOGUE_SCHEMA } from '../prompts';
import { Direction, scenePrompt } from '../scene';
import { checkExpressions, expressionPrompt, missedOf, withExpressionReport } from '../expressions';

const script = [{ text: 'Trời ơi, bó tay luôn!' }, { text: 'Thôi kệ đi em.' }];

describe('asking for the expressions', () => {
  it('asks for nothing when none were typed', () => {
    expect(expressionPrompt([])).toBe('');
    expect(withExpressionReport(DIALOGUE_SCHEMA, [])).toBe(DIALOGUE_SCHEMA);
  });
  it('asks which words were used only for the ones in Korean', () => {
    expect(withExpressionReport(DIALOGUE_SCHEMA, ['bó tay'])).toBe(DIALOGUE_SCHEMA);
    expect(expressionPrompt(['bó tay'])).not.toContain('한국어');
    const schema = withExpressionReport(SCENE_DIALOGUE_SCHEMA, ['bó tay', '상관없다']);
    expect(schema.propertyOrdering).toEqual(['situation', 'speakers', 'script', 'expressions']);
    expect(schema.required).toContain('expressions');
    expect(SCENE_DIALOGUE_SCHEMA.required).not.toContain('expressions');
    expect(expressionPrompt(['bó tay', '상관없다'])).toContain('1. "bó tay"\n    2. "상관없다" (한국어)\n');
  });
  it('lets the two people change only when the model makes up the scene', () => {
    expect(expressionPrompt(['bó tay'], { makesScene: true })).toContain('두 사람의 사이');
    expect(expressionPrompt(['bó tay'])).not.toContain('두 사람의 사이');
  });
  it('keeps a monologue long however few there are', () => {
    expect(expressionPrompt(['bó tay'], { monologue: true })).toContain('8~12줄');
    expect(expressionPrompt(['bó tay'])).not.toContain('8~12줄');
  });
  it('names what the last try left out', () => {
    expect(expressionPrompt(['bó tay', 'thôi kệ'], { missed: ['thôi kệ'] })).toContain('빠져 있었다. 이번에는 반드시 넣는다: "thôi kệ"');
  });
});

describe('a made-up scene around the expressions', () => {
  const direction: Direction = {
    topic: { area: '이사', purpose: '흥정' }, hints: [], tie: 'friend', rough: false,
    a: { age: 25, gender: 'male' }, b: { age: 25, gender: 'male' },
  };
  it('puts them before the hints', () => {
    const text = scenePrompt(direction, [], 'Vietnamese', 'north', true);
    expect(text).toContain('이야기의 중심은 실마리가 아니라 아래 [넣을 표현]');
    expect(text).not.toContain('이야기의 중심이 될 것을 하나 고르고');
  });
  it('says nothing about them otherwise', () => {
    for (const d of [direction, { ...direction, topic: undefined }]) expect(scenePrompt(d, [], 'Vietnamese')).not.toContain('넣을 표현');
  });
});

describe('checking the script', () => {
  it('looks up what was typed in the language itself, whatever the model says', () => {
    expect(checkExpressions(['Bó tay', 'bỏ tay'], script, [{ number: 2, used: 'bó tay' }]))
      .toEqual([{ given: 'Bó tay', used: 'Bó tay' }, { given: 'bỏ tay' }]);
  });
  it('takes the words the model names for Korean, but only if they are in a line', () => {
    const korean = ['bó tay', '상관없다', '큰일 났다', '포기하다', 'bó tay: 두 손 들다', '괜찮다'];
    const checked = checkExpressions(korean, script, [
      { number: 2, used: ' thôi kệ ' }, { number: 3, used: 'chết rồi' }, { number: 4, used: '포기하다' }, { number: 5, used: 'bó tay' },
    ]);
    expect(checked.map(c => c.used)).toEqual(['bó tay', 'thôi kệ', undefined, undefined, 'bó tay', undefined]);
    expect(missedOf(checked)).toEqual(['큰일 났다', '포기하다', '괜찮다']);
  });
  it('counts Korean as left out when the model names nothing', () => {
    expect(missedOf(checkExpressions(['상관없다'], script, undefined))).toEqual(['상관없다']);
  });
});
