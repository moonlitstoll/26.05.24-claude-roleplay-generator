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
  it('several speakers on one line, with or without a full stop between them', () => {
    expect(alteredSentences('A: Hello. B: Hi, how are you? Lan: Fine.', lines('Hello.', 'Hi, how are you?', 'Fine.'))).toEqual([]);
    expect(alteredSentences('A: Xin chào B: Chào chị', lines('Xin chào', 'Chào chị'))).toEqual([]);
    expect(alteredSentences('1. Hi there. 2. How are you?', lines('Hi there.', 'How are you?'))).toEqual([]);
  });
  it('a speaker called by up to four words, or by a number', () => {
    expect(alteredSentences('Nhân viên lễ tân: Xin chào\nNgười 2: Chào em', lines('Xin chào', 'Chào em'))).toEqual([]);
  });
  it('a name or a number on a line of its own, and a number with a colon', () => {
    expect(alteredSentences('A:\nXin chào\nB:\nChào chị', lines('Xin chào', 'Chào chị'))).toEqual([]);
    expect(alteredSentences('Lan: \nXin chào\nNhân viên lễ tân:\nChào chị', lines('Xin chào', 'Chào chị'))).toEqual([]);
    expect(alteredSentences('1.\nXin chào\n2.\nCảm ơn', lines('Xin chào', 'Cảm ơn'))).toEqual([]);
    expect(alteredSentences('1: Xin chào\n2: Cảm ơn', lines('Xin chào', 'Cảm ơn'))).toEqual([]);
    expect(alteredSentences('1: Xin chào\n2:\nCảm ơn nhé', lines('Xin chào', 'Cảm ơn'))).toEqual(['Cảm ơn nhé']);
    expect(alteredSentences('1: Xin chào\n2: Chào em\n1: Khoẻ không?\n2: Khoẻ', lines('Xin chào', 'Chào em', 'Khoẻ không?', 'Khoẻ'))).toEqual([]);
    expect(alteredSentences('Em bao nhiêu tuổi?\n25.\nCòn anh?\n30.', lines('Em bao nhiêu tuổi?', 'Còn anh?'))).toEqual(['25', '30']);
    expect(alteredSentences('7:30\nVề nhà', lines('Về nhà'))).toEqual(['7:30']);
  });
  it('the times of a subtitle', () => {
    const typed = '[00:12] Hello there\n00:15 Bye\n(1:02:03) A: See you\n00:00:01,000 --> 00:00:04,000\nTake care';
    expect(alteredSentences(typed, lines('Hello there', 'Bye', 'See you', 'Take care'))).toEqual([]);
    expect(alteredSentences('1\n00:00:01,000 --> 00:00:04,000\nHi\n\n2\n00:00:05,000 --> 00:00:06,000\nBye', lines('Hi', 'Bye'))).toEqual([]);
  });
  it('the two ways to place a tone mark are the same word, another tone is not', () => {
    expect(alteredSentences('Hoà đi học. Thuý khoẻ không?', lines('Hòa đi học.', 'Thúy khỏe không?'))).toEqual([]);
    expect(alteredSentences('Hoà đi học', lines('Hóa đi học'))).toEqual(['Hoà đi học']);
  });
  it('a sentence changed behind a name or a time is still reported', () => {
    expect(alteredSentences('A: Hello. B: Hi, how are you?', lines('Hello.', 'Hi.'))).toEqual(['Hi, how are you']);
    expect(alteredSentences('00:12 Hi\n00:15 Bye now', lines('Hi', 'Bye'))).toEqual(['Bye now']);
    expect(alteredSentences('Em bao nhiêu tuổi? 25.', lines('Em bao nhiêu tuổi?'))).toEqual(['25']);
  });
  it('prices, ages and times that were said are part of the sentence', () => {
    expect(alteredSentences('Bao nhiêu tiền? 50.000 đồng một cân.', lines('Bao nhiêu tiền?', '15.000 đồng một cân.'))).toEqual(['50.000 đồng một cân']);
    expect(alteredSentences('1.250.000 đồng.', lines('3.750.000 đồng.'))).toEqual(['1.250.000 đồng']);
    expect(alteredSentences('How old are you? 25. And you?', lines('How old are you?', 'And you?'))).toEqual(['25']);
    expect(alteredSentences('Which one? B. Why?', lines('Which one?', 'Why?'))).toEqual(['B']);
    expect(alteredSentences('- Mấy giờ rồi?\n- 7:30.\n- Cảm ơn.', lines('Mấy giờ rồi?', 'Cảm ơn.'))).toEqual(['7:30']);
    expect(alteredSentences('Mấy giờ gặp? 7:30 tối nay nhé.', lines('Mấy giờ gặp?', '8:30 tối nay nhé.'))).toEqual(['7:30 tối nay nhé']);
    expect(alteredSentences('7:30 tối nay nhé.', lines('8:30 tối nay nhé.'))).toEqual(['7:30 tối nay nhé']);
  });
  it('a few words before a colon are a speaker only where there is another one', () => {
    expect(alteredSentences('The problem is this: I am broke.', lines('I am broke.'))).toEqual(['The problem is this: I am broke']);
    expect(alteredSentences('Nghe này. Nhớ nhé: đừng đi.', lines('Nghe này.', 'Đừng đi.'))).toEqual(['Nhớ nhé: đừng đi']);
  });
  it('a long run of dots and spaces does not hold the server up', () => {
    const at = performance.now();
    alteredSentences('.'.repeat(667) + ' '.repeat(1333), lines('a'));
    expect(performance.now() - at).toBeLessThan(200);
  });
  it('a word inside another word does not count as there', () => {
    expect(alteredSentences('I can', lines('I cannot'))).toEqual(['I can']);
  });
  it('Korean notes beside the sentences: the sentences are still compared', () => {
    const typed = 'I like tea. (차가 좋아)\nI like milk (우유가 좋아).\n엄마: I like rice.\n밥 먹었어?';
    expect(alteredSentences(typed, lines('I like tea.', 'I like milk.', 'I like rice.', 'Did you eat?'))).toEqual([]);
    expect(alteredSentences(typed, lines('I like tea.', 'Did you eat?'))).toEqual(['I like milk', 'I like rice']);
    expect(alteredSentences('I like tea (ㅋㅋ).', lines('I like tea.'))).toEqual([]);
  });
  it('Korean is translated first, so it is not compared', () => {
    expect(alteredSentences('밥 먹었어?', lines('Em ăn cơm chưa?'))).toEqual([]);
    expect(alteredSentences('밥 먹었어? ㅋㅋㅋ', lines('Em ăn cơm chưa?'))).toEqual([]);
    expect(alteredSentences('응. OK!', lines('Ừ. Được!'))).toEqual([]);
    expect(alteredSentences('내일 카페에서 만나자\nOK, see you', lines('Mai gặp ở quán cà phê nhé', 'Ừ, hẹn gặp'))).toEqual([]);
  });
});
