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

// All of these throw on failure, so the caller can tell the user: a script that was not saved, a list that could
// not be read (not the same as an empty one), a script that is still there.
export const saveSession = async (session: SavedSession) => {
    await withDB(db => db.put(STORE_NAME, session));
};

export const getSessions = (): Promise<SavedSession[]> => withDB(db => db.getAll(STORE_NAME));

export const getSession = (id: string): Promise<SavedSession | undefined> => withDB(db => db.get(STORE_NAME, id));

export const deleteSession = (id: string): Promise<void> => withDB(db => db.delete(STORE_NAME, id));

export const clearSessions = (): Promise<void> => withDB(db => db.clear(STORE_NAME));
