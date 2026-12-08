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
