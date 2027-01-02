/**
 * Which Gemini key pays. The app's address is public, so a deployed server uses only the key typed in the app;
 * GEMINI_API_KEY is for running the app on the PC (`npm run dev`), where it comes first. '' when there is none.
 */
export const geminiKey = (typed: string): string =>
  (process.env.NODE_ENV === 'development' && process.env.GEMINI_API_KEY) || typed;
