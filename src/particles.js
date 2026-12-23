// CPU particles and light glows, drawn as sorted-enough billboards.
import { rand, dot } from './math.js';
export class Fx {
  constructor() { this.p = []; this.glows = []; }
  /** kind 0 soft smoke/water, 1 additive glow. */
  add(pos, vel, size, col, life, o = {}) { if (this.p.length > 2200) this.p.shift(); this.p.push({ x: pos[0], y: pos[1], z: pos[2], u: vel[0], v: vel[1], w: vel[2], s: size, c: col, l: life, L: life, g: o.g ?? 0, grow: o.grow ?? 0, drag: o.drag ?? 0, kind: o.kind ?? 0, str: o.str ?? 0, floor: o.floor ?? -1e9 }); }
  sparks(pos, dir, n = 6) { for (let i = 0; i < n; i++) this.add(pos, [dir[0] * rand(0.3, 0.9) + rand(-2, 2), rand(0.5, 3.8), dir[2] * rand(0.3, 0.9) + rand(-2, 2)], rand(0.011, 0.022), [8, 3.4 + rand(0, 1.8), 0.7], rand(0.25, 0.7), { g: 11, kind: 1, str: 0.035, floor: pos[1] - 0.6 }); }
  smoke(pos, vel, n = 1, k = 0.35) { for (let i = 0; i < n; i++) this.add([pos[0] + rand(-0.12, 0.12), pos[1] + 0.05, pos[2] + rand(-0.12, 0.12)], [vel[0] * 0.35 + rand(-0.4, 0.4), rand(0.2, 0.9), vel[2] * 0.35 + rand(-0.4, 0.4)], rand(0.1, 0.18), [0.72, 0.7, 0.68, k], rand(0.5, 1.1), { grow: 0.8, drag: 1.4 }); }
  water(pos, vel, n = 3, spread = 0.5, size = 0.05) { for (let i = 0; i < n; i++) this.add(pos, [vel[0] + rand(-spread, spread), vel[1] + rand(-spread, spread), vel[2] + rand(-spread, spread)], size * rand(0.6, 1.4), [0.8, 0.9, 1, 0.42], rand(0.7, 1.3), { g: 9.8, grow: size * 1.8, str: 0.05, floor: pos[1] - 0.9 }); }
  update(dt) { const a = this.p; let n = 0; for (const p of a) { p.l -= dt; if (p.l <= 0) continue; const k = Math.exp(-p.drag * dt); p.u *= k; p.w *= k; p.v = p.v * k - p.g * dt; p.x += p.u * dt; p.y += p.v * dt; p.z += p.w * dt; if (p.y < p.floor) { p.y = p.floor; p.v *= -0.35; } p.s += p.grow * dt; a[n++] = p; } a.length = n; }
  fill(eye, fwd, [A, B, S], max) {
    let n = 0; const put = (x, y, z, s, r, g, b, a, u, v, w, k) => { if (n >= max) return; const i = n++ * 4; A[i] = x; A[i + 1] = y; A[i + 2] = z; A[i + 3] = s; B[i] = r; B[i + 1] = g; B[i + 2] = b; B[i + 3] = a; S[i] = u; S[i + 1] = v; S[i + 2] = w; S[i + 3] = k; };
    for (const g of this.glows) { const x = g[0][0] - eye[0], y = g[0][1] - eye[1], z = g[0][2] - eye[2], q = dot([x, y, z], fwd); if (q > 0.5 && q < 330) { const f = Math.exp(-q / 170); put(x, y, z, g[1], g[2][0] * f, g[2][1] * f, g[2][2] * f, 0, 0, 0, 0, 1); } } this.glows.length = 0;
    for (const p of this.p) { const x = p.x - eye[0], y = p.y - eye[1], z = p.z - eye[2]; const q = x * fwd[0] + y * fwd[1] + z * fwd[2]; if (q < 0.3) continue; const near = p.kind ? 1 : Math.min(1, Math.max(0, (q - 1.2) / 2.6)); const f = p.l / p.L, e = Math.min(1, (p.L - p.l) * 14), k = p.kind ? f : 1; put(x, y, z, p.s, p.c[0] * k, p.c[1] * k, p.c[2] * k, (p.c[3] ?? 1) * f * e * near, p.u * p.str, p.v * p.str, p.w * p.str, p.kind); } return n;
  }
}
