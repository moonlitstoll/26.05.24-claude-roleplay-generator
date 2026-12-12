import type { GeneratedSet } from '../types';

// A group of scenes can come back after 13 scripts, so no scene is used twice within this many.
export const RECENT_SITUATIONS = 50;

/** Scenes of the saved scripts made without a topic, in the order given (newest first). */
export function recentSituations(sessions: { sets: Pick<GeneratedSet, 'situation'>[] }[]): string[] {
  return sessions
    .flatMap(s => s.sets.map(set => set.situation))
    .filter((v): v is string => !!v)
    .slice(0, RECENT_SITUATIONS);
}
