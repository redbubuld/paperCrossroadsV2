/** Sauvegarde dans le Drive de l'utilisateur. L'app ne voit que les fichiers qu'elle a créés (drive.file). Le plus récent gagne. */
import { CONFIG } from '../config.js';
import { reglages, regle } from './base.js';
import * as P from './plans.js';
import { archivePlan, lisArchive, nomFichier, range } from './archive.js';

const PORTEE = 'https://www.googleapis.com/auth/drive.file', API = 'https://www.googleapis.com/drive/v3/files', ENVOI = 'https://www.googleapis.com/upload/drive/v3/files';
/** Identifiant du site, sinon celui collé dans Réglages sur cet appareil. */
const client = () => CONFIG.clientGoogle || reglages.clientGoogle;
export const possible = () => !!client(); export const connecte = () => !!reglages.drive;
/* etat : 'ok' | 'encours' | 'pause' (Google veut un nouveau clic) | 'echec' | 'api' (Drive non activé dans le projet Google) | 'plein' | 'attente' (réseau) */
export const statut = { etat: 'pause', quand: null }; const ecoute = new Set(); export const surDrive = (f) => { ecoute.add(f); return () => ecoute.delete(f); };
const dis = (etat) => { statut.etat = etat; ecoute.forEach((f) => f()); };
let jeton = null; try { jeton = JSON.parse(sessionStorage.getItem('pcr-jeton')); } catch { /* rien */ }
const valide = () => jeton && jeton.fin > Date.now() + 60000;

let gis; export const prepare = () => (gis ??= new Promise((ok, ko) => { if (window.google?.accounts?.oauth2) return ok(); const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = ok; s.onerror = () => { gis = null; ko(Object.assign(new Error('reseau'), { code: 'reseau' })); }; document.head.append(s); }));
/** À appeler depuis un clic : Google ouvre sa fenêtre. `autre` : choisir un autre compte. */
export async function connexion({ autre = false } = {}) {
  await prepare();
  const r = await new Promise((ok, ko) => window.google.accounts.oauth2.initTokenClient({ client_id: client(), scope: PORTEE, prompt: autre ? 'select_account' : '', ...(!autre && reglages.drive?.compte ? { login_hint: reglages.drive.compte.mail } : {}), callback: (v) => (v.access_token && window.google.accounts.oauth2.hasGrantedAllScopes(v, PORTEE) ? ok(v) : ko(Object.assign(new Error('refus'), { code: 'refus' }))), error_callback: (e) => ko(Object.assign(new Error(e.type), { code: e.type === 'popup_closed' ? 'ferme' : 'refus' })) }).requestAccessToken());
  jeton = { v: r.access_token, fin: Date.now() + r.expires_in * 1000 }; sessionStorage.setItem('pcr-jeton', JSON.stringify(jeton)); if (!reglages.drive || autre) regle({ drive: { efface: [] } }); await lisCompte(); synchronise();
}
/** Nom et adresse du compte, pour savoir où vont les plans. Sans réponse, la sauvegarde marche quand même. */
async function lisCompte() {
  try { const { user: u } = await (await appel('https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)')).json(); if (u?.emailAddress && reglages.drive) regle({ drive: { ...reglages.drive, compte: { nom: u.displayName || '', mail: u.emailAddress } } }); } catch (e) { console.warn('Drive', e); }
}
export function deconnexion() { if (jeton) window.google?.accounts?.oauth2?.revoke(jeton.v); jeton = null; sessionStorage.removeItem('pcr-jeton'); regle({ drive: null }); dis('pause'); }

async function appel(u, o = {}) {
  let r; try { r = await fetch(u, { ...o, headers: { Authorization: 'Bearer ' + jeton.v, ...o.headers } }); } catch { throw Object.assign(new Error('reseau'), { code: 'reseau' }); }
  if (r.status === 401) { jeton = null; sessionStorage.removeItem('pcr-jeton'); throw Object.assign(new Error('jeton'), { code: 'jeton' }); } if (!r.ok) { const c = r.status === 403 ? await r.text().catch(() => '') : ''; throw Object.assign(new Error('drive ' + r.status), { code: /accessNotConfigured|SERVICE_DISABLED/.test(c) ? 'api' : /storageQuotaExceeded/.test(c) ? 'plein' : 'drive' }); } return r;
}
const json = (m, b) => ({ method: m, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
async function liste() { const l = []; let page = ''; do { const u = new URL(API); u.searchParams.set('q', "appProperties has { key='app' and value='pcr' }"); u.searchParams.set('fields', 'nextPageToken,files(id,name,trashed,appProperties)'); u.searchParams.set('pageSize', '200'); if (page) u.searchParams.set('pageToken', page); const j = await (await appel(u)).json(); l.push(...j.files); page = j.nextPageToken; } while (page); return l; }
async function dossier(l) { const d = l.find((f) => f.appProperties.genre === 'dossier' && !f.trashed); if (d) return d.id; return (await (await appel(API + '?fields=id', json('POST', { name: 'PaperCrossRoads', mimeType: 'application/vnd.google-apps.folder', appProperties: { app: 'pcr', genre: 'dossier' } }))).json()).id; }
const props = (p) => ({ app: 'pcr', genre: 'plan', plan: p.id, modif: String(p.modif), supprime: String(p.supprime || '') });
async function envoie(p, f, d) {
  const b = await archivePlan(p), meta = { name: nomFichier(p.nom) + '.zip', appProperties: props(p), ...(f ? {} : { parents: [await d()] }) };
  const r = await appel(`${ENVOI}${f ? '/' + f.id : ''}?uploadType=resumable&fields=id`, { ...json(f ? 'PATCH' : 'POST', meta), headers: { 'Content-Type': 'application/json', 'X-Upload-Content-Type': 'application/zip' } }); await appel(r.headers.get('Location'), { method: 'PUT', headers: { 'Content-Type': 'application/zip' }, body: b });
}
/** Ce qu'il faut faire pour un plan, selon les deux dates. */
export function decide(local, distant) {
  if (!distant) return local ? 'envoie' : 'rien'; const a = distant.appProperties, m = +a.modif || 0;
  if (distant.trashed) return a.efface ? (local ? 'efface' : 'rien') : local ? 'envoie-neuf' : 'rien';
  if (!local) return 'recoit'; return local.modif > m ? (local.supprime ? 'marque' : 'envoie') : local.modif < m ? (a.supprime ? 'jette' : 'recoit') : 'rien';
}
let encours = false, encore = false, minuteur;
export function bientot() { if (!connecte()) return; clearTimeout(minuteur); minuteur = setTimeout(synchronise, 4000); }
export async function synchronise() {
  if (!connecte() || !possible()) return; if (!navigator.onLine) return dis('attente'); if (!valide()) return dis('pause'); if (encours) { encore = true; return; }
  encours = true; dis('encours');
  try {
    const l = await liste(); let idD; const d = async () => (idD ??= await dossier(l)), F = l.filter((f) => f.appProperties.genre === 'plan');
    for (const id of [...(reglages.drive.efface || [])]) { for (const f of F.filter((q) => q.appProperties.plan === id && !q.trashed)) { await appel(`${API}/${f.id}`, json('PATCH', { trashed: true, appProperties: { efface: '1' } })); f.trashed = true; f.appProperties.efface = '1'; } if (reglages.drive) regle({ drive: { ...reglages.drive, efface: reglages.drive.efface.filter((q) => q !== id) } }); }
    const D = new Map(); for (const f of F) { const k = f.appProperties.plan, v = D.get(k); if (!v || (v.trashed && !f.trashed) || (v.trashed === f.trashed && +f.appProperties.modif > +v.appProperties.modif)) D.set(k, f); }
    for (const id of new Set([...D.keys(), ...P.plans().map((p) => p.id), ...P.corbeille().map((p) => p.id)])) {
      if (!connecte()) return; const p = P.existe(id), f = D.get(id), a = decide(p, f);
      if (a === 'envoie') { if (!p.supprime) await envoie(p, f, d); } else if (a === 'envoie-neuf') { if (!p.supprime) await envoie(p, null, d); }
      else if (a === 'marque') await appel(`${API}/${f.id}`, json('PATCH', { appProperties: props(p) }));
      else if (a === 'jette') { p.supprime = +f.appProperties.supprime; p.modif = +f.appProperties.modif; await P.garde(p, { silence: true }); }
      else if (a === 'efface') await P.effacePourDeBon(id);
      else if (a === 'recoit') { const [r] = await lisArchive(await (await appel(`${API}/${f.id}?alt=media`)).blob()); if (r && r.plan.id === id) { r.plan.modif = +f.appProperties.modif; r.plan.supprime = +f.appProperties.supprime || null; await range(r, { silence: true }); } }
    }
    const dos = idD || l.find((f) => f.appProperties.genre === 'dossier' && !f.trashed)?.id || null; if (reglages.drive && reglages.drive.dossier !== dos) regle({ drive: { ...reglages.drive, dossier: dos } }); if (connecte() && !reglages.drive.compte) await lisCompte();
    statut.quand = Date.now(); dis('ok');
  } catch (e) { console.warn('Drive', e); dis({ jeton: 'pause', reseau: 'attente', api: 'api', plein: 'plein' }[e.code] || 'echec'); }
  finally { encours = false; if (encore) { encore = false; bientot(); } }
}
export const noteEfface = (id) => { if (connecte()) { regle({ drive: { ...reglages.drive, efface: [...(reglages.drive.efface || []), id] } }); bientot(); } };
addEventListener('online', () => synchronise());
