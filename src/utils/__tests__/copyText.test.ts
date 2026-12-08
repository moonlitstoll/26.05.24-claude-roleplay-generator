import { describe, it, expect, vi } from 'vitest';
import { sentenceCopyText, copyToClipboard } from '../copyText';

describe('only the sentence is copied', () => {
  it('a two-sentence card becomes one line; brackets stay', () => {
    expect(sentenceCopyText({ text: 'Dạ, chị đợi em một chút.\n  Em lấy ngay ạ.' })).toBe('Dạ, chị đợi em một chút. Em lấy ngay ạ.');
    expect(sentenceCopyText({ text: 'Cho chị thêm hai(2) cái khăn giấy nữa.' })).toBe('Cho chị thêm hai(2) cái khăn giấy nữa.');
  });
  it('no text gives an empty string', () => {
    expect(sentenceCopyText({})).toBe('');
    expect(sentenceCopyText(null)).toBe('');
  });
});

const fakeDoc = (execResult: boolean) => {
  const made: { value?: string; removed: boolean }[] = [];
  return {
    body: { appendChild: (el: { value?: string; removed: boolean }) => made.push(el) },
    createElement: () => ({ style: {}, setAttribute() {}, select: vi.fn(), removed: false, remove() { this.removed = true; } }),
    execCommand: vi.fn(() => execResult),
    made,
  };
};

describe('putting it on the clipboard', () => {
  it('uses the clipboard API when it works', async () => {
    const writeText = vi.fn(async () => {});
    const doc = fakeDoc(true);
    expect(await copyToClipboard('Xin chào.', { navigator: { clipboard: { writeText } }, document: doc as never })).toBe(true);
    expect(writeText).toHaveBeenCalledWith('Xin chào.');
    expect(doc.execCommand).not.toHaveBeenCalled();
  });
  it('if the API refuses, tries a hidden text box once and removes it', async () => {
    const writeText = vi.fn(async () => { throw new Error('NotAllowedError'); });
    const doc = fakeDoc(true);
    expect(await copyToClipboard('Xin chào.', { navigator: { clipboard: { writeText } }, document: doc as never })).toBe(true);
    expect(doc.execCommand).toHaveBeenCalledWith('copy');
    expect(doc.made[0].value).toBe('Xin chào.');
    expect(doc.made[0].removed).toBe(true);
  });
  it('reports failure when neither works', async () => {
    expect(await copyToClipboard('Xin chào.', { navigator: {}, document: fakeDoc(false) as never })).toBe(false);
    expect(await copyToClipboard('Xin chào.', { navigator: {} })).toBe(false);
    expect(await copyToClipboard('', { navigator: {}, document: fakeDoc(true) as never })).toBe(false);
  });
});
