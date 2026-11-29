/* =========================================================
   db.js — Acceso a IndexedDB (la base de datos del navegador).
   Todo se guarda en el propio dispositivo: nada sale a Internet.
   ========================================================= */

const DB_NAME = 'mi-agenda';
const DB_VERSION = 1;

/** Almacenes (tablas) de la app */
export const STORES = ['settings', 'categories', 'transactions', 'recurring', 'eventTypes', 'events', 'habits', 'habitLogs'];

let dbPromise = null;

/** Abre (o crea) la base de datos */
export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    // Se ejecuta la primera vez (o al subir DB_VERSION): crea las tablas
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('settings', { keyPath: 'key' });
      db.createObjectStore('categories', { keyPath: 'id' });
      const tx = db.createObjectStore('transactions', { keyPath: 'id' });
      tx.createIndex('date', 'date');
      tx.createIndex('categoryId', 'categoryId');
      db.createObjectStore('recurring', { keyPath: 'id' });
      db.createObjectStore('eventTypes', { keyPath: 'id' });
      const ev = db.createObjectStore('events', { keyPath: 'id' });
      ev.createIndex('date', 'date');
      db.createObjectStore('habits', { keyPath: 'id' });
      const logs = db.createObjectStore('habitLogs', { keyPath: 'id' });
      logs.createIndex('habitId', 'habitId');
      logs.createIndex('date', 'date');
    };

    req.onsuccess = () => {
      const db = req.result;
      // Si otra pestaña actualiza la base de datos, cerramos esta conexión
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

/** Convierte una petición de IndexedDB en promesa */
const promisify = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

/** Espera a que termine una transacción */
const finished = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error);
});

async function store(name, mode = 'readonly') {
  const db = await openDB();
  return db.transaction(name, mode).objectStore(name);
}

/* ---------- Operaciones básicas ---------- */

export const getAll = async (name) => promisify((await store(name)).getAll());
export const get = async (name, key) => promisify((await store(name)).get(key));
export const put = async (name, value) => { await promisify((await store(name, 'readwrite')).put(value)); return value; };
export const del = async (name, key) => promisify((await store(name, 'readwrite')).delete(key));

/** Guarda varios registros de una vez */
export async function putMany(name, items) {
  const db = await openDB();
  const tx = db.transaction(name, 'readwrite');
  const s = tx.objectStore(name);
  items.forEach((i) => s.put(i));
  return finished(tx);
}

/** Borra varios registros por su id */
export async function delMany(name, keys) {
  const db = await openDB();
  const tx = db.transaction(name, 'readwrite');
  const s = tx.objectStore(name);
  keys.forEach((k) => s.delete(k));
  return finished(tx);
}

/** Registros cuyo índice está entre dos valores (p. ej. fechas) */
export async function getRange(name, index, from, to) {
  const s = await store(name);
  return promisify(s.index(index).getAll(IDBKeyRange.bound(from, to)));
}

/* ---------- Ajustes (clave → valor) ---------- */

export async function getSetting(key, fallback = null) {
  const row = await get('settings', key);
  return row ? row.value : fallback;
}
export const setSetting = (key, value) => put('settings', { key, value });

/* ---------- Copia de seguridad ---------- */

/** Devuelve todos los datos de todas las tablas */
export async function exportAll() {
  const out = {};
  for (const s of STORES) out[s] = await getAll(s);
  return out;
}

/** Sustituye TODOS los datos por los de una copia (en una sola transacción) */
export async function replaceAll(data) {
  const db = await openDB();
  const tx = db.transaction(STORES, 'readwrite');
  for (const s of STORES) {
    const os = tx.objectStore(s);
    os.clear();
    (data[s] || []).forEach((item) => os.put(item));
  }
  return finished(tx);
}

/** Borra la base de datos entera (se usa al olvidar el PIN o al borrar todo) */
export async function deleteDatabase() {
  if (dbPromise) {
    (await dbPromise).close();
    dbPromise = null;
  }
  return new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
}
