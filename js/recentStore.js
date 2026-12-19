(() => {
  const DB_NAME = 'QuickMarkRecentDB';
  const DB_VERSION = 1;
  const STORE_NAME = 'projects';
  const MAX_RECENT = 20;

  let dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error('IndexedDB not supported'));
        return;
      }
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
    });
    return dbPromise;
  }

  function canvasToPngBlob(canvas) {
    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    });
  }

  async function pruneToMax(db) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const all = req.result || [];
        if (all.length <= MAX_RECENT) {
          resolve();
          return;
        }
        all.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        const toDelete = all.slice(MAX_RECENT);
        toDelete.forEach((item) => store.delete(item.id));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function saveDoc(doc) {
    if (!doc || !doc.baseCanvas) return;
    try {
      const db = await openDB();
      const imageBlob = await canvasToPngBlob(doc.baseCanvas);
      if (!imageBlob) return;

      const entry = {
        id: doc.id,
        name: doc.name || 'image.png',
        thumbUrl: doc.thumbUrl || '',
        imageBlob,
        marks: (doc.marks || []).map((m) => ({
          ...m,
          labelOffset: m.labelOffset ? { ...m.labelOffset } : undefined,
          points: Array.isArray(m.points) ? m.points.map((p) => ({ ...p })) : undefined,
        })),
        nextSeqIndex: doc.nextSeqIndex || 0,
        adjustments: { ...(doc.adjustments || { fineRotate: 0, brightness: 100, contrast: 100 }) },
        markCount: (doc.marks || []).length,
        width: doc.baseCanvas.width,
        height: doc.baseCanvas.height,
        updatedAt: Date.now(),
      };

      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(entry);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });

      await pruneToMax(db);
    } catch (err) {
      console.warn('RecentStore saveDoc skipped:', err);
    }
  }

  async function listRecent() {
    try {
      const db = await openDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => {
          const items = (req.result || []).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
          resolve(items.slice(0, MAX_RECENT));
        };
        req.onerror = () => reject(req.error);
      });
    } catch (err) {
      console.warn('RecentStore listRecent failed:', err);
      return [];
    }
  }

  async function getProject(id) {
    try {
      const db = await openDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(id);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } catch (err) {
      console.warn('RecentStore getProject failed:', err);
      return null;
    }
  }

  async function deleteProject(id) {
    try {
      const db = await openDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (err) {
      console.warn('RecentStore deleteProject failed:', err);
    }
  }

  async function clearAll() {
    try {
      const db = await openDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (err) {
      console.warn('RecentStore clearAll failed:', err);
    }
  }

  window.RecentStore = {
    MAX_RECENT,
    saveDoc,
    listRecent,
    getProject,
    deleteProject,
    clearAll,
  };
})();
