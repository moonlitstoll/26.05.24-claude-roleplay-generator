// Guards that the bottom row and the one-hand buttons are the SAME part: changing one must change both.
// Reads the source without rendering; fails if a button action appears outside TransportButtons.tsx.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const here = join(process.cwd(), 'src', 'components');
const read = (rel: string) => readFileSync(join(here, rel), 'utf8').replace(/\r\n/g, '\n');
const strip = (src: string) => src.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const bar = strip(read('PlaybackBar.tsx'));
const float = strip(read('FloatingTransport.tsx'));
const page = strip(read('../app/page.tsx'));
const KINDS = ['analysis', 'prev', 'play', 'next', 'repeat'];

describe('both places draw the five buttons with TransportButton', () => {
  it('the bottom row', () => {
    for (const k of KINDS) expect(bar, k).toContain(`<TransportButton kind="${k}" look={BAR_LOOK} t={transport} />`);
  });
  it('the one-hand buttons, with the same bundle', () => {
    expect(float).toContain('<TransportButton key={kind} kind={kind} look={FLOAT_LOOK} t={transport} />');
    expect(float).toContain('FLOAT_ORDER.map');
  });
  it('neither place has button actions of its own', () => {
    for (const src of [bar, float]) {
      for (const word of ['useHoldButton', 'onTogglePlay', 'onRepeatModeToggle', 'onPrev', 'onNext', 'onCycleAnalysis', 'SkipBack', 'SkipForward', 'Repeat', 'BookOpen']) {
        expect(src, word).not.toContain(word);
      }
    }
  });
});

describe('a press does not change how solid the one-hand buttons are', () => {
  // Turning solid while pressed hid the words behind for that moment.
  it('has one strength, from the setting only', () => {
    expect(float).toContain('opacity: clampFloatAlpha(alphaPct) / 100,');
    expect(float).not.toMatch(/opacity:[^,]*\?/);
    expect(float).not.toMatch(/onPointer(Down|Up|Cancel|Leave)/);
  });
});

describe('the page hands one bundle to both', () => {
  it('builds transport once and passes it to both parts', () => {
    expect(page.match(/const transport: Transport = \{/g)).toHaveLength(1);
    expect(page).toMatch(/<PlaybackBar\s+transport=\{transport\}/);
    expect(page).toMatch(/<FloatingTransport transport=\{transport\}/);
  });
  it('gives the bottom row no button actions directly', () => {
    const tag = page.slice(page.indexOf('<PlaybackBar'), page.indexOf('/>', page.indexOf('<PlaybackBar')));
    for (const word of ['handlePrev', 'handleNext', 'toggleRepeat', 'togglePlay', 'cycleAnalysis', 'isPlaying']) expect(tag, word).not.toContain(word);
  });
  it('shows the set only when turned on, inside the script scroll area', () => {
    expect(page).toContain('{floatOn && hasScript && !showHome');
    expect(page).toMatch(/ref=\{scriptAreaRef\}[^\n]*overflow-y-auto">\n\s*\{floatOn && /);
    expect(float).toContain('clampFloatAlpha(alphaPct) / 100');
  });
  it('places the set by the left-right setting', () => {
    expect(page).toMatch(/<FloatingTransport [^>]*xPct=\{floatX\}/);
    expect(float).toContain('left: floatLeftCss({ xPct, size }),');
  });
  it('only reads the old side key, never writes it', () => {
    expect(page).toContain("readLocal('roleplay_float_side')");
    expect(page).not.toContain("writeLocal('roleplay_float_side'");
  });
});
