// Skateboard physics in road space: d along the road, s across it, y absolute height.
import { clamp, mix, ease, wrapPi, rand, TAU } from './math.js';
import { height, grade, frame, curve, ROAD, WALK, zoneAt } from './road.js';

export const BOARDS = {
  street: { name: 'Street Deck', top: 20, push: 7.2, drag: 0.0042, turn: 9, angle: 0.5, pop: 4.5, charge: 2.7, flip: 0.4, spin: 7.4, grind: 0.35, magnet: 0.95, len: 0.8, slide: 9 },
  longboard: { name: 'Downhill Longboard', top: 29, push: 6.6, drag: 0.0021, turn: 5.4, angle: 0.62, pop: 3.7, charge: 2.1, flip: 0.56, spin: 5.4, grind: 1.6, magnet: 0.65, len: 1.08, slide: 6.5 },
};
export const TRICKS = {
  kickflip: { name: 'Kickflip', roll: 1, yaw: 0, pts: 100 }, heelflip: { name: 'Heelflip', roll: -1, yaw: 0, pts: 110 },
  shuvit: { name: 'Pop Shuvit', roll: 0, yaw: 0.5, pts: 80 }, tre: { name: '360 Flip', roll: 1, yaw: 1, pts: 260 },
  indy: { name: 'Indy Grab', grab: 1, pts: 90 }, melon: { name: 'Melon Grab', grab: 2, pts: 90 },
};
const G = 14.5;

export class Rider {
  constructor(emit) { this.emit = emit; this.board = 'street'; this.stats = { ollies: 0, flips: 0, grabs: 0, spins: 0, grinds: 0, manuals: 0, slides: 0, bails: 0, landed: 0 }; this.reset(6); }
  get b() { return BOARDS[this.board]; }
  reset(d) {
    Object.assign(this, { d, curbEnd: -1e9, s: 2.2, y: height(d), vy: 0, v: 10, a: 0, steer: 0, lean: 0, state: 'ride', charge: 0, crouch: 0, tuck: 0, slide: 0, manual: 0, bal: 0, balV: 0, pushT: 0, yaw: 0, spinV: 0, spun: 0, trick: null, trickT: 0, roll: 0, byaw: 0, grab: 0, grabK: 0, done: [], rail: null, grindT: 0, grindKind: '', air: 0, bailT: 0, safe: 1.5, pitch: 0, kind: 'road', land: 0, gvy: 0, dist: 0, score: 0, combo: [], mult: 1, comboT: 0, sketchy: 0, loose: null });
  }
  say(name, pts, kind = '') { this.emit('trick', { name, pts, kind }); this.combo.push(name); this.comboPts = (this.combo.length > 1 ? this.comboPts : 0) + pts; this.mult = Math.min(1 + Math.floor(this.combo.length / 2), 10); this.comboT = 2.4; }
  bank() { if (!this.combo.length) return; const p = Math.round(this.comboPts * this.mult); this.score += p; this.emit('bank', { pts: p, n: this.combo.length, mult: this.mult }); this.combo = []; this.comboPts = 0; this.mult = 1; }
  bail(why = 'Bail') {
    if (this.state === 'bail' || this.safe > 0) return false;
    this.stats.bails++; this.combo = []; this.comboPts = 0; this.mult = 1; this.state = 'bail'; this.bailT = 0; this.bailV = Math.max(this.v, 4); this.vy = Math.max(2.6, -grade(this.d) * this.v + 3.2); this.rail = null; this.trick = null; this.grab = 0; this.manual = 0;
    this.loose = { x: 0, h: 0, v: rand(2.5, 4), s: rand(-1.8, 1.8), a: 0, y: 0.2, vy: 3.5 };
    (this.whys ||= {})[why] = (this.whys[why] || 0) + 1; this.emit('bail', { why }); return true;
  }
  pop(c, extra = 0) { const base = this.state === 'grind' ? 0 : -grade(this.d) * this.v, ramp = this.state === 'ride' ? clamp(this.vy - base, 0, 9) : 0; if (ramp > 1.2) this.fromRamp = this.kind; this.vy = base + ramp + (this.b.pop + this.b.charge * c) * (ramp > 1.2 ? 0.5 : 1) + extra; this.state = 'air'; this.air = 0; this.spun = 0; this.done = []; this.rail = null; this.manual = 0; this.lastOllie = 1; this.stats.ollies++; this.emit('pop', { c }); }
  /** Start an air trick if the board is free. */
  start(k) { const t = TRICKS[k]; if (this.state !== 'air' || !t || this.trick) return; if (t.grab) { if (!this.grab) { this.grab = t.grab; this.grabT = 0; this.stats.grabs++; this.done.push([t.name, t.pts]); } return; } if (this.grab) return; this.trick = t; this.trickT = 0; this.emit('flip'); }

  update(dt, inp, world) {
    const b = this.b, g = grade(this.d); this.safe -= dt; this.land = Math.max(0, this.land - dt * 3.2);
    if (this.comboT > 0 && this.state === 'ride' && !this.manual) { this.comboT -= dt; if (this.comboT <= 0) this.bank(); }
    if (this.state === 'bail') return this.tumble(dt, world);
    this.steer += (inp.steer - this.steer) * ease(b.turn, dt);
    const arc = frame(this.d).arc;
    if (this.state === 'ride') {
      this.charge = inp.jump ? Math.min(1, this.charge + dt * 2.1) : this.charge;
      const sliding = inp.brake && this.v > 3; this.slide += ((sliding ? 1 : 0) - this.slide) * ease(b.slide, dt);
      this.slideDir = Math.abs(this.steer) > 0.1 ? Math.sign(this.steer) : this.slideDir || 1;
      if (sliding && !this.sliding) { this.stats.slides++; this.slideT = 0; } if (sliding) { this.slideT += dt; if (this.slideT > 0.9 && !this.slidPaid) { this.slidPaid = 1; this.say('Power Slide', 60); } } else this.slidPaid = 0; this.sliding = sliding;
      const rough = this.kind === 'walk' ? 0.5 : 0; let acc = 9.8 * g * 0.95 - b.drag * this.v * this.v * (inp.push ? 0.6 : 1) - 0.32 - rough;
      if (inp.push && !sliding && this.v < b.top * 0.7) acc += b.push * (1 - this.v / (b.top * 0.7)) + 0.6; if (this.v < 6 && !sliding) acc += 3.2; if (sliding) acc -= this.board === 'longboard' ? 6.5 : 8.5;
      this.pushing = inp.push && !sliding && this.v < b.top * 0.68 && !this.manual; this.pushT = this.pushing ? this.pushT + dt * 1.55 : 0; this.tuck += ((inp.push && !this.pushing ? 1 : 0) - this.tuck) * ease(5, dt);
      this.v = clamp(this.v + acc * dt, sliding ? 1.5 : 2.5, b.top);
      const target = this.steer * b.angle * (1 + this.slide * 0.45); this.a += (target - this.a) * ease(b.turn * 0.8, dt); this.lean += (this.steer * (0.24 + 0.022 * this.v) * (this.board === 'longboard' ? 1.25 : 0.95) - this.lean) * ease(7, dt);
      // Manual balance: the needle drifts and steering against it brings it back.
      if (inp.manual && !this.manual && !sliding) { this.manual = 0.001; this.bal = rand(-0.15, 0.15); this.balV = 0; this.stats.manuals++; }
      if (this.manual) { this.manual += dt; this.balV += (this.bal * 1.9 + Math.sin(this.manual * 3.1 + this.d) * 0.55 - inp.steer * 2.1 - this.balV * 0.8) * dt; this.bal += this.balV * dt; this.comboT = 2.4; if (Math.abs(this.bal) > 1) { this.manual = 0; this.bail('Lost balance'); return; } if (!inp.manual) { if (this.manual > 0.45) this.say('Manual', Math.round(this.manual * 90)); this.manual = 0; } }
      if (!inp.jump && this.charge > 0) { const c = this.charge; this.charge = 0; this.pop(c); }
    } else if (this.state === 'air') {
      this.air += dt; this.vy -= G * dt; this.slide *= 1 - ease(8, dt); this.a += (this.steer * 0.32 - this.a) * ease(2.2, dt); this.lean += (this.steer * 0.12 - this.lean) * ease(4, dt);
      if (inp.spin) this.spinV += (inp.spin * b.spin - this.spinV) * ease(14, dt);
      else { const near = Math.round(this.spun / Math.PI + this.spinV * 0.045) * Math.PI; this.spinV = (near - this.spun) * 11; this.spinV = clamp(this.spinV, -b.spin, b.spin); }
      this.spun += this.spinV * dt; this.yaw += this.spinV * dt;
      if (this.trick) { this.trickT += dt / b.flip; const e = clamp(this.trickT), q = e * e * (3 - 2 * e); this.roll = this.trick.roll * q * TAU; this.byaw = this.trick.yaw * q * TAU; if (e >= 1) { this.done.push([this.trick.name, this.trick.pts]); this.stats.flips++; this.trick = null; this.roll = this.byaw = 0; } }
      if (this.grab) { this.grabT += dt; if (this.grabT > 0.28 && !inp.grab) this.grab = 0; }
      if (inp.jump && this.charge < 1) this.charge = 0;
    }
    this.grabK += ((this.grab ? 1 : 0) - this.grabK) * ease(13, dt);
    if (this.state === 'grind') return this.grindStep(dt, inp, world);
    // Move along and across the road.
    const dd = (this.v * Math.cos(this.a) * dt) / arc; this.d += dd; this.dist += this.v * dt; this.s += (this.v * Math.sin(this.a) * 0.92 - curve(this.d) * 0) * dt;
    const lim = zoneAt(this.d) === 0 ? 11 : 11.2; if (Math.abs(this.s) > lim) { this.s = lim * Math.sign(this.s); this.a *= 0.4; }
    const gnd = world.ground(this.d, this.s, this.y + 0.15); this.gnd = gnd;
    if (this.state === 'ride') {
      const gv = (gnd.y - this.y) / Math.max(dt, 1e-3), fall = this.y + this.vy * dt - 0.5 * G * dt * dt;
      if (fall > gnd.y + 0.035 && this.vy - gv > 1.3) { this.y = fall; this.state = 'air'; this.air = 0; this.spun = 0; this.done = []; this.vy += this.kind === 'bump' ? 0 : 0.5; if (this.charge > 0.1) { this.vy += 1.4 * this.charge; this.charge = 0; this.emit('pop', { c: 0.6 }); } if (this.vy > 1.5) this.emit('launch', { kind: this.kind }); this.fromRamp = this.kind; }
      else { const step = gnd.y - this.y; if (step > 0.42) { if (this.bail('Clipped the edge')) return; } if (this.kind === 'road' && gnd.kind === 'walk') this.emit('curb'); this.vy = mix(this.vy, clamp(gv, -9, 9), ease(40, dt)); this.y = gnd.y; this.pitch += (clamp(gv / Math.max(this.v, 3), -0.8, 0.8) - this.pitch) * ease(14, dt); }
      this.kind = gnd.kind;
    } else {
      this.y += this.vy * dt; this.pitch += (clamp((this.vy / Math.max(this.v, 4)) * 0.4, -0.4, 0.5) - g * 0.5 - this.pitch) * ease(5, dt);
      if (this.vy < 1.2 && this.air > 0.08 && this.lockRail(world, inp)) return;
      if (this.y <= gnd.y && this.vy <= (gnd.y - this.prevG) / Math.max(dt, 1e-3) + 0.5) this.touch(gnd);
    }
    this.prevG = gnd.y;
  }
  lockRail(world, inp) {
    let best = null, bd = this.b.magnet;
    for (const c of world.near(this.d)) for (const r of c.rails) if (this.d > r.d0 - 0.15 && this.d < r.d1 - 0.6) { const h = height(this.d) + mix(r.h0, r.h1, (this.d - r.d0) / (r.d1 - r.d0)), ds = Math.abs(this.s - r.s); if (ds < bd && this.y < h + 0.22 && this.y > h - 0.32) { bd = ds; best = r; } }
    if (!best && Math.abs(Math.abs(this.s) - ROAD) < 0.32 && this.lastOllie && this.d > (this.curbEnd ?? -1e9) + 12 && Math.abs(this.a) < 0.3) { const h = height(this.d) + 0.17; if (this.y < h + 0.08 && this.vy < 0) best = { d0: this.d, d1: this.d + 13, s: ROAD * Math.sign(this.s), h0: 0.17, h1: 0.17, kind: 'curb' }; }
    if (!best || this.trick) return false;
    this.settle(false); this.state = 'grind'; this.rail = best; this.grindT = 0; this.stats.grinds++; this.lastOllie = 0;
    this.grindKind = Math.abs(inp.steer) > 0.4 ? 'Boardslide' : inp.push ? 'Nosegrind' : ['50-50 Grind', 'Boardslide', 'Nosegrind'][this.auto ? (Math.random() * 3) | 0 : 0]; this.grab = 0; this.charge = 0; this.emit('lock', { kind: best.kind }); return true;
  }
  grindStep(dt, inp) {
    const r = this.rail, arc = frame(this.d).arc; this.grindT += dt; this.v = Math.max(5, this.v - this.b.grind * dt); this.d += (this.v * dt) / arc; this.dist += this.v * dt; this.s += (r.s - this.s) * ease(22, dt); this.a *= 1 - ease(12, dt); this.spinV = 0; this.lean = Math.sin(this.grindT * 9) * 0.05;
    const t = clamp((this.d - r.d0) / (r.d1 - r.d0)), sl = (r.h1 - r.h0) / (r.d1 - r.d0); this.y = height(this.d) + mix(r.h0, r.h1, t); this.pitch += (sl - grade(this.d) - this.pitch) * ease(12, dt); this.comboT = 2.4;
    this.byaw += ((this.grindKind === 'Boardslide' ? 1.45 : 0) - this.byaw) * ease(14, dt); this.charge = inp.jump ? Math.min(1, this.charge + dt * 2.1) : this.charge;
    const out = this.d >= r.d1, jump = !inp.jump && this.charge > 0; if (!out && !jump) return; if (r.kind === 'curb') this.curbEnd = this.d;
    this.say(`${this.grindKind}${r.kind === 'handrail' ? ' (Handrail)' : r.kind === 'curb' ? ' (Curb)' : ''}`, Math.round(120 + this.grindT * 160)); const c = this.charge; this.charge = 0; this.byaw = 0; this.state = 'air'; this.air = 0; this.spun = 0; this.done = []; this.rail = null; this.vy = (sl - grade(this.d)) * this.v + (jump ? 0 : 1.2); this.prevG = -1e9; this.a = this.steer * 0.3; // lean off the rail to hop clear
    if (jump) { this.pop(c); }
    this.emit('unlock');
  }
  /** Pay out everything finished in the air. */
  settle(ground) {
    const half = Math.round(Math.abs(this.spun) / Math.PI); if (half) { this.done.unshift([`${this.spun > 0 ? 'FS' : 'BS'} ${half * 180}`, half * 90]); this.stats.spins++; }
    if (this.done.length) { const n = this.done.map((x) => x[0]).join(' + '); let p = this.done.reduce((s, x) => s + x[1], 0); if (this.fromRamp && ground) p *= 1.3; this.say(n, Math.round(p)); }
    else if (ground && this.air > 0.75) this.say(this.air > 1.15 ? 'Huge Air' : 'Big Air', Math.round(this.air * 80));
    this.done = []; this.spun = 0; this.yaw = Math.round(this.yaw / Math.PI) * Math.PI; this.spinV = 0;
  }
  touch(gnd) {
    const impact = (gnd.y - this.prevG) * 0 - this.vy - grade(this.d) * this.v, off = Math.abs(wrapPi(this.spun * 2) / 2); this.y = gnd.y;
    if ((this.trick && this.trickT < 0.78) || off > 0.95) { this.state = 'ride'; if (this.bail(this.trick ? 'Missed the catch' : 'Under-rotated')) return; }
    if (this.trick) { this.done.push([this.trick.name, this.trick.pts]); this.stats.flips++; this.trick = null; }
    const had = this.done.length || Math.abs(this.spun) > 2; this.roll = this.byaw = 0; this.grab = 0; this.settle(true); this.fromRamp = null; this.lastOllie = 0; this.state = 'ride'; this.vy = -grade(this.d) * this.v; this.kind = gnd.kind; this.land = clamp(0.25 + impact * 0.08); this.stats.landed++;
    if (had) this.v = Math.min(this.b.top, this.v + 0.7); this.emit('land', { impact, had });
  }
  tumble(dt, world) {
    this.bailT += dt; const t = this.bailT; this.bailV *= Math.exp(-1.5 * dt); this.v = this.bailV; this.d += (this.bailV * dt) / frame(this.d).arc; this.s = clamp(this.s, -10.4, 10.4); this.vy -= G * dt; this.y += this.vy * dt; const gy = world.ground(this.d, this.s, this.y + 0.3).y;
    if (this.y < gy) { if (this.vy < -3) this.emit('thud', {}); this.y = gy; this.vy = Math.max(-this.vy * 0.25, 0); }
    const l = this.loose; l.v *= Math.exp(-0.5 * dt); l.x += l.v * dt; l.s *= 1 - dt; l.h += l.s * dt; l.vy -= 12 * dt; l.y = Math.max(0.06, l.y + l.vy * dt); if (l.y <= 0.06) l.vy = Math.abs(l.vy) * 0.35; l.a += dt * 9 * Math.exp(-t * 1.6);
    if (t > 1.75) { this.state = 'ride'; this.safe = 2.4; this.v = 9; this.a = 0; this.vy = 0; this.pitch = 0; this.y = gy; this.yaw = 0; this.roll = this.byaw = this.steer = this.lean = this.charge = 0; this.loose = null; this.s = clamp(this.s, -6, 6); this.prevG = gy; this.emit('recover'); }
  }
}
