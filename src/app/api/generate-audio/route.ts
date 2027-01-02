import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { resolveVoiceModel } from '@/constants/models';
import { GeminiFailReason, classifyGeminiError } from '@/utils/gemini';
import { geminiKey } from '@/utils/geminiKey';
import { VOICE_ENGINES } from '@/constants/voices';
import { DEFAULT_VOICE, pickVoices, speakFree, speakGemini, speakSpare, speechText } from '@/utils/speech';

export const maxDuration = 150;

// The browser sends a long script in several requests of this size, so the answer stays under the host's 4.5 MB limit.
const MAX_SEGMENTS = 10;
// The free service starts refusing at about five at once.
const FREE_CONCURRENCY = 3;

const AudioRequestSchema = z.object({
  segments: z.array(z.object({
    idx: z.number().int().min(0),
    text: z.string().min(1).max(2000),
    speaker: z.string().max(20),
  })).min(1).max(MAX_SEGMENTS),
  // A monologue has no second speaker, and the model then answers `B: null`.
  speakers: z.record(z.string(), z.object({
    gender: z.enum(['male', 'female']).optional().catch(undefined),
  }).nullish()).nullish(),
  language: z.enum(['Vietnamese', 'English']).default('Vietnamese'),
  engine: z.enum(VOICE_ENGINES).default('free'),
  // Vietnamese read by the paid voice: a Hà Nội or Sài Gòn accent. Free voices have a fixed one.
  region: z.enum(['north', 'south']).default('north'),
  // Which paid model reads; a name that is not offered becomes the default.
  voiceModel: z.string().optional().default(''),
  apiKey: z.string().optional().default(''),
});

export async function POST(req: NextRequest) {
  try {
    const parsed = AudioRequestSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({
        error: 'Invalid request',
        details: parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join(', '),
      }, { status: 400 });
    }

    const { segments, speakers, language, engine, region } = parsed.data;
    const apiKey = geminiKey(parsed.data.apiKey);
    const voiceModel = resolveVoiceModel(parsed.data.voiceModel);
    const voices = pickVoices(speakers ?? {});

    const voiceSegment = async ({ idx, text, speaker }: typeof segments[number]) => {
      const line = speechText(text);
      const voice = voices[speaker] ?? DEFAULT_VOICE;
      // The paid service is only ever used when it was chosen. Each next one is tried only if the one before failed.
      const readers = [
        ...(engine === 'gemini' && apiKey ? [{ paid: true, spare: false, read: () => speakGemini(line, language, voice, apiKey, voiceModel, region) }] : []),
        { paid: false, spare: false, read: () => speakFree(line, language, voice) },
        { paid: false, spare: true, read: () => speakSpare(line, language) },
      ];
      // Why the paid voice, though chosen, did not read this line: the page says so. Unset when it did.
      let instead: GeminiFailReason | undefined = engine === 'gemini' && !apiKey ? 'bad_key' : undefined;
      for (const { paid, spare, read } of readers) {
        try {
          const audio = await read();
          return { idx, audioContent: audio.data, mime: audio.mime, spare, regional: 'regional' in audio ? audio.regional : false, instead };
        } catch (error) {
          if (paid) instead = classifyGeminiError(error).reason;
          console.error(`[Audio] line ${idx} (${engine}):`, error instanceof Error ? error.message : error);
        }
      }
      return { idx, audioContent: '', mime: '', spare: true, regional: false, instead };
    };

    const queue = [...segments];
    const results: Awaited<ReturnType<typeof voiceSegment>>[] = [];
    const worker = async () => {
      while (queue.length > 0) results.push(await voiceSegment(queue.shift()!));
    };
    await Promise.all(Array.from({ length: engine === 'free' ? FREE_CONCURRENCY : MAX_SEGMENTS }, worker));

    return NextResponse.json({ segments: results });
  } catch (error: unknown) {
    console.error('[Audio] request failed:', error);
    return NextResponse.json({ error: 'Generation failed', details: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}
