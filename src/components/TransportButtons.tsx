'use client';

import React from 'react';
import { BookOpen, Eye, EyeOff, Pause, Play, Repeat, Repeat1, SkipBack, SkipForward } from 'lucide-react';
import { useHoldButton } from '../hooks/useHoldButton';
import type { RepeatMode } from '../utils/playlist';
import type { TransportKind } from '../utils/floatTransport';
import type { TransportLook } from './transportLooks';

// Translation view, prev, play, next and repeat: one part used by both the bottom row (PlaybackBar)
// and the one-hand buttons (FloatingTransport).
//
// What a button does (its action, long press, label, and the state its icon shows) lives only here.
// The two places differ only in look, so fixing an action fixes both places. Do not give one place
// its own action; to change a look, edit BAR_LOOK / FLOAT_LOOK in transportLooks.ts.

/** The values and actions both places share. The page builds it once and hands the same one to both. */
export interface Transport {
  isPlaying: boolean;
  repeatMode: RepeatMode;
  showAnalysis: boolean;
  showBreakdown: boolean;
  drillMode: boolean;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  /** Long press on ⏮⏭: the previous or next roleplay. */
  onPrevRoleplay: () => void;
  onNextRoleplay: () => void;
  onRepeatModeToggle: () => void;
  onCycleAnalysis: () => void;
}

const REPEAT_TEXT: Record<RepeatMode, { tag: string; label: string }> = {
  all: { tag: '전체', label: '반복: 전체 대본. 누르면 즐겨찾기만' },
  favorites: { tag: '즐겨찾기', label: '반복: 즐겨찾기만. 누르면 이 대본만' },
  session: { tag: '이 대본', label: '반복: 이 대본만. 누르면 한 문장만' },
  sentence: { tag: '1문장', label: '반복: 한 문장만. 누르면 전체 대본' },
};

function analysisLabel(t: Transport) {
  if (t.drillMode) return !t.showAnalysis ? '번역 보기' : t.showBreakdown ? '정답과 풀이 모두 가리기' : '정답과 풀이 모두 열기';
  return !t.showAnalysis ? '번역과 풀이 보기' : t.showBreakdown ? '번역과 풀이 숨기기' : '단어 풀이 펼치기';
}

function AnalysisButton({ look, t }: { look: TransportLook; t: Transport }) {
  return (
    <button onClick={t.onCycleAnalysis} aria-label={analysisLabel(t)} className={look.analysis(t)}>
      {!t.showAnalysis ? <EyeOff className={look.iconSm} /> : t.showBreakdown ? <BookOpen className={look.iconSm} /> : <Eye className={look.iconSm} />}
    </button>
  );
}

// Tap = one line, hold = one script.
function StepButton({ dir, look, t }: { dir: -1 | 1; look: TransportLook; t: Transport }) {
  const hold = useHoldButton(dir < 0 ? t.onPrev : t.onNext, dir < 0 ? t.onPrevRoleplay : t.onNextRoleplay);
  const Icon = dir < 0 ? SkipBack : SkipForward;
  return (
    <button
      {...hold}
      aria-label={dir < 0 ? '이전 문장 (길게 누르면 이전 대본)' : '다음 문장 (길게 누르면 다음 대본)'}
      style={{ WebkitTouchCallout: 'none' }}
      className={look.step}
    >
      <Icon className={`${look.iconMd} fill-current`} />
    </button>
  );
}

function PlayButton({ look, t }: { look: TransportLook; t: Transport }) {
  return (
    <button onClick={t.onTogglePlay} aria-label={t.isPlaying ? '일시정지' : '재생'} className={look.play}>
      {t.isPlaying ? <Pause className={look.iconLg} fill="currentColor" /> : <Play className={`${look.iconLg} ml-0.5`} fill="currentColor" />}
    </button>
  );
}

function RepeatButton({ look, t }: { look: TransportLook; t: Transport }) {
  const text = REPEAT_TEXT[t.repeatMode];
  return (
    <button onClick={t.onRepeatModeToggle} aria-label={text.label} className={look.repeat(t.repeatMode)}>
      {t.repeatMode === 'sentence' ? <Repeat1 className={look.iconSm} /> : <Repeat className={look.iconSm} />}
      <span aria-hidden="true" className={look.repeatTag}>{text.tag}</span>
    </button>
  );
}

export function TransportButton({ kind, look, t }: { kind: TransportKind; look: TransportLook; t: Transport }) {
  if (kind === 'analysis') return <AnalysisButton look={look} t={t} />;
  if (kind === 'prev') return <StepButton dir={-1} look={look} t={t} />;
  if (kind === 'next') return <StepButton dir={1} look={look} t={t} />;
  if (kind === 'play') return <PlayButton look={look} t={t} />;
  return <RepeatButton look={look} t={t} />;
}
