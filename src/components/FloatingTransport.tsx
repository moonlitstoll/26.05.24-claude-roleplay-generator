'use client';

import React, { useEffect, useRef, useState } from 'react';
import { TransportButton, Transport } from './TransportButtons';
import { FLOAT_LOOK } from './transportLooks';
import {
  FLOAT_EDGE, FLOAT_HIT_PAD, FLOAT_OPACITY_PRESSED, FLOAT_ORDER, FloatSide, clampFloatAlpha, placeFloat,
} from '../utils/floatTransport';

// One-hand buttons: translation view, prev, play, next and repeat, faint, over the script.
// The buttons are the same part as the bottom row (TransportButton); this file only places them.
//
// Put it as the FIRST CHILD of the script scroll area (a zero-height sticky row holding an absolute set).
// Laid over the scroll area from outside, a swipe that starts on a button could not move the script;
// inside, it scrolls as usual (and the swipe sends pointercancel, which also cancels a long press).
// areaRef = the script scroll area, measured so the set never leaves it.
interface Props {
  transport: Transport;
  side: Exclude<FloatSide, 'off'>;
  topPct: number;
  alphaPct: number;
  areaRef: React.RefObject<HTMLDivElement | null>;
}

export default function FloatingTransport({ transport, side, topPct, alphaPct, areaRef }: Props) {
  const [areaH, setAreaH] = useState(0);
  const [pressed, setPressed] = useState(false);
  const releaseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const el = areaRef.current;
    if (!el) return undefined;
    const read = () => setAreaH(el.clientHeight);
    read();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', read);
      return () => window.removeEventListener('resize', read);
    }
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [areaRef]);

  useEffect(() => () => { if (releaseTimer.current) clearTimeout(releaseTimer.current); }, []);

  if (!areaH) return null;
  const { top, size, gap } = placeFloat({ areaH, topPct });
  const press = () => { if (releaseTimer.current) clearTimeout(releaseTimer.current); setPressed(true); };
  // Stay solid a moment after the finger lifts, or a quick tap never shows it.
  const release = () => {
    if (releaseTimer.current) clearTimeout(releaseTimer.current);
    releaseTimer.current = setTimeout(() => setPressed(false), 250);
  };

  return (
    <div className="sticky top-0 h-0 z-40 max-w-3xl mx-auto pointer-events-none">
      {/* The set takes presses on the gaps and the margin around it (FLOAT_HIT_PAD), so they do not
          reach the line behind; phone Chrome sends such a press to the nearest button. The set is pulled
          out by the margin so the buttons stay where they are. */}
      <div
        role="group"
        aria-label="한 손 버튼"
        data-float-transport={side}
        className="absolute flex flex-col pointer-events-auto transition-opacity duration-150"
        style={{
          top: `${top - FLOAT_HIT_PAD}px`,
          [side === 'left' ? 'left' : 'right']: `${FLOAT_EDGE - FLOAT_HIT_PAD}px`,
          padding: `${FLOAT_HIT_PAD}px`,
          gap: `${gap}px`,
          ['--fs' as string]: `${size}px`,
          opacity: pressed ? FLOAT_OPACITY_PRESSED : clampFloatAlpha(alphaPct) / 100,
        }}
        onPointerDown={press}
        onPointerUp={release}
        onPointerCancel={release}
        onPointerLeave={release}
        onClick={e => e.stopPropagation()}
      >
        {FLOAT_ORDER.map(kind => (
          <TransportButton key={kind} kind={kind} look={FLOAT_LOOK} t={transport} />
        ))}
      </div>
    </div>
  );
}
