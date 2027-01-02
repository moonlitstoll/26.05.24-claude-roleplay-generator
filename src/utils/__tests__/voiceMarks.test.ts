import { describe, it, expect } from 'vitest';
import { markVoices } from '../voiceMarks';
import type { GeneratedSet } from '../../types';

const set = { id: 'x', script: [], timestamp: new Date(0), input: '' } as GeneratedSet;

describe('which lines were not read by the chosen voice (kept with the script)', () => {
  it('nothing to mark leaves the script as it is', () => {
    expect(markVoices(set, [{ idx: 0, spare: false }])).toBe(set);
  });
  it('a line read by the spare voice, and one read by the free voice instead of the paid one', () => {
    const marked = markVoices(set, [{ idx: 0, spare: true, instead: 'no_credit' }, { idx: 1, spare: false, instead: 'no_credit' }, { idx: 2, spare: false }]);
    expect(marked).toMatchObject({ spareLines: [0], insteadLines: [1], insteadReason: 'no_credit' });
  });
  it('made again well: only that line loses its mark', () => {
    const marked = markVoices({ ...set, spareLines: [0, 3], insteadLines: [1], insteadReason: 'timeout' }, [{ idx: 0, spare: false }, { idx: 1, spare: false }]);
    expect(marked.spareLines).toEqual([3]);
    expect(marked.insteadLines).toBeUndefined();
    expect(marked.insteadReason).toBeUndefined();
  });
});
