// Which service reads the lines. The free one is not an official service and can stop working without notice.
export const VOICE_ENGINES = ['free', 'gemini'] as const;
export type VoiceEngine = typeof VOICE_ENGINES[number];

export const VOICE_ENGINE_LABEL: Record<VoiceEngine, string> = { free: '무료', gemini: '제미나이' };

export const VOICE_ENGINE_HINT: Record<VoiceEngine, string> = {
  free: '요금이 없어요. 서비스가 막히면 예비 목소리 하나로 읽어요.',
  gemini: '요금이 나가요(30초 대본에 약 6원). 새로 만들 때만 나가고, 다시 듣기는 공짜예요.',
};

export const normalizeVoiceEngine = (value: unknown): VoiceEngine => (value === 'gemini' ? 'gemini' : 'free');
