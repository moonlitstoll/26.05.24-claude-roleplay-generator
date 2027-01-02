// Word notes arrive in parts after the script, also while another script is on screen.
import type { ScriptItem, WordAnalysisObj } from '../types';

/** The notes that arrived for one script, by line number. */
export type Notes = ReadonlyMap<number, WordAnalysisObj[]>;

export const addNotes = (script: ScriptItem[], notes: Notes): ScriptItem[] =>
  script.map(line => {
    const word_analysis = line.segmentIndex != null ? notes.get(line.segmentIndex) : undefined;
    return word_analysis ? { ...line, word_analysis, analysisStatus: undefined } : line;
  });

/**
 * A saved script as it is opened: with the notes that came after it was saved. A line still without notes waits
 * while they are on their way (`coming`); otherwise nothing is fetching them any more, so it offers [다시 받기].
 */
export const reopenLines = (script: ScriptItem[], notes: Notes | undefined, coming: boolean): ScriptItem[] =>
  (notes ? addNotes(script, notes) : script)
    .map(line => (line.analysisStatus === 'pending' && !coming ? { ...line, analysisStatus: 'failed' as const } : line));

// The server takes 120 lines at most; a pasted word list can be longer, and then no line got any notes.
const CONTEXT_MAX = 100;

/** The lines to send with a request for `targets`: all of them, or in a long script the ones nearest to the targets. */
export function contextLines<T extends { index: number }>(lines: T[], targets: number[]): T[] {
  if (lines.length <= CONTEXT_MAX) return lines;
  const far = (l: T) => Math.min(...targets.map(t => Math.abs(l.index - t)));
  return [...lines].sort((a, b) => far(a) - far(b)).slice(0, CONTEXT_MAX).sort((a, b) => a.index - b.index);
}
