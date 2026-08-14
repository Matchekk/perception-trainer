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
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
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
  await Promise.all([
    new Promise<void>((resolve, reject) => {
      const request = db.transaction(SESSIONS, 'readwrite').objectStore(SESSIONS).clear();
      request.onsuccess = () => resolve(); request.onerror = () => reject(request.error);
    }),
    new Promise<void>((resolve, reject) => {
      const request = db.transaction(SETTINGS, 'readwrite').objectStore(SETTINGS).clear();
      request.onsuccess = () => resolve(); request.onerror = () => reject(request.error);
    }),
  ]);
  db.close();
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
