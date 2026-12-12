import { describe, it, expect } from 'vitest';
import { addPasted, readClipboard } from '../pasteText';

const env = (readText?: () => Promise<string>) => ({ navigator: { clipboard: { readText } } });

describe('reading what was copied', () => {
  it('gives the text without the space around it', async () => {
    expect(await readClipboard(env(async () => ' Để mình xem đã.\r\n'))).toEqual({ text: 'Để mình xem đã.' });
  });
  it('tells an empty clipboard from a refused one', async () => {
    expect(await readClipboard(env(async () => '  '))).toEqual({ problem: 'empty' });
    expect(await readClipboard(env(() => Promise.reject(new Error('NotAllowedError'))))).toEqual({ problem: 'blocked' });
    expect(await readClipboard(env())).toEqual({ problem: 'blocked' });
    expect(await readClipboard({})).toEqual({ problem: 'blocked' });
  });
});

describe('adding it to the box', () => {
  it('fills an empty box', () => {
    expect(addPasted(' ', 'xin chào')).toBe('xin chào');
  });
  it('keeps what was written', () => {
    expect(addPasted('카페에서 \n', 'xin chào')).toBe('카페에서\nxin chào');
  });
});
