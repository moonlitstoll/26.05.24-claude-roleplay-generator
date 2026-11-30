import { useEffect, useRef } from 'react';

// The phone's Back button should close what is on top (a dialog, a list, the script view) before leaving the app.
// Each open layer gets one history entry; Back removes the entry and that closes the layer. A layer closed on
// screen gives its entry back.
interface Layer { close: () => void }

const layers: Layer[] = [];
let depth = 0;
let returning = false;
let scheduled = false;
let ready = false;

function sync() {
  scheduled = false;
  if (returning) return;
  while (depth < layers.length) {
    depth += 1;
    window.history.pushState({ layers: depth }, '');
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
    returning = false;
    depth = Number(e.state?.layers) || 0;
    while (layers.length > depth) layers.pop()!.close();
    scheduleSync();
  });
}

export function useBackLayer(open: boolean, onClose: () => void) {
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });

  useEffect(() => {
    setUp();
    if (!open) {
      scheduleSync();
      return;
    }
    const layer: Layer = { close: () => closeRef.current() };
    layers.push(layer);
    scheduleSync();
    return () => {
      const at = layers.indexOf(layer);
      if (at >= 0) layers.splice(at, 1);
      scheduleSync();
    };
  }, [open]);
}
