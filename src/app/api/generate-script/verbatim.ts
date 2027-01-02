const words = (text: string) => text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// "A:", "Anh Nam:", "2.", "-" in front of a line: the model leaves these out, as it should.
const LINE_LABEL = /^\s*(?:\p{L}[\p{L}\p{M}]{0,11}(?: \p{L}[\p{L}\p{M}]{0,11})?\s*:\s|(?:[A-Z]|\d{1,3})\s*[:.)]|[-*•–])\s*/u;

/**
 * Sentence analysis must take the typed text as it is, but the model is only told to. These are the typed sentences
 * that did not come back word for word. Typed Korean is translated first, so there is nothing to compare.
 */
export function alteredSentences(typed: string, script: { text: string }[]): string[] {
  if (/[가-힣]/.test(typed)) return [];
  const got = ` ${words(script.map(l => l.text).join(' '))} `;
  return typed
    .split('\n')
    .flatMap(line => line.replace(LINE_LABEL, '').split(/[.!?…]+(?=\s|$)/))
    .map(s => s.trim())
    .filter(s => words(s) && !got.includes(` ${words(s)} `));
}
