import { describe, it, expect } from 'vitest';
import { canAddEntry, escapeTarget, layersToClose } from '../useBackLayer';

// Chrome skips Back entries added while nobody had touched the page, so Back would leave the app.
describe('Back entries are added only right after a tap or key', () => {
  it('right after a tap', () => {
    expect(canAddEntry({ isActive: true })).toBe(true);
  });
  it('not when the page acted by itself (reopening the last roleplay at start)', () => {
    expect(canAddEntry({ isActive: false })).toBe(false);
  });
  it('browsers without the check keep the old behaviour', () => {
    expect(canAddEntry(undefined)).toBe(true);
  });
});

describe('what a Back event closes', () => {
  it('the user pressed Back: the layers above the history position', () => {
    expect(layersToClose({ own: false, open: 2, depth: 1 })).toBe(1);
    expect(layersToClose({ own: false, open: 1, depth: 1 })).toBe(0);
  });
  it('our own clean-up after a reload closes nothing, even if the last roleplay reopened meanwhile', () => {
    expect(layersToClose({ own: true, open: 1, depth: 0 })).toBe(0);
  });
});

describe('what Esc closes', () => {
  it('the top dialog, never the script view', () => {
    expect(escapeTarget([false, true])).toBe(1);            // script view, settings -> settings
    expect(escapeTarget([false, true, true])).toBe(2);      // list, confirm -> confirm
    expect(escapeTarget([false])).toBe(-1);                 // only the script view -> nothing
  });
  it('a dialog under the script view is still closed', () => {
    expect(escapeTarget([true, false])).toBe(0);
  });
});
