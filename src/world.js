// Streets in 40 m chunks: ground, buildings, skate features, obstacles and hydrants.
import { mesh } from './gl.js';
import { Builder } from './builder.js';
import { rng, mod, clamp, ss, noise2, mix } from './math.js';
import { world, frame, height, zoneAt, ZONE, LOOP, ROAD, WALK, CURB, crossDist, grade } from './road.js';
import * as P from './props.js';

export const CH = 40, AHEAD = 11;
const rampH = (r, d) => { const t = d - r.d0; if (t < 0 || t > r.up + r.flat + r.down) return 0; if (t < r.up) { const p = t / r.up; return r.h * (r.down ? p : p * (0.5 + 0.5 * p)); } if (t < r.up + r.flat) return r.h; return r.h * (1 - (t - r.up - r.flat) / r.down); };

export class World {
  constructor(gl) { this.gl = gl; this.back = 0; this.live = new Map(); this.b = new Builder(60000, 120000); }
  reset() { for (const c of this.live.values()) this.free(c); this.live.clear(); }
  free(c) { const gl = this.gl; gl.deleteVertexArray(c.mesh.vao); c.mesh.buffers.forEach((x) => gl.deleteBuffer(x)); gl.deleteBuffer(c.mesh.ibo); }
  update(d, all = false) {
    const at = Math.floor(d / CH);
    for (const [i, c] of this.live) if (i < at - 1 - this.back || i > at + AHEAD + 1) { this.free(c); this.live.delete(i); }
    for (let i = at - 1 - this.back; i <= at + AHEAD - this.back; i++) if (!this.live.has(i)) { this.live.set(i, this.make(i)); if (!all) break; }
  }
  *near(d, back = 1, ahead = 1) { const at = Math.floor(d / CH); for (let i = at - back; i <= at + ahead; i++) { const c = this.live.get(i); if (c) yield c; } }
  /** Height of whatever is rideable at (d, s) for something currently at height y. */
  ground(d, s, y = 1e9) {
    const base = height(d), as = Math.abs(s); let h = CURB * ss(ROAD - 0.06, ROAD + 0.1, as), kind = as > ROAD ? 'walk' : 'road';
    for (const c of this.near(d)) {
      for (const r of c.ramps) {
        if (r.pipe) { if (d > r.d0 && d < r.d1 && s * r.side > r.s0) { const t = clamp((s * r.side - r.s0) / (r.s1 - r.s0)), e = clamp(Math.min(d - r.d0, r.d1 - d) / 2); h = Math.max(h, r.h * t * t * e); kind = 'pipe'; } }
        else if (Math.abs(s - r.s) < r.hw) { const k = rampH(r, d); if (k > h && y > base + k - (r.kind === 'ledge' ? 0.2 : 0.6)) { h = k; kind = r.kind; } }
      }
      for (const o of c.solids) if (o.roof && !o.gone && Math.abs(d - o.d) < o.hl && Math.abs(s - o.s) < o.hw && y > base + o.h - 0.4) { h = Math.max(h, o.h); kind = 'roof'; }
    }
    return { y: base + h, h, kind };
  }
  make(i) {
    const d0 = i * CH, b = this.b.clear(), r = rng(i, 4242), z = zoneAt(d0 + 20), local = mod(d0, LOOP) - z * ZONE, o = world(d0, 0), cross = Math.abs(crossDist(d0 + 20)) < 1;
    const c = { i, z, o, ramps: [], rails: [], solids: [], cones: [], emit: [] };
    const rel = (d, s, h = 0) => { const p = world(d, s, h); return [p[0] - o[0], p[1] - o[1], p[2] - o[2]]; };
    /** Put the builder at (d,s). face: 0 along the road, 1 front towards the road, 2 along the road and pitched. */
    const put = (d, s, h = 0, face = 0, yaw = 0) => {
      const { T, N } = frame(d); let R = N, F = T, U = [0, 1, 0];
      if (face === 1) { const k = s > 0 ? 1 : -1; F = N.map((v) => v * k); R = T.map((v) => -v * k); }
      if (yaw) { const cs = Math.cos(yaw), sn = Math.sin(yaw), a = R, f = F; R = a.map((v, k) => v * cs + f[k] * sn); F = f.map((v, k) => v * cs - a[k] * sn); }
      if (face === 2) { const g = -grade(d) * (yaw > 1.6 ? -1 : 1), l = Math.hypot(1, g); F = [F[0] / l, g / l, F[2] / l]; U = [(-F[0] * g), 1 / l, (-F[2] * g)]; }
      b.at(rel(d, s, h), R, U, F); return b;
    };
    this.groundMesh(b, d0, z, rel, cross);
    const strip = (a, e, f, s0, s1, col, m, n = 6, sides = true) => { for (let k = 0; k < n; k++) { const x = mix(a, e, k / n), y = mix(a, e, (k + 1) / n), hx = f(x + 1e-4), hy = f(y - 1e-4); b.raw(); b.quad(rel(x, s0, hx), rel(x, s1, hx), rel(y, s1, hy), rel(y, s0, hy), col, m); if (sides) for (const s of [s0, s1]) b.quad(rel(x, s, -0.1), rel(y, s, -0.1), rel(y, s, hy), rel(x, s, hx), col.map((v) => v * 0.8), m); } };
    const solid = (d, s, hl, hw, h, type, roof = false) => { const q = { d, s, hl, hw, h, type, roof }; c.solids.push(q); return q; };
    const tubeAlong = (a, e, s, h0, h1, rad, col, m, n = 5) => { b.raw(); for (let k = 0; k < n; k++) b.limb(rel(mix(a, e, k / n), s, mix(h0, h1, k / n)), rel(mix(a, e, (k + 1) / n), s, mix(h0, h1, (k + 1) / n)), rad, rad, col, m, 8, k === 0 || k === n - 1); };
    const CON = [0.46, 0.45, 0.43], STEEL = [0.62, 0.63, 0.66, 0.85];
    const kicker = (d, s, h = 0.95, up = 3.2, hw = 1.15, kind = 'kicker') => { const q = { d0: d, up, flat: 0, down: 0, s, hw, h, kind }; c.ramps.push(q); const wood = kind === 'kicker'; strip(d, d + up, (x) => rampH(q, x) + 0.01, s - hw, s + hw, wood ? [0.42, 0.27, 0.14] : CON, wood ? 16 : 14, 8); b.raw(); const e = d + up; b.quad(rel(e, s - hw), rel(e, s + hw), rel(e, s + hw, h), rel(e, s - hw, h), [0.2, 0.13, 0.08], 16); tubeAlong(e - 0.03, e, s, h, h, 0.01, STEEL, 13, 1); for (const k of [-1, 1]) strip(d, e, (x) => rampH(q, x) + 0.016, s + k * (hw - 0.1) - 0.05, s + k * (hw - 0.1) + 0.05, [0.95, 0.65, 0.05], 0, 8, false); return e; };
    const rail = (d, l, s, h0 = 0.5, h1 = h0, kind = 'rail') => { c.rails.push({ d0: d, d1: d + l, s, h0, h1, kind }); tubeAlong(d, d + l, s, h0 - 0.045, h1 - 0.045, 0.045, kind === 'rail' ? [0.85, 0.3, 0.08, 0.8] : STEEL, 13); for (const t of [0.04, 0.35, 0.65, 0.96]) { const e = d + l * t; b.raw(); b.limb(rel(e, s, -0.05), rel(e, s, mix(h0, h1, t) - 0.05), 0.035, 0.035, STEEL, 13, 6, false); if (h0 === h1) { put(e, s, 0, 0); b.box(0, 0, 0, 0.45, 0.025, 0.16, STEEL, 13); } } };
    const ledge = (d, l, s, h = 0.5, w = 0.8, col = CON) => { const q = { d0: d, up: 0, flat: l, down: 0, s, hw: w / 2, h, kind: 'ledge' }; c.ramps.push(q); strip(d, d + l, () => h, s - w / 2, s + w / 2, col, 14, 5); b.raw(); for (const e of [d, d + l]) b.quad(rel(e, s - w / 2, -0.1), rel(e, s + w / 2, -0.1), rel(e, s + w / 2, h), rel(e, s - w / 2, h), col, 14); for (const k of [-1, 1]) tubeAlong(d, d + l, s + (k * w) / 2, h - 0.02, h - 0.02, 0.03, STEEL, 13, 5); c.rails.push({ d0: d, d1: d + l, s: s - Math.sign(s) * (w / 2), h0: h + 0.02, h1: h + 0.02, kind: 'ledge' }); solid(d + l / 2, s, l / 2, w / 2, h, 'ledge'); };
    const stairs = (d, s, h = 1.15) => { const q = { d0: d, up: 5, flat: 5, down: 3.6, s, hw: 1.55, h, kind: 'stairs' }; c.ramps.push(q); strip(d, d + 5, (x) => rampH(q, x), s - 1.55, s + 1.55, CON, 14, 4); strip(d + 5, d + 10, () => h, s - 1.55, s + 1.55, CON, 14, 3); const n = 7; for (let k = 0; k < n; k++) { const a = d + 10 + (k * 3.6) / n, y = h * (1 - (k + 0.5) / n); strip(a, a + 3.6 / n, () => y, s - 1.55, s + 1.55, CON.map((v) => v * 1.12), 14, 1); b.raw(); b.quad(rel(a, s - 1.55, y), rel(a, s + 1.55, y), rel(a, s + 1.55, y + h / n), rel(a, s - 1.55, y + h / n), CON.map((v) => v * 0.6), 14); } rail(d + 9.2, 5.2, s, h + 0.62, 0.62, 'handrail'); };
    const funbox = (d, s) => { const q = { d0: d, up: 4, flat: 6, down: 4, s, hw: 1.6, h: 0.8, kind: 'bank' }; c.ramps.push(q); strip(d, d + 4, (x) => rampH(q, x), s - 1.6, s + 1.6, CON, 14, 3); strip(d + 4, d + 10, () => 0.8, s - 1.6, s + 1.6, CON.map((v) => v * 1.1), 14, 3); strip(d + 10, d + 14, (x) => rampH(q, x), s - 1.6, s + 1.6, CON, 14, 3); rail(d + 4.6, 5, s, 1.22, 1.22); };
    const pipe = (d, l, side, h = 1.9) => { const q = { pipe: true, d0: d, d1: d + l, side, s0: 7.4, s1: 10.9, h, kind: 'pipe' }; c.ramps.push(q); b.raw(); const n = 8, m = 8, H = (x, t) => h * t * t * clamp(Math.min(x - d, d + l - x) / 2) + CURB * 0; for (let a = 0; a < n; a++) for (let e = 0; e < m; e++) { const x0 = d + (l * a) / n, x1 = d + (l * (a + 1)) / n, t0 = e / m, t1 = (e + 1) / m, S = (t) => side * mix(7.4, 10.9, t), y = (x, t) => Math.max(H(x, t), CURB) + 0.02; b.quad(rel(x0, S(t0), y(x0, t0)), rel(x1, S(t0), y(x1, t0)), rel(x1, S(t1), y(x1, t1)), rel(x0, S(t1), y(x0, t1)), CON.map((v) => v * 1.1), 14); } tubeAlong(d + 2, d + l - 2, side * 10.9, h + 0.03, h + 0.03, 0.045, STEEL, 13, 5); strip(d + 1.8, d + l - 1.8, () => h, side * 10.9, side * 12.3, CON, 14, 3); };
    const park = (d, s, type = null) => { const t = type || (r() < 0.3 ? 'suv' : r() < 0.12 ? 'van' : 'sedan'), [L, W, H] = P.DIM[t]; put(d, s, 0, 2, s < 0 ? Math.PI : 0); P.vehicle(b, t, t === 'cab' ? [0.95, 0.52, 0.02] : t === 'bus' ? [0.08, 0.32, 0.5] : P.PAINT[(r() * P.PAINT.length) | 0]); solid(d, s, L, W, H, 'car', true); };
    const cones = (d, s, n = 3, ds = 1.3, dd = 2.6) => { for (let k = 0; k < n; k++) c.cones.push({ d: d + k * dd, s: s + k * ds, y: 0, v: [0, 0, 0], a: 0, hit: false }); };
    const hydrant = (d, s, open) => { put(d, s, CURB, 1); P.hydrant(b); const q = solid(d, s, 0.25, 0.25, 0.7, 'hydrant'); q.open = open; c.emit.push(q); };
    const lamps = () => { for (let e = Math.ceil((d0 - 15) / 30) * 30 + 15; e < d0 + CH; e += 30) for (const k of [-1, 1]) { if (Math.abs(crossDist(e)) < 9) continue; const { N } = frame(e); put(e, k * 7.9, CURB, 0); if (k > 0) { b.R = N.map((v) => -v); } P.lamp(b, z === 2 ? 1 + ((r() * 5) | 0) : 0); solid(e, k * 7.9, 0.12, 0.12, 6.5, 'pole'); (c.lamps ||= []).push([e, k * 6.0]); } };
    lamps();
    if (cross) {
      // Cross street: traffic lights and cars waiting on the side roads.
      for (const k of [-1, 1]) { put(d0 + 20 + k * 9.4, k * 8.3, CURB, 0); if (k > 0) b.R = b.R.map((v) => -v); b.tube([0, 0, 0], [0, 5.6, 0], 0.09, 0.07, [0.05, 0.05, 0.055, 0.4], 13, 8); b.tube([0, 5.5, 0], [4.6, 5.7, 0], 0.06, 0.045, [0.05, 0.05, 0.055, 0.4], 13, 6); for (const x of [2.6, 4.5]) { b.box(x, 4.85, 0, 0.34, 0.98, 0.26, [0.03, 0.03, 0.03]); for (const f of [-1, 1]) { b.ball(x, 5.6, f * 0.14, 0.1, 0.1, 0.04, [0.12, 0.01, 0.01], 0, 8); b.ball(x, 5.33, f * 0.14, 0.1, 0.1, 0.04, [0.1, 0.07, 0.01], 0, 8); b.ball(x, 5.05, f * 0.14, 0.1, 0.1, 0.05, [0.1, 1, 0.45, 5], 11, 8); } } solid(d0 + 20 + k * 9.4, k * 8.3, 0.15, 0.15, 5, 'pole');
        if (z < 3 || k < 0) { put(d0 + 20 - k * 2.3, k * 16.5, 0.05, 1, Math.PI); P.vehicle(b, r() < 0.4 && z ? 'cab' : 'sedan', z && r() < 0.4 ? [0.95, 0.52, 0.02] : P.PAINT[(r() * 9) | 0]); } }
      if (r() < 0.6) cones(d0 + 30, 4.5, 3, 0.8);
    } else for (const k of [1, -1]) {
      // One feature group per curb lane: s is the lane centre.
      const s = k * 5.3, a = d0 + 3 + r() * 4, x = r(), wild = d0 < 60 && d0 >= 0 ? 0 : 1;
      if (!wild) { if (k > 0) ledge(d0 + 30, 7, 5.2, 0.42); else park(a + 20, s - 0.3); }
      else if (z === 0) {
        if (x < 0.3) { park(a + 1, s - k * -0.4); park(a + 9, s + k * 0.4); if (r() < 0.6) park(a + 24, s + k * 0.4); }
        else if (x < 0.55) { const e = kicker(a, s - k * 0.3, 1.0); park(e + 5.6, s); if (r() < 0.5) park(e + 11.5, s); }
        else if (x < 0.75) { rail(a + 6, 13, s, 0.42); if (r() < 0.6) park(a + 27, s + k * 0.4); }
        else if (x < 0.9) { ledge(a + 5, 13, s + k * 0.6, 0.42); park(a + 28, s + k * 0.4); } else { cones(a, s - 1, 4, 0.7); park(a + 18, s + k * 0.4); }
      } else if (z === 1) {
        if (x < 0.25) { const e = kicker(a, s, 1.15, 3.8, 1.4, 'dock'); put(e + 5, s, 0); P.dumpster(b); solid(e + 5, s, 1.35, 0.9, 1.45, 'dumpster', true); }
        else if (x < 0.45) { ledge(a + 3, 14, s + k * 0.5, 0.5); put(a + 24, s, 0, 0, r() * 6); P.cart(b); solid(a + 24, s, 0.45, 0.4, 1, 'cart'); }
        else if (x < 0.62) { rail(a + 5, 13, s, 0.55); park(a + 26, s, 'van'); }
        else if (x < 0.8) { const e = kicker(a, s, 1.1); park(e + 6.5, s, 'van'); }
        else { park(a, s); put(a + 12, s, 0, 0, 0.5); P.cart(b); solid(a + 12, s, 0.45, 0.4, 1, 'cart'); cones(a + 20, s, 3, 0); }
      } else if (z === 2) {
        if (x < 0.32) { stairs(a + 3, s + k * 0.1); if (r() < 0.6) cones(a + 27, s, 2, 0.8); }
        else if (x < 0.52) { const e = kicker(a, s, 1.25, 4, 1.3); park(e + 8.5, s, r() < 0.45 ? 'bus' : 'cab'); }
        else if (x < 0.7) { cones(a, s - k * 1.2, 3, k * 0.9); put(a + 9, s, 0); P.barrier(b, 2.4); solid(a + 9, s, 0.25, 1.2, 1.1, 'barrier'); rail(a + 17, 13, s, 0.5); }
        else if (x < 0.85) { ledge(a + 4, 15, s + k * 0.4, 0.52, 1, [0.4, 0.38, 0.37]); park(a + 28, s + k * 0.3, 'cab'); } else { park(a, s + k * 0.3, 'cab'); park(a + 7, s + k * 0.3); park(a + 20, s + k * 0.3, 'van'); }
      } else {
        if (x < 0.36) { pipe(a, 24, k); ledge(a + 4, 8, s - k * 0.4, 0.45); } else if (x < 0.62) funbox(a + 6, s); else if (x < 0.8) { ledge(a + 2, 14, s, 0.5, 1); rail(a + 21, 11, s, 0.5); } else { const e = kicker(a, s, 1.2, 3.6, 1.5, 'bank'); ledge(e + 7, 13, s, 0.55, 1); }
      }
      // Sidewalk life. Small furniture sits back from the kerb, clear of the riding line.
      if (z === 1 || z === 2) { for (let e = d0 + 4; e < d0 + 38; e += 6.5) { put(e, k * 7.6, CURB, 1); P.meter(b); } put(d0 + 17.5, k * 10.2, CURB, 1); P.bin(b); if (r() < 0.6) for (let e = 0; e < 3; e++) { put(d0 + 33 + e * 0.55, k * 10.25, CURB, 1); P.newsbox(b, [[0.6, 0.05, 0.04, 0.7], [0.05, 0.2, 0.5, 0.7], [0.8, 0.5, 0.04, 0.7]][e]); } }
      let q = d0 + 8 + r() * 24; if (Math.abs(mod(q, 30) - 15) < 2.5) q += 5; if (r() < 0.42 && !c.ramps.some((p) => p.pipe && p.side === k)) hydrant(q, k * 7.75, r() < 0.45);
      if (z === 1 && r() < 0.4) { put(d0 + 24, k * 9.7, CURB); if (k < 0) b.R = b.R.map((v) => -v); P.busStop(b); put(d0 + 24, k * 9.7, CURB); P.sign(b, 'BUS', 0, 2.95, -1.9, 0.11, [0.3, 0.7, 1], 2, 0); solid(d0 + 24, k * 9.8, 1.9, 0.75, 2.5, 'stop'); }
      if (z > 1 && r() < 0.5) { const e = d0 + 13; if (!c.ramps.some((p) => p.pipe && p.side === k)) { put(e, k * 9.9, CURB); P.bench(b); solid(e, k * 9.9, 1, 0.28, 0.5, 'bench', true); } }
    }
    if (z === 0 && !cross && i % 3 === 0) { c.ramps.push({ d0: d0 + 1, up: 0.7, flat: 0.5, down: 0.7, s: 0, hw: 6.6, h: 0.11, kind: 'bump' }); const q = c.ramps[c.ramps.length - 1]; strip(d0 + 1, d0 + 2.9, (x) => rampH(q, x) + 0.012, -6.6, 6.6, [0.09, 0.09, 0.095], 0, 6); for (let e = -5; e < 6; e += 2) strip(d0 + 1.1, d0 + 1.7, (x) => rampH(q, x) + 0.02, e - 0.4, e + 0.4, [0.75, 0.6, 0.1], 0, 3, false); }
    this.sides(b, c, r, { d0, z, local, cross, put, rel, k: 0 });
    c.mesh = mesh(this.gl, b.attrs(), b.index()); c.tris = b.k / 3;
    return c;
  }
  side(d, s, z) { const a = Math.abs(s); if (z === 0) return CURB + 1.1 * ss(10.6, 17, a) + ss(48, 150, a) * (15 + 22 * (noise2(d * 0.011, s * 0.011) + 0.4)) - (s > 0 ? ss(48, 90, a) * 9 : 0); if (z === 3 && s > 0) return a > 12.6 ? -7 : CURB; return CURB; }
  groundMesh(b, d0, z, rel, cross) {
    b.raw(); const rows = 10, du = mod(d0, 2880), W = [0.44, 0.43, 0.41], G = [0.1, 0.2, 0.045], RD = [0.08, 0.08, 0.085];
    const bands = [[-7, 7, 1, RD, 0]]; for (const k of [-1, 1]) {
      bands.push([k * 7, k * 7.18, 2, [0.5, 0.49, 0.47], CURB], [k * 7.18, k * 10.6, 2, W, CURB]);
      if (z === 0) for (const [a, e] of [[10.6, 13.5], [13.5, 17], [17, 30], [30, 48], [48, 70], [70, 100], [100, 150]]) bands.push([k * a, k * e, 3, G, null]);
      else if (z === 1) bands.push([k * 10.6, k * 24, 19, RD, CURB], [k * 24, k * 90, 14, [0.3, 0.29, 0.28], CURB]);
      else if (z === 2) bands.push([k * 10.6, k * 90, 14, [0.36, 0.35, 0.34], CURB]);
      else if (k < 0) bands.push([k * 10.6, k * 34, 14, [0.5, 0.47, 0.43], CURB], [k * 34, k * 120, 3, G, CURB]);
      else bands.push([10.6, 12.4, 14, [0.5, 0.47, 0.43], CURB], [12.4, 380, 7, G, -6.5]);
    }
    for (let q = 0; q < rows; q++) { const a = q * 4, e = a + 4, d = d0 + a;
      for (const [s0, s1, m, col, h] of bands) {
        if (cross && Math.abs(s0) >= 7 && a >= 12 && a < 28 && !(z === 3 && s0 > 0)) continue;
        const H = (x, s) => (h === null ? this.side(d0 + x, s, z) : h), w = (x) => (m === 1 ? crossDist(d0 + x + (x === 40 ? -1e-6 : 0)) : m === 19 ? 1 : 0), P4 = [rel(d, s0, H(a, s0)), rel(d, s1, H(a, s1)), rel(d + 4, s1, H(e, s1)), rel(d + 4, s0, H(e, s0))];
        const n = h === null ? (() => { const u = P4[1].map((v, k) => v - P4[0][k]), v = P4[3].map((x, k) => x - P4[0][k]); const c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...c) * Math.sign(c[1] || 1); return c.map((x) => x / l); })() : [0, 1, 0];
        b.q(P4, n, col, [[s0, du + a], [s1, du + a], [s1, du + e], [s0, du + e]], m, [w(a), w(a), w(e), w(e)]);
      }
      if (cross && a >= 12 && a < 28) for (const k of [-1, 1]) { if (z === 3 && k > 0) continue; b.quad(rel(d, k * 7, 0.0), rel(d, k * 90, 0.0), rel(d + 4, k * 90, 0.0), rel(d + 4, k * 7, 0.0), RD, 19); b.quad(rel(d, k * 11, 0.02), rel(d, k * 90, 0.02), rel(d + 0.14, k * 90, 0.02), rel(d + 0.14, k * 11, 0.02), a === 20 ? [0.6, 0.4, 0.05] : RD, 0); }
      for (const k of [-1, 1]) { if (cross && a >= 12 && a < 28) continue; b.quad(rel(d, k * 7), rel(d + 4, k * 7), rel(d + 4, k * 7, CURB), rel(d, k * 7, CURB), [0.42, 0.41, 0.39], 2); }
      if (z === 3) { b.quad(rel(d, 12.4, -7), rel(d + 4, 12.4, -7), rel(d + 4, 12.4, CURB), rel(d, 12.4, CURB), [0.3, 0.28, 0.26], 14); b.limb(rel(d, 12.1, 1.15), rel(d + 4, 12.1, 1.15), 0.045, 0.045, [0.5, 0.52, 0.55, 0.8], 13, 6, false); b.limb(rel(d, 12.1, 0.65), rel(d + 4, 12.1, 0.65), 0.025, 0.025, [0.5, 0.52, 0.55, 0.8], 13, 5, false); b.limb(rel(d, 12.1, 0), rel(d, 12.1, 1.2), 0.05, 0.05, [0.2, 0.21, 0.23, 0.6], 13, 6, false); }
    }
  }
  sides(b, c, r, { d0, z, local, cross, put, rel }) {
    const X = (d) => Math.abs(crossDist(d)) < 14;
    for (const k of [-1, 1]) {
      if (z === 0) {
        if (!cross) for (const e of [10, 30]) {
          const d = d0 + e, h = this.side(d, 24, 0); put(d, k * 25.5, h, 1); P.house(b, r);
          // Driveway, path, fence, mailbox, sprinkler.
          const g = d + (k > 0 ? 7.6 : -7.6) , dr = (a, w, s1, col) => { b.raw(); for (const [p, q] of [[10.6, 13.5], [13.5, 17], [17, s1]]) b.quad(rel(a - w, k * p, this.side(a, p, 0) + 0.03), rel(a + w, k * p, this.side(a, p, 0) + 0.03), rel(a + w, k * q, this.side(a, q, 0) + 0.03), rel(a - w, k * q, this.side(a, q, 0) + 0.03), col, 2); };
          dr(g, 1.7, 22, [0.42, 0.41, 0.4]); dr(d, 0.6, 19, [0.45, 0.42, 0.38]);
          if (r() < 0.55) { put(g, k * 18.5, this.side(g, 18, 0) + 0.02, 1); P.vehicle(b, r() < 0.5 ? 'suv' : 'sedan', P.PAINT[(r() * 9) | 0]); }
          put(d + 1.6, k * 10.9, CURB, 1); P.mailbox(b);
          if (r() < 0.7) for (let f = -9.5; f < 9.6; f += 0.36) { const a = d + f; if (Math.abs(a - g) < 2.1 || Math.abs(f) < 0.9) continue; put(a, k * 11.6, CURB + 0.05, 1); b.box(0, 0, 0, 0.11, 0.85, 0.03, [0.8, 0.8, 0.77]); if (f < 9.2) { b.box(0.18, 0.25, 0.03, 0.36, 0.07, 0.03, [0.78, 0.78, 0.75]); b.box(0.18, 0.62, 0.03, 0.36, 0.07, 0.03, [0.78, 0.78, 0.75]); } }
          if (r() < 0.5) c.emit.push({ type: 'sprinkler', d: d - 4 * k, s: k * 15, h: this.side(d, 15, 0) });
          put(d + 5 * -k, k * 14.5, this.side(d, 14.5, 0)); P.tree(b, r, 6 + r() * 2.5, r() < 0.14);
          put(d + 9, k * 38, this.side(d, 38, 0)); P.tree(b, r, 8 + r() * 4);
        } else { put(d0 + 2, k * 14, 1); P.tree(b, r, 7); put(d0 + 37, k * 14, 1); P.tree(b, r, 7); }
        for (let e = 0; e < 3; e++) { const s = 60 + r() * 60, d = d0 + r() * 40; put(d, k * s, this.side(d, k * s, 0) - 0.5); P.tree(b, r, 9 + r() * 4); }
      } else if (z === 1) {
        if (!cross) { const lot = r() < 0.55, s = lot ? 31 : 18.4; for (const e of [6.6, 20, 33.4]) { put(d0 + e, k * s, CURB, 1); P.shop(b, r, 13); } if (lot) for (let e = 2; e < 38; e += 2.9) if (r() < 0.42) { put(d0 + e + 1.4, k * 19.5, CURB, 1, r() < 0.5 ? 0 : Math.PI); P.vehicle(b, r() < 0.2 ? 'van' : r() < 0.5 ? 'suv' : 'sedan', P.PAINT[(r() * 9) | 0]); }
          for (const e of [4, 20, 36]) { put(d0 + e, k * 11.4, CURB); b.box(0, 0, 0, 1.2, 0.35, 1.6, [0.45, 0.43, 0.4], 14); P.tree(b, r, 4.8 + r()); }
          if (r() < 0.5) { put(d0 + 12, k * 12.8, CURB); b.tube([0, 0, 0], [0, 7.5, 0], 0.16, 0.16, [0.3, 0.3, 0.32, 0.6], 13, 8); b.box(0, 6.4, 0, 4.2, 2.2, 0.4, [0.7, 0.16, 0.08, 0.5]); P.sign(b, r() < 0.5 ? 'MOTEL' : 'DINER', 0, 7.9, -0.3, 0.19, [1, 0.85, 0.5], 2.2, 0); } }
        put(d0 + r() * 40, k * (56 + r() * 20), 0); P.tree(b, r, 11);
      } else if (z === 2) {
        if (!cross) for (const e of [10, 30]) { const l = 16 + r() * 6; put(d0 + e, k * (11.4 + l / 2), CURB, 1); P.tower(b, r, 19, l); if (r() < 0.8) { put(d0 + e + 4, k * 8.9, CURB); b.box(0, 0.01, 0, 1.5, 0.03, 1.5, [0.05, 0.05, 0.055], 13); P.tree(b, r, 5.4); } }
        else for (const e of [2.5, 37.5]) { put(d0 + e, k * 19, CURB, 1); P.tower(b, r, 7, 15); }
        if (r() < 0.6 && !cross) c.emit.push({ type: 'steam', d: d0 + 10 + r() * 20, s: k * 5, h: 0.05 });
      } else if (k < 0) {
        if (!cross) { for (const e of [9, 29]) { put(d0 + e, -12.8, CURB); P.palm(b, r); }
          // Skate plaza: banks, blocks and a pavilion set back from the road.
          for (let e = 0; e < 2; e++) { const d = d0 + 8 + e * 18, s = -19 - r() * 5; b.raw(); const q = [[d, s - 3], [d, s + 3], [d + 7, s + 3], [d + 7, s - 3]], t = [[d + 2, s - 1.6], [d + 2, s + 1.6], [d + 5, s + 1.6], [d + 5, s - 1.6]], C = [0.55, 0.52, 0.48]; for (let j = 0; j < 4; j++) { const n = (j + 1) % 4; b.quad(rel(...q[j], CURB), rel(...q[n], CURB), rel(...t[n], 1.3), rel(...t[j], 1.3), C.map((v) => v * (0.85 + 0.1 * j)), 14); } b.quad(...t.map((p) => rel(...p, 1.3)), C, 14); }
          put(d0 + 20, -46, 0, 1); P.tower(b, r, 26, 18); } else { put(d0 + 4, -14, CURB); P.palm(b, r); }
        put(d0 + 20, -80, 0, 1); if (r() < 0.6) P.tower(b, r, 24, 20);
      } else { if (!cross && r() < 0.7) { put(d0 + 20, 11.6, CURB); P.palm(b, r); } if (r() < 0.5) this.boat(b, put, d0 + 20, 60 + r() * 90, r); }
    }
    if (z === 3) { if (local === 40 || local === 560) this.overpass(b, d0 + 8, rel, put); if (local === 360) this.bridge(b, put, d0 + 20); }
  }
  boat(b, put, d, s, r) { put(d, s, -6.4, 0, r() * 6); b.loft([[-3.5, 0, 1, 1], [-2, -0.3, 1, 1.4], [1, -0.3, 1.1, 1.3], [4, 0.4, 1.4, 0.1]], [0.85, 0.84, 0.8, 0.5], 10, 12, 0.6, 1); b.tube([0, 1, 0], [0, 11, 0], 0.09, 0.05, [0.7, 0.7, 0.7, 0.6], 13, 6); b.quad([0, 1.8, -0.2], [0, 1.8, -3.6], [0, 1.9, -3.5], [0, 10.6, -0.2], [0.9, 0.88, 0.82], 18); b.quad([0, 1.8, 0.2], [0, 1.7, 3.8], [0, 1.8, 3.8], [0, 9.4, 0.2], [0.85, 0.3, 0.15], 18); }
  overpass(b, d, rel, put) {
    const C = [0.42, 0.4, 0.38]; put(d + 7, 0, 0); b.box(-20, 6.6, 0, 130, 1.3, 13, C, 14); for (const e of [-6.4, 6.4]) { b.box(-20, 7.9, e, 130, 0.9, 0.3, C, 14); b.box(-20, 6.9, e * 1.02, 130, 0.35, 0.1, [0.07, 0.22, 0.2], 0); }
    for (const x of [-12.2, 12.9]) for (const e of [-4, 4]) { b.box(x, -7, e, 1.3, 13.7, 1.3, C, 14); b.box(x, 5.7, e, 2.4, 0.9, 1.9, C, 14); } b.box(0, 5.55, -6.62, 7.2, 1.25, 0.14, [0.02, 0.2, 0.09]); P.sign(b, 'WATERFRONT', 0, 6.55, -6.74, 0.15, [1, 1, 0.95], 1.1, 0);
    for (let e = -5; e < 6; e += 5) b.box(e, 6.5, 0, 0.3, 0.1, 5, [1, 0.8, 0.5, 5], 11, 1);
  }
  bridge(b, put, d) {
    const c = [0.55, 0.09, 0.04, 0.4]; put(d, 40, 0, 1); b.box(0, 9, 170, 9, 1.4, 420, c.map((v) => v * 0.8)); for (const z of [90, 290]) { for (const s of [-5, 5]) b.box(s, -9, z, 2, 70, 3, c); for (const y of [24, 40, 56]) b.box(0, y, z, 10, 2.4, 2, c); }
    const cab = (z) => { const m = z < 90 ? (90 - z) / 130 : z > 290 ? (z - 290) / 130 : 0; return m ? 60 - 48 * Math.min(1, m) ** 0.8 : 14 + 46 * ((z - 190) / 100) ** 2; };
    for (const s of [-5, 5]) for (let z = -30; z < 380; z += 10) { b.tube([s, cab(z), z], [s, cab(z + 10), z + 10], 0.38, 0.38, c, 0, 5, false); b.tube([s, 10, z], [s, cab(z), z], 0.1, 0.1, c, 0, 3, false); }
  }
}
