'use client';

import React, { useMemo, useState } from 'react';
import { MessageCircle, Plus, Search, Star, Trash2 } from 'lucide-react';
import { SavedSession } from '../utils/storage';
import { hasVoice, lineCount } from '../utils/playlist';
import { findByTitle } from '../utils/savedList';
import { sessionSubtitle, sessionTitle } from '../utils/sessionTitle';

export interface SavedListProps {
  /** In the order to show. The same order plays (orderSaved). */
  history: SavedSession[];
  activeId?: string;
  favorites: string[];
  onOpen: (session: SavedSession) => void;
  onToggleFavorite: (id: string) => void;
  onDelete: (id: string) => void;
  /** A '새 대본' button beside the search box (the list window; the first screen has its own big one). */
  onNew?: () => void;
}

// 28px to see, taller to press: a near miss would open the script and stop what is playing.
const ICON_BTN = "relative z-10 p-1.5 rounded-lg transition-colors before:content-[''] before:absolute before:inset-x-0 before:-inset-y-2";

function SavedRow({ session, active, favorite, onOpen, onToggleFavorite, onDelete }: {
  session: SavedSession;
  active: boolean;
  favorite: boolean;
} & Pick<SavedListProps, 'onOpen' | 'onToggleFavorite' | 'onDelete'>) {
  const voiced = hasVoice(session);
  const made = new Date(session.timestamp);
  const subtitle = sessionSubtitle(session);
  return (
    <li
      className={`relative flex items-center gap-2.5 px-3 py-2 rounded-xl border transition-colors ${active
        ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-700'
        : 'bg-white dark:bg-slate-800 border-emerald-300 dark:border-emerald-800 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/25'}`}
    >
      <span className={`shrink-0 w-8 h-8 rounded-lg flex items-center justify-center ${active
        ? 'bg-indigo-600 text-white'
        : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400'}`}
      >
        <MessageCircle size={16} aria-hidden="true" />
      </span>
      <div className="flex-1 min-w-0">
        {/* The button's press area is the whole row; the star and the bin lie on top of it. */}
        <button
          onClick={() => onOpen(session)}
          aria-current={active || undefined}
          className="block w-full text-left before:content-[''] before:absolute before:inset-0 before:rounded-xl"
        >
          <span className={`line-clamp-2 text-[15px] leading-snug font-bold ${active ? 'text-indigo-900 dark:text-indigo-100' : 'text-slate-700 dark:text-slate-300'}`}>
            {sessionTitle(session.input, session.sets[0]?.situation)}
          </span>
          {subtitle && <span className="block truncate text-[13px] leading-snug text-slate-600 dark:text-slate-400">{subtitle}</span>}
        </button>
        <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="min-w-0 flex items-center gap-1.5 whitespace-nowrap">
            <span className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold ${voiced
              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
              : 'bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'}`}
            >
              {voiced ? '음성 있음' : '음성 없음'}
            </span>
            <span className="truncate">
              {[`${lineCount(session)}문장`, session.language === 'English' && '영어', `${made.getMonth() + 1}/${made.getDate()}`].filter(Boolean).join(' · ')}
            </span>
          </span>
          <span className="shrink-0 flex items-center gap-1 -mr-1.5">
            <button
              onClick={() => onToggleFavorite(session.id)}
              aria-pressed={favorite}
              aria-label={favorite ? '즐겨찾기 해제' : '즐겨찾기'}
              className={`${ICON_BTN} ${favorite ? 'text-amber-500 dark:text-amber-400' : 'text-slate-400 dark:text-slate-500 hover:text-amber-500'}`}
            >
              <Star size={16} className={favorite ? 'fill-current' : ''} />
            </button>
            <button
              onClick={() => onDelete(session.id)}
              aria-label="이 대본 삭제"
              className={`${ICON_BTN} text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400`}
            >
              <Trash2 size={16} />
            </button>
          </span>
        </div>
      </div>
    </li>
  );
}

/** Saved scripts with a search box, starred ones on top. One part for the first screen and the list window. */
// Memoized: the page re-renders several times a second while something plays.
export default React.memo(function SavedList({ history, activeId, favorites, onOpen, onToggleFavorite, onDelete, onNew }: SavedListProps) {
  const [query, setQuery] = useState('');
  const shown = useMemo(() => findByTitle(history, query), [history, query]);

  return (
    <>
      <div className="flex gap-2 mb-2.5">
      <label className="flex-1 min-w-0 flex items-center gap-2 h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500 focus-within:border-indigo-500 dark:focus-within:border-indigo-500">
        <Search size={15} className="shrink-0" aria-hidden="true" />
        {/* 16px text: a phone browser zooms the page in on a smaller one. */}
        <input
          type="search"
          enterKeyHint="search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="대본 이름으로 찾기"
          aria-label="대본 이름으로 찾기"
          className="flex-1 min-w-0 bg-transparent outline-none text-base text-slate-900 dark:text-slate-100 placeholder:text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500"
        />
      </label>
      {onNew && (
        <button
          onClick={onNew}
          className="shrink-0 h-10 px-3 inline-flex items-center gap-1 rounded-xl border border-indigo-300 dark:border-indigo-500/60 bg-indigo-50 dark:bg-indigo-500/10 text-sm font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 transition-colors"
        >
          <Plus size={16} aria-hidden="true" /> 새 대본
        </button>
      )}
      </div>
      {shown.length === 0 ? (
        <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">맞는 대본이 없어요. 찾는 말을 지우면 모두 보여요.</p>
      ) : (
        <ul className="space-y-2">
          {shown.map(session => (
            <SavedRow
              key={session.id}
              session={session}
              active={session.id === activeId}
              favorite={favorites.includes(session.id)}
              onOpen={onOpen}
              onToggleFavorite={onToggleFavorite}
              onDelete={onDelete}
            />
          ))}
        </ul>
      )}
    </>
  );
});
