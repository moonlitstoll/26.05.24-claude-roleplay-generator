/** What to ask before a new script replaces the one on screen; null when nothing would be lost. */
export function unsavedWarning(unsavedId: string | null, onScreenId: string | undefined, savedIds: string[]): string | null {
  if (!unsavedId || unsavedId !== onScreenId) return null;
  return savedIds.includes(unsavedId)
    ? '지금 대본의 음성·풀이까지는 저장하지 못했어요. 새로 만들면 저장 안 된 부분이 사라져요. 그래도 만들까요?'
    : '지금 대본을 저장하지 못했어요. 새로 만들면 사라져요. 그래도 만들까요?';
}
