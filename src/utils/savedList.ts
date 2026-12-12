// The saved list: which scripts have a star, the order on screen, and finding one by name.
// Only the screen order changes here. What plays next keeps its own order (playlist.ts).
import { sessionTitle } from './sessionTitle';

// Kept beside the other choices in localStorage, so saved scripts (IndexedDB) stay exactly as they are.
export const FAVORITES_KEY = 'roleplay_favorites';

export function decodeFavorites(raw: string | null | undefined): string[] {
  try {
    const v = JSON.parse(raw || '[]');
    return Array.isArray(v) ? v.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export const toggleFavorite = (favorites: string[], id: string): string[] =>
  (favorites.includes(id) ? favorites.filter(f => f !== id) : [...favorites, id]);

// Tone marks and case do not matter, so "cafe buoi" finds "Café buổi" (same rule as the script app).
const fold = (s: string) => s
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/đ/g, 'd').replace(/Đ/g, 'D')
  .toLowerCase();

export function matchesTitle(title: string, query: string): boolean {
  const q = fold(query).trim();
  return !q || fold(title).includes(q);
}

/** Starred ones first; within each group the order given (newest first). */
export function listForScreen<T extends { id: string; input: string; sets?: { situation?: string }[] }>(
  list: T[], favorites: string[], query: string,
): T[] {
  const found = list.filter(s => matchesTitle(sessionTitle(s.input, s.sets?.[0]?.situation), query));
  return [...found.filter(s => favorites.includes(s.id)), ...found.filter(s => !favorites.includes(s.id))];
}
