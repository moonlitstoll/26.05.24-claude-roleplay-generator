// The tone mark of oa, oe and uy is written on either letter (Hoà = Hòa): one place for comparing.
const sameTonePlace = (text: string) => text.normalize('NFD').replace(/([ou])([aey])([\u0300\u0301\u0303\u0309\u0323])/gi, '$1$3$2');
const words = (text: string) => sameTonePlace(text).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// What stands in front of a sentence and is not part of it; the model leaves these out, as it should.
// A time: "[00:12]", "0:15", "00:00:01,000 -->".
const TIME = String.raw`[\[(]?\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?[\])]?\s*(?:-+>|[-–])?`;
// "A:", "Anh Nam:", "Nhân viên lễ tân:", "Người 2:", "2.", "-".
const LABEL = String.raw`\p{L}[\p{L}\p{M}]{0,11}(?: [\p{L}\p{M}\p{N}]{1,12}){0,3}\s*:(?=\s)|(?:[A-Z]|\d{1,3})\s*[:.)](?=\s*\S)|[-*•–]`;
const IN_FRONT = new RegExp(String.raw`(^|[.!?…]+\s+)(?:\s*(?:${TIME}|${LABEL})\s*)+`, 'gu');
// The number above the time in a subtitle file.
const SUBTITLE_NUMBER = new RegExp(String.raw`^\s*\d+\s*\n(?=${TIME})`, 'gmu');
const KOREAN = /[가-힣]/;
const KOREAN_NOTE = /[([][^()[\]\n]*[가-힣][^()[\]\n]*[)\]]/g;

/**
 * Sentence analysis must take the typed text as it is, but the model is only told to. These are the typed sentences
 * that did not come back word for word. A typed Korean sentence is translated first, so there is nothing to compare;
 * a Korean note in brackets is passed over, and the sentence beside it is compared.
 */
export function alteredSentences(typed: string, script: { text: string }[]): string[] {
  const got = ` ${words(script.map(l => l.text).join(' '))} `;
  return typed
    .normalize('NFC')
    .replace(KOREAN_NOTE, ' ')
    .replace(SUBTITLE_NUMBER, '')
    // The next speaker on the same line, without a full stop before.
    .replace(/[^\S\n]+(?=[A-Z]:\s)/g, '\n')
    .split('\n')
    .flatMap(line => line.replace(IN_FRONT, '$1').split(/[.!?…]+(?=\s|$)/))
    .map(s => s.trim())
    .filter(s => words(s) && !KOREAN.test(s) && !got.includes(` ${words(s)} `));
}
