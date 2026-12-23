// Demo skater: scores lateral lines against everything ahead, then hunts rails, ramps and clear road.
import { clamp } from './math.js';
import { height, grade } from './road.js';
export class Autopilot {
  constructor() { this.reset(); }
  reset() { this.target = 2.2; this.think = 0; this.hold = 0; this.idle = 1.5; this.man = 0; this.goal = null; this.slide = 0; this.spin = 0; this.used = new Set(); }
  hazards(r, w, tr) {
    const L = []; for (const c of w.near(r.d, 0, 2)) { for (const o of c.solids) if (o.d + o.hl > r.d - 0.5) L.push({ d: o.d, s: o.s, hl: o.hl, hw: o.hw, v: 0, h: o.h, o }); for (const o of c.cones) if (!o.hit) L.push({ d: o.d, s: o.s, hl: 0.2, hw: 0.2, v: 0, h: 0.7, soft: 1 }); }
    for (const c of tr.cars) if (c.d + c.L > r.d - 2 && c.d < r.d + 95) L.push({ d: c.d, s: c.s, hl: c.L + 0.4, hw: c.W + 0.1, v: c.v * c.dir, h: c.H }); for (const p of tr.peds) if (p.d > r.d - 1 && p.d < r.d + 60) L.push({ d: p.d, s: p.s, hl: 0.7, hw: 0.55, v: p.cross ? 0 : p.speed * p.dir, vs: p.cross ? p.cross * p.speed : 0, h: 1.8 }); return L;
  }
  cost(r, s, H, until = 3.1, skip = null) {
    let c = 0, first = 9; const v = Math.max(r.v, 5) * 0.95, lb = r.board === 'longboard', rate = (lb ? 0.33 : 0.36) * v, lag = lb ? 0.34 : 0.18;
    for (const o of H) { if (skip && skip(o)) continue; const rel = v - o.v; if (rel < 0.5) continue; const t0 = (o.d - o.hl - r.d - 0.4) / rel, t1 = (o.d + o.hl - r.d + 0.4) / rel; if (t1 < 0 || t0 > until) continue;
      for (const t of [Math.max(t0, 0), (Math.max(t0, 0) + t1) / 2, t1]) { const e = Math.max(t - lag, 0) * rate, me = r.s + clamp(s - r.s, -e, e), gap = Math.abs(me - o.s - (o.vs || 0) * t) - o.hw - 0.2; if (gap < 0.35) { c += ((gap < 0.12 ? 70 : 14) * (o.soft ? 0.3 : 1)) / (t + 0.35); if (gap < 0.12) first = Math.min(first, Math.max(t0, 0)); } } }
    return [c, first];
  }
  read(r, w, tr, dt) {
    const o = { steer: 0, push: r.v < (r.board === 'longboard' ? 13.5 : 12.5), brake: false, jump: false, spin: 0, manual: false, grab: false, tricks: [] }; this.idle -= dt; r.auto = true;
    if (r.state === 'bail') { this.hold = 0; this.goal = null; this.idle = 1.2; return o; }
    if (r.state === 'air') {
      this.hold = 0; const base = r.gnd ? r.gnd.y : height(r.d), rv = r.vy + grade(r.d) * r.v, h = Math.max(r.y - base, 0), left = (rv + Math.sqrt(Math.max(rv * rv + 29 * h, 0))) / 14.5; const rail = this.goal && this.goal.rail && r.d < this.goal.rail.d1;
      if (!rail && !r.trick && !r.grab) { if (this.spin === 0 && r.air < 0.12 && left > 0.72 && Math.random() < 0.45) this.spin = Math.random() < 0.5 ? 1 : -1; if (left > r.b.flip + 0.14 && !this.airPick) { this.airPick = 1; const x = Math.random(); o.tricks.push(left > 0.7 && x < 0.28 ? (x < 0.14 ? 'indy' : 'melon') : ['kickflip', 'heelflip', 'tre', 'shuvit'][(Math.random() * 4) | 0]); } else if (left > r.b.flip + 0.16 && r.done.length < 2) o.tricks.push('kickflip'); }
      if (this.spin && !rail) { const need = Math.PI / r.b.spin; if (Math.abs(r.spun) < Math.PI * 0.72 && left > need * 0.35) o.spin = this.spin; else this.spin = 0; } o.grab = left > 0.3; const aim = this.goal ? this.goal.s : this.target; o.steer = clamp((aim - r.s) * 1.3 - r.a * 2.4, -1, 1); return o;
    }
    this.airPick = 0; this.spin = 0; if (r.state === 'grind') { this.goal = null; this.idle = Math.max(this.idle, 0.6); this.target = r.s * 0.55; const left = (r.rail.d1 - r.d) / r.v; o.jump = left < 0.42 && left > 0.09; return o; }
    this.think -= dt; if (this.goal && r.d > this.goal.end) this.goal = null;
    if (this.think <= 0) {
      this.think = 0.08; const H = this.hazards(r, w, tr); this.H = H; let best = 1e9, pick = this.target, bf = 9;
      for (let s = -6.3; s <= 6.31; s += 0.35) { const [c, f] = this.cost(r, s, H), q = c + Math.abs(s - r.s) * 0.35 + Math.abs(s - this.target) * 0.4 + Math.abs(s - 3.4) * 0.12; if (q < best) { best = q; pick = s; bf = f; } } this.safe = best; this.first = bf;
      if (this.goal) { const g = this.goal, [c] = this.cost(r, g.s, H, Math.max(0.2, (g.d0 - r.d) / r.v), (x) => x.d + x.hl > g.d0 - 0.6 && Math.abs(x.s - g.s) < 1.6 && !x.v); if (c > 22) { this.goal = null; } }
      if (!this.goal) { let gb = 6; for (const c of w.near(r.d, 0, 1)) { const G = []; for (const q of c.rails) G.push({ rail: q, s: q.s, d0: q.d0, end: q.d1, key: q, lead: q.kind === 'handrail' ? 11 : 0, val: 24 }); for (const q of c.ramps) if (['kicker', 'dock', 'bank', 'stairs'].includes(q.kind) && !(q.flat && q.kind === 'bank')) G.push({ s: q.s, d0: q.d0, end: q.d0 + q.up + 1, key: q, val: r.v < (q.h > 1.2 ? 13 : r.board === 'longboard' ? 11.5 : 10) && !q.flat ? 0 : 18, ramp: 1 }); for (const g of G) { if (this.used.has(g.key) || Math.abs(g.s - r.s) > (r.board === 'longboard' ? 4.5 : 8)) continue; const x = g.d0 - r.d - g.lead, need = Math.abs(g.s - r.s) / (0.4 * r.v) + 0.55; if (x < need * r.v || x > 34) continue; const [k] = this.cost(r, g.s, H, (g.d0 - r.d) / r.v, (z) => z.d + z.hl > g.d0 - 0.6 && Math.abs(z.s - g.s) < 1.6 && !z.v), q = g.val - k * 1.4; if (q > gb) { gb = q; this.goal = g; } } } if (this.goal) { this.used.add(this.goal.key); if (this.used.size > 80) this.used = new Set([...this.used].slice(-20)); } }
      this.target = this.goal ? this.goal.s : pick;
    }
    const gain = this.goal ? 0.95 : 0.7; o.steer = clamp((this.target - r.s) * gain - r.a * 1.5, -1, 1);
    if (this.goal && this.goal.rail && this.goal.rail.kind !== 'handrail') { const x = this.goal.d0 - r.d, lead = r.v * 0.44; if (x < lead + r.v * 0.2 && x > lead) o.jump = true; else if (x <= lead && r.charge > 0) o.jump = false; if (x < lead && Math.abs(r.s - this.goal.s) > 0.8 && r.charge <= 0) this.goal = null; }
    else if (this.goal && this.goal.ramp) { const e = this.goal.end - 1 - r.d; o.jump = e < r.v * 0.35 && e > 0.25; }
    else if (!this.goal) {
      // Nowhere to go: hop it. Otherwise ollie, slide or manual on clear road.
      if (this.first < 0.62 && this.first > 0.1 && this.safe > 60) { if (r.v > 9 && this.first > 0.35) o.brake = true; else o.jump = this.first > 0.24; }
      else if (this.hold > 0) { this.hold -= dt; o.jump = this.hold > 0; } else if (this.man > 0) { this.man -= dt; if (this.safe > 25) this.man = 0; o.manual = this.man > 0; o.steer = clamp(r.bal * 2.4 + r.balV * 1.3, -1, 1); }
      else if (this.slide > 0) { this.slide -= dt; o.brake = this.slide > 0 && r.v > 7; }
      else if (this.idle <= 0 && this.safe < 7 && Math.abs(r.a) < 0.12) { const x = Math.random(); this.idle = 1.6 + Math.random() * 2.2; if (x < 0.62) this.hold = 0.45; else if (x < 0.82) this.man = 1.5; else if (r.v > 11) this.slide = 1.05; }
    }
    this.caution = Math.max(0, (this.caution || 0) - dt); if (!this.goal && this.safe > 18 && r.v > 8 && this.first > 0.3 && r.charge <= 0) this.caution = 0.35; if (r.v > (r.board === 'longboard' ? 16.5 : 15)) this.caution = 0.5; if (this.caution > 0 && r.charge <= 0 && !this.man && r.v > 6.5) o.brake = true;
    if (r.kind === 'roof') o.jump = false; return o;
  }
}
