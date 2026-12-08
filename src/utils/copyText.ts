// Copy one line (2026-12-08, the same as the script app): a small icon at the right end of the card's top row
// copies that card's sentence only, on one line, without the speaker. The translation is not copied.
export const sentenceCopyText = (line: { text?: unknown } | null | undefined): string =>
  String(line?.text ?? '').replace(/\s+/g, ' ').trim();

interface CopyEnv {
  navigator?: { clipboard?: { writeText?: (text: string) => Promise<void> } };
  document?: Pick<Document, 'createElement' | 'body' | 'execCommand'> | { body?: unknown; createElement: (tag: string) => unknown; execCommand?: (cmd: string) => boolean };
}

/**
 * Puts the text on the clipboard; true if it worked. Without the clipboard API, or when it refuses (older
 * browsers, permissions), it tries once more through a hidden text box. `env` is for tests (fake navigator/document).
 */
export async function copyToClipboard(text: string, env: CopyEnv = globalThis as unknown as CopyEnv): Promise<boolean> {
  if (!text) return false;
  try {
    if (env.navigator?.clipboard?.writeText) {
      await env.navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* try the text box below */ }
  const doc = env.document as { body?: { appendChild: (el: unknown) => void }; createElement: (tag: string) => HTMLTextAreaElement; execCommand?: (cmd: string) => boolean } | undefined;
  if (!doc?.body) return false;
  const ta = doc.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.top = '0';
  ta.style.opacity = '0';
  doc.body.appendChild(ta);
  try {
    ta.select();
    return !!doc.execCommand?.('copy');
  } catch {
    return false;
  } finally {
    ta.remove();
  }
}
