'use client';

import React from 'react';
import { TransportButton, Transport } from './TransportButtons';
import { BAR_LOOK } from './transportLooks';
import SeekBar from './SeekBar';
import { clockText } from '../utils/seek';
import { RATE_MAX, RATE_MIN, RATE_PRESETS, fmtRate, stepRate } from '../utils/playbackRates';

interface PlaybackBarProps {
  /** The same values and actions the one-hand buttons get; the buttons themselves are in TransportButtons. */
  transport: Transport;
  /** Seconds from the top of the roleplay, and the whole of it; 0 until the voices are there. */
  currentTime: number;
  duration: number;
  onSeek: (time: number) => void;
  /** Another roleplay opened while the finger is on the bar: the drag is dropped, not applied to the new one. */
  sessionId?: string;
  playbackSpeed: number;
  showSpeedPopup: boolean;
  /** `close`: false for the -/+ steps, which keep the picker open. */
  onSpeedChange: (speed: number, close?: boolean) => void;
  onToggleSpeedPopup: () => void;
}

const SMALL_BTN = 'flex items-center justify-center shrink-0 min-w-[min(9vw,44px)] min-h-[min(11vw,44px)]';

const STEP_BTN = 'w-10 h-10 rounded-lg text-lg font-black text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 disabled:opacity-30 transition-colors';

export default React.memo(function PlaybackBar({
  transport, currentTime, duration, onSeek, sessionId, playbackSpeed, showSpeedPopup, onSpeedChange, onToggleSpeedPopup,
}: PlaybackBarProps) {
  return (
    // No backdrop blur here: it would trap the speed popup's full-screen tap-to-close layer inside this bar.
    <div role="toolbar" aria-label="재생 조작" className="relative flex-none bg-white/95 dark:bg-slate-900/95 border-t border-slate-200 dark:border-slate-700 z-50 shadow-lg">
      <SeekBar key={sessionId} time={currentTime} total={duration} onSeek={onSeek} />

      <div className="max-w-5xl mx-auto h-14 flex items-center justify-between px-2 gap-[min(1vw,4px)]">
        <div className="flex items-center gap-[min(1vw,4px)]">
          <div className="relative">
            <button
              onClick={onToggleSpeedPopup}
              aria-label={`재생 속도 ${fmtRate(playbackSpeed).replace(/x$/, '')}배`}
              aria-expanded={showSpeedPopup}
              className={`${SMALL_BTN} px-[min(1.5vw,6px)] rounded-lg font-bold transition-all border text-[min(2.9vw,11px)] ${showSpeedPopup
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'}`}
            >
              {fmtRate(playbackSpeed)}
            </button>
            {showSpeedPopup && (
              <>
                <div className="fixed inset-0 z-[60]" onClick={onToggleSpeedPopup} />
                <div role="dialog" aria-label="재생 속도" className="absolute bottom-full left-0 mb-2 z-[61] p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-lg">
                  {/* Six common speeds are one tap; anything between is -/+ 0.1, which keeps the picker open. */}
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <button onClick={() => onSpeedChange(stepRate(playbackSpeed, -1), false)} disabled={playbackSpeed <= RATE_MIN} aria-label="배속 0.1 낮추기" className={STEP_BTN}>−</button>
                    <span className="text-sm font-bold text-slate-600 dark:text-slate-300 tabular-nums">{fmtRate(playbackSpeed)}</span>
                    <button onClick={() => onSpeedChange(stepRate(playbackSpeed, 1), false)} disabled={playbackSpeed >= RATE_MAX} aria-label="배속 0.1 높이기" className={STEP_BTN}>+</button>
                  </div>
                  <div className="flex items-center gap-1">
                    {RATE_PRESETS.map(speed => {
                      const selected = Math.abs(playbackSpeed - speed) < 0.001;
                      return (
                        <button
                          key={speed}
                          onClick={() => onSpeedChange(speed)}
                          aria-pressed={selected}
                          aria-label={`배속 ${fmtRate(speed)}`}
                          className={`w-11 h-10 rounded-lg text-[13px] font-bold tabular-nums transition-colors ${selected
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900 hover:bg-indigo-50 dark:hover:bg-indigo-950/40'}`}
                        >
                          {fmtRate(speed).replace(/x$/, '')}
                        </button>
                      );
                    })}
                  </div>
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

        <div className="flex items-center gap-1.5">
          <span className="text-right text-[11px] leading-tight font-mono font-bold tabular-nums text-slate-500 dark:text-slate-400">
            <span className="block text-slate-700 dark:text-slate-200">{clockText(Math.min(currentTime, duration))}</span>
            <span className="block">{clockText(duration)}</span>
          </span>
          <TransportButton kind="repeat" look={BAR_LOOK} t={transport} />
        </div>
      </div>
    </div>
  );
});
