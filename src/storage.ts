declare const WEB_GUIDE: boolean;
// Retain the original database so existing transfers can resume after the rename.
const db = new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open(WEB_GUIDE ? "songvoy-web" : "tuneferry", 1);
  req.onupgradeneeded = () => req.result.createObjectStore("session");
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

let key: CryptoKey | undefined;
let queue = Promise.resolve();
async function commit(json: string | null) {
  let record;
  if (json !== null) {
    key ??= await crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      new TextEncoder().encode(json),
    );
    record = { data, iv, key, time: Date.now() };
  } else key = undefined;
  const tx = (await db).transaction("session", "readwrite", {
    durability: "strict",
  });
  const store = tx.objectStore("session");
  if (record) store.put(record, "current");
  else store.delete("current");
  return new Promise<void>((ok, fail) => {
    tx.oncomplete = () => ok();
    tx.onabort = () =>
      fail(
        Error("Local storage is full or unavailable. No further changes sent."),
      );
  });
}

// Snapshot synchronously, then serialize asynchronous encryption and strict commits.
export function save(value: unknown) {
  const json = value ? JSON.stringify(value) : null;
  const saved = queue.then(() => commit(json));
  queue = saved.catch(() => {});
  return saved;
}
export async function restore() {
  const req = (await db)
    .transaction("session")
    .objectStore("session")
    .get("current");
  const row = await new Promise<any>((ok, fail) => {
    req.onsuccess = () => ok(req.result);
    req.onerror = () => fail(req.error);
  });
  if (!row) return;
  if (Date.now() - row.time > 28 * 86400000) {
    await save(null);
    return;
  }
  if (row.value) return row.value; // v0.1 jobs are encrypted on next save.
  const data = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: row.iv },
    row.key,
    row.data,
  );
  key = row.key;
  return JSON.parse(new TextDecoder().decode(data));
}
