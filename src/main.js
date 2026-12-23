// Endless Skate: boot, fixed-step loop, events to sound and particles, menus and the demo.
import { Renderer } from './renderer.js';
import { Builder } from './builder.js';
import { World } from './world.js';
import { Rider, BOARDS } from './rider.js';
import { RiderBody, person } from './body.js';
import { Traffic } from './traffic.js';
import { Autopilot } from './autopilot.js';
import { Camera } from './camera.js';
import { Input } from './input.js';
import { Fx } from './particles.js';
import { Sound } from './audio.js';
import { Hud } from './hud.js';
import { palette, zoneAt, world as at, frame, ZONES, ZONE, LOOP, height, CURB } from './road.js';
import { add, mul, mad, clamp, rand, norm } from './math.js';

const $ = (id) => document.getElementById(id), Q = new URLSearchParams(location.search), demo = Q.has('demo'), mobile = matchMedia('(pointer: coarse)').matches;
const fail = (e) => { console.error(e); $('fail').hidden = false; $('fail').querySelector('p').textContent = /WebGL2/.test(e.message) ? 'This game draws with WebGL2, which this browser does not offer. Try a current Chrome, Edge, Safari or Firefox with hardware acceleration switched on.' : `Something went wrong while starting: ${e.message}`; $('intro').hidden = true; };

function boot() {
  const R = new Renderer($('view'), { mobile }), W = new World(R.gl), fx = new Fx(), snd = new Sound(), hud = new Hud(), cam = new Camera(), pilot = new Autopilot(), body = new RiderBody(), B = new Builder(20000, 60000);
  let mode = demo ? 'demo' : 'title', paused = false, time = 0, hit = 0, cycle = Q.has('cycle') ? 0 : -1, combo = 0;
  const pos = () => { const p = at(r.d, r.s); p[1] = r.y; return p; }, vel = () => mul(frame(r.d).T, r.v), playing = () => mode !== 'title';
  const vol = (c) => 0.16 * Math.exp(-Math.abs(c.d - r.d) / 25), zoneStart = Math.max(0, ZONES.findIndex((z) => z.id === Q.get('zone'))), startD = () => (Q.get('zone') ? zoneStart * ZONE + 133 : 6);
  const emit = (n, e = {}) => {
    if (n === 'trick') { if (playing()) { hud.trick(e.name, e.pts, e.kind); snd.chime(combo++); } } else if (n === 'bank') { combo = 0; if (playing() && e.n > 1) { hud.trick(`Combo ×${e.mult}`, e.pts, 'bank'); snd.bank(e.n); } }
    else if (n === 'bail') { combo = 0; hit = 1; cam.shake = 1; snd.crash(); if (playing()) hud.trick(e.why, 0, 'bail'); fx.smoke(pos(), vel(), 14, 0.4); } else if (n === 'thud') { snd.land(0.4); fx.smoke(pos(), vel(), 6, 0.3); }
    else if (n === 'pop') { snd.pop(); fx.smoke(pos(), vel(), 3, 0.2); } else if (n === 'flip') snd.flip(); else if (n === 'land') { snd.land(clamp(e.impact / 9)); cam.shake = Math.max(cam.shake, e.impact * 0.045); if (e.impact > 4) fx.smoke(pos(), vel(), 5, 0.25); }
    else if (n === 'lock') { snd.lock(); fx.sparks(pos(), vel(), 14); } else if (n === 'honk') snd.honk(e.type, vol(e.c)); else if (n === 'cone') snd.hit(600, 0.9, 0.1); else if (n === 'curb') snd.hit(500, 0.5, 0.07); else if (n === 'roof') { snd.land(0.8); snd.honk(e.c.type, 0.1); } else if (n === 'burst') { snd.splash(); snd.lock(); }
  };
  const r = new Rider(emit), T = new Traffic(emit), inp = new Input($('view'), (code) => act(code));
  try { const b = Q.get('board') || localStorage.getItem('endless-skate-board'); if (BOARDS[b]) r.board = b; } catch {}
  const setBoard = (b) => { r.board = b; try { localStorage.setItem('endless-skate-board', b); } catch {} document.querySelectorAll('[data-board]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.board === b)); $('swap').textContent = BOARDS[b].name; };
  const restart = (d = mode === 'title' ? 420 : startD()) => { W.back = mode === 'title' ? 7 : 0; r.reset(d); T.reset(d); pilot.reset(); cam.reset(); fx.p.length = 0; W.update(d, true); };
  const start = (m = 'play') => { snd.start(); mode = m; paused = false; document.body.dataset.state = m; if (m === 'play') { r.auto = false; $('view').focus?.(); } restart(); };
  const mute = () => { snd.mute(!snd.muted); $('mute').textContent = snd.muted ? 'Sound off' : 'Sound on'; $('mute').setAttribute('aria-pressed', snd.muted); };
  const pause = (v = !paused) => { if (mode === 'title') return; paused = v; $('paused').hidden = !v; if (snd.c) v ? snd.c.suspend() : snd.c.resume(); };
  const act = (c) => { if (mode === 'demo') snd.start(); if (c === 'KeyM') setBoard(r.board === 'street' ? 'longboard' : 'street'); else if (c === 'KeyN') mute(); else if (c === 'KeyP' || c === 'Escape') pause(); else if (c === 'KeyR' && mode !== 'title') { pause(false); restart(); } else if ((c === 'Enter' || c === 'Space') && mode === 'title' && !document.activeElement?.closest?.('button')) start(); else if (c === 'Enter' && mode === 'demo') start(); };
  document.querySelectorAll('[data-board]').forEach((b) => (b.onclick = () => setBoard(b.dataset.board))); $('go').onclick = () => { $('go').blur(); start(); }; $('watch').onclick = () => { $('watch').blur(); start('demo'); }; $('swap').onclick = (e) => { setBoard(r.board === 'street' ? 'longboard' : 'street'); e.target.blur(); }; $('mute').onclick = (e) => { mute(); e.target.blur(); }; $('pause').onclick = (e) => { pause(); e.target.blur(); }; $('resume').onclick = () => pause(false); $('restart').onclick = () => { pause(false); restart(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play') pause(true); });
  setBoard(r.board); restart(); document.body.dataset.state = mode;

  function effects(dt) {
    const p = pos(), v = vel(), { N } = frame(r.d);
    if (r.state === 'grind') { fx.sparks(p, v, Math.random() < dt * 60 ? (r.rail.kind === 'ledge' || r.rail.kind === 'curb' ? 2 : 5) : 0); fx.glows.push([p, 0.5, [0.9, 0.42, 0.1]]); }
    if (r.state === 'ride' && r.slide > 0.45 && r.v > 5) fx.smoke(mad(p, N, rand(-0.3, 0.3)), v, Math.random() < dt * 50 ? 2 : 0, 0.26);
    for (const c of W.near(r.d, 1, 3)) for (const e of c.emit) {
      const q = () => at(e.d, e.s, e.h || CURB); if (e.type === 'hydrant' && e.open) { const o = q(), k = frame(e.d).N, s = -Math.sign(e.s); o[1] += 0.42; if (Math.random() < dt * 60) { fx.water(o, [k[0] * s * 3.2, 5.2, k[2] * s * 3.2], 4, 0.55, 0.06); fx.water([o[0], o[1] + 0.3, o[2]], [0, 7.5, 0], 2, 0.7, 0.06); } }
      else if (e.type === 'sprinkler') { if (Math.random() < dt * 45) { const o = q(), a = Math.sin(time * 1.3 + e.d) * 1.6 + 1.57; o[1] += 0.12; const { T: t, N: n } = frame(e.d); fx.water(o, add(add(mul(t, Math.cos(a) * 3.8), mul(n, -Math.sign(e.s) * Math.sin(a) * 2)), [0, 4.2, 0]), 3, 0.3, 0.022); } }
      else if (e.type === 'steam' && Math.random() < dt * 9) fx.add(at(e.d + rand(-0.6, 0.6), e.s + rand(-0.5, 0.5), 0.1), [rand(-0.2, 0.2), rand(0.7, 1.3), rand(-0.2, 0.2)], 0.3, [0.6, 0.55, 0.6, 0.13], rand(1.6, 2.8), { grow: 0.5 });
    }
    // Faint wind streaks past the camera once the pace picks up.
    if (r.v > 11 && mode !== 'title' && Math.random() < dt * (r.v - 9) * 5) { const k = Math.random() < 0.5 ? -1 : 1; fx.add(at(r.d + rand(8, 18), r.s + k * rand(1.8, 4.5), rand(0.3, 3.2)), mul(v, -0.5), 0.007, [1, 1, 1, 0.2], 0.45, { str: 0.13 }); }
    fx.update(dt);
  }
  const emptyIn = () => ({ steer: 0, push: true, brake: false, jump: false, spin: 0, manual: false, grab: false, tricks: [] });
  function step(dt) {
    time += dt; hit *= Math.exp(-2.5 * dt); const human = inp.read(r), i = mode === 'play' ? human : mode === 'demo' ? pilot.read(r, W, T, dt) : pilot.read(r, W, T, dt) || emptyIn();
    for (const t of i.tricks) r.start(t); r.crouch += ((r.charge > 0 ? 0.45 + 0.55 * r.charge : r.land + (r.slide > 0.4 ? 0.35 : 0)) - r.crouch) * (1 - Math.exp(-14 * dt)); r.update(dt, i, W); T.update(dt, r, W); effects(dt);
    if (cycle >= 0 && (cycle += dt) > 25) { cycle = 0; restart((Math.floor(r.d / ZONE) + 1) * ZONE + 70); }
  }
  let last = performance.now(), acc = 0, frames = 0; const errs = [];
  function draw() {
    const pal = palette(r.d + 30), o = pos(), { T: tn, N } = frame(r.d); B.clear(); if (r.safe <= 0 || r.safe > 2.3 || r.state === 'bail' || mode === 'title' || Math.sin(time * 26) > -0.55 || r.dist < 40) body.draw(B, r, tn, N, time);
    const feet = []; for (const p of T.peds) if (p.d < r.d + 130) { const q = at(p.d, p.s, Math.abs(p.s) > 7 ? CURB : 0.01); feet.push(q); const f = frame(p.d); const F = p.cross ? mul(f.N, p.cross) : mul(f.T, p.dir); person(B, p, [q[0] - o[0], q[1] - o[1], q[2] - o[2]], norm(p.hit ? [F[0], 0, F[2]] : F), time); }
    if (r.gnd && o[1] - r.gnd.y < 0.5 && r.state !== 'bail') { const q = o.slice(); q[1] = r.gnd.y; q.T = [tn[0], tn[2]]; feet.push(q); }
    for (const c of T.cars) { if (!c.pos) continue; const dim = 0.35 + pal.lamp; for (const s of [-0.68, 0.68]) { const h = (z, y, q) => add(add(add(c.pos, mul(c.F, z)), mul(c.R, s * q)), [0, y, 0]); if (c.dir < 0) fx.glows.push([h(c.L + 0.1, 0.62, 1), 0.55 + 0.35 * pal.lamp, [1.1 * dim, 0.95 * dim, 0.7 * dim]]); else fx.glows.push([h(-c.L - 0.1, 0.72, 1), c.brake ? 0.7 : 0.38, c.brake ? [1.8, 0.08, 0.04] : [0.8 * dim, 0.03, 0.02]]); } }
    if (pal.lamp > 0.1) for (const c of W.live.values()) for (const l of c.lamps || []) fx.glows.push([at(l[0], l[1], 6.9), 1.5, [0.75 * pal.lamp, 0.45 * pal.lamp, 0.2 * pal.lamp]]);
    cam.update(Math.min(0.1, draw.dt || 0.016), r, time, mode === 'title'); const g = r.gnd ? r.gnd.y : o[1], e = cam.eye;
    R.render({ d: r.d, time, world: W, cars: T.cars.filter((c) => c.pos), cones: T.cones || [], feet, origin: o, builder: B, cam, pal, fx, rush: mode === 'title' ? 0 : clamp((r.v - 8) / 12), hit, blob: [o[0] - e[0], g - e[1], o[2] - e[2], clamp(1 - (o[1] - g) * 0.6)] });
    hud.update(r, zoneAt(r.d));
  }
  function loop(now) {
    const ms = Math.max(now - last, 0.5); last = now; const dt = Math.min(ms / 1000, 0.1);
    try { if (!paused) { acc += dt; let n = 0; while (acc >= 1 / 120 && n++ < 12) { step(1 / 120); acc -= 1 / 120; } if (n > 12) acc = 0; W.update(r.d); snd.frame(dt, r, zoneAt(r.d), time); draw.dt = dt; draw(); frames++; if (R.quality > 0.5) R.adapt(ms); } } catch (e) { errs.push(String(e.stack || e)); console.error(e); if (errs.length > 3) return fail(e); }
    requestAnimationFrame(loop);
  }
  window.__ES = { rider: r, world: W, traffic: T, renderer: R, cam, pilot, boards: BOARDS, errors: errs, start, restart, setBoard, input: inp, get state() { return { mode, paused, rider: r.state, d: r.d, s: r.s, speed: r.v, score: r.score, dist: r.dist, frames, time }; }, get zone() { return ZONES[zoneAt(r.d)].id; }, get board() { return r.board; }, get encounters() { return T.count; }, get tricks() { return r.stats; }, glError: () => R.gl.getError(),
    /** Advance the simulation without drawing, for tests. */
    sim(sec) { for (let i = 0; i < sec * 120; i++) { step(1 / 120); if (i % 20 === 0) W.update(r.d); } W.update(r.d, true); cam.reset(); }, draw };
  R.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); location.reload(); });
  requestAnimationFrame(loop);
}
try { boot(); } catch (e) { fail(e); }
