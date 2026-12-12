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
}

// Map of segmentIndex -> Blob URL
export type AudioMap = { [key: number]: string };

export interface TimelineSegment {
  start: number;
  end: number;
  index: number;
}
