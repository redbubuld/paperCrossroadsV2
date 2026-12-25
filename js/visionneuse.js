/**
 * Visionneuse d'image sur <canvas> : déplacement (1 doigt), zoom à 2 doigts, molette,
 * et délégation du glisser de « poignées » (coins, repères) via hitTest.
 *
 * Coordonnées : écran (px CSS dans le canvas) = image × scale + (tx, ty)
 */
export class ImageViewport {
  constructor(container, opts = {}) {
    this.opts = { padding: 24, background: '#1c1b1f', ...opts };
    this.container = container;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'viewport';
    container.append(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.image = null;
    this.scale = 1;
    this.tx = 0;
    this.ty = 0;
    this.pointers = new Map();
    this.mode = null;
    this._raf = 0;

    this._onDown = this._onDown.bind(this);
    this._onMove = this._onMove.bind(this);
    this._onUp = this._onUp.bind(this);
    this._onWheel = this._onWheel.bind(this);
    this.canvas.addEventListener('pointerdown', this._onDown);
    this.canvas.addEventListener('pointermove', this._onMove);
    this.canvas.addEventListener('pointerup', this._onUp);
    this.canvas.addEventListener('pointercancel', this._onUp);
    this.canvas.addEventListener('wheel', this._onWheel, { passive: false });

    this._ro = new ResizeObserver(() => this._resize());
    this._ro.observe(container);
    this._resize();
  }

  get width() { return this.container.clientWidth; }
  get height() { return this.container.clientHeight; }

  setImage(image) {
    this.image = image;
    this.fit();
  }

  fitScale() {
    if (!this.image) return 1;
    const p = this.opts.padding;
    return Math.min((this.width - 2 * p) / this.image.width, (this.height - 2 * p) / this.image.height);
  }

  fit() {
    if (!this.image) return;
    this.scale = this.fitScale();
    this.tx = (this.width - this.image.width * this.scale) / 2;
    this.ty = (this.height - this.image.height * this.scale) / 2;
    this.requestRender();
  }

  toImage(sx, sy) { return { x: (sx - this.tx) / this.scale, y: (sy - this.ty) / this.scale }; }
  toScreen(x, y) { return { x: x * this.scale + this.tx, y: y * this.scale + this.ty }; }
  center() { return this.toImage(this.width / 2, this.height / 2); }

  /** Centre la vue sur un point image (et éventuellement change l'échelle). */
  centerOn(x, y, scale = this.scale) {
    this.scale = this._clampScale(scale);
    this.tx = this.width / 2 - x * this.scale;
    this.ty = this.height / 2 - y * this.scale;
    this._clampPan();
    this.requestRender();
    this.opts.onViewChange?.();
  }

  zoomAt(sx, sy, factor) {
    const before = this.toImage(sx, sy);
    this.scale = this._clampScale(this.scale * factor);
    this.tx = sx - before.x * this.scale;
    this.ty = sy - before.y * this.scale;
    this._clampPan();
    this.requestRender();
    this.opts.onViewChange?.();
  }

  _clampScale(s) {
    const fit = this.fitScale();
    return Math.max(fit * 0.5, Math.min(s, Math.max(fit * 2, this.opts.maxScale ?? 10)));
  }

  /** Empêche de perdre l'image hors de l'écran : son centre... ou au moins un bord reste visible. */
  _clampPan() {
    if (!this.image) return;
    const w = this.image.width * this.scale, h = this.image.height * this.scale;
    const W = this.width, H = this.height;
    const mx = this.opts.allowCenterOut ? W / 2 : Math.min(W / 2, 48);
    const my = this.opts.allowCenterOut ? H / 2 : Math.min(H / 2, 48);
    this.tx = Math.min(W - mx, Math.max(mx - w, this.tx));
    this.ty = Math.min(H - my, Math.max(my - h, this.ty));
  }

  _resize() {
    const dpr = window.devicePixelRatio || 1;
    const c = this.toImage((this._w || this.width) / 2, (this._h || this.height) / 2); /* le centre d'avant reste au centre */
    const hadSize = this.canvas.width > 1 && this._w;
    this.canvas.width = Math.max(1, Math.round(this.width * dpr));
    this.canvas.height = Math.max(1, Math.round(this.height * dpr));
    this.dpr = dpr;
    if (this.image) {
      if (hadSize) {
        this.tx = this.width / 2 - c.x * this.scale;
        this.ty = this.height / 2 - c.y * this.scale;
      } else this.fit();
    }
    this._w = this.width; this._h = this.height;
    this.render();
  }

  requestRender() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => { this._raf = 0; this.render(); });
  }

  render() {
    const { ctx, dpr } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = this.opts.background;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    if (!this.image) return;
    ctx.setTransform(dpr * this.scale, 0, 0, dpr * this.scale, dpr * this.tx, dpr * this.ty);
    ctx.imageSmoothingEnabled = this.scale < 3;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.image, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.opts.overlay?.(ctx, this);
  }

  /* ---------- Gestes ---------- */

  _pos(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  _onDown(e) {
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* pointeur synthétique */ }
    const p = this._pos(e);
    this.pointers.set(e.pointerId, p);
    if (this.pointers.size === 1) {
      this._tap = { x: p.x, y: p.y, t: performance.now() };
      const hit = this.opts.hitTest?.(p.x, p.y);
      if (hit) {
        this.mode = 'drag';
        this._hit = hit;
        this.opts.onDragStart?.(hit, this.toImage(p.x, p.y), p);
      } else {
        this.mode = 'pan';
        this._last = p;
      }
    } else if (this.pointers.size === 2) {
      if (this.mode === 'drag') this.opts.onDragEnd?.(this._hit);
      this.mode = 'pinch';
      this._tap = null;
      this._pinch = this._pinchState();
    }
  }

  _pinchState() {
    const [a, b] = [...this.pointers.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  }

  _onMove(e) {
    if (!this.pointers.has(e.pointerId)) return;
    const p = this._pos(e);
    this.pointers.set(e.pointerId, p);
    if (this._tap && Math.hypot(p.x - this._tap.x, p.y - this._tap.y) > 8) this._tap = null;

    if (this.mode === 'drag') {
      this.opts.onDrag?.(this._hit, this.toImage(p.x, p.y), p);
      this.requestRender();
    } else if (this.mode === 'pan') {
      this.tx += p.x - this._last.x;
      this.ty += p.y - this._last.y;
      this._last = p;
      this._clampPan();
      this.requestRender();
      this.opts.onViewChange?.();
    } else if (this.mode === 'pinch' && this.pointers.size >= 2) {
      const s = this._pinchState();
      const before = this.toImage(this._pinch.mx, this._pinch.my);
      this.scale = this._clampScale(this.scale * (s.d / (this._pinch.d || 1)));
      this.tx = s.mx - before.x * this.scale;
      this.ty = s.my - before.y * this.scale;
      this._clampPan();
      this._pinch = s;
      this.requestRender();
      this.opts.onViewChange?.();
    }
  }

  _onUp(e) {
    if (!this.pointers.has(e.pointerId)) return;
    const p = this._pos(e);
    this.pointers.delete(e.pointerId);
    if (this.mode === 'drag' && this.pointers.size === 0) {
      this.opts.onDragEnd?.(this._hit);
      this._hit = null;
    }
    if (this._tap && this.pointers.size === 0 && performance.now() - this._tap.t < 400) {
      this.opts.onTap?.(this.toImage(p.x, p.y), p);
    }
    this._tap = null;
    if (this.pointers.size === 1) {
      this.mode = 'pan';
      this._last = [...this.pointers.values()][0];
    } else if (this.pointers.size === 0) {
      this.mode = null;
    }
    this.requestRender();
  }

  _onWheel(e) {
    e.preventDefault();
    const p = this._pos(e);
    this.zoomAt(p.x, p.y, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
  }

  destroy() {
    cancelAnimationFrame(this._raf);
    this._ro.disconnect();
    this.canvas.remove();
  }
}

/**
 * Loupe déportée : affiche un zoom circulaire de l'image autour d'un point,
 * au-dessus du doigt pour ne pas être masquée.
 */
export class Loupe {
  constructor(container, { size = 128, zoom = 3 } = {}) {
    this.size = size;
    this.zoom = zoom;
    this.el = document.createElement('canvas');
    this.el.className = 'loupe hidden';
    container.append(this.el);
    const dpr = window.devicePixelRatio || 1;
    this.el.width = size * dpr;
    this.el.height = size * dpr;
    this.ctx = this.el.getContext('2d');
    this.dpr = dpr;
  }

  /**
   * @param viewport ImageViewport
   * @param pt point image à viser
   * @param finger position du doigt (écran)
   * @param drawExtra fonction (ctx, toLoupe) pour dessiner des repères supplémentaires
   */
  show(viewport, pt, finger, drawExtra) {
    const { size, ctx, dpr } = this;
    const W = viewport.width;
    let left = finger.x - size / 2;
    let top = finger.y - size - 56;
    if (top < 8) top = finger.y + 56; // pas de place au-dessus : on passe en dessous
    left = Math.max(8, Math.min(W - size - 8, left));
    this.el.style.left = `${left}px`;
    this.el.style.top = `${top}px`;
    this.el.classList.remove('hidden');

    const z = Math.max(viewport.scale * this.zoom, 1.5); // px loupe par px image
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, this.el.width, this.el.height);
    ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * (size / 2 - pt.x * z), dpr * (size / 2 - pt.y * z));
    ctx.imageSmoothingEnabled = z < 4;
    ctx.drawImage(viewport.image, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawExtra?.(ctx, (x, y) => ({ x: size / 2 + (x - pt.x) * z, y: size / 2 + (y - pt.y) * z }));
    // réticule
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(size / 2 - 14, size / 2); ctx.lineTo(size / 2 + 14, size / 2);
    ctx.moveTo(size / 2, size / 2 - 14); ctx.lineTo(size / 2, size / 2 + 14);
    ctx.stroke();
    ctx.strokeStyle = '#d81b60';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  hide() { this.el.classList.add('hidden'); }
  destroy() { this.el.remove(); }
}
