import { WordAnalysisObj } from '../types';

const PUNCTUATION_ONLY = /^[\p{P}\p{S}]+$/u;
const HANGUL = /[가-힣ㄱ-ㅎㅏ-ㅣ]/;
const ROLE_TAGS = /^(?:\s*\[[^\]]*\])+\s*/;
// The model is told not to name parts of speech, but now and then still ends a note with one ("아·감탄사").
const ROLE_REMARK = /\s*·\s*(?:감탄사|대명사|고유명사|명사|조동사|동사|형용사|부사|관형사|조사|접속사|전치사|의문사|관사|분류사|수사)$/;
const FILLER_REMARK = /\s*·\s*군말$/;
const TRAILING_PUNCTUATION = /[\s,.!?…;:]+$/;

/**
 * Word analysis in one shape: new sessions store objects, old ones "• word | meaning | grammar" lines.
 * Sessions saved before 2026-11-30 carry "[동사구] 뜻" tags; they are dropped here, not in storage.
 */
export function normalizeAnalysis(value: string | WordAnalysisObj[] | undefined): WordAnalysisObj[] {
  if (!value) return [];
  const items: WordAnalysisObj[] = Array.isArray(value)
    ? value
    : value.split('\n').filter(l => l.trim()).map(l => {
        const [word = '', meaning = '', grammar = ''] = l.replace(/^•\s*/, '').split('|').map(s => s.trim());
        return { word, meaning, grammar };
      });
  return items
    .filter(item => {
      const word = item.word?.trim();
      return word && !PUNCTUATION_ONLY.test(word);
    })
    .map(item => ({
      ...item,
      word: item.word.trim().replace(TRAILING_PUNCTUATION, ''),
      // Origins (←) and remarks (·) belong in the word notes, not in the meaning of the whole chunk.
      meaning: (item.meaning ?? '').replace(ROLE_TAGS, '').replace(/\s*←.*$/, '').replace(ROLE_REMARK, '').replace(FILLER_REMARK, '').trim(),
    }));
}

/** `word` is empty when the note has no foreign word to colour; `meaning` then holds the whole note. */
export interface GlossPair {
  word: string;
  meaning: string;
}

/** "지금 뜻←본뜻": keeps one arrow, turns a reversed one around, and drops it when both sides say the same. */
function tidyArrow(meaning: string): string {
  const reversed = meaning.includes('→') && !meaning.includes('←');
  const parts = meaning.split(reversed ? '→' : '←').map(s => s.trim()).filter(Boolean);
  if (parts.length < 2) return parts[0] ?? '';
  const [now, origin] = reversed ? [parts[parts.length - 1], parts[0]] : [parts[0], parts[parts.length - 1]];
  return now === origin ? now : `${now}←${origin}`;
}

function toPair(word: string, meaning: string): GlossPair {
  const w = word.trim();
  const m = tidyArrow(meaning.trim().replace(ROLE_REMARK, ''));
  if (w && !HANGUL.test(w)) return { word: w, meaning: m };
  return { word: '', meaning: w && m ? `${w}: ${m}` : w || m };
}

/** Old notes: one "word / meaning / imagery" line per word. The third part is no longer shown. */
function oldPairs(lines: string[]): GlossPair[] {
  return lines.map(line => {
    const [word, meaning] = line.split(' / ');
    return meaning === undefined ? toPair('', line) : toPair(word, meaning);
  });
}

/** Splits on " + " outside brackets, so a plus inside a note stays part of its meaning. */
function splitOnPlus(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if ('(〈'.includes(text[i])) depth++;
    else if (')〉'.includes(text[i])) depth = Math.max(0, depth - 1);
    else if (depth === 0 && text.startsWith(' + ', i)) {
      parts.push(text.slice(start, i));
      start = i + 3;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

function newPairs(text: string): GlossPair[] {
  return splitOnPlus(text).map(part => {
    const colon = part.indexOf(':');
    return colon < 0 ? toPair('', part) : toPair(part.slice(0, colon), part.slice(colon + 1));
  });
}

const bare = (s: string) => s.normalize('NFC').toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, ' ').trim();

/** The notes for one chunk as word/meaning pairs, whichever format they were saved in. */
export function glossPairs(item: WordAnalysisObj): GlossPair[] {
  const lines = (item.grammar || '').replace(/\\n/g, '\n').split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length === 0) return [];
  const pairs = (lines.some(l => l.includes(' / '))
    ? oldPairs(lines)
    : newPairs(lines.join(' ').replace(/^\((.*)\)$/, '$1'))
  ).filter(p => p.word || p.meaning);
  // A single note on the chunk itself only repeats its meaning, unless it adds the origin.
  if (pairs.length === 1 && bare(pairs[0].word) === bare(item.word) && !/[←〈]/.test(pairs[0].meaning)) return [];
  return pairs;
}

/** "expression: real meaning", or '' when the note is empty, malformed, or about words not in the chunk. */
export function slangNote(item: WordAnalysisObj): string {
  const [expression, ...rest] = (item.slang || '').split(':');
  const meaning = rest.join(':').trim().replace(ROLE_REMARK, '');
  const key = bare(expression);
  return key && meaning && bare(item.word).includes(key) ? `${expression.trim()}: ${meaning}` : '';
}
