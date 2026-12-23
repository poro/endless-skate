import { mix, ease, clamp, norm, cross, sub, add, mul, mad, lerp3, ss } from './math.js';
import { frame, height, world } from './road.js';
export class Camera {
  constructor() { this.eye = [0, 0, 0]; this.fov = 1; this.reset(); }
  reset() { this.h = null; this.rel = undefined; this.shake = 0; this.k = document.body.dataset.state === 'title' ? 1 : 0; }
  update(dt, r, t, title) {
    if (dt > 0.02) { const n = Math.ceil(dt / 0.016); for (let i = 1; i < n; i++) this.update(dt / n, r, t, title); dt /= n; }
    const v = clamp(r.v / 21), pos = world(r.d, r.s); pos[1] = r.y; if (this.h === null) { this.h = r.y; this.s = r.s; this.roll = 0; this.fov = 1.05; }
    const want = r.y - height(r.d); this.rel = (this.rel ?? want) + (want - (this.rel ?? want)) * ease(want > (this.rel ?? 0) ? 5 : 8, dt); this.s += (r.s - this.s) * ease(8, dt); this.s = clamp(this.s, r.s - 0.75, r.s + 0.75); this.k += ((title ? 1 : 0) - this.k) * ease(2.2, dt); this.shake *= Math.exp(-5 * dt);
    const back = 3.35 + v * 0.75 + this.rel * 0.35, cd = r.d - back, a = world(cd, this.s * 0.95 - 0.62 + Math.sin(r.a) * -0.5); a[1] = Math.max(height(cd) + 1.3 + this.rel * 0.75, height(r.d) + 1.62 + this.rel * 0.72);
    const f = world(r.d + 9, this.s * 0.8 + r.a * 3 + 0.1); f[1] = mix(height(r.d + 9), height(r.d), 0.35) + 0.75 + this.rel * 0.62;
    // Title: a slow three-quarter view from ahead of the skater.
    const q = 0.55 + Math.sin(t * 0.13) * 0.3, T = frame(r.d), e2 = add(add(pos, mul(T.T, Math.cos(q) * 3.4)), mul(T.N, -Math.sin(q) * 3.4 - 0.4)); e2[1] = Math.max(pos[1] + 0.95, world(r.d + 3, 0)[1] + 0.75); const f2 = add(pos, add(mul(T.N, 1.05 * (innerWidth > 800 ? 1 : 0)), [0, 0.98, 0]));
    const k = ss(0, 1, this.k), e = lerp3(a, e2, k), look = lerp3(f, f2, k), j = this.shake * 0.08; if (k > 0.02 && k < 0.98) e[1] += Math.sin(k * Math.PI) * 1.2; this.eye = [e[0] + Math.sin(t * 71) * j, e[1] + Math.sin(t * 83) * j + Math.sin(t * 37) * 0.004 * v, e[2]];
    this.fwd = norm(sub(look, this.eye)); this.roll += (r.lean * 0.13 - this.roll) * ease(5, dt); const R = norm(cross(this.fwd, [0, 1, 0])), U = cross(R, this.fwd), c = Math.cos(this.roll * (1 - k)), s = Math.sin(this.roll * (1 - k)); this.right = mad(mul(R, c), U, -s); this.up = mad(mul(U, c), R, s); this.fov += (mix(mix(0.94, 1.32, v ** 1.5), 0.72, k) - this.fov) * ease(4, dt);
  }
}
