import { useEffect, useRef } from 'react';
import type React from 'react';

// One button, two actions: a short tap and a long press (⏮⏭: tap = one line, hold = one roleplay).
// Taken from the script app, where it was checked with real touches on the phone on 2026-12-08.
export const HOLD_MS = 400;

// After a long press the browser still sends a click when the finger lifts; that one click is dropped.
// A press with Enter or Space has no pointer press (click detail 0), so it is never dropped: otherwise a
// long press released outside the button left the flag set and swallowed the next key press.
export const swallowAfterHold = (held: boolean, detail: number) => held && detail !== 0;

export function useHoldButton(onTap: () => void, onHold: () => void, ms = HOLD_MS) {
  const cb = useRef({ onTap, onHold });
  useEffect(() => { cb.current = { onTap, onHold }; });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  const clear = () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
  };
  useEffect(() => clear, []);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button > 0) return; // right or middle mouse button
      held.current = false;
      clear();
      timer.current = setTimeout(() => {
        timer.current = null;
        held.current = true;
        cb.current.onHold();
      }, ms);
    },
    onPointerUp: clear,
    onPointerLeave: clear,
    onPointerCancel: clear, // the finger started scrolling
    onClick: (e: React.MouseEvent) => {
      const swallow = swallowAfterHold(held.current, e.detail);
      held.current = false;
      if (swallow) { e.preventDefault(); return; }
      cb.current.onTap();
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(), // the phone's long-press menu
  };
}
