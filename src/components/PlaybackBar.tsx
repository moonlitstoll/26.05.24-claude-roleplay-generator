'use client';

import React from 'react';
import { TransportButton, Transport } from './TransportButtons';
import { BAR_LOOK } from './transportLooks';

interface PlaybackBarProps {
  /** The same values and actions the one-hand buttons get; the buttons themselves are in TransportButtons. */
  transport: Transport;
  currentTime: number;
  duration: number;
  playbackSpeed: number;
  showSpeedPopup: boolean;
  onSpeedChange: (speed: number) => void;
  onToggleSpeedPopup: () => void;
}

const SMALL_BTN = 'flex items-center justify-center shrink-0 min-w-[min(9vw,44px)] min-h-[min(11vw,44px)]';

const SPEEDS = Array.from({ length: 16 }, (_, i) => (0.5 + i * 0.1).toFixed(1));

export default React.memo(function PlaybackBar({
  transport, currentTime, duration, playbackSpeed, showSpeedPopup, onSpeedChange, onToggleSpeedPopup,
}: PlaybackBarProps) {
  return (
    // No backdrop blur here: it would trap the speed popup's full-screen tap-to-close layer inside this bar.
    <div role="toolbar" aria-label="재생 조작" className="relative flex-none bg-white/95 dark:bg-slate-900/95 border-t border-slate-200 dark:border-slate-700 z-50 shadow-lg">
      <div className="absolute inset-x-0 -top-px h-1 bg-slate-100 dark:bg-slate-700 overflow-hidden">
        <div className="h-full bg-indigo-500" style={{ width: `${duration > 0 ? (currentTime / duration) * 100 : 0}%` }} />
      </div>

      <div className="max-w-5xl mx-auto h-14 flex items-center justify-between px-2 gap-[min(1vw,4px)]">
        <div className="flex items-center gap-[min(1vw,4px)]">
          <div className="relative">
            <button
              onClick={onToggleSpeedPopup}
              aria-label={`재생 속도 ${playbackSpeed.toFixed(1)}배`}
              aria-expanded={showSpeedPopup}
              className={`${SMALL_BTN} px-[min(1.5vw,6px)] rounded-lg font-bold transition-all border text-[min(2.9vw,11px)] ${showSpeedPopup
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'}`}
            >
              {playbackSpeed.toFixed(1)}x
            </button>
            {showSpeedPopup && (
              <>
                <div className="fixed inset-0 z-[60]" onClick={onToggleSpeedPopup} />
                <div role="dialog" aria-label="재생 속도" className="absolute bottom-full left-0 mb-2 z-[61] w-[232px] grid grid-cols-4 gap-1 p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-lg">
                  {SPEEDS.map(speedStr => {
                    const speed = parseFloat(speedStr);
                    const selected = Math.abs(playbackSpeed - speed) < 0.01;
                    return (
                      <button
                        key={speedStr}
                        onClick={() => onSpeedChange(speed)}
                        aria-pressed={selected}
                        className={`h-10 rounded-lg text-[13px] font-bold transition-colors ${selected
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'}`}
                      >
                        {speedStr}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          <TransportButton kind="analysis" look={BAR_LOOK} t={transport} />
        </div>

        <div className="flex items-center gap-[min(1.2vw,6px)]">
          <TransportButton kind="prev" look={BAR_LOOK} t={transport} />
          <TransportButton kind="play" look={BAR_LOOK} t={transport} />
          <TransportButton kind="next" look={BAR_LOOK} t={transport} />
        </div>

        <TransportButton kind="repeat" look={BAR_LOOK} t={transport} />
      </div>
    </div>
  );
});
