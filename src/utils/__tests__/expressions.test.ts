import { describe, it, expect } from 'vitest';
import { expressionLimit, expressionProblem, findExpression, isEnglish, markExpressions, parseExpressions } from '../expressions';

const has = (line: string, expression: string) => findExpression(line, expression) !== null;
const shown = (line: string, expression: string) => findExpression(line, expression)?.map(([a, b]) => line.slice(a, b));

describe('reading the box', () => {
  it('splits on commas and lines', () => {
    expect(parseExpressions('bó tay, 어쩔 수 없다\n\n  để   mình xem ,, 、thôi')).toEqual(['bó tay', '어쩔 수 없다', 'để mình xem', 'thôi']);
    expect(parseExpressions(' \n , ')).toEqual([]);
  });
  it('drops list marks, quotes and empty places', () => {
    expect(parseExpressions('1. bó tay\n- "no way"\n• thôi\n~, ...')).toEqual(['bó tay', 'no way', 'thôi']);
    expect(parseExpressions('24 hours, 3.5')).toEqual(['24 hours', '3.5']);
  });
  it('counts the same one once, but keeps words that differ in tone', () => {
    expect(parseExpressions('Bó tay, bó tay!, ma, má')).toEqual(['Bó tay', 'ma', 'má']);
  });
});

describe('how many fit', () => {
  it('is one to a line', () => {
    expect([0, 1, 3, 5].map(expressionLimit)).toEqual([8, 2, 6, 10]);
  });
  it('says so before anything is made', () => {
    const six = Array.from({ length: 6 }, (_, i) => `từ ${i}`);
    expect(expressionProblem([], 3)).toBeNull();
    expect(expressionProblem(six, 3)).toBeNull();
    expect(expressionProblem([...six, 'bảy'], 3)).toBe('주고받기 3번(6줄)에는 표현을 6개까지 넣을 수 있어요 (지금 7개)');
    expect(expressionProblem([...six, 'a', 'b', 'c'], 0)).toBe('독백에는 표현을 8개까지 넣을 수 있어요 (지금 9개)');
    expect(expressionProblem(['a'.repeat(101)], 3)).toContain('100자');
  });
});

describe('finding an expression in a line', () => {
  it('does not mind capitals, punctuation and spaces', () => {
    expect(has('Bó tay! Anh chịu.', 'bó tay')).toBe(true);
    expect(has('Thôi, bó tay rồi.', 'thôi bó tay')).toBe(true);
    expect(has('Did you check-in yet?', 'check in')).toBe(true);
    expect(has('Thanks a lot.', 'alot')).toBe(true);
    expect(has('I’m, like, fed up.', "i'm like fed up")).toBe(true);
  });
  it('tells Vietnamese tones and letters apart', () => {
    expect(has('Con ma kìa!', 'má')).toBe(false);
    expect(has('Bỏ tay ra!', 'bó tay')).toBe(false);
    expect(has('Cô dâu đẹp quá.', 'đâu')).toBe(false);
    expect(has('Mua ở đâu?', 'mùa')).toBe(false);
  });
  it('takes both ways of typing the same letters', () => {
    expect(has('Bó tay rồi.'.normalize('NFD'), 'bó tay')).toBe(true);
    expect(has('Cả nhà hòa thuận.', 'hoà thuận')).toBe(true);
    expect(has('Chuyện của em.', 'của')).toBe(true);
  });
  it('finds whole words only', () => {
    expect(has('Anh ăn chưa?', 'an')).toBe(false);
    expect(has("I can't.", 'can')).toBe(false);
    expect(has('Không có ai.', 'khôn')).toBe(false);
  });
  it('keeps the order and the Vietnamese words as typed', () => {
    expect(has('The ice broke.', 'break the ice')).toBe(false);
    expect(has('Tay bó rồi.', 'bó tay')).toBe(false);
    expect(has('Bó tays rồi.', 'bó tay')).toBe(false);
  });
  it('lets an English verb change with the time and the person', () => {
    expect(shown('I finally made up my mind.', "make up one's mind")).toEqual(['made up', 'mind']);
    expect(shown('We broke the ice.', 'break the ice')).toEqual(['broke the ice']);
    expect(has('She gives up too easily.', 'give up')).toBe(true);
    expect(has('He stopped by yesterday.', 'stop by')).toBe(true);
    expect(has("We're running out of milk.", 'run out of')).toBe(true);
    expect(has('She was fed up with it.', 'be fed up with')).toBe(true);
    expect(has('It worried me.', 'worry')).toBe(true);
    expect(has("I can't.", 'can')).toBe(false);
  });
  it('tells English from Vietnamese', () => {
    expect(['make up one\'s mind', 'not only ~ but also ~', 'No way!'].every(isEnglish)).toBe(true);
    expect(['bó tay', 'đi đâu', '포기하다', 'give up: 포기하다', '~'].some(isEnglish)).toBe(false);
  });
  it('lets dictionary places be filled in', () => {
    expect(shown('Không chỉ rẻ mà còn ngon nữa.', 'không chỉ ~ mà còn ~')).toEqual(['Không chỉ', 'mà còn']);
    expect(has('Mà còn rẻ, không chỉ ngon.', 'không chỉ ... mà còn')).toBe(false);
    expect(shown('Make up your mind!', "make up one's mind")).toEqual(['Make up', 'mind']);
    expect(shown("I'm fed up with this.", 'be fed up with')).toEqual(['fed up with']);
    expect(shown('Just be careful.', 'be careful')).toEqual(['be careful']);
    expect(has('Bét nhất là vậy.', 'be bét')).toBe(false);
  });
});

describe('marking them in a line', () => {
  it('cuts the line without losing a letter', () => {
    const line = 'Ừ thì... bó tay, thôi kệ!';
    const pieces = markExpressions(line, [{ given: '상관없다', used: 'thôi kệ' }, { given: 'bó tay', used: 'bó tay' }, { given: 'tay', used: 'tay' }, { given: '없음' }])!;
    expect(pieces.map(p => p.text).join('')).toBe(line);
    expect(pieces.filter(p => p.marked).map(p => p.text)).toEqual(['bó tay', 'thôi kệ']);
  });
  it('gives nothing for a line without them', () => {
    expect(markExpressions('Chào em.', [{ given: 'bó tay', used: 'bó tay' }, { given: '없음' }])).toBeNull();
  });
});
