// Demo skater. Every decision is checked by rolling a light copy of the rider physics a few
// seconds ahead against the street, traffic and people, so it only commits to lines it can land.
import { clamp, mix, ease } from './math.js';
import { height, grade, frame, ROAD } from './road.js';
const G = 14.5, DT = 1 / 60, HOLD = 0.46, FLIPS = ['kickflip', 'heelflip', 'tre', 'shuvit'];

export class Autopilot {
  constructor() { this.reset(); }
  reset() { this.plan = { s: 2.2 }; this.think = 0; this.idle = 1.2; this.man = 0; this.slide = 0; this.spin = 0; this.left = 0; this.brake = false; this.picked = false; this.since = 9; this.leap = 6; this.used = new Set(); this.goal = null; this.rest = 0; }
  get target() { return this.plan.s; }
  hazards(r, w, tr) {
    const L = [], a = r.d - 1, z = r.d + 80;
    for (const c of w.near(r.d, 0, 2)) {
      for (const o of c.solids) if (o.d + o.hl > a && Math.abs(o.s) - o.hw < 7.6) L.push({ d: o.d, s: o.s, hl: o.hl, hw: o.hw, v: 0, vs: 0, h: o.h, kind: o.type === 'ledge' ? 1 : 0 });
      for (const o of c.cones) if (!o.hit && o.d > a) L.push({ d: o.d, s: o.s, hl: 0.3, hw: 0.25, v: 0, vs: 0, h: 0.7, kind: 2 });
    }
    for (const c of tr.cars) if (c.d + c.L > a && c.d < z + 40) L.push({ d: c.d, s: c.s, hl: c.L + 0.15, hw: c.W + 0.1, v: c.v * c.dir, vs: 0, h: c.H, kind: 3, car: c });
    for (const p of tr.peds) if (p.d > a && p.d < z && !p.hit) L.push({ d: p.d, s: p.s, hl: p.r + 0.4, hw: p.r + 0.12, v: p.cross ? 0 : p.speed * p.dir, vs: p.cross ? p.cross * p.speed : 0, h: 1.85, kind: 4 });
    return L;
  }
  /** Shared by the real rider and the look-ahead: what to press for a plan. */
  steer(p, s, a, air) { return air ? clamp((p.s - s) * 1.3 - a * 2.4, -1, 1) : clamp((p.s - s) * 0.95 - a * 1.6, -1, 1); }
  held(p, d, v) { return p.rel !== undefined && d < p.rel && d > p.rel - v * HOLD; }
  /** Hold to pop off a rail at p.out, a fraction of the way along it. */
  leave(p, q, d, v) { if (!p.out) return false; const at = mix(q.d0, q.d1, p.out) - 0.1 * v; return d < at && d > at - 0.3 * v; }
  /** Look ahead. Returns { hit: seconds until trouble or 0, near, land, lock, over, air }. */
  roll(r, p, H, w, T = 2.7, brake = false) {
    const b = r.b, o = { hit: 0, near: 0, land: 0, lock: null, over: 0, air: 0, soft: 0 }; let { d, s, y, vy, v, a, steer, state, charge, rail, air } = r, ollie = r.lastOllie, pg = r.prevG, kind = r.kind;
    if (state === 'bail') return o;
    for (let t = DT; t < T; t += DT) {
      const g = grade(d), arc = frame(d).arc;
      if (state === 'grind') {
        v = Math.max(5, v - b.grind * DT); d += (v * DT) / arc; s += (rail.s - s) * ease(22, DT); steer += (this.steer(p, s, 0, false) - steer) * ease(b.turn, DT); a = 0; const k = clamp((d - rail.d0) / (rail.d1 - rail.d0)); y = height(d) + mix(rail.h0, rail.h1, k);
        const on = this.leave(p, rail, d, v), go = !on && charge > 0; if (on) charge = Math.min(1, charge + DT * 2.1);
        if (d < rail.d1 && !go) { for (const q of H) if (q.kind === 4 && Math.abs(d - q.d - q.v * t) < q.hl + 0.4 + 0.3 * t && Math.abs(s - q.s - q.vs * t) < q.hw + 0.3) { o.hit = t; return o; } continue; }
        const sl = (rail.h1 - rail.h0) / (rail.d1 - rail.d0); vy = (sl - g) * v + 1.2; if (go) vy = -g * v + b.pop + b.charge * charge; charge = 0; a = steer * 0.3; state = 'air'; air = 0; rail = null; pg = -1e9; ollie = go ? 1 : 0; continue;
      }
      steer += (this.steer(p, s, a, state === 'air') - steer) * ease(b.turn, DT);
      if (state === 'ride') {
        let acc = 9.31 * g - b.drag * v * v - 0.32; if (v < b.top * 0.7) acc += b.push * (1 - v / (b.top * 0.7)) + 0.6; if (v < 6) acc += 3.2; if (brake) acc = 9.31 * g - (r.board === 'longboard' ? 6.8 : 8.8);
        v = clamp(v + acc * DT, brake ? 1.5 : 2.5, b.top); a += (steer * b.angle * (brake ? 1.4 : 1) - a) * ease(b.turn * 0.8, DT);
        if (this.held(p, d, v)) charge = Math.min(1, charge + DT * 2.1);
        else if (charge > 0) { const base = -g * v, up = clamp(vy - base, 0, 9); vy = base + up + (b.pop + b.charge * charge) * (up > 1.2 ? 0.5 : 1); state = 'air'; air = 0; ollie = 1; charge = 0; }
      } else { air += DT; vy -= G * DT; a += (steer * 0.32 - a) * ease(2.2, DT); }
      d += (v * Math.cos(a) * DT) / arc; s += v * Math.sin(a) * 0.92 * DT; const gn = w.ground(d, s, y + 0.15);
      if (state === 'ride') {
        const gv = (gn.y - y) / DT, fall = y + vy * DT - 0.5 * G * DT * DT;
        if (fall > gn.y + 0.035 && vy - gv > 1.3) { y = fall; state = 'air'; air = 0; vy += kind === 'bump' ? 0 : 0.5; charge = 0; }
        else { if (gn.y - y > 0.36 * 1.1) { o.hit = t; return o; } vy = mix(vy, clamp(gv, -9, 9), ease(40, DT)); y = gn.y; }
        kind = gn.kind;
      } else {
        y += vy * DT; o.air = t;
        if (vy < 1.2 && air > 0.08) {
          for (const c of w.near(d)) for (const q of c.rails) if (d > q.d0 - 0.15 && d < q.d1 - 0.6) { const h = height(d) + mix(q.h0, q.h1, (d - q.d0) / (q.d1 - q.d0)); if (Math.abs(s - q.s) < b.magnet - 0.1 && y < h + 0.2 && y > h - 0.28) { state = 'grind'; rail = q; o.lock ||= q; } }
          if (state === 'air' && ollie && Math.abs(Math.abs(s) - ROAD) < 0.32 && y < height(d) + 0.25 && vy < 0) { state = 'grind'; rail = { d0: d, d1: d + 13, s: ROAD * Math.sign(s), h0: 0.17, h1: 0.17 }; }
          if (state === 'grind') { if (!o.land) o.land = t; ollie = 0; continue; }
        }
        if (y <= gn.y && vy <= (gn.y - pg) / DT + 0.5) { y = gn.y; state = 'ride'; vy = -g * v; kind = gn.kind; if (!o.land) o.land = t; }
      }
      pg = gn.y; const hh = y - height(d);
      for (const q of H) {
        const dx = Math.abs(d - q.d - q.v * t) - q.hl - (q.kind > 2 ? 0.2 + 0.35 * t : 0.25); if (dx > 0) continue; const ds = Math.abs(s - q.s - q.vs * t) - q.hw - 0.2; if (ds > 0.45) continue;
        if (q.kind === 1) { if (hh < q.h - 0.36 && ds < 0 && d < q.d - q.hl + 0.6) { o.hit = t; return o; } continue; }
        if (q.kind === 2) { if (ds < 0 && hh < 0.65) o.soft = 1; continue; }
        if (hh > q.h - (q.kind === 3 ? 0.2 : q.kind === 4 ? 0 : 0.28)) { if (ds < 0 && q.kind === 3) { o.over = 1; if (state === 'air' && hh < q.h + 0.15 && vy < 0) vy = -g * v + 4.4; } continue; }
        if (ds < 0.06) { o.hit = t; return o; } o.near = Math.max(o.near, (0.45 - ds) / (0.5 + t));
      }
    }
    return o;
  }
  score(r, p, q) { return (q.hit ? 90 / (q.hit + 0.25) + 30 : 0) + q.near * 5 + q.soft * 5 + Math.abs(p.s - r.s) * 0.3 + Math.abs(p.s - this.plan.s) * 0.45 + (p.s < -1 ? 1.6 : 0) + Math.abs(p.s - 3) * 0.08; }
  /** Best line across the road for the current state. */
  line(r, H, w, T, extra = {}) {
    let best = null, bc = 1e9; const lo = Math.max(-6.2, r.s - 6), hi = Math.min(6.2, r.s + 6), N = 17, L = [this.plan.s, r.s]; for (let i = 0; i < N; i++) L.push(mix(lo, hi, i / (N - 1)));
    for (const s of L) { const p = { ...extra, s }, q = this.roll(r, p, H, w, T), c = this.score(r, p, q); if (c < bc) { bc = c; best = { p, q, c }; } } return best;
  }
  /** Rails, ramps, gaps over oncoming cars and flat ground ollies, tried in order of spectacle. */
  hunt(r, H, w) {
    const v = r.v, ok = (p, need) => { const q = this.roll(r, p, H, w, Math.min(5.2, 2.6 + Math.max(0, (p.end || r.d) - r.d) / v)); if (q.hit || q.soft || !need(q)) return null;
      // Only commit when a little slower or faster still comes down clean.
      for (const k of [0.95, 1.04]) { const e = Object.create(r, { v: { value: v * k, writable: true } }), z = this.roll(e, p, H, w, Math.min(4.6, 2.4 + Math.max(0, (p.end || r.d) - r.d) / v)); if (z.hit) return null; } return q; }, G2 = [];
    for (const c of w.near(r.d, 0, 1)) {
      for (const q of c.rails) G2.push({ key: q, s: q.s, d: q.d0, end: q.d1, rail: q });
      for (const q of c.ramps) if (['kicker', 'dock', 'bank'].includes(q.kind) && !q.flat) G2.push({ key: q, s: q.s, d: q.d0, end: q.d0 + q.up, ramp: q });
    }
    G2.sort((a, b) => a.d - b.d);
    for (const g of G2) {
      const x = g.d - r.d; if (x < 5 || x > 36 || this.used.has(g.key) || Math.abs(g.s - r.s) > x * 0.36 + 0.3) continue;
      const tries = g.rail ? [0.5, 0.42, 0.6, 0.34, 0.7].map((k) => ({ rel: g.d - v * k, out: k === 0.42 ? 0 : 1 })) : [{ rel: g.end - 0.35 }, {}];
      for (const t of tries) { const p = { s: clamp(g.s, -6.2, 6.2), end: g.end, goal: g, ...t }; if (g.rail) p.s = g.s; const q = ok(p, (q) => (g.rail ? q.lock === g.rail : q.air > 0)); if (q) { this.goal = g; return p; } }
    }
    if (this.leap <= 0) for (const h of H) if (h.kind === 3 && h.v < 0 && h.h < 1.8 && h.d > r.d + 20) for (const k of [0.44, 0.52]) {
      const t = (h.d - r.d) / (v - h.v); if (t < 1 || t > 2.6) continue; const p = { s: h.s, rel: r.d + v * (t - k), end: r.d + v * t, leap: 1 }; if (ok(p, (q) => q.over)) { this.leap = 14 + Math.random() * 10; return p; } }
    const soon = G2.some((g) => g.rail && !this.used.has(g.key) && g.d - r.d > 5 && g.d - r.d < 34 && Math.abs(g.s - r.s) < 7);
    if (this.idle <= 0 && !soon && Math.abs(r.a) < 0.15) { const p = { s: this.plan.s, rel: r.d + v * (HOLD + 0.03), end: r.d + v * 0.6 }; if (ok(p, (q) => q.land > 0 && q.land < 2.2)) return p; }
    return null;
  }
  read(r, w, tr, dt) {
    const o = { steer: 0, push: r.v < r.b.top * 0.62, brake: false, jump: false, spin: 0, manual: false, grab: false, tricks: [] }; r.auto = true; this.idle -= dt; this.leap -= dt; this.think -= dt; this.since += dt;
    if (r.state === 'bail') { this.plan = { s: clamp(r.s, -5, 5) }; this.goal = null; this.man = this.slide = 0; this.idle = 1.5; return o; }
    const air = r.state === 'air', grind = r.state === 'grind'; if (this.was !== r.state) { this.was = r.state; this.think = 0; }
    if (this.think <= 0) {
      this.think = air ? 0.06 : 0.09; const H = this.hazards(r, w, tr);
      if (grind) { let b = null; for (const out of r.rail.kind === 'curb' ? [0, 0.6] : [1, 0, 0.8, 0.6, 0.4]) { const c = this.line(r, H, w, 3, { out }); if (!b || c.c < b.c - 8) b = c; if (!b.q.hit) break; } this.plan = b.p; this.dbg = b.q; this.goal = null; this.idle = 0.5; }
      else if (air) { const keep = this.goal && this.goal.rail && this.roll(r, this.plan, H, w, 2.6); if (keep && !keep.hit && keep.lock) this.left = 0; else { const b = this.line(r, H, w, 2.6); this.plan = { ...b.p, goal: this.goal }; this.dbg = b.q; this.left = b.q.lock ? 0 : b.q.land; } }
      else {
        let p = this.plan; const live = p.rel !== undefined && (p.rel > r.d || r.charge > 0) || (p.end && p.end > r.d); if (live) { const q = this.roll(r, p, H, w, 2.8); if (q.hit) p = this.plan = { s: r.s }; }
        if (!(live && this.plan === p && p.end)) {
          this.goal = null; this.brake = false; const b = this.line(r, H, w, 2.9);  this.dbg = b.q; const n = !this.man && !this.slide && !this.rest ? this.hunt(r, H, w) : null;
          if (n) { this.plan = n; if (n.goal) { this.used.add(n.goal.key); if (this.used.size > 60) this.used = new Set([...this.used].slice(-20)); } if (!n.goal) this.idle = 2.2 + Math.random() * 2.4; }
          else {
            this.plan = b.p;
            if (b.q.hit) { this.man = this.slide = 0; const k = this.roll(r, b.p, H, w, 2.9, true); this.brake = !k.hit || k.hit > b.q.hit + 0.1;
              // Boxed in: hop it if the hop comes down clean.
              for (const e of [0.16, 0.3, 0.46]) { const j = { s: b.p.s, rel: r.d + r.v * e, end: r.d + r.v * (e + 0.05) }, q = this.roll(r, j, H, w, 2.7); if (!q.hit && k.hit) { this.plan = j; this.brake = false; break; } } }
            else if (!this.rest && !this.man && !this.slide && this.idle < 0.7 && Math.abs(r.a) < 0.1 && Math.random() < 0.12) { if (!this.roll(r, { s: r.s }, H, w, 2.4).hit) { if (Math.random() < 0.7) this.man = 1.3; else if (r.v > 13) this.slide = 1.0; this.idle = 1.8; } }
          }
        }
      }
    }
    // Cash in a long combo by rolling clean for a moment before starting another.
    if (r.combo.length > 9) this.rest = 1; else if (!r.combo.length) this.rest = 0; if (this.rest) this.man = this.slide = 0;
    const p = this.plan; o.steer = this.steer(p, r.s, r.a, air);
    if (air) {
      const left = this.left, b = r.b;
      if (!this.picked && left > 0) {
        // One decision per jump, sized to the time in hand.
        this.picked = true; this.spin = left > Math.PI / b.spin + 0.3 && Math.random() < 0.4 ? (Math.random() < 0.5 ? 1 : -1) : 0;
        if (left > b.flip + 0.17) o.tricks.push(left > 0.62 && Math.random() < 0.3 ? (Math.random() < 0.5 ? 'indy' : 'melon') : FLIPS[(Math.random() * 4) | 0]);
      } else if (!r.trick && !r.grab && left > b.flip + 0.2 && r.done.length < 2) o.tricks.push('kickflip');
      if (this.spin && Math.abs(r.spun) < Math.PI * 0.7 && left > 0.16) o.spin = this.spin; else this.spin = 0; o.grab = left > 0.3; return o;
    }
    this.picked = false; this.spin = 0;
    if (grind) { o.jump = this.leave(p, r.rail, r.d, r.v); return o; }
    o.jump = this.held(p, r.d, r.v);
    if (this.man > 0) { this.man -= dt; if (Math.abs(r.bal) > 0.6) this.man = 0; o.manual = this.man > 0; if (r.manual) o.steer = clamp(r.bal * 2.4 + r.balV * 1.3, -1, 1); }
    else if (this.slide > 0) { this.slide = Math.max(0, this.slide - dt); o.brake = this.slide > 0 && r.v > 8; }
    else this.man = 0; if (this.brake && !o.jump && r.v > 5) o.brake = true; return o;
  }
}
