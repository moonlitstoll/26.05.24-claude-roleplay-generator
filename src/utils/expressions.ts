// The [넣을 표현] box: words the user wants to learn, which the new conversation must contain.
// Used by the page (reading the box, marking the words) and by the server (checking what the model wrote).

/** `used`: the words that stand for it in the script. Unset when the script does not have it. */
export interface UsedExpression {
  given: string;
  used?: string;
}

const HANGUL = /[가-힣ㄱ-ㅎㅏ-ㅣ]/;
const HAS_WORD = /[\p{L}\p{N}]/u;
// "1. ", "- " and the like from a pasted list.
const LIST_MARK = /^(?:[-–•*·]|\d+[.)])\s+/;
const QUOTES = /^["'“”‘’]+|["'“”‘’]+$/g;

/** Written in Korean, or with a Korean note beside it: the model picks the words, so the letters cannot be looked up. */
export const isKorean = (expression: string) => HANGUL.test(expression);

/** Typed in English: plain letters, and none of the marks Vietnamese has. Its verbs may change in a line. */
export const isEnglish = (expression: string) =>
  /^[a-z'’ʼ ~〜∼～….,!?_-]+$/i.test(expression) && /[a-z]/i.test(expression);

// Places left open in dictionary style: "not only ~ but also ~", "make up one's mind".
const OPEN_PLACE = /[~〜∼～…]|\.{2,}|_{2,}|\b(?:one's|one’s|oneself|sb|sth)(?![\p{L}\p{N}])/iu;

const piecesOf = (expression: string) => expression.split(new RegExp(OPEN_PLACE, 'giu')).filter(p => HAS_WORD.test(p));

/** One expression per comma or line; the same one written twice counts once. */
export function parseExpressions(text: string): string[] {
  const seen = new Set<string>();
  return text.split(/[,，、\r\n]/)
    .map(part => part.replace(/\s+/g, ' ').trim().replace(LIST_MARK, '').replace(QUOTES, '').trim())
    .filter(part => {
      const key = lettersOf(part);
      if (piecesOf(part).length === 0 || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export const EXPRESSION_MAX = 100;
// A monologue is asked for in 8 to 12 lines.
const MONOLOGUE_LINES = 8;

/** How many fit: one to a line. More than that and the lines stop sounding like talk. `count`: the exchanges, 0 for a monologue. */
export const expressionLimit = (count: number) => (count === 0 ? MONOLOGUE_LINES : count * 2);

/**
 * Why these cannot all go into one script, or null. Said before anything is made: leaving some out would break
 * the one promise of the box, and adding lines would change what the user chose.
 */
export function expressionProblem(expressions: string[], count: number): string | null {
  const limit = expressionLimit(count);
  if (expressions.length > limit) {
    const where = count === 0 ? '독백에는' : `주고받기 ${count}번(${limit}줄)에는`;
    return `${where} 표현을 ${limit}개까지 넣을 수 있어요 (지금 ${expressions.length}개)`;
  }
  return expressions.some(e => e.length > EXPRESSION_MAX) ? `표현 하나는 ${EXPRESSION_MAX}자까지 적을 수 있어요` : null;
}

// --- Finding an expression in a line ---
// Capitals, punctuation and spaces do not count. Vietnamese tone marks do: "ma" is not "má".

interface Token { start: number; end: number; key: string }

// "can't" is one word, so "can" is not found in it.
const WORD = /[\p{L}\p{M}\p{N}]+(?:['’ʼ][\p{L}\p{M}\p{N}]+)*/gu;

/** "hoà" and "hòa" are the same word written two ways: the tone mark goes after the second vowel in both. */
const keyOf = (word: string) => word.normalize('NFD').toLowerCase()
  .replace(/['’ʼ]/g, '')
  .replace(/([ou])([̣̀́̃̉])([aey])/g, '$1$3$2');

const tokensOf = (text: string): Token[] =>
  [...text.matchAll(WORD)].map(m => ({ start: m.index, end: m.index + m[0].length, key: keyOf(m[0]) }));

const lettersOf = (text: string) => tokensOf(text).map(t => t.key).join('');

/** The first run of whole words from `from` on that spells `target`, however it is spaced. */
function findRun(tokens: Token[], target: string, from: number): [number, number] | null {
  for (let i = from; i < tokens.length; i++) {
    let key = '';
    for (let j = i; j < tokens.length && target.startsWith(key + tokens[j].key); j++) {
      key += tokens[j].key;
      if (key === target) return [i, j];
    }
  }
  return null;
}

// --- English verbs ---
// "make up one's mind" is said "I made up my mind": a verb in English changes with the time and the person.
// Vietnamese words do not change, and their tones must stay as typed, so this is for English only.

const IRREGULAR: Record<string, string[]> = {
  be: ['am', 'is', 'are', 'was', 'were', 'been', 'being'], have: ['has', 'had', 'having'], do: ['does', 'did', 'done'],
  go: ['goes', 'went', 'gone'], make: ['made'], take: ['took', 'taken'], get: ['got', 'gotten'], give: ['gave', 'given'],
  come: ['came'], say: ['said'], tell: ['told'], think: ['thought'], know: ['knew', 'known'], see: ['saw', 'seen'],
  find: ['found'], keep: ['kept'], feel: ['felt'], leave: ['left'], bring: ['brought'], buy: ['bought'],
  catch: ['caught'], run: ['ran'], break: ['broke', 'broken'], fall: ['fell', 'fallen'], hold: ['held'],
  lose: ['lost'], pay: ['paid'], send: ['sent'], spend: ['spent'], stand: ['stood'], sit: ['sat'], speak: ['spoke', 'spoken'],
  write: ['wrote', 'written'], eat: ['ate', 'eaten'], drink: ['drank', 'drunk'], drive: ['drove', 'driven'],
  ride: ['rode', 'ridden'], rise: ['rose', 'risen'], wake: ['woke', 'woken'], wear: ['wore', 'worn'], tear: ['tore', 'torn'],
  throw: ['threw', 'thrown'], blow: ['blew', 'blown'], grow: ['grew', 'grown'], draw: ['drew', 'drawn'], fly: ['flew', 'flown'],
  forget: ['forgot', 'forgotten'], choose: ['chose', 'chosen'], begin: ['began', 'begun'], sing: ['sang', 'sung'],
  swim: ['swam', 'swum'], hang: ['hung'], hear: ['heard'], mean: ['meant'], meet: ['met'], sleep: ['slept'],
  sell: ['sold'], teach: ['taught'], fight: ['fought'], seek: ['sought'], win: ['won'], lead: ['led'], lend: ['lent'],
  build: ['built'], bend: ['bent'], dig: ['dug'], stick: ['stuck'], strike: ['struck'], shine: ['shone'], shoot: ['shot'],
  feed: ['fed'], deal: ['dealt'], lie: ['lay', 'lain', 'lying'], die: ['dying'], hide: ['hid', 'hidden'], bite: ['bit', 'bitten'],
  shake: ['shook', 'shaken'], steal: ['stole', 'stolen'], freeze: ['froze', 'frozen'], beat: ['beaten'], become: ['became'],
  understand: ['understood'], wind: ['wound'], light: ['lit'], slide: ['slid'], spin: ['spun'], sweep: ['swept'],
};

/** The forms an English word can take as a verb. Words that are not verbs get forms nobody writes, which is harmless. */
function englishForms(word: string): Set<string> {
  const forms = new Set([word, ...(IRREGULAR[word] ?? [])]);
  if (word.length < 2) return forms;
  const stem = word.endsWith('e') ? word.slice(0, -1) : word;
  forms.add(stem + 'ing').add(stem + 'ed');
  forms.add(/(?:s|x|z|ch|sh|o)$/.test(word) ? word + 'es' : word + 's');
  if (/[^aeiou]y$/.test(word)) forms.add(word.slice(0, -1) + 'ies').add(word.slice(0, -1) + 'ied');
  // stop → stopped, get → getting
  if (/^[^aeiou]*[aeiou][^aeiouwxy]$/.test(word)) forms.add(word + word.at(-1) + 'ed').add(word + word.at(-1) + 'ing');
  return forms;
}

/** Like findRun, word for word, letting each English word change as a verb does. */
function findEnglishRun(tokens: Token[], piece: string, from: number): [number, number] | null {
  const words = tokensOf(piece).map(t => englishForms(t.key));
  for (let i = from; i + words.length <= tokens.length; i++) {
    if (words.every((forms, k) => forms.has(tokens[i + k].key))) return [i, i + words.length - 1];
  }
  return null;
}

/** Where the expression stands in the line, as text offsets: one stretch, or one per part of "~ A ~ B". Null: not there. */
export function findExpression(line: string, expression: string): [number, number][] | null {
  const tokens = tokensOf(line);
  const found: [number, number][] = [];
  let from = 0;
  const pieces = piecesOf(expression);
  const english = isEnglish(expression);
  for (const piece of pieces) {
    const run = findRun(tokens, lettersOf(piece), from) ?? (english ? findEnglishRun(tokens, piece, from) : null);
    if (!run) {
      // "be fed up with" is the dictionary form: in a line it is "I'm fed up with".
      const bare = expression.match(/^be ([a-z][\x20-\x7e]*)$/i)?.[1];
      return bare ? findExpression(line, bare) : null;
    }
    found.push([tokens[run[0]].start, tokens[run[1]].end]);
    from = run[1] + 1;
  }
  return found.length > 0 ? found : null;
}

export type MarkedPiece = { text: string; marked: boolean };

/** The line cut where the expressions stand; joining the pieces gives the line back. Null: none of them is in it. */
export function markExpressions(line: string, expressions: UsedExpression[]): MarkedPiece[] | null {
  const ranges = expressions
    .flatMap(({ used }) => (used && findExpression(line, used)) || [])
    .sort((a, b) => a[0] - b[0]);
  if (ranges.length === 0) return null;
  const pieces: MarkedPiece[] = [];
  let pos = 0;
  for (const [start, end] of ranges) {
    if (end <= pos) continue;
    const at = Math.max(start, pos);
    if (at > pos) pieces.push({ text: line.slice(pos, at), marked: false });
    pieces.push({ text: line.slice(at, end), marked: true });
    pos = end;
  }
  if (pos < line.length) pieces.push({ text: line.slice(pos), marked: false });
  return pieces;
}
