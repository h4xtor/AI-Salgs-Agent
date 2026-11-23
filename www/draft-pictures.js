(function (root) {
  'use strict';

  // Keep the OCR originals out of localStorage's small quota.
  function exchange(mode, draft, key = 'current') {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('salgsassistent-draft', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('pictures');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction('pictures', mode);
        const store = transaction.objectStore('pictures');
        const action = mode === 'readonly' ? store.get(key) : store.put(draft, key);
        transaction.oncomplete = () => { db.close(); resolve(action.result); };
        transaction.onabort = () => { db.close(); reject(transaction.error); };
      };
    });
  }

  root.DraftPictures = {
    read: (key = 'current') => exchange('readonly', null, key),
    write: (draft, key = 'current') => exchange('readwrite', draft, key),
  };
})(typeof window !== 'undefined' ? window : globalThis);
