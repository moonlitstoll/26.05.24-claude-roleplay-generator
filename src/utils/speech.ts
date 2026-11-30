import { EdgeTTS } from 'node-edge-tts';
import { classifyGeminiError } from './gemini';

export type Gender = 'male' | 'female';

const SPEECH_MODEL = 'gemini-3.8-flash-lite-tts';
const SPEECH_TIMEOUT_MS = 25000;
const RETRY_WAIT_MS = 1500;

// The second voice is for a scene where both speakers have the same gender, so they still sound like two people.
const VOICES: Record<Gender, [string, string]> = {
  female: ['Kore', 'Leda'],
  male: ['Charon', 'Puck'],
};

const LANG_CODE = { Vietnamese: 'vi-VN', English: 'en-US' } as const;
const GOOGLE_LANG = { Vietnamese: 'vi', English: 'en' } as const;

export type SpeechLanguage = keyof typeof LANG_CODE;

// The free service has one Vietnamese voice per gender, so the second speaker of a gender gets a shifted pitch.
const FREE_VOICES: Record<SpeechLanguage, Record<Gender, [FreeVoice, FreeVoice]>> = {
  Vietnamese: {
    female: [{ name: 'vi-VN-HoaiMyNeural', pitch: 'default' }, { name: 'vi-VN-HoaiMyNeural', pitch: '+25Hz' }],
    male: [{ name: 'vi-VN-NamMinhNeural', pitch: 'default' }, { name: 'vi-VN-NamMinhNeural', pitch: '-20Hz' }],
  },
  English: {
    female: [{ name: 'en-US-AriaNeural', pitch: 'default' }, { name: 'en-US-JennyNeural', pitch: 'default' }],
    male: [{ name: 'en-US-ChristopherNeural', pitch: 'default' }, { name: 'en-US-GuyNeural', pitch: 'default' }],
  },
};
const FREE_ATTEMPTS = 5;
// No new attempt after this long: the server function itself only lives 60s.
const FREE_BUDGET_MS = 20000;

interface FreeVoice { name: string; pitch: string }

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

async function speakOnce(text: string, language: SpeechLanguage, voiceName: string, apiKey: string): Promise<Audio> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${SPEECH_MODEL}:generateContent`, {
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
          voiceConfig: { prebuiltVoiceConfig: { voiceName } },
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

/** Paid, official. */
export async function speakGemini(text: string, language: SpeechLanguage, voice: SpeakerVoice, apiKey: string): Promise<Audio> {
  const voiceName = VOICES[voice.gender][voice.nth];
  try {
    return await speakOnce(text, language, voiceName, apiKey);
  } catch (error) {
    const failure = classifyGeminiError(error);
    if (!failure.retryable || failure.reason === 'timeout') throw error;
    await pause(RETRY_WAIT_MS);
    return speakOnce(text, language, voiceName, apiKey);
  }
}

/** Free: the reader built into the Edge browser. Refuses some requests when several come at once, so it asks again. */
export async function speakFree(text: string, language: SpeechLanguage, voice: SpeakerVoice): Promise<Audio> {
  const { name, pitch } = FREE_VOICES[language][voice.gender][voice.nth];
  const startedAt = Date.now();
  for (let attempt = 1; ; attempt++) {
    try {
      const reader = new EdgeTTS({
        voice: name, lang: LANG_CODE[language], pitch,
        outputFormat: 'audio-24khz-96kbitrate-mono-mp3', timeout: 12000,
      });
      const chunks: Buffer[] = [];
      for await (const chunk of reader.streamAudio(text)) if (Buffer.isBuffer(chunk)) chunks.push(chunk);
      if (chunks.length === 0) throw new Error('empty audio');
      return { data: Buffer.concat(chunks).toString('base64'), mime: 'audio/mpeg' };
    } catch (error) {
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
