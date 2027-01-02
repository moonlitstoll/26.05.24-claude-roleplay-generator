import { ScriptItem } from '../types';
import { glossPairs, normalizeAnalysis } from './analysis';

// Same rules as the script app: a level is the share of words to hide, not a number of chunks.
export type ClozeLevel = 'easy' | 'mid' | 'hard' | 'full';

export const CLOZE_LEVELS: [ClozeLevel, string][] = [
  ['easy', '초급'],
  ['mid', '중급'],
  ['hard', '고급'],
  ['full', '전체'],
];

const RATIO: Record<ClozeLevel, number> = { easy: 0.25, mid: 0.5, hard: 0.75, full: 1 };
const LEVEL_SEED: Record<ClozeLevel, number> = { easy: 1, mid: 2, hard: 3, full: 4 };

export function normalizeClozeLevel(value: unknown): ClozeLevel {
  if (value === 'recall') return 'full'; // saved before 2026-11-30
  return CLOZE_LEVELS.some(([level]) => level === value) ? (value as ClozeLevel) : 'easy';
}

export type ClozePart = { type: 'text'; value: string } | { type: 'blank'; answer: string };

/** One analysed chunk cut into hidden and visible pieces; joining them gives the chunk back. */
export type ChunkMark = { text: string; hidden: boolean }[];

export interface ClozeResult {
  ok: boolean;
  parts: ClozePart[];
  /** Per analysed chunk, for colouring the hidden words in the notes. Null: nothing to colour. */
  marks: (ChunkMark | null)[];
}

// Seeded so the same line, round and level always give the same blanks.
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Token { start: number; end: number; key: string }
interface Chunk { start: number; end: number; itemIndex: number; tokens: Token[]; glossWords: string[] }
interface Unit { chunk: number; from: number; to: number; words: number }

const wordKey = (s: string) => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const keysOf = (s: string) => s.split(/\s+/).map(wordKey).filter(Boolean);

/**
 * Finds each analysed chunk in the sentence, in order, so punctuation and any words the analysis
 * skipped stay visible. A chunk that cannot be found is simply not used.
 */
function locateChunks(text: string, line: ScriptItem): Chunk[] {
  const lower = text.toLowerCase();
  const search = lower.length === text.length ? lower : text;
  const chunks: Chunk[] = [];
  let pos = 0;
  normalizeAnalysis(line.word_analysis).forEach((item, itemIndex) => {
    const raw = item.word.normalize('NFC');
    const needle = search === lower ? raw.toLowerCase() : raw;
    const start = search.indexOf(needle, pos);
    if (start < 0) return;
    const end = start + needle.length;
    const tokens = [...text.slice(start, end).matchAll(/\S+/g)].map(m => ({
      start: start + m.index,
      end: start + m.index + m[0].length,
      key: wordKey(m[0]),
    }));
    chunks.push({ start, end, itemIndex, tokens, glossWords: glossPairs(item).map(p => p.word) });
    pos = end;
  });
  return chunks;
}

/**
 * The pieces of a chunk that are hidden together. Vietnamese puts a space between syllables, so the words
 * come from the notes ("tía tô: 깻잎" stays whole); anything the notes do not cover is one syllable each.
 */
function chunkUnits({ tokens, glossWords }: Chunk, chunk: number): Unit[] {
  const spans: [number, number][] = [];
  let cursor = 0;
  for (const word of glossWords) {
    const wanted = keysOf(word);
    if (wanted.length === 0) continue;
    for (let i = cursor; i <= tokens.length - wanted.length; i++) {
      if (!wanted.every((key, j) => tokens[i + j].key === key)) continue;
      spans.push([i, i + wanted.length]);
      cursor = i + wanted.length;
      break;
    }
  }
  const units: Unit[] = [];
  const addSingles = (from: number, to: number) => {
    for (let i = from; i < to; i++) if (tokens[i].key) units.push({ chunk, from: i, to: i + 1, words: 1 });
  };
  let at = 0;
  for (const [from, to] of spans) {
    addSingles(at, from);
    units.push({ chunk, from, to, words: to - from });
    at = to;
  }
  addSingles(at, tokens.length);
  return units;
}

/** Picks units as close to the share as possible without going over; below 'full' at least one word stays. */
function pickUnits(units: Unit[], ratio: number, rand: () => number): Set<Unit> {
  if (ratio >= 1 || units.length === 1) return new Set(units);
  const total = units.reduce((n, u) => n + u.words, 0);
  const target = Math.min(total - 1, Math.max(1, Math.round(total * ratio)));
  const order = [...units];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const hidden = new Set<Unit>();
  let count = 0;
  for (const unit of order) {
    if (count + unit.words > target) continue;
    hidden.add(unit);
    count += unit.words;
  }
  // Every word is longer than the target: hide just the shortest one.
  if (hidden.size === 0) hidden.add(order.reduce((best, u) => (u.words < best.words ? u : best)));
  return hidden;
}

/** Hidden stretches of one chunk as text offsets, neighbours joined, punctuation at the edges left visible. */
function hiddenRanges(text: string, { tokens }: Chunk, units: Unit[]): [number, number][] {
  const covered = new Array<boolean>(tokens.length).fill(false);
  for (const u of units) covered.fill(true, u.from, u.to);
  const ranges: [number, number][] = [];
  for (let i = 0; i < tokens.length;) {
    if (!covered[i]) { i++; continue; }
    let last = i;
    while (last + 1 < tokens.length && covered[last + 1]) last++;
    let [start, end] = [tokens[i].start, tokens[last].end];
    while (start < end && !/[\p{L}\p{N}]/u.test(text[start])) start++;
    while (end > start && !/[\p{L}\p{N}\p{M}]/u.test(text[end - 1])) end--;
    ranges.push([start, end]);
    i = last + 1;
  }
  return ranges;
}

/**
 * No notes (still being written, or failed): which words belong together is unknown, so the whole sentence is
 * covered at every level. Showing it would give the answer away. Not ok only when there is no word at all.
 */
function coverWhole(text: string): ClozeResult {
  const match = text.match(/[\p{L}\p{N}](?:.*[\p{L}\p{N}\p{M}])?/su);
  if (!match) return { ok: false, parts: [], marks: [] };
  const start = match.index ?? 0;
  const end = start + match[0].length;
  const parts: ClozePart[] = [
    { type: 'text', value: text.slice(0, start) },
    { type: 'blank', answer: match[0] },
    { type: 'text', value: text.slice(end) },
  ];
  return { ok: true, parts: parts.filter(p => p.type === 'blank' || p.value), marks: [] };
}

export function buildCloze(line: ScriptItem, idx: number, round: number, level: ClozeLevel): ClozeResult {
  const text = (line.text || '').normalize('NFC');
  const chunks = locateChunks(text, line);
  const units = chunks.flatMap(chunkUnits);
  if (units.length === 0) return coverWhole(text);

  const rand = mulberry32((idx + 1) * 100003 + round * 131 + LEVEL_SEED[level]);
  const hidden = pickUnits(units, RATIO[level], rand);
  const wholeSentence = hidden.size >= units.length;

  const parts: ClozePart[] = [];
  const marks: (ChunkMark | null)[] = [];
  let pos = 0;
  chunks.forEach((chunk, c) => {
    const ranges: [number, number][] = wholeSentence
      ? [[chunk.start, chunk.end]]
      : hiddenRanges(text, chunk, units.filter(u => u.chunk === c && hidden.has(u)));
    const mark: ChunkMark = [];
    let inChunk = chunk.start;
    for (const [start, end] of ranges) {
      if (start > pos) parts.push({ type: 'text', value: text.slice(pos, start) });
      parts.push({ type: 'blank', answer: text.slice(start, end) });
      if (start > inChunk) mark.push({ text: text.slice(inChunk, start), hidden: false });
      mark.push({ text: text.slice(start, end), hidden: true });
      pos = end;
      inChunk = end;
    }
    if (inChunk < chunk.end) mark.push({ text: text.slice(inChunk, chunk.end), hidden: false });
    // With the whole sentence hidden, colouring every word would mark nothing.
    marks[chunk.itemIndex] = !wholeSentence && ranges.length > 0 ? mark : null;
  });
  if (pos < text.length) parts.push({ type: 'text', value: text.slice(pos) });
  return { ok: true, parts, marks };
}
