// The [붙여넣기] button on the compose screen.

interface PasteEnv {
  navigator?: { clipboard?: { readText?: () => Promise<string> } };
}

/** The copied text, or why there is none: nothing copied, or the browser did not let the page read it. */
export async function readClipboard(
  env: PasteEnv = globalThis as unknown as PasteEnv,
): Promise<{ text: string } | { problem: 'empty' | 'blocked' }> {
  try {
    const read = env.navigator?.clipboard?.readText;
    if (!read) return { problem: 'blocked' };
    const text = (await read.call(env.navigator!.clipboard)).replace(/\r\n?/g, '\n').trim();
    return text ? { text } : { problem: 'empty' };
  } catch {
    return { problem: 'blocked' };
  }
}

/** What was already written stays; the pasted text goes on a new line after it. */
export const addPasted = (current: string, pasted: string): string =>
  (current.trim() ? `${current.trimEnd()}\n${pasted}` : pasted);
