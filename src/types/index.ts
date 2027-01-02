import type { UsedExpression } from '../utils/expressions';
import type { FailReason } from '../utils/apiRetry';
import type { VoiceEngine } from '../constants/voices';

export interface ScriptItem {
  speaker: string;
  text: string;
  translation: string;
  // Who the speaker is in the scene ("손님"). Unset in sessions saved before 2026-11-30.
  role?: string;
  // Decides the voice. Unset in sessions saved before 2026-12-01.
  gender?: 'male' | 'female';
  word_analysis?: string | WordAnalysisObj[];
  segmentIndex?: number;
  // Word analysis arrives after the script. Unset = nothing outstanding (done, or an older saved session).
  analysisStatus?: 'pending' | 'failed';
}

export interface WordAnalysisObj {
  word: string;
  meaning: string;
  grammar: string;
  // "expression: real meaning"; absent in sessions saved before 2026-11-30.
  slang?: string;
}

export interface GeneratedSet {
  id: string;
  script: ScriptItem[];
  timestamp: Date;
  input: string;
  // The scene the model made up when no topic was typed. Unset with a topic, and in sessions saved before 2026-12-12.
  situation?: string;
  // What was typed under [넣을 표현], and the words in the script that stand for it. Unset when nothing was.
  expressions?: UsedExpression[];
  // The voices it was made with; a missing line is made with the same. Unset in sessions saved before 2027-01-02.
  voiceEngine?: VoiceEngine;
  // Lines read by the one-voice spare reader, and lines the free voice read because the paid one could not, and why.
  spareLines?: number[];
  insteadLines?: number[];
  insteadReason?: FailReason;
}

// Map of segmentIndex -> Blob URL
export type AudioMap = { [key: number]: string };

export interface TimelineSegment {
  start: number;
  end: number;
  index: number;
}
