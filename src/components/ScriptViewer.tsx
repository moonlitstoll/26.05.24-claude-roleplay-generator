'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, ChevronUp, Copy, Play, RefreshCw } from 'lucide-react';
import { GeneratedSet, ScriptItem } from '../types';
import { glossPairs, normalizeAnalysis, slangNote } from '../utils/analysis';
import { buildCloze, ChunkMark, ClozeLevel } from '../utils/cloze';
import { copyToClipboard, sentenceCopyText } from '../utils/copyText';
import { UsedExpression, markExpressions } from '../utils/expressions';
import ClozeDrill from './ClozeDrill';
import GlossText from './GlossText';

interface ScriptViewerProps {
  generatedSets: GeneratedSet[];
  currentSentenceIndex: number;
  showAnalysis: boolean;
  showBreakdown: boolean;
  scrollRefs: React.MutableRefObject<{ [key: string]: HTMLDivElement | null }>;
  onPlaySentence: (index: number) => void;
  /** Shown on lines still waiting for analysis (e.g. why a retry is in progress). */
  analysisNote?: string;
  onRetryAnalysis?: () => void;
  drillMode: boolean;
  drillLevel: ClozeLevel;
  drillRound: number;
  /** Copying a line failed: the page says how to copy it by hand. */
  onCopyFail?: () => void;
}

// Keeps the visible pill small while giving a finger a 40px target, without making the card taller.
const HIT_AREA = "relative before:content-[''] before:absolute before:-inset-x-1 before:-inset-y-3";
// Copy icon: 16px to see, 40px to press (12px each way), the card no taller.
const HIT_COPY = "relative before:content-[''] before:absolute before:-inset-3";

// A speaker keeps one colour whether or not the line is playing; the card stripe shows the active line.
const speakerBadge = (speaker: string) => {
  const id = speaker.trim().toUpperCase();
  if (id === 'A') return 'bg-blue-600 text-white border-blue-700 dark:border-blue-400';
  if (id === 'B') return 'bg-rose-600 text-white border-rose-700 dark:border-rose-400';
  return 'bg-slate-600 text-white border-slate-700 dark:border-slate-400';
};

const onKeyActivate = (fn: () => void) => (e: React.KeyboardEvent) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    e.stopPropagation();
    fn();
  }
};

/** A chunk in the notes; words that were blanked keep the blank's colour. */
function ChunkName({ word, mark }: { word: string; mark?: ChunkMark | null }) {
  if (!mark) return <>{word}</>;
  return (
    <>
      {mark.map((piece, i) => (
        <span key={i} className={piece.hidden ? 'text-[#a84f29] dark:text-[#f6c5a8]' : undefined}>{piece.text}</span>
      ))}
    </>
  );
}

interface ScriptLineProps {
  line: ScriptItem;
  idx: number;
  isActive: boolean;
  scrollRefs: ScriptViewerProps['scrollRefs'];
  onPlaySentence: (index: number) => void;
  showAnalysis: boolean;
  showBreakdown: boolean;
  pendingNote?: string;
  onRetryAnalysis?: () => void;
  drillMode: boolean;
  drillLevel: ClozeLevel;
  drillRound: number;
  onCopyFail?: () => void;
  /** The words the user asked for, marked where they stand. */
  expressions?: UsedExpression[];
}

const ScriptLine = React.memo(function ScriptLine({
  line, idx, isActive, scrollRefs, onPlaySentence, showAnalysis, showBreakdown,
  pendingNote, onRetryAnalysis, drillMode, drillLevel, drillRound, onCopyFail, expressions,
}: ScriptLineProps) {
  const play = () => onPlaySentence(idx);

  // Copy this line (same as the script app): a check for 1.5s when it worked, a notice only when it failed.
  // Hidden in the drill, where it would give away the covered words.
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (copyTimerRef.current) clearTimeout(copyTimerRef.current); }, []);
  const copyLine = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await copyToClipboard(sentenceCopyText(line));
    if (!ok) { onCopyFail?.(); return; }
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 1500);
  };
  const showCopy = !drillMode && !!line.text;

  const analysis = useMemo(
    () => normalizeAnalysis(line.word_analysis).map(item => ({ ...item, pairs: glossPairs(item), slangText: slangNote(item) })),
    [line.word_analysis],
  );
  const marked = useMemo(() => (expressions ? markExpressions(line.text, expressions) : null), [line.text, expressions]);
  const hasBreakdown = analysis.some(item => item.pairs.length > 0);
  const drill = useMemo(
    () => (drillMode ? buildCloze(line, idx, drillRound, drillLevel) : null),
    [drillMode, line, idx, drillRound, drillLevel],
  );

  // The eye button sets the default for all cards; tapping a card flips just that card.
  const [flipped, setFlipped] = useState(false);
  const [prevShowBreakdown, setPrevShowBreakdown] = useState(showBreakdown);
  if (prevShowBreakdown !== showBreakdown) {
    setPrevShowBreakdown(showBreakdown);
    setFlipped(false);
  }
  const breakdownOpen = showBreakdown !== flipped;
  const toggleBreakdown = () => setFlipped(f => !f);

  // In the drill the translation is already above the sentence when the eye is on.
  const showTranslationBox = !drillMode || !showAnalysis;
  const notesStatus = analysis.length === 0 && line.analysisStatus && (
    <>
      {line.analysisStatus === 'pending' && (
        <div className="flex items-center gap-2 px-1 py-1 text-slate-500 dark:text-slate-400">
          <RefreshCw size={13} className="animate-spin shrink-0" />
          <span className="text-[13px] font-bold">{pendingNote || '풀이 작성 중…'}</span>
        </div>
      )}

      {line.analysisStatus === 'failed' && (
        <div className="py-2 px-3 my-1 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300 min-w-0">
            <AlertTriangle size={15} className="shrink-0" />
            <span className="text-[13px] font-bold leading-tight">풀이를 받지 못했어요</span>
          </div>
          {onRetryAnalysis && (
            <button
              onClick={(e) => { e.stopPropagation(); onRetryAnalysis(); }}
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-amber-500 hover:bg-amber-600 dark:bg-amber-500/25 dark:hover:bg-amber-500/40 dark:text-amber-100 dark:border dark:border-amber-600 transition-colors"
            >
              <RefreshCw size={13} /> 다시 받기
            </button>
          )}
        </div>
      )}
    </>
  );
  // Shared by both views: under every sentence normally, and under an opened sentence in the drill.
  const explanation = (
    <div className="mt-0.5 pt-1 border-t border-slate-100 dark:border-slate-700">
      {showTranslationBox && line.translation && (
        <div onClick={play} className="rounded-xl px-2.5 py-1 border mb-1 bg-indigo-50/80 dark:bg-indigo-950/50 border-indigo-100 dark:border-indigo-900 cursor-pointer">
          <p className="text-slate-700 dark:text-slate-300 text-[16px] leading-[1.5] whitespace-pre-line font-medium">
            {line.translation.replace(/\\n/g, '\n')}
          </p>
        </div>
      )}

      {notesStatus}

      {analysis.length > 0 && (
        <div
          onClick={hasBreakdown ? toggleBreakdown : undefined}
          onKeyDown={hasBreakdown ? onKeyActivate(toggleBreakdown) : undefined}
          role={hasBreakdown ? 'button' : undefined}
          tabIndex={hasBreakdown ? 0 : undefined}
          aria-expanded={hasBreakdown ? breakdownOpen : undefined}
          aria-label={hasBreakdown ? (breakdownOpen ? '단어 풀이 접기' : '단어 풀이 펼치기') : undefined}
          className={`flow-root px-1 space-y-0.5 text-slate-800 dark:text-slate-200 text-[16px] leading-[1.5] ${hasBreakdown ? 'cursor-pointer' : ''}`}
        >
          {analysis.map((item, i) => (
            <div key={i} className="font-medium">
              <strong className="text-emerald-800 dark:text-emerald-300 font-semibold"><ChunkName word={item.word} mark={drill?.marks[i]} /></strong>
              {item.meaning && <span> : {item.meaning}</span>}
              {breakdownOpen && item.pairs.length > 0 && (
                <span className="text-slate-600 dark:text-slate-300 font-normal">
                  {' '}<GlossText pairs={item.pairs} />
                </span>
              )}
              {item.slangText && <span> 〔⚡{item.slangText}〕</span>}
              {hasBreakdown && i === analysis.length - 1 && (
                <span aria-hidden="true" className="float-right mt-1 text-slate-300 dark:text-slate-600">
                  {breakdownOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div
      ref={el => { scrollRefs.current[`${idx}`] = el; }}
      data-idx={idx}
      className={`relative transition-colors duration-300 mb-1 rounded-xl border border-l-[4px] p-2 sm:px-4 sm:py-3 ${isActive
        ? 'bg-transparent border-l-purple-700 dark:border-l-purple-400 border-t-slate-100 dark:border-t-slate-700 border-r-slate-100 dark:border-r-slate-700 border-b-slate-100 dark:border-b-slate-700 shadow-md z-10'
        : 'bg-white dark:bg-slate-800 border-slate-100 dark:border-slate-700'}`}
    >
      <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
        <button
          onClick={play}
          aria-label={`${idx + 1}번 문장 재생`}
          className={`${HIT_AREA} flex items-center gap-1 px-1.5 py-0 leading-4 rounded-full text-[11px] font-bold font-mono tracking-wide transition-all ${isActive
            ? 'bg-purple-100 dark:bg-purple-900/50 text-purple-700 dark:text-purple-200 border border-purple-200 dark:border-purple-800'
            : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600'}`}
        >
          <Play size={9} fill="currentColor" /> {idx + 1}
        </button>
        {line.speaker && (
          <span className={`px-1.5 py-0 leading-4 rounded-lg text-[9px] font-black uppercase tracking-tighter border ${speakerBadge(line.speaker)}`}>
            {line.speaker}
          </span>
        )}
        {showCopy && (
          <button
            type="button"
            onClick={copyLine}
            aria-label={copied ? '복사했어요' : `${idx + 1}번 문장 복사`}
            title="이 문장 복사"
            className={`${HIT_COPY} ml-auto flex items-center justify-center w-4 h-4 transition-colors ${copied
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400'}`}
          >
            {copied ? <Check size={13} strokeWidth={3} /> : <Copy size={13} />}
          </button>
        )}
      </div>

      {drill ? (
        <ClozeDrill
          // A new key covers the line again when the level or the round changes.
          key={`cloze-${drillLevel}-${drillRound}`}
          line={line}
          drill={drill}
          showTranslation={showAnalysis}
          allOpen={showAnalysis && showBreakdown}
          onJump={play}
          explanation={explanation}
          notesStatus={notesStatus}
        />
      ) : (
        <>
          {/* Vietnamese stays at medium weight: heavier strokes fill in the tone marks on a phone. */}
          <div
            onClick={play}
            onKeyDown={onKeyActivate(play)}
            role="button"
            tabIndex={0}
            aria-label={`${idx + 1}번 문장 재생`}
            className={`text-lg sm:text-xl md:text-2xl leading-snug cursor-pointer mb-0.5 px-1 font-medium ${isActive ? 'text-black dark:text-white' : 'text-slate-900 dark:text-slate-100'}`}
          >
            {marked?.map((piece, i) => (piece.marked
              ? <mark key={i} className="rounded-sm bg-amber-200/70 dark:bg-amber-400/25 text-inherit box-decoration-clone">{piece.text}</mark>
              : <React.Fragment key={i}>{piece.text}</React.Fragment>)) ?? line.text}
          </div>

          {showAnalysis && explanation}
        </>
      )}
    </div>
  );
});

export default React.memo(function ScriptViewer({
  generatedSets, currentSentenceIndex, showAnalysis, showBreakdown, scrollRefs, onPlaySentence,
  analysisNote, onRetryAnalysis, drillMode, drillLevel, drillRound, onCopyFail,
}: ScriptViewerProps) {
  return (
    <div className="max-w-3xl mx-auto px-2 md:px-6 pt-2 pb-32">
      {generatedSets.map(set => (
        <div key={set.id}>
          {set.script.map((line, i) => {
            const idx = line.segmentIndex ?? i;
            return (
              <ScriptLine
                key={i}
                line={line}
                idx={idx}
                isActive={currentSentenceIndex === idx}
                scrollRefs={scrollRefs}
                onPlaySentence={onPlaySentence}
                showAnalysis={showAnalysis}
                showBreakdown={showBreakdown}
                pendingNote={line.analysisStatus === 'pending' ? analysisNote : undefined}
                onRetryAnalysis={line.analysisStatus === 'failed' ? onRetryAnalysis : undefined}
                drillMode={drillMode}
                drillLevel={drillLevel}
                drillRound={drillRound}
                onCopyFail={onCopyFail}
                expressions={set.expressions}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
});
