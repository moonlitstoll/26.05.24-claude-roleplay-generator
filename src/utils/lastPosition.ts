// Where the user was listening (roleplay_last_pos), so the app opens there again after it was closed.
export const LAST_POS_KEY = 'roleplay_last_pos';

export interface LastPosition { id: string; index: number }

export function encodeLastPosition(id: string | undefined, index: number): string | null {
  if (!id || !Number.isInteger(index) || index < 0) return null;
  return JSON.stringify({ id, index });
}

export function decodeLastPosition(raw: string | null | undefined): LastPosition | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    if (v && typeof v.id === 'string' && v.id && Number.isInteger(v.index) && v.index >= 0) return { id: v.id, index: v.index };
  } catch { /* broken value: start fresh */ }
  return null;
}

/** The line to open at: the saved one, or the first line if the roleplay is now shorter. */
export function resumeIndex(pos: LastPosition, lineCount: number): number {
  return pos.index < lineCount ? pos.index : 0;
}

// The last line highlighted in each roleplay (roleplay_line_pos), so moving to another one, by any way, opens it
// where the user left it. Kept for the most recent LINE_POS_LIMIT roleplays.
export const LINE_POS_KEY = 'roleplay_line_pos';
export const LINE_POS_LIMIT = 500;

export type LinePositions = Record<string, number>;

export function decodeLinePositions(raw: string | null | undefined): LinePositions {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    const out: LinePositions = {};
    for (const [id, index] of Object.entries(v)) {
      if (id && Number.isInteger(index) && (index as number) >= 0) out[id] = index as number;
    }
    return out;
  } catch { /* broken value: start fresh */ }
  return {};
}

/** The map with this roleplay's line, moved to the newest place; the oldest ones go past the limit. */
export function rememberLine(map: LinePositions, id: string | undefined, index: number, limit = LINE_POS_LIMIT): LinePositions {
  if (!id || !Number.isInteger(index) || index < 0) return map;
  if (map[id] === index) return map;
  const rest = Object.entries(map).filter(([key]) => key !== id);
  return Object.fromEntries([...rest.slice(Math.max(0, rest.length - limit + 1)), [id, index]]);
}

/**
 * The line a roleplay opens at when the user moves to it: the last one highlighted in it.
 * The first line with a voice when it was never opened, or when it was heard to the end (nothing with a voice
 * comes after the saved line). A saved line without a voice gives the next one that has a voice.
 */
export function startLine(saved: number | undefined, total: number, voiced: (index: number) => boolean): number {
  const firstFrom = (from: number) => {
    for (let i = from; i < total; i++) if (voiced(i)) return i;
    return -1;
  };
  const first = Math.max(0, firstFrom(0));
  if (saved === undefined || !Number.isInteger(saved) || saved < 0 || saved >= total) return first;
  const after = firstFrom(saved + 1);
  if (after < 0) return first;
  return voiced(saved) ? saved : after;
}
