// Moving traffic and people on foot, bikes and scooters; collisions, close calls and clean passes.
import { rand, clamp, ease, frameMatrix } from './math.js';
import { world, frame, height, grade, zoneAt, crossDist, CURB, CROSS } from './road.js';
import { DIM, PAINT } from './props.js';
const CAB = [0.95, 0.52, 0.02], BUS = [[0.08, 0.32, 0.5], [0.6, 0.1, 0.06], [0.75, 0.74, 0.7]], GAP = [48, 40, 27, 46];
export class Traffic {
  constructor(emit) { this.emit = emit; this.cars = []; this.peds = []; this.count = { carsPassed: 0, carsJumped: 0, pedsPassed: 0, hits: 0, spawnedCars: 0, spawnedPeds: 0, conesHit: 0, hydrantsBurst: 0 }; this.reset(0); }
  reset(d) { this.cars.length = this.peds.length = 0; this.next = [d + 45, d + 40]; this.pn = d + 25; this.fill(d, 1e9); }
  fill(d) {
    for (const k of [0, 1]) while (this.next[k] < d + 400) {
      const e = this.next[k], z = zoneAt(e), dir = k ? -1 : 1; this.next[k] += GAP[z] * rand(0.7, 1.7);
      const x = Math.random(), type = z === 0 ? (x < 0.5 ? 'sedan' : x < 0.8 ? 'suv' : 'van') : z === 1 ? (x < 0.4 ? 'sedan' : x < 0.62 ? 'suv' : x < 0.88 ? 'van' : 'bus') : x < 0.38 ? 'cab' : x < 0.62 ? 'sedan' : x < 0.74 ? 'suv' : x < 0.86 ? 'van' : 'bus', [L, W, H] = DIM[type];
      this.cars.push({ d: e, s: dir * 1.95, dir, v0: dir > 0 ? rand(6.5, 8.5) : rand(8, 11), v: 7, type, L, W, H, tint: type === 'cab' ? CAB : type === 'bus' ? BUS[(Math.random() * 3) | 0] : PAINT[(Math.random() * 9) | 0], honk: 0, seen: false }); this.count.spawnedCars++;
    }
    while (this.pn < d + 260) {
      const e = this.pn, z = zoneAt(e), x = Math.random(); this.pn += rand(9, 26) * [1.5, 1.1, 0.7, 0.9][z]; const side = Math.random() < 0.5 ? -1 : 1, dir = Math.random() < 0.5 ? -1 : 1, cross = Math.random() < 0.16;
      const kind = cross ? 'walk' : x < 0.6 ? 'walk' : x < 0.76 ? 'dog' : x < 0.9 ? 'bike' : 'scooter', w = kind === 'walk' || kind === 'dog';
      const p = { kind, seed: (Math.random() * 97) | 0, d: e, s: side * (w ? rand(8.7, 10.2) : 3.75), dir: w ? dir : side, speed: kind === 'bike' ? rand(4.5, 6) : kind === 'scooter' ? 4 : rand(1, 1.6), walk: 0, r: w ? 0.34 : 0.4, leap: 0 };
      if (cross) { const n = Math.round((e - 120) / CROSS) * CROSS + 120; p.d = n + (Math.random() < 0.5 ? -10 : 10) + rand(-0.8, 0.8); p.cross = side; p.s = -side * 8; } this.peds.push(p); this.count.spawnedPeds++;
    }
  }
  update(dt, r, w) {
    this.fill(r.d);
    for (const c of this.cars) {
      let v = c.v0; for (const o of this.cars) if (o !== c && o.dir === c.dir) { const g = (o.d - c.d) * c.dir - o.L - c.L; if (g > -2 && g < 9) v = Math.min(v, o.v * clamp((g - 1.5) / 5)); }
      const front = (r.d - c.d) * c.dir; if (Math.abs(r.s - c.s) < 1.7 && front > 0 && front < c.L + 15 && r.state !== 'air') { if (c.honk <= 0) { c.honk = 4; this.emit('honk', { c, type: c.type }); } v = Math.min(v, clamp((front - c.L - 3) * 0.8, 0, v)); if (c.dir < 0 && r.state === 'bail') v = 0; } c.honk -= dt;
      for (const p of this.peds) if (p.cross) { const g = (p.d - c.d) * c.dir; if (g > c.L && g < c.L + 9 && Math.abs(p.s) < 4.5) v = Math.min(v, Math.max(0, (g - c.L - 2.5) * 1.2)); }
      c.brake = v < c.v - 0.5; c.v += (v - c.v) * ease(c.brake ? 4 : 1.2, dt); c.d += (c.v * c.dir * dt) / frame(c.d).arc;
      const dx = r.d - c.d, ds = Math.abs(r.s - c.s), h = r.y - height(c.d);
      if (Math.abs(dx) < c.L + 0.2 && ds < c.W + 0.22) {
        if (h > c.H - 0.35 && r.state === 'air') { c.over = true; if (h < c.H + 0.12 && r.vy < 0) { r.vy = -grade(r.d) * r.v + 4.4; this.emit('roof', { c }); if (!c.tapped) { c.tapped = true; r.say('Roof Tap', 220); } } }
        else if (h < c.H - 0.3) { if (r.bail(c.type === 'bus' ? 'Hit by a bus' : c.type === 'cab' ? 'Cab got you' : 'Hit a car')) { this.count.hits++; this.emit('crash', { c }); } if (r.state === 'bail') { const k = Math.sign(r.s - c.s) || 1; r.s += k * dt * 5; } }
      } else if (!c.seen && Math.abs(dx) < c.L && ds < c.W + 1.25 && r.state !== 'bail' && r.safe <= 0) c.close = true;
      if (!c.seen && dx > c.L + 0.6) { c.seen = true; this.count.carsPassed++; if (c.over) { this.count.carsJumped++; r.say(`Over the ${{ cab: 'Cab', bus: 'Bus', van: 'Van' }[c.type] || 'Car'}`, 350); } else if (c.close) { r.say('Close Call', 60); if (Math.random() < 0.5) this.emit('honk', { c, type: c.type }); } }
      const f = frame(c.d), g = -grade(c.d), l = Math.hypot(1, g), F = [(f.T[0] * c.dir) / l, (g * c.dir) / l, (f.T[2] * c.dir) / l], R = f.N.map((x) => x * c.dir), U = [-f.T[0] * g / l, 1 / l, -f.T[2] * g / l]; c.pos = world(c.d, c.s); c.F = F; c.R = R; c.M = frameMatrix(R, U, F); // columns R,U,-F
    }
    for (const p of this.peds) {
      const near = Math.abs(p.d - r.d) < 11 && r.d < p.d && Math.abs(p.s - r.s) < 1.6; p.leap += ((near && !p.hit ? 0.25 : 0) - p.leap) * ease(10, dt); if (p.leap < 0.004) p.leap = 0;
      if (p.cross) { p.s += p.cross * p.speed * dt; if (Math.abs(p.s) > 8.6) p.cross = -Math.sign(p.s); } else { p.d += (p.speed * p.dir * dt) / frame(p.d).arc; if (near && (p.kind === 'walk' || p.kind === 'dog')) p.s += Math.sign(p.s - r.s || 1) * 1.1 * dt; }
      p.walk += p.speed * dt * 1.35; const dx = r.d - p.d, ds = Math.abs(r.s - p.s), h = r.y - height(p.d);
      if (!p.hit && Math.abs(dx) < p.r + 0.35 && ds < p.r + 0.2 && h < 1.5) { if (r.bail(p.kind === 'dog' ? 'Tangled in a leash' : p.kind === 'walk' ? 'Knocked a pedestrian' : 'Cyclist collision')) { p.hit = true; this.count.hits++; r.score = Math.max(0, r.score - 100); this.emit('ouch', { p }); } }
      if (!p.seen && dx > 0.7) { p.seen = true; if (!p.hit && ds < 1.9 && r.state !== 'bail') { this.count.pedsPassed++; r.say({ dog: 'Clean Pass: Dog Walker', bike: 'Clean Pass: Cyclist', scooter: 'Clean Pass: Scooter' }[p.kind] || 'Clean Pass', 45); } }
    }
    this.cars = this.cars.filter((c) => c.d > r.d - 45 && c.d < r.d + 480); this.peds = this.peds.filter((p) => p.d > r.d - 25);
    this.solids(dt, r, w);
  }
  solids(dt, r, w) {
    for (const c of w.near(r.d, 1, 1)) {
      for (const o of c.solids) { const dx = Math.abs(r.d - o.d), ds = Math.abs(r.s - o.s), h = r.y - height(r.d);
        if (o.type === 'car' && !o.seen && r.d > o.d + o.hl) { o.seen = true; if (o.over) { this.count.carsJumped++; r.say('Car Clear', 200); } }
        if (dx > o.hl + 0.16 || ds > o.hw + 0.14) continue; if (h > o.h - (o.roof ? 0.55 : 0.36)) { if (r.state === 'air') o.over = true; continue; } if (r.state === 'grind' || r.state === 'bail') continue;
        if (o.type === 'ledge') { if (h < o.h - 0.4) { if (r.d < o.d - o.hl + 0.5 && ds < o.hw && r.bail('Clipped a ledge')) this.count.hits++; r.s = o.s + (Math.sign(r.s - o.s) || -1) * (o.hw + 0.15); } continue; }
        if (o.type === 'hydrant') { if (!o.open) { o.open = true; this.count.hydrantsBurst++; this.emit('burst', { o }); } }
        if (r.bail({ car: 'Parked car', hydrant: 'Hydrant!', barrier: 'Barrier', pole: 'Lamp post', dumpster: 'Dumpster', cart: 'Shopping cart', stop: 'Bus stop', bench: 'Bench' }[o.type] || 'Bail')) { this.count.hits++; this.emit('crash', {}); } }
      for (const o of c.cones) { if (!o.hit && Math.abs(r.d - o.d) < 0.4 && Math.abs(r.s - o.s) < 0.36 && r.y - height(o.d) < 0.6 && r.state !== 'bail') { o.hit = true; o.v = [r.v * 0.9, 3.4, rand(-3, 3)]; this.count.conesHit++; r.v *= 0.93; this.emit('cone'); } }
    }
    this.cones = []; for (const c of w.near(r.d, 1, 6)) for (const o of c.cones) { if (o.hit) { o.v[1] -= 12 * dt; o.d += o.v[0] * dt; o.s += o.v[2] * dt; o.y += o.v[1] * dt; o.a += dt * 7 * Math.min(1, Math.abs(o.v[0]) / 3); if (o.y < 0.1) { o.y = 0.1; o.v[1] = Math.abs(o.v[1]) * 0.35; o.v[0] *= 0.93; o.v[2] *= 0.93; } }
      const { T, N } = frame(o.d), cs = Math.cos(o.a), sn = Math.sin(o.a); o.pos = world(o.d, o.s, o.y); o.M = frameMatrix(N, [T[0] * sn, cs, T[2] * sn], [T[0] * cs, -sn, T[2] * cs]); this.cones.push(o); }
  }
}
