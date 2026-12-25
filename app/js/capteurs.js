/**
 * Capteurs : GPS (Geolocation API) et boussole (DeviceOrientation).
 */

/** Position unique, avec délai court (centrage initial de la carte de calibrage). */
export function currentPosition({ timeout = 8000 } = {}) {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve(p.coords),
      () => resolve(null),
      { enableHighAccuracy: true, timeout, maximumAge: 60000 },
    );
  });
}

/** Suivi GPS continu haute précision. Renvoie une fonction d'arrêt. */
export function watchGps(onPosition, onError) {
  if (!navigator.geolocation) {
    onError?.(new Error('Géolocalisation indisponible'));
    return () => {};
  }
  const id = navigator.geolocation.watchPosition(onPosition, onError, {
    enableHighAccuracy: true,
    maximumAge: 0,
    timeout: 30000,
  });
  return () => navigator.geolocation.clearWatch(id);
}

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
