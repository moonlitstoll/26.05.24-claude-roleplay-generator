'use client';

import React, { useState } from 'react';
import { ScriptItem } from '../types';
import { ClozeResult } from '../utils/cloze';

interface ClozeDrillProps {
  line: ScriptItem;
  drill: ClozeResult;
  /** Show the translation above the sentence as a hint. */
  showTranslation: boolean;
  /** All cards are open; tapping a card flips just that one. */
  allOpen: boolean;
  onJump: () => void;
  /** The card's normal notes, shown under the sentence once it is open. */
  explanation: React.ReactNode;
}

// A separate underline per word over transparent text, so the blank is as wide as the answer and opening it
// moves nothing. A span rather than a <button>: a button cannot break across lines.
function Blank({ text, revealed, onFlip }: { text: string; revealed: boolean; onFlip: () => void }) {
  return (
    <span
      role="button"
      tabIndex={0}
      aria-label={revealed ? `${text}, 누르면 다시 가리기` : '빈칸, 누르면 문장 전체 공개'}
      // Keeps the focus ring away after a tap; Tab still reaches it. The tap itself is handled by the sentence.
      onMouseDown={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        e.stopPropagation();
        onFlip();
      }}
      className="rounded-md px-1 transition-colors bg-[#fdf1e9] dark:bg-[#d99b78]/15 hover:bg-[#fbe4d5] dark:hover:bg-[#d99b78]/25 [box-decoration-break:clone] [-webkit-box-decoration-break:clone]"
    >
      {text.split(/\s+/).filter(Boolean).map((word, i) => (
        <React.Fragment key={i}>
          {i > 0 && ' '}
          <span className={`border-b-2 border-[#d99b78] ${revealed ? 'text-[#a84f29] dark:text-[#f6c5a8]' : 'text-transparent select-none'}`}>
            {word}
          </span>
        </React.Fragment>
      ))}
    </span>
  );
}

/** Tap anywhere on the sentence to open or cover this card; tap the translation to play the line. */
export default function ClozeDrill({ line, drill, showTranslation, allOpen, onJump, explanation }: ClozeDrillProps) {
  const [flipped, setFlipped] = useState(false);
  const [prevAllOpen, setPrevAllOpen] = useState(allOpen);
  if (prevAllOpen !== allOpen) {
    setPrevAllOpen(allOpen);
    setFlipped(false);
  }
  const revealed = allOpen !== flipped;
  const flip = () => setFlipped(f => !f);

  if (!drill.ok) {
    return (
      <div>
        <div onClick={onJump} className="text-lg sm:text-xl leading-snug px-1 font-medium text-slate-400 dark:text-slate-500 cursor-pointer">
          {line.text}
          <span className="ml-2 text-[11px] font-medium text-slate-400 dark:text-slate-500">(풀이가 없어 가릴 수 없어요)</span>
        </div>
        {/* Says why: still being written, or failed with a button to ask again. */}
        {line.analysisStatus && explanation}
      </div>
    );
  }

  return (
    <div>
      {showTranslation && line.translation && (
        <div onClick={onJump} className="rounded-xl px-2.5 py-1 border mb-2 bg-indigo-50/80 dark:bg-indigo-950/50 border-indigo-100 dark:border-indigo-900 cursor-pointer">
          <p className="text-slate-700 dark:text-slate-300 text-[16px] leading-[1.5] whitespace-pre-line font-medium">
            {line.translation.replace(/\\n/g, '\n')}
          </p>
        </div>
      )}
      <div onClick={flip} className="px-1 pb-1 text-lg sm:text-xl md:text-2xl leading-relaxed font-medium text-slate-900 dark:text-slate-100 cursor-pointer">
        {drill.parts.map((part, i) => part.type === 'text'
          ? <span key={i}>{part.value}</span>
          : <Blank key={i} text={part.answer} revealed={revealed} onFlip={flip} />)}
      </div>
      {revealed && explanation}
    </div>
  );
}
