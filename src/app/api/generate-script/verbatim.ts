// The tone mark of oa, oe and uy is written on either letter (Hoà = Hòa): one place for comparing.
const sameTonePlace = (text: string) => text.normalize('NFD').replace(/([ou])([aey])([\u0300\u0301\u0303\u0309\u0323])/gi, '$1$3$2');
const words = (text: string) => sameTonePlace(text).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// What stands in front of a sentence and is not part of it; the model leaves these out, as it should. The same signs
// can also be said ("25.", "7:30", "50.000 đồng", "The problem is this: ..."), so the doubtful ones count only where
// the text shows that it is written that way.
const regex = (source: string, flags = '') => new RegExp(source, `${flags}u`);
// A time: "[00:12]", "0:15", "00:00:01,000 --> 00:00:04,000".
const CLOCK = String.raw`\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?(?!\d)`;
const SPAN = String.raw`${CLOCK} ?-+> ?${CLOCK} ?`;
const BRACKETED = String.raw`(?:\[${CLOCK}\]|\(${CLOCK}\)) ?[-–]? ?`;
const PLAIN_TIME = String.raw`${CLOCK}(?: ?[-–] ?| |$)`;
const BULLET = String.raw`[-*•–] ?`;
// "2." or "a letter and a point", not the start of a price.
const NUMBER = String.raw`(?:[A-Z]|\d{1,3}) ?[.)](?: (?=\S)|(?=[^\s\d]))`;
const LETTER_NAME = String.raw`[A-Z] ?:(?: |(?=\S))`;
// "Lan:", "Anh Nam:" and, with the longer one, "Nhân viên lễ tân:", "Người 2:".
const name = (more: number) => String.raw`\p{L}[\p{L}\p{M}]{0,11}(?: [\p{L}\p{M}\p{N}]{1,12}){0,${more}} ?: `;
const LONG_NAME = name(3);
const AFTER_END = String.raw`(?<=[.!?…] )`;

const KOREAN = /[가-힣ㄱ-ㅎㅏ-ㅣ]/;
const KOREAN_NOTE = /[([][^()[\]\n]*[가-힣ㄱ-ㅎㅏ-ㅣ][^()[\]\n]*[)\]]/g;
const count = (text: string, pattern: RegExp) => text.match(pattern)?.length ?? 0;

/**
 * Sentence analysis must take the typed text as it is, but the model is only told to. These are the typed sentences
 * that did not come back word for word. Typed Korean is translated first, so there is nothing to compare; a Korean
 * note beside a sentence is passed over, and the sentence is compared.
 */
export function alteredSentences(typed: string, script: { text: string }[]): string[] {
  const text = typed.normalize('NFC').replace(KOREAN_NOTE, ' ').replace(/[^\S\n]+/g, ' ');
  if (count(text, /[가-힣ㄱ-ㅎㅏ-ㅣ]/g) > count(text, /[\p{L}]/gu) / 2) return [];
  const got = ` ${words(script.map(l => l.text).join(' '))} `;
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);

  const subtitles = lines.some(l => regex(`^${SPAN}`).test(l));
  const timed = subtitles || lines.filter(l => regex(`^(?:${BRACKETED}|${PLAIN_TIME})`).test(l)).length > 1;
  const TIMES = `(?:${SPAN}|${BRACKETED}${timed ? `|${PLAIN_TIME}` : ''})*`;
  let untimed = lines
    // The number above the time in a subtitle file.
    .filter((l, i) => !(subtitles && /^\d+$/.test(l) && regex(`^${SPAN}`).test(lines[i + 1] ?? '')))
    // The space: a name alone on its line ("Lan:") is then read like one with words behind it.
    .map(l => l.replace(regex(`^${TIMES}`), '') + ' ');
  // "1." alone on its line, or "1: Hi": a list only when the numbers go up one by one, or start over; "25." may be an answer.
  const MARK = /^(\d{1,3}) ?(?:[.)] $|:(?!\d) ?)/;
  const marks = untimed.flatMap(l => l.match(MARK)?.[1] ?? []);
  if (marks.length > 1 && marks.every((n, i) => !i || +n === +marks[i - 1] + 1 || (n === marks[0] && n !== marks[i - 1]))) untimed = untimed.map(l => l.replace(MARK, ''));

  // With one speaker named, other words before a colon are names too; alone they may be the sentence itself.
  const names = untimed.reduce((n, l) => n + count(l, regex(`(?:^(?:${BULLET}|${NUMBER})?|${AFTER_END})${LONG_NAME}|(?:^| )${LETTER_NAME}`, 'g')), 0);
  const spoken = names > 1;
  const atStart = regex(`^(?:${BULLET})?(?:${NUMBER})?(?:${LETTER_NAME}|${spoken ? LONG_NAME : name(1)})?`);
  const numbered = regex(`^${NUMBER}`);

  return untimed.flatMap(line => {
    let rest = line.replace(atStart, '');
    if (numbered.test(line)) rest = rest.replace(regex(AFTER_END + NUMBER, 'g'), '');
    if (spoken) rest = rest.replace(regex(`${AFTER_END}${LONG_NAME}`, 'g'), '').replace(/ [A-Z] ?: /g, '\n');
    const pieces = rest.split(/[.!?…]+(?=\s|$)|\n/).map(s => s.trim()).filter(s => words(s));
    // Beside a Korean sentence, a word or two ("OK!") was translated with it.
    const korean = pieces.some(s => KOREAN.test(s));
    return pieces.filter(s => !KOREAN.test(s) && !(korean && words(s).split(' ').length < 3) && !got.includes(` ${words(s)} `));
  });
}
