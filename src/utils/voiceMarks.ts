import type { GeneratedSet } from '../types';
import type { FailReason } from './apiRetry';

export interface MadeVoice {
  idx: number;
  /** Read by the one-voice spare reader. */
  spare: boolean;
  /** Why the chosen paid voice did not read it. */
  instead?: FailReason;
}

/**
 * Writes down which lines another voice had to read, so the offer to make them again is still there when the
 * script is opened later. A line that was made well this time loses its mark.
 */
export function markVoices(set: GeneratedSet, made: MadeVoice[]): GeneratedSet {
  const settled = new Set(made.map(m => m.idx));
  const next = (before: number[] | undefined, now: MadeVoice[]) =>
    [...(before ?? []).filter(i => !settled.has(i)), ...now.map(m => m.idx)];
  const spare = next(set.spareLines, made.filter(m => m.spare));
  const instead = next(set.insteadLines, made.filter(m => m.instead && !m.spare));
  if (!spare.length && !instead.length && !set.spareLines && !set.insteadLines) return set;
  return {
    ...set,
    spareLines: spare.length ? spare : undefined,
    insteadLines: instead.length ? instead : undefined,
    insteadReason: instead.length ? made.find(m => m.instead)?.instead ?? set.insteadReason : undefined,
  };
}
