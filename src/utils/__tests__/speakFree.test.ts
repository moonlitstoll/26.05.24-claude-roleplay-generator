// The free reader is made up: nothing is sent out. Time runs on a fake clock.
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';

let edge: (text: string) => AsyncGenerator<Buffer>;
vi.mock('node-edge-tts', () => ({ EdgeTTS: class { streamAudio(text: string) { return edge(text); } } }));

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const silent = async function* (): AsyncGenerator<Buffer> { await wait(12000); throw new Error('Timed out while connecting to Edge TTS'); };
const reads = async function* () { await wait(1000); yield Buffer.from('a'); };
const voice = { gender: 'female', nth: 0 } as const;

let speech: typeof import('../speech');
let asked: number;
beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  speech = await import('../speech');
  asked = 0;
});
afterEach(() => { vi.useRealTimers(); });

/** The same as the audio route: three lines at a time. True per line when the free voice read it. */
async function readLines(count: number) {
  const startedAt = Date.now();
  const queue = Array.from({ length: count }, (_, i) => i);
  const ok: boolean[] = [];
  const worker = async () => {
    for (let i = queue.shift(); i !== undefined; i = queue.shift()) {
      const at = i;
      ok[at] = await speech.speakFree(`${at}`, 'Vietnamese', voice).then(() => true, () => false);
    }
  };
  let seconds = -1;
  Promise.all([worker(), worker(), worker()]).then(() => { seconds = (Date.now() - startedAt) / 1000; });
  while (seconds < 0) await vi.advanceTimersByTimeAsync(250);
  return { ok, seconds };
}

describe('the free voices do not answer', () => {
  it('eight lines give up together, well inside the 60 seconds of the server', async () => {
    edge = async function* () { asked++; yield* silent(); };
    const { ok, seconds } = await readLines(8);
    expect(ok).toEqual(Array(8).fill(false));
    expect(seconds).toBeLessThan(15);
    expect(asked).toBe(3);
  });
  it('are asked again half a minute later', async () => {
    edge = silent;
    await readLines(3);
    edge = reads;
    expect((await readLines(1)).ok).toEqual([false]);
    await vi.advanceTimersByTimeAsync(30000);
    expect((await readLines(3)).ok).toEqual([true, true, true]);
  });
  it('one slow line while the others are read: only that line is asked again', async () => {
    edge = async function* (text) {
      asked++;
      if (text === '1' && asked <= 3) yield* silent();
      else yield* reads();
    };
    expect((await readLines(8)).ok).toEqual(Array(8).fill(true));
    expect(asked).toBe(9);
  });
  it('a refusal is not silence: asked again as before', async () => {
    edge = async function* () { asked++; if (asked === 1) throw new Error('WebSocket closed'); yield* reads(); };
    expect((await readLines(1)).ok).toEqual([true]);
  });
});
