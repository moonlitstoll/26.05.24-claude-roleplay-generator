import { createHash, timingSafeEqual } from 'node:crypto';

const clean = (text: string | undefined) => (text ?? '').normalize('NFC').trim();
const digest = (text: string) => createHash('sha256').update(text).digest();

export type KeyChoice =
  | { key: string; refused?: undefined }
  | { key: ''; refused: { error: string; details: string; reason: 'password_missing' | 'password_wrong'; retryable: false } };

/**
 * Which Gemini key pays. The address is public, so the key kept on the server (GEMINI_API_KEY) is used only with the
 * password kept beside it (APP_PASSWORD); while no password is set there, the server key is not used at all.
 * A key of one's own needs no password. `key` is '' when there is nothing to use.
 */
export function chooseKey({ apiKey, password }: { apiKey: string; password: string }): KeyChoice {
  const serverKey = process.env.GEMINI_API_KEY ?? '';
  const wanted = clean(process.env.APP_PASSWORD);
  const given = clean(password);
  const guarded = serverKey !== '' && wanted !== '';
  // Compared as digests, in the same time whatever was typed.
  if (guarded && timingSafeEqual(digest(given), digest(wanted))) return { key: serverKey };
  if (apiKey || !guarded) return { key: apiKey };
  return {
    key: '',
    refused: {
      error: 'Password required',
      details: given ? 'The password does not match.' : 'No password was sent.',
      reason: given ? 'password_wrong' : 'password_missing',
      retryable: false,
    },
  };
}
