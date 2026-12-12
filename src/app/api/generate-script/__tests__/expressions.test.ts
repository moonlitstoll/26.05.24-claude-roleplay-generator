import { describe, it, expect } from 'vitest';
import { DIALOGUE_SCHEMA, SCENE_DIALOGUE_SCHEMA } from '../prompts';
import { checkExpressions, drawScene, expressionPrompt, missedOf, withExpressionPlan, withExpressionReport } from '../expressions';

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
  it('keeps a monologue long however few there are', () => {
    expect(expressionPrompt(['bó tay'], { monologue: true })).toContain('8~12줄');
    expect(expressionPrompt(['bó tay'])).not.toContain('8~12줄');
  });
  it('names what the last try left out', () => {
    expect(expressionPrompt(['bó tay', 'thôi kệ'], { missed: ['thôi kệ'] })).toContain('빠져 있었다. 이번에는 반드시 넣는다: "thôi kệ"');
  });
});

describe('without a topic', () => {
  const words = ['bó tay', '상관없다'];
  it('settles the meaning, then the scene and the people, then the lines', () => {
    const schema = withExpressionPlan(withExpressionReport(SCENE_DIALOGUE_SCHEMA, words));
    expect(schema.propertyOrdering).toEqual(['plan', 'candidates', 'people', 'situation', 'speakers', 'script', 'expressions']);
    expect([...schema.required].sort()).toEqual([...schema.propertyOrdering].sort());
    expect(Object.keys(schema.properties).sort()).toEqual([...schema.propertyOrdering].sort());
    expect(schema.properties.plan.items.propertyOrdering).toEqual(['number', 'when', 'words', 'meaning']);
    expect(SCENE_DIALOGUE_SCHEMA.required).not.toContain('plan');
    expect(withExpressionPlan(DIALOGUE_SCHEMA, true).propertyOrdering).toEqual(['plan', 'candidates', 'speakers', 'script']);
  });
  it('asks for those steps in that order', () => {
    const text = expressionPrompt(words, { scene: 3 });
    const at = ['`plan`:', '`words`:', '`candidates`:', '3번째로 쓴다', '`people`:', '`when`에 적은 때에만', '하나도 빠짐없이'].map(s => text.indexOf(s));
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(at[0]).toBeGreaterThan(0);
  });
  it('puts what does not fit the two people into the words of others', () => {
    expect(expressionPrompt(words, { scene: 1 })).toContain('가장 많이 맞는 사이로 정하고, 남은 표현은 상대에게 던지지 말고');
  });
  it('asks a monologue for no pair of people', () => {
    const text = expressionPrompt(words, { scene: 1, monologue: true });
    expect(text).toContain('말하는 사람과 이야깃거리');
    expect(text).not.toMatch(/`people`|두 사람/);
  });
  it('takes each of the scenes about equally often', () => {
    const times = [0, 0, 0, 0];
    for (let i = 0; i < 4000; i++) times[drawScene() - 1]++;
    expect(times.length).toBe(4);
    for (const n of times) expect(n).toBeGreaterThan(800);
  });
  it('asks for none of this with a topic', () => {
    expect(expressionPrompt(words)).not.toMatch(/`plan`|`candidates`|`people`/);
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
