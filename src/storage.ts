const db = new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open("tuneferry", 1);
  req.onupgradeneeded = () => req.result.createObjectStore("session");
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
export async function save(value: unknown) {
  const tx = (await db).transaction("session", "readwrite", {
    durability: "strict",
  });
  const store = tx.objectStore("session");
  if (value) store.put({ value, time: Date.now() }, "current");
  else store.delete("current");
  return new Promise<void>((ok, fail) => {
    tx.oncomplete = () => ok();
    tx.onabort = () =>
      fail(
        Error("Local storage is full or unavailable. No further changes sent."),
      );
  });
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
  if (row && Date.now() - row.time > 28 * 86400000) {
    await save(null);
    return;
  }
  return row?.value;
}
