(function (root) {
  'use strict';

  // Keep the OCR originals out of localStorage's small quota.
  function exchange(mode, draft) {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('salgsassistent-draft', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('pictures');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction('pictures', mode);
        const store = transaction.objectStore('pictures');
        const action = mode === 'readonly' ? store.get('current') : store.put(draft, 'current');
        transaction.oncomplete = () => { db.close(); resolve(action.result); };
        transaction.onabort = () => { db.close(); reject(transaction.error); };
      };
    });
  }

  root.DraftPictures = { read: () => exchange('readonly'), write: (draft) => exchange('readwrite', draft) };
})(window);
