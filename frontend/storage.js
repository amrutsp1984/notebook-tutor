// storage.js
// Everything here lives on-device (IndexedDB). Images and audio never touch
// this layer's exported data — only text, scores, and profile metadata.

const Store = (() => {
  const DB_NAME = "kid-tutor";
  const DB_VERSION = 1;
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("profiles")) {
          db.createObjectStore("profiles", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("attempts")) {
          const s = db.createObjectStore("attempts", { keyPath: "id", autoIncrement: true });
          s.createIndex("byProfile", "profileId");
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  async function tx(storeName, mode) {
    const db = await open();
    return db.transaction(storeName, mode).objectStore(storeName);
  }

  async function addProfile(profile) {
    const store = await tx("profiles", "readwrite");
    return new Promise((res, rej) => {
      const r = store.add(profile);
      r.onsuccess = () => res(profile);
      r.onerror = () => rej(r.error);
    });
  }

  async function getProfiles() {
    const store = await tx("profiles", "readonly");
    return new Promise((res, rej) => {
      const r = store.getAll();
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }

  async function addAttempt(attempt) {
    const store = await tx("attempts", "readwrite");
    return new Promise((res, rej) => {
      const r = store.add(attempt);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }

  async function getAttemptsForProfile(profileId) {
    const store = await tx("attempts", "readonly");
    const idx = store.index("byProfile");
    return new Promise((res, rej) => {
      const r = idx.getAll(profileId);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }

  return { addProfile, getProfiles, addAttempt, getAttemptsForProfile };
})();
