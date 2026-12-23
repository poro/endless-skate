// Geometry builder: everything is boxes, tubes, blobs and lofts written into growable arrays.
import { norm, cross, sub, dot, add, mad, mul } from './math.js';
export class Builder {
  constructor(v = 4096, k = 8192) {
    this.pos = new Float32Array(v * 3); this.nor = new Float32Array(v * 3); this.col = new Float32Array(v * 4); this.ext = new Float32Array(v * 4);
    this.idx = new Uint32Array(k); this.n = this.k = 0; this.at();
  }
  clear() { this.n = this.k = 0; return this; }
  /** Local frame: x right, y up, z forward. */
  at(o = [0, 0, 0], R = [1, 0, 0], U = [0, 1, 0], F = [0, 0, -1]) { this.o = o; this.R = R; this.U = U; this.F = F; return this; }
  /** Identity frame for points already in chunk space (no z flip). */
  raw() { return this.at([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]); }
  p(x, y, z) { const { o, R, U, F } = this; return [o[0] + R[0] * x + U[0] * y + F[0] * z, o[1] + R[1] * x + U[1] * y + F[1] * z, o[2] + R[2] * x + U[2] * y + F[2] * z]; }
  dir(x, y, z) { const { R, U, F } = this; return [R[0] * x + U[0] * y + F[0] * z, R[1] * x + U[1] * y + F[1] * z, R[2] * x + U[2] * y + F[2] * z]; }
  v(p, n, c, u, v, m, w = 0) {
    const i = this.n;
    if ((i + 1) * 3 > this.pos.length) for (const k of ['pos', 'nor', 'col', 'ext']) { const a = new Float32Array(this[k].length * 2); a.set(this[k]); this[k] = a; }
    this.pos[i * 3] = p[0]; this.pos[i * 3 + 1] = p[1]; this.pos[i * 3 + 2] = p[2];
    this.nor[i * 3] = n[0]; this.nor[i * 3 + 1] = n[1]; this.nor[i * 3 + 2] = n[2];
    this.col[i * 4] = c[0]; this.col[i * 4 + 1] = c[1]; this.col[i * 4 + 2] = c[2]; this.col[i * 4 + 3] = c[3] ?? 0.2;
    this.ext[i * 4] = u; this.ext[i * 4 + 1] = v; this.ext[i * 4 + 2] = m; this.ext[i * 4 + 3] = w;
    return this.n++;
  }
  t(a, b, c) { if (this.k + 3 > this.idx.length) { const n = new Uint32Array(this.idx.length * 2); n.set(this.idx); this.idx = n; } this.idx[this.k++] = a; this.idx[this.k++] = b; this.idx[this.k++] = c; }
  /** World-space quad with per-corner uv. */
  q(P, n, c, uv, m, w = 0) { const i = this.n; for (let k = 0; k < 4; k++) this.v(P[k], n, c, uv[k][0], uv[k][1], m, Array.isArray(w) ? w[k] : w); this.t(i, i + 1, i + 2); this.t(i, i + 2, i + 3); }
  /** Local quad: corners a,b,c,d; uv measured in metres along ab and ad. */
  quad(a, b, c, d, col, m = 0, w = 0, u0 = 0, v0 = 0) {
    const P = [a, b, c, d].map((p) => this.p(...p)), e = sub(P[1], P[0]), f = sub(P[3], P[0]), lu = Math.hypot(...e), lv = Math.hypot(...f);
    let n = norm(cross(e, f)); if (n[1] < -0.01) n = mul(n, -1);
    this.q(P, n, col, [[u0, v0], [u0 + lu, v0], [u0 + lu, v0 + lv], [u0, v0 + lv]], m, w);
  }
  /** Box standing on y, centred on x,z. */
  box(x, y, z, w, h, l, col, m = 0, pw = 0, top = m, topCol = col) {
    const a = w / 2, b = l / 2, y1 = y + h, p = (i, j, k) => this.p(x + i * a, j ? y1 : y, z + k * b);
    const side = (P, n, L) => this.q(P, n, col, [[0, 0], [L, 0], [L, h], [0, h]], m, pw);
    side([p(-1, 0, -1), p(1, 0, -1), p(1, 1, -1), p(-1, 1, -1)], this.dir(0, 0, -1), w);
    side([p(1, 0, 1), p(-1, 0, 1), p(-1, 1, 1), p(1, 1, 1)], this.dir(0, 0, 1), w);
    side([p(1, 0, -1), p(1, 0, 1), p(1, 1, 1), p(1, 1, -1)], this.R, l);
    side([p(-1, 0, 1), p(-1, 0, -1), p(-1, 1, -1), p(-1, 1, 1)], mul(this.R, -1), l);
    this.q([p(-1, 1, -1), p(1, 1, -1), p(1, 1, 1), p(-1, 1, 1)], this.U, topCol, [[0, 0], [w, 0], [w, l], [0, l]], top, 0);
    if (y > 0.05) this.q([p(-1, 0, -1), p(1, 0, -1), p(1, 0, 1), p(-1, 0, 1)], mul(this.U, -1), col, [[0, 0], [w, 0], [w, l], [0, l]], top, 0);
  }
  /** Gable roof with its ridge along x. */
  roof(x, y, z, w, h, l, col, wall, m = 8) {
    const a = w / 2 + 0.45, b = l / 2 + 0.5, dy = (0.5 / (l / 2)) * h;
    this.quad([x - a, y - dy, z - b], [x + a, y - dy, z - b], [x + a, y + h, z], [x - a, y + h, z], col, m);
    this.quad([x + a, y - dy, z + b], [x - a, y - dy, z + b], [x - a, y + h, z], [x + a, y + h, z], col, m);
    for (const s of [-1, 1]) { const X = x + (s * w) / 2, i = this.n, n = this.dir(s, 0, 0); this.v(this.p(X, y, z - l / 2), n, wall, 0, 3, 4); this.v(this.p(X, y, z + l / 2), n, wall, l, 3, 4); this.v(this.p(X, y + h, z), n, wall, l / 2, 3 + h, 4); this.t(i, i + 1, i + 2); }
  }
  /** Tapered tube between local points. */
  tube(a, b, r0, r1, col, m = 0, seg = 8, cap = true, w = 0) { this.limb(this.p(...a), this.p(...b), r0, r1, col, m, seg, cap, w); }
  limb(A, B, r0, r1, col, m = 0, seg = 8, cap = true, w = 0) {
    const d = norm(sub(B, A)), x = norm(cross(Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], d)), y = cross(d, x), L = Math.hypot(...sub(B, A)), i = this.n;
    for (let k = 0; k <= seg; k++) { const t = (k / seg) * 6.28318, n = add(mul(x, Math.cos(t)), mul(y, Math.sin(t))); this.v(mad(A, n, r0), n, col, t * r0, 0, m, w); this.v(mad(B, n, r1), n, col, t * r0, L, m, w); if (k) { const e = i + k * 2; this.t(e - 2, e - 1, e); this.t(e, e - 1, e + 1); } }
    if (cap) for (const [C, r, n, o] of [[A, r0, mul(d, -1), 0], [B, r1, d, 1]]) { if (r < 0.01) continue; const c = this.v(C, n, col, 0, 0, m, w); for (let k = 0; k <= seg; k++) { const t = (k / seg) * 6.28318; this.v(mad(C, add(mul(x, Math.cos(t)), mul(y, Math.sin(t))), r), n, col, 0, 0, m, w); if (k) this.t(c, c + k, c + k + 1); } }
  }
  /** Ellipsoid with optional lumpy displacement (for foliage). */
  blob(C, X, Y, Z, col, m = 0, seg = 10, lump = 0, seed = 0, y0 = 0) {
    const rows = Math.max(4, seg >> 1), i = this.n;
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= seg; c++) {
      const a = (r / rows) * Math.PI, t = (c / seg) * 6.28318, sx = Math.sin(a) * Math.cos(t), sy = Math.cos(a), sz = Math.sin(a) * Math.sin(t);
      const k = 1 + lump * (Math.sin(sx * 5 + seed) * Math.cos(sz * 5 + seed * 2) + Math.sin(sy * 6 + seed * 3) * 0.6);
      const n = norm(add(add(mul(X, sx / dot(X, X)), mul(Y, sy / dot(Y, Y))), mul(Z, sz / dot(Z, Z))));
      this.v([C[0] + (X[0] * sx + Y[0] * sy + Z[0] * sz) * k, C[1] + (X[1] * sx + Y[1] * sy + Z[1] * sz) * k, C[2] + (X[2] * sx + Y[2] * sy + Z[2] * sz) * k], n, col, t * 1.5 + seed, y0 + sy * 2 + (y0 ? 0 : 2), m);
      if (r && c) { const e = this.n - 1, w = seg + 1; this.t(e - w - 1, e - w, e - 1); this.t(e - 1, e - w, e); }
    }
  }
  ball(x, y, z, rx, ry, rz, col, m = 0, seg = 10, lump = 0, seed = 0, y0 = 0) { this.blob(this.p(x, y, z), mul(this.R, rx), mul(this.U, ry), mul(this.F, rz), col, m, seg, lump, seed, y0); }
  /** Rounded body from sections [z, y0, y1, halfWidth]. */
  loft(sec, col, m, seg = 16, pow = 0.45, taper = 0.88) {
    const i = this.n, w = seg + 1, pts = sec.map(([z, y0, y1, hw]) => Array.from({ length: w }, (_, k) => { const t = (k / seg) * 6.28318, c = Math.cos(t), s = Math.sin(t), y = Math.sign(s) * Math.abs(s) ** pow; return this.p(Math.sign(c) * Math.abs(c) ** pow * hw * (y > 0 ? 1 - (1 - taper) * y : 1), (y0 + y1) / 2 + ((y1 - y0) / 2) * y, z); }));
    const R = pts.length;
    for (let r = 0; r < R; r++) for (let k = 0; k < w; k++) {
      const a = sub(pts[Math.min(r + 1, R - 1)][k], pts[Math.max(r - 1, 0)][k]), b = sub(pts[r][k === seg ? 1 : k + 1], pts[r][k ? k - 1 : seg - 1]);
      let n = norm(cross(a, b)); const c = this.p(0, (sec[r][1] + sec[r][2]) / 2, sec[r][0]); if (dot(n, sub(pts[r][k], c)) < 0) n = mul(n, -1);
      this.v(pts[r][k], n, col, k, r, m);
      if (r && k) { const e = this.n - 1; this.t(e - w - 1, e - w, e - 1); this.t(e - 1, e - w, e); }
    }
    for (const r of [0, R - 1]) { const n = this.dir(0, 0, r ? 1 : -1), c = this.v(this.p(0, (sec[r][1] + sec[r][2]) / 2, sec[r][0]), n, col, 0, 0, m); for (let k = 0; k < w; k++) { this.v(pts[r][k], n, col, 0, 0, m); if (k) this.t(c, c + k, c + k + 1); } }
  }
  attrs() { return [[3, this.pos.slice(0, this.n * 3)], [3, this.nor.slice(0, this.n * 3)], [4, this.col.slice(0, this.n * 4)], [4, this.ext.slice(0, this.n * 4)]]; }
  index() { return this.idx.slice(0, this.k); }
}
