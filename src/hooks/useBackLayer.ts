import { useEffect, useRef } from 'react';

// The phone's Back button should close what is on top (a dialog, a list, the script view) before leaving the app.
// Each open layer gets one history entry; Back removes the entry and that closes the layer. A layer closed on
// screen gives its entry back.
//
// Chrome skips, on Back, history entries that were added while nobody had touched the page (a guard against
// pages trapping Back). An entry added then would let Back leave the app at once (the script app hit this on
// the phone on 2026-12-08). So entries are added only right after a tap or key press; a layer that opened on
// its own (the last roleplay reopened at start) gets its entry at the next tap.
//
// The same layers serve Esc on a PC: it closes the top layer, unless that layer is the script view itself.
// Dialogs (settings, list, confirm) are marked `modal`; while one is open the play shortcuts rest.
interface Layer { close: () => void; escape: boolean; modal: boolean }

const layers: Layer[] = [];
let depth = 0;
let returning = false;
let scheduled = false;
let ready = false;
let waitingForGesture = false;

/** True right after a tap or key press, when Chrome lets Back stop at a new entry. */
export const canAddEntry = (activation: { isActive: boolean } | undefined | null) => !activation || activation.isActive;

/**
 * How many layers a Back event closes. `own` = the event came from our own history.go (removing entries
 * left over after a reload, or after a layer closed on screen): then nothing closes. Otherwise a layer that
 * opened meanwhile (the last roleplay reopened at start) would be closed by an event the user never caused.
 */
export const layersToClose = ({ own, open, depth }: { own: boolean; open: number; depth: number }) =>
  (own ? 0 : Math.max(0, open - depth));

/** Which layer Esc closes: the top one that may be closed by Esc (never the script view itself). */
export const escapeTarget = (escapable: boolean[]) => escapable.lastIndexOf(true);

function addEntriesAfterGesture() {
  if (waitingForGesture) return;
  waitingForGesture = true;
  const go = () => {
    waitingForGesture = false;
    window.removeEventListener('pointerup', go, true);
    window.removeEventListener('click', go, true);
    window.removeEventListener('keydown', go, true);
    scheduleSync();
  };
  // click too: some browsers may not count pointerup as a user action yet.
  window.addEventListener('pointerup', go, true);
  window.addEventListener('click', go, true);
  window.addEventListener('keydown', go, true);
}

function sync() {
  scheduled = false;
  if (returning) return;
  if (depth < layers.length) {
    if (!canAddEntry((navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation)) {
      addEntriesAfterGesture();
    } else {
      while (depth < layers.length) {
        depth += 1;
        window.history.pushState({ layers: depth }, '');
      }
    }
  }
  if (depth > layers.length) {
    returning = true;
    window.history.go(layers.length - depth);
  }
}

// After the current render settles, so closing one layer and opening another in the same tap changes nothing.
function scheduleSync() {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(sync);
}

function setUp() {
  if (ready) return;
  ready = true;
  // After a reload the entries of the previous page load are still there.
  depth = Number(window.history.state?.layers) || 0;
  window.addEventListener('popstate', (e) => {
    const own = returning;
    returning = false;
    depth = Number(e.state?.layers) || 0;
    const count = layersToClose({ own, open: layers.length, depth });
    for (let i = 0; i < count; i++) layers.pop()!.close();
    scheduleSync();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.isComposing) return;
    const at = escapeTarget(layers.map(l => l.escape));
    if (at < 0) return;
    e.preventDefault();
    layers[at].close();
  });
}

/** A dialog (settings, list, confirm) is open: play shortcuts should not act on the page behind it. */
export const hasOpenModal = () => layers.some(l => l.modal);

export function useBackLayer(open: boolean, onClose: () => void, { escape = true, modal = false }: { escape?: boolean; modal?: boolean } = {}) {
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });

  useEffect(() => {
    setUp();
    if (!open) {
      scheduleSync();
      return;
    }
    const layer: Layer = { close: () => closeRef.current(), escape, modal };
    layers.push(layer);
    scheduleSync();
    return () => {
      const at = layers.indexOf(layer);
      if (at >= 0) layers.splice(at, 1);
      scheduleSync();
    };
    // escape/modal are fixed for the life of a layer (a dialog does not change kind while open).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
}
