// Scripts generated without a topic were saved under these placeholder names.
// Those made since 2026-12-12 also carry the scene the model made up, which is shown instead.
export function sessionTitle(input: string | undefined, situation?: string): string {
  const title = input?.trim();
  return !title || title === 'Random' || title === 'Random Topic' ? situation?.trim() || '임의 주제' : title;
}
