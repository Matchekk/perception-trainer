import type { Preferences, SessionRecord } from './domain';

const DB_NAME = 'perception-trainer';
const DB_VERSION = 1;
const SESSIONS = 'sessions';
const SETTINGS = 'settings';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SESSIONS)) {
        const sessions = db.createObjectStore(SESSIONS, { keyPath: 'id' });
        sessions.createIndex('completedAt', 'completedAt');
        sessions.createIndex('mode', 'mode');
      }
      if (!db.objectStoreNames.contains(SETTINGS)) db.createObjectStore(SETTINGS);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transaction<T>(storeName: string, mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const request = run(tx.objectStore(storeName));
    let result: T | undefined;
    let settled = false;
    request.onsuccess = () => { result = request.result; };
    const fail = () => {
      if (settled) return;
      settled = true;
      const error = tx.error ?? request.error ?? new Error('IndexedDB transaction failed.');
      db.close();
      reject(error);
    };
    tx.oncomplete = () => {
      settled = true;
      db.close();
      resolve(result as T);
    };
    tx.onerror = fail;
    tx.onabort = fail;
  });
}

export async function loadSessions(): Promise<SessionRecord[]> {
  if (!('indexedDB' in window)) return [];
  const sessions = await transaction<SessionRecord[]>(SESSIONS, 'readonly', (store) => store.getAll());
  return sessions.sort((a, b) => b.completedAt.localeCompare(a.completedAt));
}

export async function saveSession(session: SessionRecord): Promise<void> {
  if (!('indexedDB' in window)) return;
  await transaction<IDBValidKey>(SESSIONS, 'readwrite', (store) => store.put(session));
}

export async function clearLocalData(): Promise<void> {
  if (!('indexedDB' in window)) return;
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([SESSIONS, SETTINGS], 'readwrite');
    tx.objectStore(SESSIONS).clear();
    tx.objectStore(SETTINGS).clear();
    let settled = false;
    const fail = () => {
      if (settled) return;
      settled = true;
      const error = tx.error ?? new Error('IndexedDB clear transaction failed.');
      db.close();
      reject(error);
    };
    tx.oncomplete = () => {
      settled = true;
      db.close();
      resolve();
    };
    tx.onerror = fail;
    tx.onabort = fail;
  });
}

export const defaultPreferences: Preferences = {
  sound: true,
  reducedMotion: typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false,
  highContrast: false,
  cameraEnabled: false,
  cameraYawInverted: false,
  theme: 'dark',
};

export async function loadPreferences(): Promise<Preferences> {
  if (!('indexedDB' in window)) return defaultPreferences;
  const stored = await transaction<Preferences | undefined>(SETTINGS, 'readonly', (store) => store.get('preferences'));
  return { ...defaultPreferences, ...stored };
}

export async function savePreferences(preferences: Preferences): Promise<void> {
  if (!('indexedDB' in window)) return;
  await transaction<IDBValidKey>(SETTINGS, 'readwrite', (store) => store.put(preferences, 'preferences'));
}
