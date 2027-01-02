import { openDB, IDBPDatabase } from 'idb';

const DB_NAME = 'roleplay-gen-db';
const STORE_NAME = 'sessions';

export interface SavedSession {
    id: string;
    timestamp: Date;
    input: string;
    language: string;
    sets: import('../types').GeneratedSet[];
    audioBlob: Blob | null;
    audioMap?: { [key: number]: Blob };
    audioBlobSouth?: Blob | null;
    audioMapSouth?: { [key: number]: Blob };
    offsets?: number[];
    offsetsSouth?: number[];
    lastAccent?: 'north' | 'south';
}

// Singleton DB instance
let dbInstance: IDBPDatabase | null = null;

const getDB = async (): Promise<IDBPDatabase> => {
    if (dbInstance) return dbInstance;
    dbInstance = await openDB(DB_NAME, 1, {
        upgrade(db) {
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME, { keyPath: 'id' });
            }
        },
    });
    return dbInstance;
};

/**
 * Runs `work` on the kept connection. A phone can close it behind the page (memory, storage cleanup), and every
 * call on it then fails until the app restarts: so after a failure it is dropped, and the work is done once more
 * on a new one.
 */
const withDB = async <T>(work: (db: IDBPDatabase) => Promise<T>): Promise<T> => {
    const kept = dbInstance;
    const db = await getDB();
    try {
        return await work(db);
    } catch (e) {
        if (dbInstance === db) dbInstance = null;
        db.close();
        if (db !== kept) throw e; // it was new already
        return withDB(work);
    }
};

// Throws on failure so the caller can tell the user the script was not saved.
export const saveSession = async (session: SavedSession) => {
    await withDB(db => db.put(STORE_NAME, session));
};

export const getSessions = async (): Promise<SavedSession[]> => {
    try {
        return await withDB(db => db.getAll(STORE_NAME));
    } catch (e) {
        console.error('[Storage] Failed to get sessions:', e);
        return [];
    }
};

export const deleteSession = async (id: string) => {
    try {
        await withDB(db => db.delete(STORE_NAME, id));
    } catch (e) {
        console.error('[Storage] Failed to delete session:', e);
    }
};

export const clearSessions = async () => {
    try {
        await withDB(db => db.clear(STORE_NAME));
    } catch (e) {
        console.error('[Storage] Failed to clear sessions:', e);
    }
};
