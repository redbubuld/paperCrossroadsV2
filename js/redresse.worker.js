/**
 * Redressement perspective (transformation inverse + interpolation bilinéaire).
 * Si la sortie est nettement plus petite que la zone source (réduction), on sur-échantillonne
 * 2×2 pour limiter le crénelage des traits fins (routes, texte du plan).
 */
self.onmessage = ({ data }) => {
  try {
    const { buffer, srcW, srcH, H, width, height, courbe } = data;
    const src = new Uint8ClampedArray(buffer);
    const out = new Uint8ClampedArray(width * height * 4);
    const [h0, h1, h2, h3, h4, h5, h6, h7, h8] = H;

    // Facteur de réduction moyen ≈ (aire du quadrilatère source) / (aire de sortie)
    const corner = (u, v) => {
      const w = h6 * u + h7 * v + h8;
      return [(h0 * u + h1 * v + h2) / w, (h3 * u + h4 * v + h5) / w];
    };
    const q = [corner(0, 0), corner(width, 0), corner(width, height), corner(0, height)];
    let area = 0;
    for (let i = 0; i < 4; i++) {
      const [x1, y1] = q[i], [x2, y2] = q[(i + 1) % 4];
      area += x1 * y2 - x2 * y1;
    }
    const ratio = Math.abs(area / 2) / (width * height);
    const offsets = ratio > 2 ? [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]] : [[0.5, 0.5]];
    const ns = offsets.length;
    const maxX = srcW - 1, maxY = srcH - 1;

    // Feuille gondolée : bombement des côtés, calculé d'avance par colonne et par ligne (même formule que `plie`, homography.js)
    const bombe = ([a, b], t) => 4 * t * (1 - t) * (a + b * (2 * t - 1));
    const haut = new Float32Array(width), bas = new Float32Array(width);
    if (courbe) for (let u = 0; u < width; u++) { const t = (u + 0.5) / width; haut[u] = bombe(courbe[0], t) * height; bas[u] = bombe(courbe[2], 1 - t) * height; }

    let o = 0;
    for (let v = 0; v < height; v++) {
      const tv = (v + 0.5) / height, droite = courbe ? bombe(courbe[1], tv) * width : 0, gauche = courbe ? bombe(courbe[3], 1 - tv) * width : 0;
      for (let u = 0; u < width; u++) {
        let r = 0, g = 0, b = 0, a = 0;
        for (let s = 0; s < ns; s++) {
          let uu = u + offsets[s][0], vv = v + offsets[s][1];
          if (courbe) { const tu = (u + 0.5) / width; uu += tu * droite - (1 - tu) * gauche; vv += tv * bas[u] - (1 - tv) * haut[u]; }
          const w = h6 * uu + h7 * vv + h8;
          let x = (h0 * uu + h1 * vv + h2) / w - 0.5;
          let y = (h3 * uu + h4 * vv + h5) / w - 0.5;
          if (x < 0) x = 0; else if (x > maxX) x = maxX;
          if (y < 0) y = 0; else if (y > maxY) y = maxY;
          const x0 = x | 0, y0 = y | 0;
          const x1 = x0 < maxX ? x0 + 1 : x0, y1 = y0 < maxY ? y0 + 1 : y0;
          const fx = x - x0, fy = y - y0;
          const i00 = (y0 * srcW + x0) * 4, i10 = (y0 * srcW + x1) * 4;
          const i01 = (y1 * srcW + x0) * 4, i11 = (y1 * srcW + x1) * 4;
          const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
          r += src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11;
          g += src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11;
          b += src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11;
          a += src[i00 + 3] * w00 + src[i10 + 3] * w10 + src[i01 + 3] * w01 + src[i11 + 3] * w11;
        }
        out[o++] = r / ns;
        out[o++] = g / ns;
        out[o++] = b / ns;
        out[o++] = a / ns;
      }
    }
    self.postMessage({ buffer: out.buffer }, [out.buffer]);
  } catch (e) {
    self.postMessage({ error: String(e?.message || e) });
  }
};
