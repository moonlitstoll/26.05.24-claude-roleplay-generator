// A made-up database: what each opened connection does is set per test.
import { beforeEach, describe, it, expect, vi } from 'vitest';
import type { SavedSession } from '../storage';

type Conn = { put: ReturnType<typeof vi.fn>; getAll: ReturnType<typeof vi.fn>; delete: ReturnType<typeof vi.fn>; clear: ReturnType<typeof vi.fn>; close: () => void };
const openDB = vi.hoisted(() => vi.fn());
vi.mock('idb', () => ({ openDB }));

const session = { id: 'a', input: 'x' } as SavedSession;
const works = (): Conn => ({
  put: vi.fn(async () => 'a'), getAll: vi.fn(async () => [session]), delete: vi.fn(async () => {}), clear: vi.fn(async () => {}), close: vi.fn(),
});
const fails = (name: string): Conn => {
  const no = () => vi.fn(async () => { throw new DOMException('no', name); });
  return { put: no(), getAll: no(), delete: no(), clear: no(), close: vi.fn() };
};
// One connection is kept by the module, so each test starts with a fresh module.
let storage: typeof import('../storage');
beforeEach(async () => {
  vi.resetModules();
  openDB.mockReset();
  storage = await import('../storage');
});

describe('a connection that was lost', () => {
  it('is opened again, and the save goes through', async () => {
    const first = works();
    const second = works();
    openDB.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    await storage.saveSession(session);
    first.put.mockRejectedValue(new DOMException('The database connection is closing.', 'InvalidStateError'));
    await storage.saveSession(session);
    expect(second.put).toHaveBeenCalledWith('sessions', session);
    await storage.saveSession(session);
    expect(openDB).toHaveBeenCalledTimes(2);
  });
  it('a failure with a new connection is told, and the next call tries a new one', async () => {
    openDB.mockResolvedValueOnce(fails('UnknownError')).mockResolvedValueOnce(works());
    await expect(storage.saveSession(session)).rejects.toThrow();
    await expect(storage.saveSession(session)).resolves.toBeUndefined();
  });
});

describe('failures reach the caller', () => {
  it('a list that cannot be read is not an empty list', async () => {
    openDB.mockRejectedValueOnce(new DOMException('no', 'UnknownError'));
    await expect(storage.getSessions()).rejects.toThrow();
    openDB.mockResolvedValue(fails('UnknownError'));
    await expect(storage.getSessions()).rejects.toThrow();
  });
  it('a script that was not deleted, one or all', async () => {
    openDB.mockResolvedValue(fails('UnknownError'));
    await expect(storage.deleteSession('a')).rejects.toThrow();
    await expect(storage.clearSessions()).rejects.toThrow();
  });
  it('nothing is thrown when it works', async () => {
    openDB.mockResolvedValue(works());
    expect(await storage.getSessions()).toEqual([session]);
    await storage.deleteSession('a');
    await storage.clearSessions();
  });
});
