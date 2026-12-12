'use client';

import React, { useState } from 'react';
import { clockText } from '../utils/seek';

interface SeekBarProps {
  /** Seconds from the top of the roleplay. */
  time: number;
  /** 0 while the voices are not there yet: the bar is only shown then. */
  total: number;
  onSeek: (time: number) => void;
}

// A 6px strip on the top edge of the playback bar, as in the script app. The finger gets 24px: 14px of it lies
// over the end of the script and the rest in the bar's own margin, so it takes no height from the script.
//
// While the finger is down only the strip and the time above it move; the sound moves once, on release.
export default function SeekBar({ time, total, onSeek }: SeekBarProps) {
  // Place under the finger (0-1), null when not dragging.
  const [drag, setDrag] = useState<number | null>(null);
  const ready = total > 0;

  const ratioAt = (e: React.PointerEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return rect.width ? Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)) : 0;
  };
  const shown = drag !== null ? drag * total : Math.min(time, total);
  const pct = ready ? (shown / total) * 100 : 0;

  return (
    <div
      role="slider"
      aria-label="재생 위치"
      aria-disabled={!ready}
      aria-valuemin={0}
      aria-valuemax={Math.round(total)}
      aria-valuenow={Math.round(shown)}
      aria-valuetext={clockText(shown)}
      className={`absolute inset-x-0 -top-[15px] h-6 pb-1 z-10 flex items-end touch-none select-none ${ready ? 'cursor-pointer' : 'pointer-events-none'}`}
      onPointerDown={e => {
        if (!ready || !e.isPrimary || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag(ratioAt(e));
      }}
      onPointerMove={e => { if (drag !== null && e.isPrimary) setDrag(ratioAt(e)); }}
      onPointerUp={e => {
        if (drag === null || !e.isPrimary) return;
        setDrag(null);
        onSeek(ratioAt(e) * total);
      }}
      onPointerCancel={() => setDrag(null)}
    >
      {drag !== null && (
        <span
          aria-hidden="true"
          className="absolute bottom-[26px] -translate-x-1/2 px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-[15px] leading-none font-mono font-bold tabular-nums shadow-lg"
          style={{ left: `${Math.min(92, Math.max(8, pct))}%` }}
        >
          {clockText(shown)}
        </span>
      )}
      <span className="block w-full h-1.5 bg-slate-200 dark:bg-slate-700 overflow-hidden">
        <span className="block h-full bg-indigo-500" style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}
