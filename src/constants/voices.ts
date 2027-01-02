// Which service reads the lines. The free one is not an official service and can stop working without notice.
export const VOICE_ENGINES = ['free', 'gemini'] as const;
export type VoiceEngine = typeof VOICE_ENGINES[number];

export const VOICE_ENGINE_LABEL: Record<VoiceEngine, string> = { free: '무료', gemini: '제미나이' };

export const VOICE_ENGINE_HINT: Record<VoiceEngine, string> = {
  free: '요금이 없어요. 서비스가 막히면 예비 목소리 하나로 읽어요.',
  gemini: '요금이 나가요(30초 대본에 약 12원). 새로 만들 때만 나가고, 다시 듣기는 공짜예요.',
};

/** Accent of the paid Vietnamese voices (2026-12-08). North unless South was picked. */
export const VOICE_REGIONS = ['north', 'south'] as const;
export type VoiceRegion = typeof VOICE_REGIONS[number];
export const VOICE_REGION_LABEL: Record<VoiceRegion, string> = { north: '북부(하노이)', south: '남부(사이공)' };
export const normalizeVoiceRegion = (value: unknown): VoiceRegion => (value === 'south' ? 'south' : 'north');

export const normalizeVoiceEngine = (value: unknown): VoiceEngine => (value === 'gemini' ? 'gemini' : 'free');
