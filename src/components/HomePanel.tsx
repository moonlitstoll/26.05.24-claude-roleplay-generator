'use client';

import React from 'react';
import { ArrowLeft, BookOpen, Plus } from 'lucide-react';
import SavedList, { SavedListProps } from './SavedList';

interface HomePanelProps extends SavedListProps {
  hasScript: boolean;
  onNew: () => void;
  onBackToScript: () => void;
}

/** First screen: a button to make a new script, and the saved ones right under it. */
export default function HomePanel({ hasScript, onNew, onBackToScript, ...list }: HomePanelProps) {
  return (
    <div className="max-w-xl mx-auto px-3 py-4 sm:py-8">
      <div className="flex gap-2">
        <button onClick={onNew} className="flex-1 h-12 inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-md shadow-indigo-100 dark:shadow-black/40 transition-colors">
          <Plus size={17} /> 새 대본 만들기
        </button>
        {hasScript && (
          <button onClick={onBackToScript} className="shrink-0 px-3 inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors">
            <ArrowLeft size={15} /> 지금 대본
          </button>
        )}
      </div>

      {/* Empty only for a moment at the start, while the list is being read. */}
      {list.history.length > 0 && (
        <>
          <h2 className="mt-4 mb-2.5 flex items-center justify-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-200">
            <BookOpen size={15} className="text-indigo-500 dark:text-indigo-400" aria-hidden="true" /> 저장된 대본
          </h2>
          <SavedList {...list} />
        </>
      )}
    </div>
  );
}
