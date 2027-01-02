// Draws lines to text (no browser): with the drill on, a line whose notes are not there yet must not show its answer.
import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ScriptViewer from '../ScriptViewer';
import { buildCloze, CLOZE_LEVELS } from '../../utils/cloze';
import type { ScriptItem } from '../../types';

const line: ScriptItem = { speaker: 'A', text: 'Chị ơi, cho em xin cái này!', translation: '언니, 이거 주세요', segmentIndex: 0 };
const notes = [{ word: 'Chị ơi', meaning: '언니', grammar: '' }, { word: 'cho em xin cái này', meaning: '이거 주세요', grammar: '' }];
const draw = (over: Partial<ScriptItem>, showAnalysis = true, showBreakdown = false) => renderToStaticMarkup(createElement(ScriptViewer, {
  generatedSets: [{ id: 's', script: [{ ...line, ...over }], timestamp: new Date(0), input: 'x' }],
  currentSentenceIndex: -1, showAnalysis, showBreakdown, scrollRefs: { current: {} }, onPlaySentence: () => {},
  onRetryAnalysis: () => {}, drillMode: true, drillLevel: 'easy', drillRound: 0,
}));
/** Words drawn in the see-through colour. */
const covered = (html: string) => [...html.matchAll(/text-transparent select-none">([^<]+)</g)].map(m => m[1]);

describe('the drill on a line without notes', () => {
  it('covers the whole sentence at every level, edge punctuation left visible', () => {
    for (const [level] of CLOZE_LEVELS) {
      expect(buildCloze(line, 0, 0, level)).toEqual({
        ok: true, marks: [],
        parts: [{ type: 'blank', answer: 'Chị ơi, cho em xin cái này' }, { type: 'text', value: '!' }],
      });
    }
    expect(buildCloze({ ...line, text: '...' }, 0, 0, 'easy').ok).toBe(false);
  });
  it('still being written: covered, and says so', () => {
    const html = draw({ analysisStatus: 'pending' });
    expect(covered(html)).toEqual(['Chị', 'ơi,', 'cho', 'em', 'xin', 'cái', 'này']);
    expect(html).toContain('풀이 작성 중');
  });
  it('failed: covered, with the button to ask again', () => {
    const html = draw({ analysisStatus: 'failed' });
    expect(covered(html)).toHaveLength(7);
    expect(html).toContain('다시 받기');
  });
  it('the eye off: the translation stays away until the card is opened', () => {
    expect(draw({ analysisStatus: 'pending' }, false)).not.toContain(line.translation);
  });
  it('all cards open: shown', () => {
    expect(covered(draw({ analysisStatus: 'pending' }, true, true))).toEqual([]);
  });
  it('with notes: as before, only some words covered', () => {
    const n = covered(draw({ word_analysis: notes })).length;
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(7);
  });
});
