// The saved list: which scripts have a star, the order, and finding one by name.
// There is one order, made here: what plays next (playlist.ts) follows the list on screen.
import { sessionSubtitle, sessionTitle } from './sessionTitle';

// Kept beside the other choices in localStorage, so saved scripts (IndexedDB) stay exactly as they are.
export const FAVORITES_KEY = 'roleplay_favorites';
/** Ids of the scripts the user opened, made or starred, the latest first. */
export const RECENT_KEY = 'roleplay_recent_open';

export function decodeIds(raw: string | null | undefined): string[] {
  try {
    const v = JSON.parse(raw || '[]');
    return Array.isArray(v) ? v.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export const toggleFavorite = (favorites: string[], id: string): string[] =>
  (favorites.includes(id) ? favorites.filter(f => f !== id) : [...favorites, id]);

/**
 * Puts a script at the front. Only for what the user does: opening it from the list, making it, starring it.
 * Never for listening on or ⏮⏭: the order would change under the player and it would go back and forth
 * between two scripts.
 */
export const touchRecent = (recent: string[], id: string): string[] => [id, ...recent.filter(r => r !== id)];

// Tone marks and case do not matter, so "cafe buoi" finds "Café buổi" (same rule as the script app).
const fold = (s: string) => s
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/đ/g, 'd').replace(/Đ/g, 'D')
  .toLowerCase();

export function matchesTitle(title: string, query: string): boolean {
  const q = fold(query).trim();
  return !q || fold(title).includes(q);
}

/** Starred ones first; within each group the latest opened first, then the rest in the order given (newest first). */
export function orderSaved<T extends { id: string }>(list: T[], favorites: string[], recent: string[]): T[] {
  const opened = recent.flatMap(id => list.filter(s => s.id === id));
  const all = [...opened, ...list.filter(s => !recent.includes(s.id))];
  return [...all.filter(s => favorites.includes(s.id)), ...all.filter(s => !favorites.includes(s.id))];
}

/** By the name or the line under it. */
export const findByTitle = <T extends Parameters<typeof sessionSubtitle>[0]>(list: T[], query: string): T[] =>
  list.filter(s => matchesTitle(sessionTitle(s.input, s.sets?.[0]?.situation), query) || matchesTitle(sessionSubtitle(s), query));
