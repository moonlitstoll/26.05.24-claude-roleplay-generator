import { SchemaType } from '@google/generative-ai';

const SPEAKERS_SCHEMA = {
  type: SchemaType.OBJECT,
  properties: {
    A: {
      type: SchemaType.OBJECT,
      properties: {
        gender: { type: SchemaType.STRING, enum: ["male", "female"], description: "Gender of speaker A" },
        role: { type: SchemaType.STRING, description: "Who speaker A is in this scene, one or two Korean words (e.g. 손님, 집주인, 엄마)" }
      },
      required: ["gender", "role"]
    },
    B: {
      type: SchemaType.OBJECT,
      properties: {
        gender: { type: SchemaType.STRING, enum: ["male", "female"], description: "Gender of speaker B" },
        role: { type: SchemaType.STRING, description: "Who speaker B is in this scene, one or two Korean words (e.g. 직원, 세입자, 딸)" }
      },
      required: ["gender", "role"],
      nullable: true
    }
  },
  required: ["A"]
};

const WORD_ANALYSIS_SCHEMA = {
  type: SchemaType.ARRAY,
  description: "List of meaningful chunks or phrases (Chunks First!) for every part of the sentence",
  items: {
    type: SchemaType.OBJECT,
    properties: {
      word: { type: SchemaType.STRING, description: "The chunk exactly as written in the sentence, without trailing punctuation" },
      meaning: { type: SchemaType.STRING, description: "Natural Korean for the whole chunk as said in this scene. No grammatical role, no brackets" },
      grammar: { type: SchemaType.STRING, description: "One line: 'word: Korean meaning + word: Korean meaning', one meaning per word, no parentheses. Empty for a one-word chunk" },
      slang: { type: SchemaType.STRING, description: "'expression: real meaning in Korean' only for slang or idioms, otherwise empty" }
    },
    required: ["word", "meaning", "grammar", "slang"]
  }
};

// Stage 1: the lines and their Korean translation only. Word analysis comes from stage 2.
export const DIALOGUE_SCHEMA: any = {
  description: "Conversation script with speaker info",
  type: SchemaType.OBJECT,
  properties: {
    speakers: SPEAKERS_SCHEMA,
    script: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          speaker: { type: SchemaType.STRING, description: "Speaker identifier (A or B)" },
          text: { type: SchemaType.STRING, description: "The spoken text in target language" },
          translation: { type: SchemaType.STRING, description: "Korean translation" },
        },
        required: ["speaker", "text", "translation"],
      }
    }
  },
  required: ["speakers", "script"]
};

// Without a topic the model also names the scene it made up, before writing the lines.
export const SCENE_DIALOGUE_SCHEMA: any = {
  ...DIALOGUE_SCHEMA,
  properties: {
    situation: { type: SchemaType.STRING, description: "The scene made up for this conversation, one line in Korean" },
    ...DIALOGUE_SCHEMA.properties,
  },
  required: ["situation", ...DIALOGUE_SCHEMA.required],
  propertyOrdering: ["situation", "speakers", "script"],
};

// Stage 2: word analysis for the requested lines, matched back to the script by `index`.
export const ANALYSIS_SCHEMA: any = {
  description: "Word analysis for the requested lines",
  type: SchemaType.OBJECT,
  properties: {
    items: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          index: { type: SchemaType.INTEGER, description: "The line number given in the request, copied as-is" },
          word_analysis: WORD_ANALYSIS_SCHEMA,
        },
        required: ["index", "word_analysis"],
      }
    }
  },
  required: ["items"]
};

export function getBaseInstruction(
  mode: 'roleplay' | 'analysis',
  count: number,
  language: string,
  promptInput: string,
  // Off when the model makes up the scene: it would drift back to these few.
  withPersonaExamples = true
): string {
  const isAnalysisMode = count === 0 && mode === 'analysis';
  const isMonologueMode = count === 0 && mode === 'roleplay';

  if (isAnalysisMode) {
    return `
      VERBATIM ANALYSIS MODE ACTIVATED:
      - DO NOT generate a roleplay or conversation.
      - IF the user's "Input" is already in the target language (${language}), use it EXACTLY as it is for the 'text' field.
      - IF the user's "Input" is in Korean, you MUST FIRST translate the Korean input into a natural and highly authentic ${language} sentence. Use this translated ${language} sentence as the 'text' field, and the original Korean input as the 'translation' field.
      - SEGMENTATION STRATEGY:
        1. Split the ${language} text into INDIVIDUAL sentences for granular analysis.
      - Assign all segments to Speaker "A".
      - Provide the translation of every segment in Korean ONLY.
    `;
  }

  if (isMonologueMode) {
    return `
      MONOLOGUE GENERATION MODE ACTIVATED (Speaker A Only):
      - **GOAL**: Generate a LONG, detailed monologue by Speaker A based on the "Input Context".
      - **LENGTH**: The user requested "as long as possible". Generate at least 8-12 sentences/segments.
      - **CONTENT**: Deeply explore the topic, expressing thoughts, feelings, and descriptions.
      - **FORMAT**:
        - ONLY Speaker "A". No Speaker "B".
        - Split the monologue into logical segments (1-2 sentences per segment) for easier reading and analysis.
      - **STYLE**: Natural, native-level speech with appropriate flow and markers.
    `;
  }

  const personaExamples = withPersonaExamples
    ? ' (e.g., a weary retail worker vs. an overly chatty customer, siblings teasing each other, roommates passively arguing over chores, polite but passive-aggressive neighbors, two gym bros spotting each other, or a tech-savvy grandkid helping a confused grandparent)'
    : '';
  return `
    Generate exactly ${count * 2} lines of conversation (alternating between speaker A and B).
    SCENARIO: "${promptInput}"

    CRITICAL INSTRUCTION - MAX DIVERSITY & NATIVE REALISM:
    - **Infinite Persona & Relationship Dynamics**: DO NOT limit personalities to just 'angry' or 'friendly' or 4 strict categories. Create an incredibly diverse spectrum of human relationships${personaExamples}. The permutations should be endless. Let their distinct personalities and relationship dictate their vocabulary, tone, slang, and filler words.
    - **Native-Level Polish**: Use raw, real-world native expressions. Even for basic textbook topics, you MUST inject native flare, idioms, filler words (uh, like, you know, etc.), and natural speech patterns. Make it sound like a real conversation overheard on the street.
    - **Scenario Flow**: Maintain a highly authentic conversational flow appropriate for the dynamic.

    GENDER ASSIGNMENT:
    - Assign logical genders to Speakers A and B based on the scenario/personas.
  `;
}

export interface AnalysisLine {
  index: number;
  speaker: string;
  text: string;
  translation: string;
  // Who the speaker is in the scene ("손님"); empty for scripts saved before 2026-11-30.
  role?: string;
}

// Stage 1 prompt: write (or segment) the lines and translate them.
export function buildDialoguePrompt(promptInput: string, language: string, baseInstruction: string): string {
  return `
    너는 베트남어와 영어 원어민 회화 대본을 쓰고 한국어로 옮기는 전문가다. 사용자는 한국인 학습자다.

    **[출력 규칙]**
    - 원문(\`text\`): 대상 언어(${language})로만 작성한다.
    - 번역(\`translation\`): 큰따옴표 없이 한국어로만 작성한다. 직역하지 말고 그 장면에서 실제로 하는 말로 옮기되, 음식 이름·숫자 같은 내용 낱말은 빼지 않는다.
    - 사람 이름은 한글 발음으로 적고(Hoàng: 호앙), 원문에 없는 직함을 지어내지 않는다.
    - 대사 안에서 서로를 A, B라고 부르지 않는다. 이름이나 호칭을 쓴다.
    - 화자의 배역(\`role\`)은 이 장면에서 누구인지 한국어 한두 단어로 적는다(손님, 식당 직원, 집주인, 엄마, 동료).

    **[사용자 입력 상황]**
    상황: "${promptInput}"
    대상 언어: ${language}

    ${baseInstruction}
  `;
}

// Same notation as the user's script app: a chunk with its spoken meaning, then "word: meaning + word: meaning".
// Part-of-speech tags and imagery notes were removed on purpose (user decision 2026-11-30).
// Hanja readings and Korean sound-alike marks stay out: both were tested on 2026-11-18 and about half were wrong.
const ANALYSIS_RULES = `
    너는 베트남어와 영어 회화를 한국인 학습자에게 풀어 주는 전문가다. 목표는 학습자가 **덩어리를 통째로 말할 수 있게** 하는 것이다.
    아래 규칙을 예외 없이 지킨다.

    **[출력 필드]**
    - \`word\`: 원어 청크. 원문에 나온 글자 그대로, 끝의 쉼표·마침표·물음표는 뺀다.
    - \`meaning\`: 청크 전체의 뜻. **이 장면에서 실제로 하는 자연스러운 한국어 말**로 쓴다. 직역을 이어 붙이지 않는다. **그 청크에 있는 말만** 옮긴다: 접속말(but, mà, hay là)도 뜻에 넣고, 옆 청크의 말은 넣지 않는다.
    - \`grammar\`: 청크 안 단어 풀이 한 줄. \`단어: 뜻 + 단어: 뜻\`
    - \`slang\`: 슬랭·관용구가 있을 때만 \`표현: 실제뜻\`. 없으면 빈 문자열.

    **[청크 나누기]**
    청크는 학습자가 **한 번에 따라 말하고, 그 조각만 들어도 뜻이 통하는 덩어리**다. 청크를 순서대로 이으면 문장 전체가 되어야 하고, 한 단어도 빠뜨리지 않는다.
    1. 자르면 안 되는 곳: 동사와 그 목적어·보어 사이, 조동사·시제말·부정어와 동사 사이, 전치사와 그 대상 사이, 명사와 꾸밈말 사이, 수·분류사와 명사 사이, 짝으로 쓰는 표현의 중간(có ai đâu), 문장 끝의 말끝 표현(nhé, ạ, nữa, không, đi, right, though) 앞.
    2. 자르는 곳: 문장과 문장 사이(반드시), 접속·조건·이유·때를 나타내는 말 앞(nhưng, vì, nếu, khi, mà, với lại, but, because, when, if), 절과 절 사이, 부르는 말·대답 뒤(Anh ơi / Dạ vâng / Well), 긴 부사구·전치사구 앞.
    3. 크기: 대략 3~8단어(베트남어 3~10음절). 9단어 이하의 절 하나는 통째로 한 청크여도 된다. 10단어(베트남어 12음절)를 넘으면 한 번에 말하기 어려우니 쉬는 자리(là·nên·mà·của 앞뒤, 긴 전치사구 앞, to부정사 앞)에서 **반드시** 나눈다.
    4. 부르는 말과 짧은 대답이 아니면 한 단어짜리 청크를 만들지 않는다. 문장 중간의 군말(like, um, you know, à)은 따로 떼지 말고 앞뒤 말과 한 청크로 둔다. 구두점만으로 된 청크는 금지한다.
    - 나쁜 예: \`chị đợi\` / \`em chút nhé\` (동사와 목적어가 갈림)  좋은 예: \`chị đợi em chút nhé\`
    - 나쁜 예: \`cho em xin\` / \`cái tạp dề\` / \`nữa\`  좋은 예: \`cho em xin cái tạp dề nữa\`
    - 나쁜 예: \`I wanted to show\` / \`my parents the house\`  좋은 예: \`I wanted to show my parents the house\`
    - 나쁜 예: \`Bên kho báo là có trục trặc nhỏ trong khâu đóng gói nên bị chậm một chút\` (너무 김)  좋은 예: \`Bên kho báo là\` / \`có trục trặc nhỏ trong khâu đóng gói\` / \`nên bị chậm một chút\`

    **[단어 풀이(grammar)]**
    A. 청크 안의 모든 단어를 원문 순서대로 빠짐없이 푼다. 문법 단어(đang, của, thì, là, the, to)도 매번 푼다. 앞에 나온 단어도 다시 푼다.
    B. **뜻은 하나만.** 이 문장에서 쓰인 뜻 하나만 쓰고, 쉼표로 여러 뜻을 늘어놓지 않는다. (나쁜 예: \`chị: 언니, 누나\`  좋은 예: \`chị: 손님\`)
    C. **괄호를 쓰지 않는다.** 꼭 필요한 보충만 가운뎃점 뒤에 짧게 쓴다. (나쁜 예: \`cái: 개(사물)\`  좋은 예: \`lá: 장·잎 세는 말\`, \`ơi: ~아·부르는 말\`)
    D. 본뜻으로는 이 문장의 뜻이 짐작되지 않을 때만 \`지금 뜻←본뜻\`으로 쓴다. 화살표는 한 단어에 한 번, \`grammar\`에서만. (예: \`Chết: 젠장←죽다\`, \`chơi: 운행하다←놀다\`) 활용이나 말투 차이에는 쓰지 않는다.
    E. 인칭 대명사는 이 장면에서 누구인지 짧게만 쓴다(나, 저, 손님, 직원, 언니, 너). 대본에 적힌 배역(A(손님), B(직원))을 보고 정한다: 자기를 가리키면 나·저, 상대를 가리키면 상대의 배역이나 너. 관계를 설명하지 않는다.
    F. 두 음절 이상이 한 낱말이거나 붙어 다니며 한 뜻을 이루는 짝말이면 쪼개지 않고 한 단어로 푼다(tía tô: 깻잎, gọi món: 주문하다, khi nào: ~할 때, không nổi: 못 ~하다, need to: ~해야 한다, there is: ~이 있다).
    G. 뜻 없이 넣는 군말은 \`like: 음·군말\`, \`uh: 어·군말\`처럼 쓴다. 아라비아 숫자는 그 언어로 읽는 소리와 뜻을 쓴다(302: ba không hai·삼백이). 줄인 말은 줄인 그대로 쓴다(I'm: 나는 ~이다).
    H. 사람 이름·지명·가게 이름은 한글 발음만 쓴다(Hải Phòng: 하이퐁).
    I. 낱말 하나로 된 청크는 풀이가 청크 뜻과 같으므로 빈 문자열로 둔다.

    **[슬랭(slang)]**
    직역하면 뜻이 안 통하는 슬랭·밈·관용구·완곡한 욕설을 **확실히 알 때만** 쓴다. 표현은 원어, 뜻은 짧게 한 번. (예: \`bó tay: 두 손 두 발 다 들다\`) 평범한 표현에는 쓰지 않고, 모르면 지어내지 않는다.

    **[절대 금지]**
    - 품사·문법 역할 표시: \`[동사구]\`, \`[주어]\`, \`(명사)\`, '조동사', '감탄사' 같은 말
    - 이미지·어원·느낌 설명 문장, 슬래시(/) 구분
    - 한자, 한자 뜻음(돈 전, 사람 인), ♪ 표시, 영어로 된 풀이, \`(베트남어)\` 같은 언어 표시

    **[베트남어 예시]**
    원문: Anh ơi, cho em xin thêm tỏi với lại mấy lá tía tô nữa nhé.
    번역: 저기요, 마늘 좀 더 주시고 깻잎도 몇 장 더 주세요.
    word_analysis: [
      { "word": "Anh ơi", "meaning": "저기요", "grammar": "Anh: 오빠 + ơi: ~아·부르는 말", "slang": "" },
      { "word": "cho em xin thêm tỏi", "meaning": "마늘 좀 더 주세요", "grammar": "cho: 주다 + em: 저 + xin: 청하다 + thêm: 더 + tỏi: 마늘", "slang": "" },
      { "word": "với lại mấy lá tía tô nữa nhé", "meaning": "그리고 깻잎도 몇 장 더요", "grammar": "với lại: 그리고 + mấy: 몇 + lá: 장·잎 세는 말 + tía tô: 깻잎 + nữa: 더 + nhé: ~요·부드러운 부탁", "slang": "" }
    ]
    원문: Dạ vâng, chị đợi em chút nhé.
    번역: 네, 잠시만 기다려 주세요.
    word_analysis: [
      { "word": "Dạ vâng", "meaning": "네", "grammar": "", "slang": "" },
      { "word": "chị đợi em chút nhé", "meaning": "잠시만 기다려 주세요", "grammar": "chị: 손님 + đợi: 기다리다 + em: 저 + chút: 잠깐 + nhé: ~요·부드러운 부탁", "slang": "" }
    ]

    원문: Máy này còn chạy không? Cho anh hai phần nha.
    번역: 이 기계 아직 작동해? 나 2인분 줘.
    word_analysis: [
      { "word": "Máy này còn chạy không", "meaning": "이 기계 아직 작동해?", "grammar": "Máy: 기계 + này: 이 + còn: 아직 + chạy: 작동하다←달리다 + không: ~해?·묻는 말", "slang": "" },
      { "word": "Cho anh hai phần nha", "meaning": "나 2인분 줘", "grammar": "Cho: 주다 + anh: 나 + hai: 둘 + phần: 인분←부분 + nha: ~줘·부드러운 부탁", "slang": "" }
    ]

    **[영어 예시]**
    원문: It was, like, the best trip ever, but I'm, um, totally broke now.
    번역: 진짜 최고의 여행이었는데, 나 지금 완전 빈털터리야.
    word_analysis: [
      { "word": "It was, like, the best trip ever", "meaning": "진짜 최고의 여행이었어", "grammar": "It: 그것 + was: ~이었다 + like: 음·군말 + the: 그 + best: 최고의 + trip: 여행 + ever: 이제껏", "slang": "" },
      { "word": "but I'm, um, totally broke now", "meaning": "근데 나 지금 완전 빈털터리야", "grammar": "but: 근데 + I'm: 나는 ~이다 + um: 음·군말 + totally: 완전히 + broke: 빈털터리인 + now: 지금", "slang": "" }
    ]
    원문: Well, I was gonna call you, but my phone died on the way home.
    번역: 음, 전화하려고 했는데 집에 오는 길에 휴대폰이 꺼졌어.
    word_analysis: [
      { "word": "Well", "meaning": "음", "grammar": "", "slang": "" },
      { "word": "I was gonna call you", "meaning": "너한테 전화하려고 했어", "grammar": "I: 나 + was gonna: ~하려고 했다 + call: 전화하다 + you: 너", "slang": "" },
      { "word": "but my phone died on the way home", "meaning": "근데 집에 오는 길에 휴대폰이 꺼졌어", "grammar": "but: 근데 + my: 내 + phone: 휴대폰 + died: 꺼졌다←죽었다 + on the way: 가는 길에 + home: 집으로", "slang": "" }
    ]
`;

// Stage 2 prompt: analyze only the target lines; the whole script rides along as context
// so tone, pronouns and who-says-what stay consistent across batches.
export function buildAnalysisPrompt(language: string, lines: AnalysisLine[], targets: number[]): string {
  const targetSet = new Set(targets);
  const label = (l: AnalysisLine) => (l.role ? `${l.speaker}(${l.role})` : l.speaker);
  const context = lines
    .map(l => `    [${l.index}] ${label(l)}: ${l.text}`)
    .join('\n');
  const targetBlock = lines
    .filter(l => targetSet.has(l.index))
    .map(l => `    [${l.index}] ${label(l)}: ${l.text}\n        번역: ${l.translation}`)
    .join('\n');

  return `${ANALYSIS_RULES}
    **[대본 전체 - 문맥 참고용]**
    대상 언어: ${language}
${context}

    **[분석 대상]**
    아래 문장만 분석한다. 문맥 참고용 문장은 뜻과 말투를 해석하는 데만 쓰고, 분석 결과로 출력하지 않는다.
${targetBlock}

    **[출력]**
    - 분석 대상 문장마다 항목 하나를 만들고, \`index\`에는 대괄호 안의 번호를 그대로 적는다.
    - 분석 대상 ${targets.length}개 문장을 하나도 빠뜨리지 않는다.
  `;
}
