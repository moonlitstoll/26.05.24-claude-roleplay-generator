import { describe, it, expect } from 'vitest';
import { unsavedWarning } from '../unsaved';

describe('asking before a new script replaces the one on screen', () => {
  it('asks when the one on screen was not saved', () => {
    expect(unsavedWarning('a', 'a', ['b'])).toMatch(/저장하지 못했어요.*새로 만들면 사라져요/);
  });
  it('says so when only its voices or notes were not saved', () => {
    expect(unsavedWarning('a', 'a', ['a'])).toMatch(/음성·풀이.*저장 안 된 부분이 사라져요/);
  });
  it('does not ask when it was saved, or when nothing is on screen', () => {
    expect(unsavedWarning(null, 'a', ['a'])).toBeNull();
    expect(unsavedWarning('a', 'b', ['b'])).toBeNull();
    expect(unsavedWarning(null, undefined, [])).toBeNull();
    expect(unsavedWarning('a', undefined, [])).toBeNull();
  });
});
