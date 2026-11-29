// LJ-WORKER-READ-MEMORY-20261130: only raw worker replies survive reloads. Changes to their format require a new manifest version.
const database = 'living-japan-worker-reads', table = 'answers', entryLimit = 6000;

function request(mode, action) {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(database, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(table, { keyPath: ['identity', 'key'] });
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const connection = opening.result;
      try {
        const transaction = connection.transaction(table, mode);
        const result = action(transaction.objectStore(table));
        transaction.oncomplete = () => { connection.close(); resolve(result?.result); };
        transaction.onabort = () => { connection.close(); reject(transaction.error); };
      } catch (error) { connection.close(); reject(error); }
    };
  });
}

export function createWorkerReadMemory(readIdentity) {
  const answers = new Map(), reading = new Map(), unwritten = new Map();
  let identity, loading, obsolete = [], clearStore = false, timer = null, saving = Promise.resolve();

  async function load() {
    try {
      const wanted = await readIdentity();
      if (!wanted) return;
      const records = await request('readonly', store => store.getAll(undefined, entryLimit + 1));
      if (records.length > entryLimit) clearStore = true;
      else for (const record of records) {
        if (record.identity === wanted) answers.set(record.key, record.value);
        else obsolete.push([record.identity, record.key]);
      }
      identity = wanted;
    } catch { /* Storage is optional. Keep using the worker. */ }
  }

  function flush() {
    timer = null;
    saving = saving.then(async () => {
      const batch = [...unwritten], clear = clearStore;
      unwritten.clear();
      clearStore = false;
      try {
        await request('readwrite', store => {
          if (clear) store.clear();
          else for (const recordKey of obsolete) store.delete(recordKey);
          for (const [key, value] of batch) store.put({ identity, key, value });
        });
        obsolete = [];
      } catch { clearStore ||= clear; }
    });
  }

  function remember(key, value) {
    if (answers.size >= entryLimit) {
      answers.clear();
      unwritten.clear();
      clearStore = true;
    }
    answers.set(key, value);
    unwritten.set(key, value);
    timer ??= setTimeout(flush, 1000);
    return value;
  }

  return {
    async through(method, args, read) {
      await (loading ||= load());
      if (!identity) return read();
      const key = method + '\n' + JSON.stringify(args);
      if (answers.has(key)) return structuredClone(answers.get(key));
      if (!reading.has(key)) {
        reading.set(key, read().then(value => remember(key, value)).finally(() => reading.delete(key)));
      }
      return structuredClone(await reading.get(key));
    },
  };
}
