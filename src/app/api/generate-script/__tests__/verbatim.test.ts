import { describe, it, expect } from 'vitest';
import { alteredSentences } from '../verbatim';

const lines = (...texts: string[]) => texts.map(text => ({ text }));

describe('sentence analysis: what came back against what was typed', () => {
  const typed = 'Chào em! Em ăn cơm chưa?\nAnh đang đợi ở quán.';
  it('the same text, cut and spaced in another way: nothing to report', () => {
    expect(alteredSentences(typed, lines('Chào em!', 'Em ăn cơm chưa?', 'Anh đang đợi ở quán.'))).toEqual([]);
    expect(alteredSentences(typed.normalize('NFD'), lines('chào em', 'Em ăn cơm chưa', 'Anh đang  đợi ở quán'))).toEqual([]);
  });
  it('a sentence left out, and one with a word changed', () => {
    expect(alteredSentences(typed, lines('Chào em!', 'Anh đang chờ ở quán.'))).toEqual(['Em ăn cơm chưa', 'Anh đang đợi ở quán']);
  });
  it('speaker names, numbers and bullets in front of a line are not part of it', () => {
    expect(alteredSentences('A: Hi there.\n2. How are you?\n- Fine, thanks.', lines('Hi there.', 'How are you?', 'Fine, thanks.'))).toEqual([]);
  });
  it('nor are the speakers\' names', () => {
    expect(alteredSentences('Lan: Chào mẹ.\nMẹ: Con ăn cơm chưa?\nAnh Nam: Chào cô.', lines('Chào mẹ.', 'Con ăn cơm chưa?', 'Chào cô.'))).toEqual([]);
  });
  it('a word inside another word does not count as there', () => {
    expect(alteredSentences('I can', lines('I cannot'))).toEqual(['I can']);
  });
  it('Korean is translated first, so it is not compared', () => {
    expect(alteredSentences('밥 먹었어?', lines('Em ăn cơm chưa?'))).toEqual([]);
  });
});
