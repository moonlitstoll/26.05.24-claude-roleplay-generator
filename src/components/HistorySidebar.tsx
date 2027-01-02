'use client';

import React from 'react';
import { History as HistoryIcon, Plus, Trash2, X } from 'lucide-react';
import { useBackLayer } from '../hooks/useBackLayer';
import SavedList, { SavedListProps } from './SavedList';

interface HistorySidebarProps extends SavedListProps {
  onClearAll: () => void;
  /** The list could not be read: not the same as having none. */
  unreadable: boolean;
  onClose: () => void;
}

export default function HistorySidebar({ history, onClearAll, onClose, unreadable, ...list }: HistorySidebarProps) {
  useBackLayer(true, onClose, { modal: true });
  return (
    <div className="fixed inset-0 z-[100] bg-slate-900/40 dark:bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="저장된 대본"
        className="bg-white dark:bg-slate-800 rounded-3xl shadow-2xl w-full max-w-md max-h-[90dvh] sm:max-h-[80dvh] flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="p-4 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between">
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <HistoryIcon size={20} className="text-indigo-600 dark:text-indigo-400" />
            저장된 대본
          </h2>
          <button onClick={onClose} aria-label="닫기" className="p-2 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl transition-colors">
            <X size={20} className="text-slate-500 dark:text-slate-400" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-3">
          {history.length === 0 && (
            <div className="py-10 flex flex-col items-center gap-3">
              <p className="text-center text-slate-500 dark:text-slate-400 text-sm">{unreadable ? '저장된 대본을 불러오지 못했어요.' : '아직 저장된 대본이 없어요.'}</p>
              {list.onNew && (
                <button onClick={list.onNew} className="h-10 px-4 inline-flex items-center gap-1 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold transition-colors">
                  <Plus size={16} aria-hidden="true" /> 새 대본 만들기
                </button>
              )}
            </div>
          )}
          {history.length > 0 && <SavedList history={history} {...list} />}
        </div>

        {history.length > 0 && (
          <div className="p-3 border-t border-slate-100 dark:border-slate-700">
            <button
              onClick={onClearAll}
              className="w-full py-2.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Trash2 size={15} /> 전체 삭제
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
