// The progress bar covers the whole roleplay in both ways of playing: one merged file, or one file per line.
// Both are described by the same list of lines with their start and end, so a place on the bar means the
// same line whichever is playing.
import type { TimelineSegment } from '../types';

// Dropped at the very end, the last line would be over before anything is heard.
const END_MARGIN = 0.1;

/** Where the last voice stops. The silence after it is not part of the bar. */
export const trackLength = (timeline: TimelineSegment[]) => timeline[timeline.length - 1]?.end ?? 0;

export const lineStart = (timeline: TimelineSegment[], index: number) =>
  timeline.find(s => s.index === index)?.start ?? 0;

/**
 * The line at `time`, the place in the whole roleplay, and how far into that line it is.
 * A place in the silence between two lines is the start of the line after it.
 */
export function spotAt(timeline: TimelineSegment[], time: number): { index: number; time: number; offset: number } | null {
  const total = trackLength(timeline);
  if (!(total > 0) || !Number.isFinite(time)) return null;
  const wanted = Math.min(Math.max(0, time), Math.max(0, total - END_MARGIN));
  const line = timeline.find(s => wanted < s.end) ?? timeline[timeline.length - 1];
  const at = Math.max(wanted, line.start);
  return { index: line.index, time: at, offset: at - line.start };
}

/** 75.4 -> "1:15" */
export function clockText(seconds: number): string {
  const s = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
