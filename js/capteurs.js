/**
 * Capteurs : GPS (Geolocation API) et boussole (DeviceOrientation).
 * Une seule écoute du GPS pour toute l'app, laissée ouverte entre deux écrans : la position est là tout de suite.
 */
const abonnes = new Set(); let ecoute = null, arret, derniere = null, refus = false;
const recente = (ms) => (derniere && Date.now() - derniere.timestamp < ms ? derniere : null);
/** Dernière position connue de moins d'une heure, sans rien demander. */
export const dernierePosition = () => recente(36e5)?.coords || null;
function recoit(p) {
  /* une position grossière (réseau) ne remplace pas une position précise encore fraîche */
  const a = derniere; if (a && p.coords.accuracy > 3 * a.coords.accuracy && p.timestamp - a.timestamp < 15000) return; refus = false; derniere = p; for (const f of abonnes) f.ok(p);
}
function rate(e) { if (e.code === 1) refus = true; for (const f of abonnes) f.ko?.(e); }
function demarre() {
  clearTimeout(arret); if (ecoute != null || !navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition(recoit, () => {}, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }); /* réponse immédiate : réseau ou dernière position connue */
  ecoute = navigator.geolocation.watchPosition(recoit, rate, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
}
const relache = () => { clearTimeout(arret); arret = setTimeout(() => { if (abonnes.size) return; navigator.geolocation.clearWatch(ecoute); ecoute = null; }, 60000); };

/** Suivi continu. La dernière position connue arrive aussitôt, puis elle s'affine. Renvoie une fonction d'arrêt. */
export function watchGps(ok, ko) {
  if (!navigator.geolocation) { ko?.(new Error('Géolocalisation indisponible')); return () => {}; }
  const f = { ok, ko }; if (refus && ecoute != null) { navigator.geolocation.clearWatch(ecoute); ecoute = null; } abonnes.add(f); demarre(); const d = recente(600000); if (d) queueMicrotask(() => abonnes.has(f) && ok(d)); return () => { abonnes.delete(f); if (!abonnes.size) relache(); };
}
/** Position unique : la dernière si elle a moins d'une minute, sinon la première qui arrive. */
export function currentPosition({ timeout = 8000 } = {}) {
  const d = recente(60000); if (d) return Promise.resolve(d.coords);
  return new Promise((ok) => { let stop; const fin = (c) => { clearTimeout(t); setTimeout(() => stop?.()); ok(c); }, t = setTimeout(() => fin(null), timeout); stop = watchGps((p) => { if (Date.now() - p.timestamp < 300000) fin(p.coords); }, (e) => { if (e.code !== 3) fin(null); }); });
}
/** Vrai si la position est déjà autorisée : on peut la lire sans rien demander. */
export const dejaPermis = async () => { try { return (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted'; } catch { return false; } };
/** Réveille le GPS d'avance, seulement si l'utilisateur l'a déjà autorisé. */
export async function prechauffe() { if (await dejaPermis() && !abonnes.size) { demarre(); relache(); } }

const needsPermission = () =>
  typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function';

/**
 * Boussole. Sur iOS, requestPermission() doit être appelé dans un geste utilisateur (clic).
 * Le cap renvoyé est en degrés, sens horaire depuis le nord, corrigé de l'orientation de l'écran
 * et lissé (filtre passe-bas circulaire).
 */
export class Compass {
  constructor(onHeading) {
    this.onHeading = onHeading;
    this.heading = null;
    this.active = false;
    this._handler = (e) => this._onEvent(e);
  }

  get needsPermission() { return needsPermission() && !this.active; }

  /** À appeler depuis un clic utilisateur. */
  async start() {
    if (this.active) return true;
    if (needsPermission()) {
      try {
        if ((await DeviceOrientationEvent.requestPermission()) !== 'granted') return false;
      } catch {
        return false;
      }
    }
    this._absolute = 'ondeviceorientationabsolute' in window;
    window.addEventListener(this._absolute ? 'deviceorientationabsolute' : 'deviceorientation', this._handler);
    this.active = true;
    return true;
  }

  stop() {
    window.removeEventListener('deviceorientationabsolute', this._handler);
    window.removeEventListener('deviceorientation', this._handler);
    this.active = false;
  }

  _onEvent(e) {
    let h;
    if (typeof e.webkitCompassHeading === 'number' && !Number.isNaN(e.webkitCompassHeading)) {
      h = e.webkitCompassHeading; // iOS : déjà par rapport au nord magnétique, sens horaire
    } else if (e.alpha != null && (e.absolute || this._absolute)) {
      h = 360 - e.alpha; // Android : alpha anti-horaire
    } else {
      return; // orientation relative uniquement : inutilisable comme boussole
    }
    const screenAngle = screen.orientation?.angle ?? window.orientation ?? 0;
    h = (h + screenAngle + 360) % 360;
    if (this.heading == null) this.heading = h;
    else {
      const diff = ((h - this.heading + 540) % 360) - 180;
      this.heading = (this.heading + diff * 0.25 + 360) % 360;
    }
    this.onHeading(this.heading);
  }
}

/** Garde l'écran allumé (Screen Wake Lock), réacquis au retour au premier plan. */
export function keepScreenOn() {
  let lock = null;
  let stopped = false;
  const acquire = async () => {
    if (stopped || document.visibilityState !== 'visible') return;
    try { lock = await navigator.wakeLock?.request('screen'); } catch { /* non supporté */ }
  };
  const onVis = () => acquire();
  document.addEventListener('visibilitychange', onVis);
  acquire();
  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', onVis);
    lock?.release().catch(() => {});
  };
}
