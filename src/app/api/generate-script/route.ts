import { NextRequest, NextResponse } from 'next/server';
import { GenerateContentResult, GoogleGenerativeAI } from '@google/generative-ai';
import {
  generateContentWithRetry,
  parseModelJson,
  classifyGeminiError,
  modelTuning,
  BadModelOutputError,
  ANSWER_BY_MS,
  GEMINI_REQUEST_TIMEOUT_MS,
} from '@/utils/gemini';
import { resolveModel } from '@/constants/models';
import { geminiKey } from '@/utils/geminiKey';
import { z } from 'zod';
import { DIALOGUE_SCHEMA, SCENE_DIALOGUE_SCHEMA, getBaseInstruction, buildDialoguePrompt } from './prompts';
import { SCENE_INPUT, cleanSituation, drawDirection, expressionScenePrompt, gendersInTopic, isMixed, drawTurn, scenePrompt, tiesInTopic, topicScenePrompt } from './scene';
import { alteredSentences } from './verbatim';
import { RECENT_SITUATIONS } from '@/utils/recentSituations';
import { EXPRESSION_MAX, expressionProblem } from '@/utils/expressions';
import { ExpressionPlan, ExpressionReport, checkExpressions, drawScene, expressionPrompt, missedOf, withExpressionPlan, withExpressionReport } from './expressions';

// 300 at most on this plan. The page waits a little longer than this (GIVE_UP_SECONDS in utils/apiRetry).
export const maxDuration = 150;

// A second try for left-out expressions has to end by ANSWER_BY_MS too, or the first script would be lost with it.
const SECOND_TRY_MIN_MS = 15000;

const RequestSchema = z.object({
  input: z.string().max(2000).default(''),
  language: z.enum(['Vietnamese', 'English']).default('Vietnamese'),
  count: z.number().int().min(0).max(10).default(3),
  apiKey: z.string().optional().default(''),
  model: z.string().optional().default(''),
  accentMode: z.string().default('all-standard'),
  mode: z.enum(['roleplay', 'analysis']).default('roleplay'),
  // The accent the voices will have: a script without a topic is written in the same speech (cháu or con).
  region: z.enum(['north', 'south']).default('north'),
  // Scenes of the last scripts made without a topic, newest first. The model is told to stay away from them.
  recentSituations: z.array(z.string().max(200)).max(RECENT_SITUATIONS).default([]),
  // Words the conversation must contain.
  expressions: z.array(z.string().trim().min(1).max(EXPRESSION_MAX)).default([]),
}).refine(r => !expressionProblem(r.expressions, r.count), { path: ['expressions'], message: 'too many for this length' });

interface DialogueResult {
  situation?: string;
  speakers: Record<string, { gender?: 'male' | 'female'; role?: string } | null>;
  script: { speaker: string; text: string; translation: string }[];
  expressions?: ExpressionReport[];
  plan?: ExpressionPlan[];
}

/**
 * Stage 1 of generation: the lines and their Korean translation only.
 * Word analysis is requested separately (/api/generate-analysis) so the script and audio
 * can be shown while the much longer analysis is still being written.
 */
export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  try {
    const rawBody = await req.json();
    const parsed = RequestSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json({
        error: 'Invalid request',
        details: parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join(', '),
        // The same request fails the same way again, so the page offers no [다시 시도] for it.
        reason: 'bad_request',
        retryable: false,
      }, { status: 400 });
    }

    const { input, language, count, apiKey, model: modelName, mode, region, recentSituations } = parsed.data;
    // Sentence analysis takes the text as it is; there is nothing to put words into.
    const expressions = mode === 'roleplay' ? parsed.data.expressions : [];
    const selectedModel = resolveModel(modelName);

    console.log('[API] Script request:', { input, language, count, selectedModel });

    const finalApiKey = geminiKey(apiKey);

    if (!finalApiKey || finalApiKey === 'YOUR_GEMINI_API_KEY') {
      return NextResponse.json({
        error: 'Gemini API Key is currently missing.',
        details: 'Please enter a valid API Key in the settings panel.'
      }, { status: 400 });
    }

    const isInputEmpty = !input || input.trim() === '';
    // A conversation without a topic: the model makes up the scene. A monologue keeps the open request below.
    const makesScene = isInputEmpty && mode === 'roleplay' && count > 0;
    // A conversation on a typed topic: the topic stays, the two people and a hint are drawn, so it comes out new each time.
    const topicScene = !isInputEmpty && mode === 'roleplay' && count > 0;

    const monologue = mode === 'roleplay' && count === 0;
    // Only expressions were typed: the model plans from them, and writes this one of the scenes it thinks of.
    const scene = isInputEmpty && expressions.length > 0 ? drawScene() : undefined;

    const reportSchema = withExpressionReport(makesScene || topicScene ? SCENE_DIALOGUE_SCHEMA : DIALOGUE_SCHEMA, expressions);

    const genAI = new GoogleGenerativeAI(finalApiKey);
    const modelWithin = (timeout: number) => genAI.getGenerativeModel({
      model: selectedModel,
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: scene ? withExpressionPlan(reportSchema, monologue) : reportSchema,
        // Sentence analysis copies and translates; only a made-up conversation wants variety.
        ...modelTuning(selectedModel, mode === 'analysis' ? 0.3 : 1.2),
      },
    }, { timeout });

    const promptInput = makesScene
      ? SCENE_INPUT
      : isInputEmpty
      ? "Generate a random common day-to-day scenario or a creative conflict. It is perfectly fine to use textbook topics (like ordering food, asking for directions, returning an item), BUT the dialogue MUST focus heavily on highly authentic, real-world native conversational expressions, slang, and natural flow."
      : input;

    const baseInstruction = getBaseInstruction(mode, count, language, promptInput, !makesScene && !topicScene);
    const prompt = buildDialoguePrompt(promptInput, language, baseInstruction)
      + (topicScene ? topicScenePrompt(input.trim(), drawDirection(language, Math.random, tiesInTopic(input), gendersInTopic(input)), drawTurn(), recentSituations, language, region)
        : !makesScene ? ''
        : scene ? expressionScenePrompt(recentSituations, language, region)
        : scenePrompt(drawDirection(language), recentSituations, language, region));

    // Answers that came back, each one paid for: two at most for one request.
    let answers = 0;
    const validate = (result: GenerateContentResult) => {
      answers++;
      const json = parseModelJson<DialogueResult>(result);
      if (!Array.isArray(json?.script) || !json.script.some(line => line?.text?.trim())) {
        throw new BadModelOutputError('Model returned an empty script');
      }
      if ((makesScene || topicScene) && json.script.some(isMixed)) {
        throw new BadModelOutputError('Model mixed the two languages');
      }
      // The model sometimes pads a line with blank lines, which would be shown and read as pauses.
      const script = json.script
        .map(line => ({ ...line, text: (line.text ?? '').replace(/\s+/g, ' ').trim() }))
        .filter(line => line.text);
      // The plan stays here: the page has no use for it.
      return { speakers: json.speakers, situation: json.situation, script, expressions: checkExpressions(expressions, script, json.expressions, json.plan) };
    };

    let data = await generateContentWithRetry(
      modelWithin(GEMINI_REQUEST_TIMEOUT_MS), prompt + expressionPrompt(expressions, { scene, monologue }), { validate },
    );

    // Some expressions were left out: one more script, once, and the one that has more of them is kept.
    const missed = missedOf(data.expressions);
    const took = Date.now() - startedAt;
    const timeLeft = ANSWER_BY_MS - took;
    // It takes about as long as the first one: when it could not be ready, it would be paid and waited for in vain.
    if (missed.length > 0 && answers < 2 && timeLeft >= Math.max(SECOND_TRY_MIN_MS, took * 1.2)) {
      console.warn(`[API] ${missed.length} of ${expressions.length} expressions left out, writing the script once more`);
      try {
        const second = await generateContentWithRetry(
          modelWithin(Math.min(timeLeft, GEMINI_REQUEST_TIMEOUT_MS)),
          prompt + expressionPrompt(expressions, { scene, monologue, missed }),
          { validate, maxRetries: 0 },
        );
        if (missedOf(second.expressions).length < missed.length) data = second;
      } catch {
        // The first script is still good; the page says what it lacks.
      }
    }

    const altered = mode === 'analysis' ? alteredSentences(input, data.script) : [];
    return NextResponse.json({
      ...data,
      situation: makesScene || topicScene ? cleanSituation(data.situation) : undefined,
      expressions: expressions.length > 0 ? data.expressions : undefined,
      altered: altered.length > 0 ? altered : undefined,
    });
  } catch (error: unknown) {
    const failure = classifyGeminiError(error);
    console.error(`[API] Error generating script (${failure.reason}):`, failure.message);

    return NextResponse.json({
      error: failure.reason === 'rate_limit' ? 'Rate limit exceeded' : 'Failed to generate script',
      details: failure.reason === 'rate_limit'
        ? 'The Gemini API rate limit was hit. Please try again in 30-60 seconds.'
        : failure.message,
      reason: failure.reason,
      retryable: failure.retryable,
    }, { status: failure.status });
  }
}
