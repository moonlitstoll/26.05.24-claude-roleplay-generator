import type { GeneratedSet } from '../types';

export const RECENT_SITUATIONS = 50;

const isNoTopic = (input: string | undefined) => {
  const t = input?.trim();
  return !t || t === 'Random' || t === 'Random Topic';
};

/**
 * Scenes of the saved scripts, newest first as given: those made without a topic when `topic` is empty, else those
 * made on the same topic (since 2026-12-14 a typed topic gets a new scene each time, and avoids the ones made before).
 */
export function recentSituations(
  sessions: { input?: string; sets: Pick<GeneratedSet, 'situation'>[] }[], topic = '',
): string[] {
  const wanted = topic.trim();
  return sessions
    .filter(s => (wanted ? s.input?.trim() === wanted : isNoTopic(s.input)))
    .flatMap(s => s.sets.map(set => set.situation))
    .filter((v): v is string => !!v)
    .slice(0, RECENT_SITUATIONS);
}
