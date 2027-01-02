// Scripts generated without a topic were saved under these placeholder names.
// Those made since 2026-12-12 also carry the scene the model made up, which is shown instead.
export function sessionTitle(input: string | undefined, situation?: string): string {
  const title = input?.trim();
  return !title || title === 'Random' || title === 'Random Topic' ? situation?.trim() || '임의 주제' : title;
}

/**
 * The line under the name in the saved list, so scripts made on one topic can be told apart: the scene the model
 * made up, or the first line in Korean when there is no scene. '' when it would only repeat the name.
 */
export function sessionSubtitle(session: { input: string; sets?: { situation?: string; script?: { translation?: string }[] }[] }): string {
  const set = session.sets?.[0];
  const title = sessionTitle(session.input, set?.situation);
  const line = set?.situation?.trim() || (set?.script?.[0]?.translation ?? '').replace(/\\n|\s+/g, ' ').trim();
  return line === title ? '' : line;
}
