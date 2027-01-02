import { EdgeTTS } from 'node-edge-tts';
import { classifyGeminiError } from './gemini';

export type Gender = 'male' | 'female';

const SPEECH_TIMEOUT_MS = 25000;
const RETRY_WAIT_MS = 1500;

// The second voice is for a scene where both speakers have the same gender, so they still sound like two people.
const VOICES: Record<Gender, [string, string]> = {
  female: ['Kore', 'Leda'],
  male: ['Charon', 'Puck'],
};

/**
 * Vietnamese voices with a fixed accent (2026-12-08). Saying the accent in each request did not make North and
 * South audible apart; voices made once as a person from Hà Nội or Sài Gòn did (the user told all 12 apart).
 * They live in the project of the key they were made with (.env.local) until 2027-12-08 (renew by then); with
 * another key they are not found, and the plain voices above read instead.
 */
export type VoiceRegion = 'north' | 'south';
export const REGION_VOICES: Record<VoiceRegion, Record<Gender, [string, string]>> = {
  north: { female: ['voice_yrqomnml8xic', 'voice_x68sez592rve'], male: ['voice_0sagiw39btny', 'voice_61nngz07kzph'] },
  south: { female: ['voice_26epc0q2iyaz', 'voice_39i11coami0n'], male: ['voice_6ghpb8a3l0t2', 'voice_q0xqgnzv1csi'] },
};

const LANG_CODE = { Vietnamese: 'vi-VN', English: 'en-US' } as const;
const GOOGLE_LANG = { Vietnamese: 'vi', English: 'en' } as const;

export type SpeechLanguage = keyof typeof LANG_CODE;

/**
 * The free service has one Vietnamese voice per gender. Two speakers of one gender both get it as it is: a shifted
 * pitch made the second one say words oddly (the user, 2026-12-17), so the voice follows the speaker's gender only.
 */
export const FREE_VOICES: Record<SpeechLanguage, Record<Gender, [string, string]>> = {
  Vietnamese: {
    female: ['vi-VN-HoaiMyNeural', 'vi-VN-HoaiMyNeural'],
    male: ['vi-VN-NamMinhNeural', 'vi-VN-NamMinhNeural'],
  },
  English: {
    female: ['en-US-AriaNeural', 'en-US-JennyNeural'],
    male: ['en-US-ChristopherNeural', 'en-US-GuyNeural'],
  },
};
const FREE_ATTEMPTS = 5;
// No new attempt after this long: the user is waiting, and the other lines with them.
const FREE_BUDGET_MS = 20000;
/**
 * The service can also go silent: no refusal, no answer. Waiting for it line by line took 74s for eight lines, past
 * the 60s the server then had, and the lines already read were lost with it (2027-01-02). So when a line gets no answer and no other
 * line got one meanwhile, every line goes straight to the spare voice for this long.
 */
const FREE_SILENT_MS = 30000;
let freeSilentUntil = 0;
let freeAnsweredAt = 0;

export interface SpeakerVoice { gender: Gender; nth: 0 | 1 }
type Audio = { data: string; mime: string };

/** One voice per speaker: by gender, and never the same voice for two speakers of one scene. */
export function pickVoices(speakers: Record<string, { gender?: Gender } | null | undefined>): Record<string, SpeakerVoice> {
  const used: Record<Gender, number> = { female: 0, male: 0 };
  const voices: Record<string, SpeakerVoice> = {};
  for (const name of Object.keys(speakers).sort()) {
    // Scripts saved before genders were kept: two different voices is still better than one.
    const gender = speakers[name]?.gender ?? (name === 'B' ? 'male' : 'female');
    voices[name] = { gender, nth: used[gender]++ % 2 === 0 ? 0 : 1 };
  }
  return voices;
}

export const DEFAULT_VOICE: SpeakerVoice = { gender: 'female', nth: 0 };

// Line breaks are read as pauses, and <word> would be acted out as a sound effect instead of read.
export const speechText = (text: string) => text.replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim();

/** A plain voice by name, or a made voice by its `voice_...` id. */
type VoicePick = { name: string } | { made: string };

async function speakOnce(text: string, language: SpeechLanguage, pick: VoicePick, apiKey: string, model: string): Promise<Audio> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        // A third of the size of the default WAV; keeps a long script under the host's response limit.
        responseFormat: { audio: { mimeType: 'AUDIO_MP3' } },
        speechConfig: {
          languageCode: LANG_CODE[language],
          voiceConfig: 'made' in pick ? { voice: pick.made } : { prebuiltVoiceConfig: { voiceName: pick.name } },
        },
      },
    }),
    signal: AbortSignal.timeout(SPEECH_TIMEOUT_MS),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`[${res.status}] ${data?.error?.message ?? res.statusText}`);
  const parts: { inlineData?: { data?: string; mimeType?: string } }[] = data?.candidates?.[0]?.content?.parts ?? [];
  const audio = parts.find(p => p.inlineData?.data)?.inlineData;
  if (!audio?.data) throw new Error('[502] no audio in the answer');
  return { data: audio.data, mime: /wav/.test(audio.mimeType ?? '') ? 'audio/wav' : 'audio/mpeg' };
}

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms + Math.random() * 500));

async function speakWithRetry(text: string, language: SpeechLanguage, pick: VoicePick, apiKey: string, model: string): Promise<Audio> {
  try {
    return await speakOnce(text, language, pick, apiKey, model);
  } catch (error) {
    const failure = classifyGeminiError(error);
    if (!failure.retryable || failure.reason === 'timeout') throw error;
    await pause(RETRY_WAIT_MS);
    return speakOnce(text, language, pick, apiKey, model);
  }
}

/** Which voice reads: a Vietnamese line with a region gets that region's made voice. */
export function paidVoice(language: SpeechLanguage, voice: SpeakerVoice, region?: VoiceRegion): VoicePick {
  if (language === 'Vietnamese' && region) return { made: REGION_VOICES[region][voice.gender][voice.nth] };
  return { name: VOICES[voice.gender][voice.nth] };
}

/**
 * Paid, official. `model` reads every line, made voice or plain. `regional` in the answer says a made regional voice read it. If that voice is refused (another
 * key, or it expired), the plain voice reads instead, so the line still gets a paid voice.
 */
export async function speakGemini(
  text: string, language: SpeechLanguage, voice: SpeakerVoice, apiKey: string, model: string, region?: VoiceRegion,
): Promise<Audio & { regional: boolean }> {
  const pick = paidVoice(language, voice, region);
  if ('made' in pick) {
    try {
      return { ...(await speakWithRetry(text, language, pick, apiKey, model)), regional: true };
    } catch (error) {
      if (classifyGeminiError(error).retryable) throw error;
      console.error('[Audio] regional voice refused, plain voice instead:', error instanceof Error ? error.message : error);
    }
  }
  return { ...(await speakWithRetry(text, language, { name: VOICES[voice.gender][voice.nth] }, apiKey, model)), regional: false };
}

/** Free: the reader built into the Edge browser. Refuses some requests when several come at once, so it asks again. */
export async function speakFree(text: string, language: SpeechLanguage, voice: SpeakerVoice): Promise<Audio> {
  const name = FREE_VOICES[language][voice.gender][voice.nth];
  const startedAt = Date.now();
  for (let attempt = 1; ; attempt++) {
    if (Date.now() < freeSilentUntil) throw new Error('the free voices are not answering');
    const askedAt = Date.now();
    try {
      const reader = new EdgeTTS({
        voice: name, lang: LANG_CODE[language],
        outputFormat: 'audio-24khz-96kbitrate-mono-mp3', timeout: 12000,
      });
      const chunks: Buffer[] = [];
      for await (const chunk of reader.streamAudio(text)) if (Buffer.isBuffer(chunk)) chunks.push(chunk);
      if (chunks.length === 0) throw new Error('empty audio');
      freeAnsweredAt = Date.now();
      return { data: Buffer.concat(chunks).toString('base64'), mime: 'audio/mpeg' };
    } catch (error) {
      if (/timed out/i.test(String(error)) && freeAnsweredAt < askedAt) {
        freeSilentUntil = Date.now() + FREE_SILENT_MS;
        throw error;
      }
      // 403 = the service changed its rules; asking again cannot help.
      if (attempt >= FREE_ATTEMPTS || Date.now() - startedAt > FREE_BUDGET_MS || /403/.test(String(error))) throw error;
      await pause(500 * attempt);
    }
  }
}

/** Spare voice: Google Translate's reader. One female voice only, so it is used only when the real one fails. */
export async function speakSpare(text: string, language: SpeechLanguage): Promise<Audio> {
  // It reads at most 200 characters at a time.
  const pieces: string[] = [];
  for (const word of text.split(' ')) {
    const last = pieces[pieces.length - 1];
    if (last !== undefined && last.length + 1 + word.length <= 200) pieces[pieces.length - 1] = `${last} ${word}`;
    else pieces.push(word.slice(0, 200));
  }
  const buffers: Buffer[] = [];
  for (const piece of pieces) {
    const params = new URLSearchParams({ ie: 'UTF-8', q: piece, tl: GOOGLE_LANG[language], total: '1', idx: '0', textlen: String(piece.length), client: 'tw-ob' });
    const res = await fetch(`https://translate.google.com/translate_tts?${params}`, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`spare voice failed: ${res.status}`);
    buffers.push(Buffer.from(await res.arrayBuffer()));
  }
  return { data: Buffer.concat(buffers).toString('base64'), mime: 'audio/mpeg' };
}
