'use client';

import React, { useEffect, useRef } from 'react';
import { ArrowLeft, ClipboardPaste, History as HistoryIcon, Mic, RefreshCw } from 'lucide-react';
import { expressionLimit, parseExpressions } from '../utils/expressions';

type Mode = 'roleplay' | 'analysis';
type Language = 'Vietnamese' | 'English';

interface ComposePanelProps {
  input: string;
  mode: Mode;
  language: Language;
  turnCount: number;
  loading: boolean;
  hasScript: boolean;
  hasSaved: boolean;
  onInputChange: (value: string) => void;
  /** Puts the copied text into the box; true when there was some. */
  onPaste: () => Promise<boolean>;
  /** Words the conversation must contain, apart from the topic. */
  expressions: string;
  onExpressionsChange: (value: string) => void;
  onPasteExpressions: () => Promise<boolean>;
  onModeChange: (mode: Mode) => void;
  onLanguageChange: (language: Language) => void;
  onTurnCountChange: (count: number) => void;
  onGenerate: () => void;
  onShowHistory: () => void;
  onBackToScript: () => void;
}

const LABEL = 'text-sm font-bold text-slate-700 dark:text-slate-300';

function Segmented<T extends string | number>({ options, value, onChange }: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex w-full rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
      {options.map(option => (
        <button
          key={option.value}
          onClick={() => onChange(option.value)}
          aria-pressed={value === option.value}
          className={`flex-1 py-2 text-sm font-bold transition-colors ${value === option.value
            ? 'bg-indigo-600 text-white'
            : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** A text box with its name and a [붙여넣기] button above it. */
function TextBox({ id, label, note, value, onChange, onPaste, className, ...box }: {
  id: string;
  label: string;
  note?: React.ReactNode;
  value: string;
  onChange: (value: string) => void;
  onPaste: () => Promise<boolean>;
  rows: number;
  placeholder: string;
  className: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // Pasted text goes at the end, which a long text would hide below the edge of the box.
  const showEndRef = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (showEndRef.current && el) el.scrollTop = el.scrollHeight;
    showEndRef.current = false;
  }, [value]);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-baseline gap-1.5">
          <label htmlFor={id} className={LABEL}>{label}</label>
          {note}
        </span>
        {/* -my: the button is taller than the label but does not push the box down. */}
        <button
          onClick={async () => { showEndRef.current = true; if (!(await onPaste())) showEndRef.current = false; }}
          aria-label={`${label}에 붙여넣기`}
          className="-my-1.5 h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-[13px] font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors"
        >
          <ClipboardPaste size={14} /> 붙여넣기
        </button>
      </div>
      <textarea
        ref={ref}
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        {...box}
        className={`block w-full px-4 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 outline-none transition-all text-base resize-none text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 ${className}`}
      />
    </div>
  );
}

export default function ComposePanel({
  input, expressions, mode, language, turnCount, loading, hasScript, hasSaved,
  onInputChange, onPaste, onExpressionsChange, onPasteExpressions, onModeChange, onLanguageChange, onTurnCountChange,
  onGenerate, onShowHistory, onBackToScript,
}: ComposePanelProps) {
  const expressionCount = parseExpressions(expressions).length;
  const limit = expressionLimit(turnCount);
  return (
    <div className="max-w-xl mx-auto px-3 py-4 sm:py-8 space-y-4">
      <p className="px-1 text-sm text-slate-500 dark:text-slate-400">주제를 적으면 대본과 음성, 단어 풀이를 만들어 드려요.</p>

      <div className="p-4 bg-white dark:bg-slate-800 rounded-2xl border border-slate-100 dark:border-slate-700 space-y-4">
        <TextBox
          id="compose-input"
          label={mode === 'roleplay' ? '주제' : '분석할 문장'}
          value={input}
          onChange={onInputChange}
          onPaste={onPaste}
          rows={mode === 'roleplay' ? 3 : 4}
          placeholder={mode === 'roleplay' ? '상황이나 주제를 적어 주세요. 비워 두면 임의로 정합니다.' : '분석할 문장을 그대로 붙여 넣어 주세요.'}
          className="py-3"
        />

        {mode === 'roleplay' && (
          <TextBox
            id="compose-expressions"
            label="넣을 표현"
            note={expressionCount > 0 && (
              <span className={`text-xs font-bold tabular-nums ${expressionCount > limit ? 'text-red-600 dark:text-red-400' : 'text-slate-500 dark:text-slate-400'}`}>
                {expressionCount}/{limit}개
              </span>
            )}
            value={expressions}
            onChange={onExpressionsChange}
            onPaste={onPasteExpressions}
            rows={1}
            placeholder={language === 'Vietnamese' ? '예: bó tay, 어쩔 수 없다' : '예: no way, 어쩔 수 없다'}
            // One line until more is written, then up to about four.
            className="py-2.5 field-sizing-content max-h-30"
          />
        )}

        <div className="space-y-2">
          <span className={LABEL}>종류</span>
          <Segmented
            value={mode}
            onChange={onModeChange}
            options={[{ value: 'roleplay', label: '대화' }, { value: 'analysis', label: '문장 분석' }]}
          />
        </div>

        <div className="space-y-2">
          <span className={LABEL}>언어</span>
          <Segmented
            value={language}
            onChange={onLanguageChange}
            options={[{ value: 'Vietnamese', label: '베트남어' }, { value: 'English', label: '영어' }]}
          />
        </div>

        {mode === 'roleplay' && (
          <div className="space-y-2">
            <span className={LABEL}>주고받는 횟수</span>
            <Segmented
              value={turnCount}
              onChange={onTurnCountChange}
              options={[0, 1, 2, 3, 4, 5].map(n => ({ value: n, label: n === 0 ? '독백' : String(n) }))}
            />
          </div>
        )}

        <button
          onClick={onGenerate}
          disabled={loading}
          className="w-full py-3 rounded-xl inline-flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 dark:disabled:bg-slate-700/60 disabled:text-slate-400 text-white font-bold transition-all shadow-md shadow-indigo-100 dark:shadow-black/40 disabled:shadow-none"
        >
          {loading ? <RefreshCw size={16} className="animate-spin" /> : <Mic size={16} />}
          대본 만들기
        </button>
      </div>

      <div className="flex gap-2">
        {hasScript && (
          <button onClick={onBackToScript} className="flex-1 py-2.5 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors">
            <ArrowLeft size={15} /> 지금 대본으로
          </button>
        )}
        {hasSaved && <button onClick={onShowHistory} className="flex-1 py-2.5 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors">
          <HistoryIcon size={15} /> 저장된 대본
        </button>}
      </div>
    </div>
  );
}
