// Saved plans, kept in this browser only (IndexedDB). Nothing is sent anywhere.
// The plan picture has its own store, so listing plans and saving a change stay quick.
const NAME = 'plantooling-trial', PLANS = 'plans', IMAGES = 'images';
export const SAVE_FORMAT = 1; // raise this if older saved plans can no longer be opened

let opening = null;
function database() {
  opening ??= new Promise((done, fail) => {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore(PLANS, { keyPath: 'id' }); r.result.createObjectStore(IMAGES) };
    r.onsuccess = () => { const db = r.result; db.onversionchange = db.onclose = () => { db.close(); opening = null }; done(db) };
    r.onerror = () => fail(r.error);
  }).catch(e => { opening = null; throw e });
  return opening;
}
// Runs `work` in one transaction and waits until the browser has kept the result.
async function transact(mode, work) {
  const t = (await database()).transaction([PLANS, IMAGES], mode);
  return new Promise((done, fail) => {
    let out;
    t.oncomplete = () => done(out); t.onabort = () => fail(t.error || Error('not saved'));
    work(t.objectStore(PLANS), t.objectStore(IMAGES), v => out = v);
  });
}

export const listSaves = () => transact('readonly', (plans, images, give) => {
  plans.getAll().onsuccess = e => give(e.target.result.sort((a, b) => b.savedAt - a.savedAt));
});
export const loadSave = id => transact('readonly', (plans, images, give) => {
  plans.get(id).onsuccess = p => images.get(id).onsuccess = i => give(p.target.result && i.target.result ? { record: p.target.result, image: i.target.result } : null);
});
export const deleteSave = id => transact('readwrite', (plans, images) => { plans.delete(id); images.delete(id) });

// `rev` is the saved copy this tab last saw. If another tab has changed or deleted
// the plan since, nothing is written and the answer is null. Otherwise: the new rev.
export const writeSave = (id, rev, data, image) => transact('readwrite', (plans, images, give) => {
  plans.get(id).onsuccess = e => {
    if ((e.target.result?.rev ?? 0) !== rev) return give(null);
    plans.put({ ...data, id, rev: rev + 1, format: SAVE_FORMAT, savedAt: Date.now() });
    if (image) images.put(image, id);
    give(rev + 1);
  };
});
