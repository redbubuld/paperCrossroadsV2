/** Stockage sur l'appareil (IndexedDB) : plans, fichiers (photos), zones de carte, réglages. */
let base;
const ouvre = () => (base ??= new Promise((ok, ko) => {
  const r = indexedDB.open('papercrossroads', 1);
  r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('plans', { keyPath: 'id' }); d.createObjectStore('fichiers'); d.createObjectStore('zones', { keyPath: 'id' }); };
  r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); base = null; }; ok(r.result); };
  r.onerror = () => { base = null; ko(r.error); };
}));
async function fait(table, mode, f) {
  const d = await ouvre();
  return new Promise((ok, ko) => { const t = d.transaction(table, mode), r = f(t.objectStore(table)); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => ko(t.error?.name === 'QuotaExceededError' ? Object.assign(new Error('plein'), { code: 'plein' }) : t.error); });
}
export const tous = (t) => fait(t, 'readonly', (s) => s.getAll());
export const lit = (t, k) => fait(t, 'readonly', (s) => s.get(k));
export const ecrit = (t, v, k) => fait(t, 'readwrite', (s) => (k === undefined ? s.put(v) : s.put(v, k)));
export const efface = (t, k) => fait(t, 'readwrite', (s) => s.delete(k));

/* Les réglages tiennent dans localStorage : lus d'un coup au démarrage. */
const CLE = 'pcr-reglages', DEFAUT = { langue: '', theme: 'auto', cleIA: '', modele: '', modeles: null, dernier: null, allume: true, lie: true, tri: 'recent', utiles: [], allure: 'marche', allures: {}, miles: false, opacite: 55, calques: { papier: true, carte: true, trace: true, pois: true }, droit: false, vue: null, clientGoogle: '', drive: null };
let r = { ...DEFAUT }; try { r = { ...DEFAUT, ...JSON.parse(localStorage.getItem(CLE) || '{}') }; } catch { /* stockage refusé */ }
export const reglages = r;
/** Petites notes de travail : elles survivent si le téléphone recharge la page. `null` efface. */
export const note = (k, v) => { const c = 'pcr-note-' + k; try { if (v === undefined) return JSON.parse(localStorage.getItem(c)); if (v === null) localStorage.removeItem(c); else localStorage.setItem(c, JSON.stringify(v)); } catch { /* stockage refusé */ } return null; };
export function regle(o) { Object.assign(r, o); try { localStorage.setItem(CLE, JSON.stringify(r)); } catch { /* stockage refusé */ } }
