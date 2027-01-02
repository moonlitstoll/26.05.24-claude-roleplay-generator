import { describe, it, expect } from 'vitest';
import { addNotes, contextLines, reopenLines } from '../analysisNotes';
import type { ScriptItem } from '../../types';

const note = [{ word: 'chào', meaning: '안녕', grammar: '' }];
const script: ScriptItem[] = [0, 1, 2].map(i => ({ speaker: 'A', text: `line ${i}`, translation: '', segmentIndex: i, analysisStatus: 'pending' }));

describe('word notes that arrive while another script is open', () => {
  it('go into the lines they belong to; the others stay as they were', () => {
    const out = addNotes(script, new Map([[1, note]]));
    expect(out.map(l => [l.word_analysis, l.analysisStatus])).toEqual([[undefined, 'pending'], [note, undefined], [undefined, 'pending']]);
    expect(out[0]).toBe(script[0]);
  });
  it('a script opened again keeps waiting for what is still on its way', () => {
    expect(reopenLines(script, new Map([[1, note]]), true).map(l => l.analysisStatus)).toEqual(['pending', undefined, 'pending']);
  });
  it('and offers [다시 받기] when nothing is coming any more', () => {
    expect(reopenLines(script, undefined, false).map(l => l.analysisStatus)).toEqual(['failed', 'failed', 'failed']);
  });
});

describe('the lines sent along as context', () => {
  const many = Array.from({ length: 300 }, (_, index) => ({ index }));
  it('a normal script goes whole', () => {
    expect(contextLines(many.slice(0, 40), [3, 4])).toHaveLength(40);
  });
  it('a long one: the lines asked about and the ones nearest to them, in order, within what the server takes', () => {
    const out = contextLines(many, [150, 151, 152]).map(l => l.index);
    expect(out.length).toBeLessThanOrEqual(120);
    expect(out).toEqual([...out].sort((a, b) => a - b));
    expect(out).toEqual(expect.arrayContaining([140, 150, 151, 152, 160]));
    expect(contextLines(many, [0, 299]).map(l => l.index)).toEqual(expect.arrayContaining([0, 1, 298, 299]));
  });
});
