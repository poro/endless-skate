// People: the rider (two outfits, two boards) plus pedestrians, dogs, cyclists and scooters.
import { add, sub, mul, mad, cross, norm, rotate, ik, clamp, mix, ss, ease } from './math.js';
const SKIN = [[0.62, 0.36, 0.24], [0.3, 0.16, 0.1], [0.75, 0.5, 0.37], [0.45, 0.25, 0.15]], RUB = [0.03, 0.03, 0.033, 0.3], WHT = [0.82, 0.8, 0.76, 0.3], MET = [0.55, 0.55, 0.58, 0.8];
const KIT = {
  street: { top: [0.5, 0.035, 0.04], sleeve: [0.8, 0.74, 0.62], cuff: [0.5, 0.035, 0.04], trim: [0.85, 0.8, 0.7], leg: [0.045, 0.085, 0.19], shoe: [0.03, 0.03, 0.035], hat: [0.02, 0.3, 0.33], hand: SKIN[0], loose: 1.12, hood: 1, art: 1 },
  longboard: { top: [0.02, 0.32, 0.34], sleeve: [0.02, 0.2, 0.23], cuff: [0.95, 0.72, 0.1], art: 1, trim: [0.95, 0.72, 0.1], leg: [0.035, 0.037, 0.045], shoe: [0.75, 0.74, 0.7], hat: [0.88, 0.88, 0.86], hand: [0.03, 0.03, 0.035], loose: 0.96 },
};
export function drawBoard(b, o, F, R, U, type) {
  b.at(o, R, U, F); const lb = type === 'longboard', L = lb ? 0.58 : 0.47, W = lb ? 0.14 : 0.126, h = lb ? 0.122 : 0.112, n = 16, edge = lb ? [0.75, 0.4, 0.12] : [0.55, 0.33, 0.16], grip = [0.035, 0.035, 0.038], art = lb ? [0.02, 0.45, 0.5] : [0.85, 0.12, 0.2], P = [];
  for (let i = 0; i <= n; i++) { const z = (i / n) * 2 - 1, az = Math.abs(z); const w = lb ? W * (1 - 0.72 * Math.pow(ss(0.45, 1, az), 1.1)) * (az > 0.995 ? 0.6 : 1) : W * Math.sqrt(Math.max(0.05, 1 - ss(0.72, 1.02, az) ** 1.6)), y = h + (lb ? 0.012 * (az * az) : 0.062 * ss(0.62, 1, az) ** 1.2 * 1.05); P.push([z * L, w, y]); }
  for (let i = 0; i < n; i++) { const [z0, w0, y0] = P[i], [z1, w1, y1] = P[i + 1], c = lb && Math.abs(i - 7.5) < 1 ? [0.9, 0.7, 0.2] : grip;
    b.quad([-w0, y0, z0], [w0, y0, z0], [w1, y1, z1], [-w1, y1, z1], c, 18); b.quad([-w0, y0 - 0.014, z0], [w0, y0 - 0.014, z0], [w1, y1 - 0.014, z1], [-w1, y1 - 0.014, z1], i % 4 < 2 ? art : [0.92, 0.75, 0.2], 0);
    for (const s of [-1, 1]) b.quad([s * w0, y0 - 0.014, z0], [s * w1, y1 - 0.014, z1], [s * w1, y1, z1], [s * w0, y0, z0], edge, 16); }
  const r = lb ? 0.044 : 0.037, tz = lb ? 0.43 : 0.25, wc = lb ? [1, 0.42, 0.05, 0.5] : [0.9, 0.88, 0.8, 0.5];
  for (const z of [-tz, tz]) { b.tube([-0.1, r + 0.006, z], [0.1, r + 0.006, z], 0.016, 0.016, MET, 13, 6); b.box(0, r, z, 0.055, h - r - 0.012, 0.06, MET, 13); for (const s of [-1, 1]) { b.tube([s * 0.082, r, z], [s * 0.136, r, z], r, r, wc, 0, 10); b.tube([s * 0.136, r, z], [s * 0.139, r, z], r * 0.4, r * 0.4, MET, 13, 6); } }
}
export class RiderBody {
  constructor() { this.arm = [0, 0]; }
  draw(b, r, T, N, time) {
    const K = KIT[r.board], lb = r.board === 'longboard', up = [0, 1, 0], bail = r.state === 'bail';
    let F = norm(add(mul(T, Math.cos(r.a)), mul(N, Math.sin(r.a)))), R = norm(cross(F, up)); F = norm([F[0], bail ? 0 : r.pitch, F[2]]); let U = cross(R, F);
    const air = r.state === 'air', grind = r.state === 'grind', lean = r.lean * (r.state === 'ride' ? 1 : 0.6);
    const LU = rotate(U, F, lean), LR = rotate(R, F, lean);
    // Body yaw: spins turn rider and board together; slides turn both most of the way.
    const sy = r.yaw + r.slide * r.slideDir * 1.25 * (r.state === 'ride' ? 1 : 0), O = [0, 0, 0]; let BF = rotate(F, U, -sy), BR = rotate(R, U, -sy);
    if (r.manual) { const p = 0.3 + r.bal * 0.1; const f = rotate(BF, BR, p); this.mU = rotate(U, BR, p); this.mF = f; }
    let dF = r.manual ? this.mF : BF, dU = r.manual ? this.mU : rotate(U, BF, lean * 0.35 * Math.cos(sy)), dR = cross(dF, dU);
    if (r.byaw) { dF = rotate(dF, dU, -r.byaw); dR = cross(dF, dU); } if (grind && r.grindKind === 'Nosegrind') { dU = rotate(dU, dR, -0.2); dF = rotate(dF, dR, -0.2); } if (r.roll) { dU = rotate(dU, dF, r.roll); dR = cross(dF, dU); }
    const popK = air && r.lastOllie ? ss(0.22, 0.02, r.air) * 0.55 : 0; if (popK) { dU = rotate(dU, dR, popK); dF = rotate(dF, dR, popK); }
    const flip = r.trick ? Math.sin(clamp(r.trickT) * Math.PI) : 0, lift = air ? 0.1 * ss(0, 0.2, r.air) : 0, gh = grind ? (r.grindKind === 'Boardslide' ? -0.07 : -0.035) : 0;
    let bo = mad(O, U, lift + gh + (r.manual ? 0.1 : 0) - flip * 0.02), rot = null;
    if (bail) { const l = r.loose, o = add(add(mul(F, l.x), mul(R, l.h)), mul(up, l.y)); drawBoard(b, o, rotate(F, up, l.a), rotate(R, up, l.a), up, r.board); }
    else { if (r.roll || flip) { bo = mad(bo, U, 0.06); const c = mad(bo, U, 0.06); bo = mad(c, dU, -0.06); } drawBoard(b, bo, dF, dR, dU, r.board); }
    const S = 1.06, H = lb ? 0.125 : 0.117, sq = clamp(0.3 + r.crouch * 0.75 + (air ? 0.12 : 0)), tuck = r.tuck * (lb ? 1 : 0.45), g = r.grabK, p = r.pushT ? r.pushT % 1 : 0, pk = r.pushing ? ss(0, 0.12, p) * ss(0.95, 0.75, p) : 0;
    const Q = (f, s, u) => mad(mad(mad(O, BF, f * S), LR.map((v, k) => (Math.abs(sy) < 0.01 ? v : BR[k])), s * S), LU, u * S);
    const base = lift + (r.manual ? 0.1 : 0) + flip * 0.2 + gh, fz = lb ? 0.32 : 0.285;
    let foot = [Q(fz, 0, H + base + (r.manual ? 0.1 : 0) + popK * 0.18), Q(-fz, 0, H + base - (r.manual ? 0.05 : 0))], toe = [norm(add(BR, mul(BF, lb ? 0.75 : 0.3))), norm(mad(BR, BF, lb ? 0.4 : -0.05))];
    if (pk > 0.01) { const sw = ss(0.15, 0.6, p), f = mix(0.32, -0.62, sw); const t = Q(f, 0.24, 0.02 + 0.2 * (ss(0.6, 0.8, p) + ss(0.2, 0.05, p))); foot[1] = foot[1].map((v, k) => mix(v, t[k], pk)); toe[1] = norm(toe[1].map((v, k) => mix(v, BF[k], pk))); toe[0] = norm(toe[0].map((v, k) => mix(v, BF[k], pk * 0.8))); }
    const bob = Math.sin(time * 9) * 0.006 * Math.min(1, r.v / 10), hip = 0.93 - 0.33 * sq - 0.2 * tuck - 0.13 * g - 0.09 * r.slide - pk * 0.03 + bob - (air ? 0.13 : 0) + base - flip * 0.14;
    let pel = Q(-0.03 - r.manual ? -0.09 : -0.02, -0.06 - 0.12 * sq + r.slide * 0.13 * -r.slideDir * 0, Math.max(hip, 0.45 + base)); const fw = 0.22 * tuck + 0.12 * sq + 0.14 * pk + 0.1 * g;
    let neck = mad(mad(mad(pel, LU, (0.52 - 0.12 * tuck - 0.07 * sq - 0.05 * g) * S), BF, (0.05 + fw) * S), BR, (0.05 + 0.15 * sq + 0.1 * g) * S);
    let face = norm(add(mul(F, 1), mul(LU, -0.05 - 0.15 * sq))), hipSide = norm(add(mul(BF, 1 - 0.5 * pk), mul(BR, -0.35 - 0.6 * pk))), side = norm(add(mul(BF, 0.62 - 0.3 * pk - 0.25 * tuck), mul(BR, -0.8))); const chest = norm(cross(side, LU)), sgn = chest[0] * BR[0] + chest[2] * BR[2] < 0 ? -1 : 1;
    const swing = Math.sin(time * 3) * 0.025, wide = clamp(0.35 + 0.55 * (air ? 1 : 0) + 0.3 * r.slide + 0.35 * (r.manual ? 1 : 0) + 0.45 * (grind ? 1 : 0) + Math.abs(lean) * 0.6);
    // Arms out for balance: lead hand a little higher, elbows soft, both rising with effort.
    const reach = 0.55 + 0.1 * wide, rise = -0.44 + 0.4 * wide, front = mul(chest, sgn);
    let hand = [mad(mad(mad(neck, side, reach), LU, rise + 0.08 + swing + lean * 0.35), front, 0.17), mad(mad(mad(neck, side, -reach), LU, rise - 0.03 - swing - lean * 0.35), front, 0.12)];
    if (tuck > 0.02) { const back = [mad(mad(pel, BF, -0.18), BR, 0.13), mad(mad(pel, BF, -0.2), BR, -0.15)]; const t = lb ? tuck * 0.9 : 0; hand = hand.map((h, i) => h.map((v, k) => mix(v, back[i][k] + LU[k] * 0.12, t))); }
    if (pk > 0.02) { const a = Math.sin(p * 6.28); hand[0] = mad(hand[0], BF, -0.25 * a * pk); hand[1] = mad(hand[1], BF, 0.3 * a * pk); }
    if (g > 0.02) { const t = r.grab === 2 || r.lastGrab === 2 ? Q(0.05, -0.12, H + base) : Q(-0.02, 0.13, H + base), i = (r.grab || r.lastGrab) === 2 ? 0 : 1; hand[i] = hand[i].map((v, k) => mix(v, t[k], g)); } if (r.grab) r.lastGrab = r.grab;
    if (r.slide > 0.5 && lb) hand[1] = hand[1].map((v, k) => mix(v, mad(mad(O, F, -0.35), R, 0.55 * -r.slideDir)[k] + 0.05 * up[k], (r.slide - 0.5) * 1.2));
    if (bail) {
      // Tumble: the whole figure rolls forward, limbs loose, then ends up sat on the tarmac.
      const t = r.bailT, a = -Math.min(t * 7.2, 6.28 + 0.9 * 0) * ss(0, 0.1, t), c = [0, 0.28 + 0.25 * ss(0.9, 0, t), 0], sit = ss(0.85, 1.2, t), stand = ss(1.4, 1.75, t), rr = (v) => add(rotate(sub(v, [0, 0.75, 0]), R, a), add(c, [0, mix(0.05, 0.18, sit), 0]));
      const fl = (i) => Math.sin(t * 11 + i * 1.9) * 0.22 * (1 - sit); pel = rr([0, 0.75, 0]); neck = rr(mad(mad([0, 1.22, 0], F, 0.18 + fl(1) * 0.4), R, fl(2) * 0.3)); foot = [rr(add(mul(F, 0.55 + fl(3)), add(mul(R, -0.2), [0, 0.58, 0]))), rr(add(mul(F, 0.42 + fl(4)), add(mul(R, 0.24), [0, 0.5 + fl(5), 0])))]; hand = [rr(add(mul(F, -0.2 + fl(6) * 2), add(mul(R, -0.5), [0, 0.95 + fl(7), 0]))), rr(add(mul(F, -0.2 + fl(8) * 2), add(mul(R, 0.5), [0, 0.95 + fl(9), 0])))]; toe = [rotate(F, R, a + 0.9), rotate(F, R, a + 0.9)]; side = hipSide = mul(R, -1); face = rotate(F, R, a); BR = rotate(F, R, a); if (stand) { pel[1] += stand * 0.5; neck[1] += stand * 0.5; }
      foot.forEach((f) => (f[1] = Math.max(f[1], 0.05))); hand.forEach((f) => (f[1] = Math.max(f[1], 0.05)));
    }
    this.figure(b, { pel, neck, foot, toe, hand, side, hipSide, face, front: bail ? BR : front, K, S, helmet: lb, time, v: r.v });
  }
  figure(b, { pel, neck, foot, toe, hand, side, hipSide = side, face, front, K, S, helmet, v = 0, time = 0 }) {
    const C = (c, g = 0.15) => [...c.slice(0, 3), g], w = K.loose, up = norm(sub(neck, pel)), L = b;
    for (const i of [0, 1]) {
      const k = i ? -1 : 1, hp = mad(mad(pel, hipSide, 0.1 * k * S), up, -0.02), an = mad(foot[i], [0, 1, 0], 0.09), q = ik(hp, an, 0.44 * S, 0.44 * S, add(mul(toe[i], 1), mul(hipSide, 0.42 * k)));
      L.limb(hp, q.joint, 0.088 * w, 0.066 * w, C(K.leg), 18, 9); L.limb(q.joint, mad(q.end, up, 0.01), 0.066 * w, 0.058 * w * (w > 1 ? 1.12 : 1), C(K.leg), 18, 9); L.blob(q.joint, [0.068 * w, 0, 0], [0, 0.068 * w, 0], [0, 0, 0.068 * w], helmet ? C([0.02, 0.02, 0.022], 0.5) : C(K.leg), helmet ? 0 : 18, 8);
      const t = toe[i], n = [0, 1, 0], s = norm(cross(t, n)), f = foot[i]; b.at(f, s, cross(s, t), t); b.loft([[-0.09, 0.012, 0.09, 0.036], [-0.05, 0.012, 0.115, 0.043], [0.04, 0.012, 0.1, 0.046], [0.12, 0.012, 0.062, 0.05], [0.175, 0.014, 0.045, 0.034]], C(K.shoe, 0.35), 18, 10, 0.7, 0.8); b.box(0, -0.004, 0.04, 0.092, 0.02, 0.26, WHT);
      const sh = mad(mad(neck, side, 0.17 * k * S), up, -0.075 * S), a = ik(sh, hand[i], 0.285 * S, 0.27 * S, add(mul(front, -0.45), [0, -0.9, 0]));
      const sl = C(K.sleeve || K.top), sp = (p, q, c, n = 8) => L.blob(p, [q, 0, 0], [0, q, 0], [0, 0, q], c, 18, n), hd = norm(sub(a.end, a.joint)), pal = norm(cross(hd, [0, 1, 0]));
      L.limb(sh, a.joint, 0.06 * w, 0.049 * w, sl, 18, 9); L.limb(a.joint, a.end, 0.049 * w, 0.037 * w, sl, 18, 9); sp(a.joint, 0.05 * w, sl); sp(sh, 0.068 * w, sl, 10); L.limb(mad(a.end, hd, -0.05), mad(a.end, hd, 0.005), 0.044 * w, 0.041 * w, C(K.cuff || K.top), 18, 9);
      const hc = C(K.hand), cen = mad(a.end, hd, 0.05); L.blob(cen, mul(hd, 0.05), mul(pal, 0.036), mul(cross(hd, pal), 0.022), hc, 0, 8); L.limb(mad(cen, hd, 0.02), mad(mad(cen, hd, 0.075), [0, 1, 0], -0.012), 0.024, 0.014, hc, 0, 6); L.limb(cen, mad(mad(cen, hd, 0.03), front, 0.045), 0.013, 0.01, hc, 0, 5);
    }
    // Torso as a rounded loft from hips to shoulders.
    const fr = norm(cross(up, side)); b.at(pel, side, fr, up); const h = Math.hypot(...sub(neck, pel)); const rg = (z, d, wd) => [z, -d, d, wd]; b.loft([rg(-0.09, 0.1 * w, 0.132 * w), rg(-0.04, 0.108 * w, 0.14 * w), rg(h * 0.3, 0.098 * w, 0.13 * w), rg(h * 0.7, 0.115 * w, 0.168 * w), rg(h * 0.88, 0.095, 0.17), rg(h, 0.055, 0.075)], C(K.top), 18, 16, 0.75, 1); b.loft([rg(-0.1, 0.103 * w, 0.135 * w), rg(-0.055, 0.106 * w, 0.138 * w)], C(K.cuff ? K.top.map((v) => v * 0.6) : K.top), 18, 16, 0.75, 1);
    b.at(pel, hipSide, norm(cross(up, hipSide)), up); b.loft([rg(-0.16, 0.085, 0.125), rg(-0.06, 0.1, 0.142), rg(0.0, 0.09, 0.125)], C(K.leg), 18, 14, 0.75, 1); b.at(pel, side, fr, up);
    if (K.art) {
      // Back print: a ring and bolt, laid just proud of the cloth.
      const B = fr[0] * front[0] + fr[1] * front[1] + fr[2] * front[2] > 0 ? -1 : 1, z = B * 0.119 * w, y = h * 0.52, q = (x0, y0, x1, y1, x2, y2, x3, y3) => b.quad([x0, z, y + y0], [x1, z, y + y1], [x2, z, y + y2], [x3, z, y + y3], C(K.trim), 18);
      for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.2832, e = ((i + 1) / 14) * 6.2832, c = Math.cos, n = Math.sin; q(c(a) * 0.066, n(a) * 0.066, c(e) * 0.066, n(e) * 0.066, c(e) * 0.084, n(e) * 0.084, c(a) * 0.084, n(a) * 0.084); }
      q(0.022, 0.05, -0.012, 0.05, -0.034, -0.004, 0.0, -0.004); q(0.034, 0.008, -0.002, 0.008, -0.024, -0.052, -0.016, -0.052);
    } else b.loft([rg(h * 0.5, 0.113 * w, 0.157 * w), rg(h * 0.62, 0.121 * w, 0.171 * w)], C(K.trim), 18, 14, 0.75, 1);
    L.limb(mad(neck, up, -0.03), mad(neck, up, 0.07), 0.05, 0.047, C(K.skin || SKIN[0]), 0, 8, false);
    const hu = norm(add(mul(up, 0.35), [0, 0.65, 0])), hs = norm(cross(face, hu)), hf = cross(hu, hs), c = mad(mad(neck, hu, 0.165), hf, 0.02), Z = (a, r) => mul(a, r), sk = C(K.skin || SKIN[0]);
    L.blob(c, Z(hs, 0.082), Z(hu, 0.112), Z(hf, 0.096), sk, 0, 14); L.blob(mad(mad(c, hf, 0.095), hu, -0.012), Z(hs, 0.014), Z(hu, 0.022), Z(hf, 0.018), sk, 0, 6); for (const k of [-1, 1]) { L.blob(mad(mad(mad(c, hf, 0.083), hu, 0.02), hs, 0.032 * k), Z(hs, 0.014), Z(hu, 0.01), Z(hf, 0.01), [0.02, 0.02, 0.025, 0.8], 0, 6); L.blob(mad(c, hs, 0.082 * k), Z(hs, 0.012), Z(hu, 0.026), Z(hf, 0.018), sk, 0, 6); }
    if (helmet) { L.blob(mad(mad(c, hu, 0.035), hf, -0.018), Z(hs, 0.112), Z(hu, 0.11), Z(hf, 0.135), [...K.hat, 0.92], 10, 14); L.limb(mad(mad(c, hu, 0.035), hf, -0.14), mad(mad(c, hu, 0.05), hf, -0.19), 0.06, 0.012, [...K.hat, 0.9], 10, 8); for (const k of [-1, 1]) L.limb(mad(mad(c, hs, 0.108 * k), hf, 0.06), mad(mad(c, hs, 0.108 * k), hf, -0.09), 0.014, 0.014, C(K.trim, 0.6), 0, 5); b.at(mad(c, hf, 0.075), hs, hu, hf); b.loft([[-0.03, -0.022, 0.045, 0.098], [0.022, -0.02, 0.042, 0.082], [0.036, -0.01, 0.034, 0.06]], RUB, 12, 12, 0.7, 1); }
    else if (K.art) { L.blob(mad(mad(c, hu, 0.05), hf, -0.018), Z(hs, 0.092), Z(hu, 0.106), Z(hf, 0.104), C(K.hat), 18, 14); L.blob(mad(mad(c, hu, 0.1), hf, -0.07), Z(hs, 0.06), Z(hu, 0.05), Z(hf, 0.07), C(K.hat), 18, 10); L.limb(mad(mad(c, hu, 0.012), hf, -0.012), mad(mad(c, hu, 0.062), hf, -0.016), 0.103, 0.1, C(K.hat.map((x) => x * 0.62)), 18, 16, false); L.blob(mad(mad(c, hf, -0.06), hu, -0.04), Z(hs, 0.07), Z(hu, 0.06), Z(hf, 0.04), [0.05, 0.028, 0.016], 18, 10); }
    else { L.blob(mad(mad(c, hu, 0.045), hf, -0.016), Z(hs, 0.092), Z(hu, 0.092), Z(hf, 0.102), C(K.hat), 18, 13); L.blob(mad(mad(c, hu, 0.028), hf, -0.01), Z(hs, 0.097), Z(hu, 0.024), Z(hf, 0.107), C(K.hat.map((x) => x * 0.8)), 18, 13); L.blob(mad(mad(c, hf, -0.07), hu, -0.045), Z(hs, 0.066), Z(hu, 0.055), Z(hf, 0.035), [0.06, 0.035, 0.02], 18, 8); }
    if (K.hood || (!K.art && w > 1.05)) L.blob(mad(mad(neck, fr, -0.1 * Math.sign(fr[0] * front[0] + fr[1] * front[1] + fr[2] * front[2] || 1)), up, -0.015), Z(side, 0.125), Z(up, 0.07), Z(fr, 0.065), C(K.top.map((x) => x * 0.8)), 18, 12);
  }
}
const TOPS = [[0.75, 0.2, 0.15], [0.12, 0.3, 0.5], [0.8, 0.75, 0.65], [0.15, 0.35, 0.2], [0.65, 0.42, 0.08], [0.3, 0.12, 0.35], [0.05, 0.05, 0.06]], LEGS = [[0.06, 0.09, 0.18], [0.2, 0.17, 0.13], [0.04, 0.04, 0.045], [0.3, 0.3, 0.32]];
const fig = new RiderBody();
/** A pedestrian, cyclist or scooter rider at o heading F. */
export function person(b, p, o, F, time) {
  const R = norm(cross(F, [0, 1, 0])), U = [0, 1, 0], at = (f, s, u) => mad(mad(mad(o, F, f), R, s), U, u), k = p.seed, K = { top: TOPS[k % 7], trim: TOPS[(k + 3) % 7], leg: LEGS[k % 4], shoe: [0.05, 0.05, 0.05], hat: [[0.05, 0.03, 0.02], [0.3, 0.16, 0.06], [0.02, 0.02, 0.02], [0.45, 0.3, 0.14]][k % 4], hand: SKIN[k % 4], skin: SKIN[k % 4], loose: 0.98 + (k % 3) * 0.06 }, side = mul(R, -1);
  if (p.kind === 'bike') {
    const c = [0.7, 0.1 + (k % 3) * 0.25, 0.08, 0.8], w = time * p.speed * 3; for (const z of [-0.52, 0.52]) { for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283, e = ((i + 1) / 14) * 6.283; b.limb(at(z + Math.cos(a) * 0.33, 0, 0.34 + Math.sin(a) * 0.33), at(z + Math.cos(e) * 0.33, 0, 0.34 + Math.sin(e) * 0.33), 0.02, 0.02, RUB, 0, 5, false); if (i % 2) b.limb(at(z, 0, 0.34), at(z + Math.cos(a + w) * 0.32, 0, 0.34 + Math.sin(a + w) * 0.32), 0.004, 0.004, MET, 13, 3, false); } }
    for (const [x, y, z, q] of [[-0.52, 0.34, -0.12, 0.3], [-0.12, 0.3, -0.24, 0.86], [-0.12, 0.3, 0.36, 0.84], [-0.2, 0.78, 0.36, 0.84], [-0.52, 0.34, -0.2, 0.78], [0.52, 0.34, 0.33, 0.98]]) b.limb(at(x, 0, y), at(z, 0, q), 0.02, 0.02, c, 10, 6); b.limb(at(0.36, -0.24, 1.0), at(0.36, 0.24, 1.0), 0.014, 0.014, RUB, 0, 5); b.blob(at(-0.25, 0, 0.9), mul(R, 0.07), mul(U, 0.03), mul(F, 0.13), RUB, 0, 8);
    const a = time * 5.5, ft = (e) => at(-0.1 + Math.cos(a + e) * 0.16, e ? 0.1 : -0.1, 0.2 + 0.1 + Math.sin(a + e) * 0.16); fig.figure(b, { pel: at(-0.24, 0, 0.98), neck: at(0.08, 0, 1.44), foot: [ft(0), ft(3.14)], toe: [F, F], hand: [at(0.35, -0.22, 1.03), at(0.35, 0.22, 1.03)], side, face: F, front: F, K, S: 1, helmet: true }); return;
  }
  if (p.kind === 'scooter') { for (const z of [-0.36, 0.42]) b.limb(at(z, -0.02, 0.1), at(z, 0.02, 0.1), 0.1, 0.1, RUB, 0, 12); b.limb(at(-0.38, 0, 0.13), at(0.32, 0, 0.13), 0.045, 0.045, RUB, 0, 6); b.limb(at(0.42, 0, 0.12), at(0.3, 0, 1.08), 0.022, 0.022, MET, 13, 6); b.limb(at(0.3, -0.22, 1.08), at(0.3, 0.22, 1.08), 0.016, 0.016, RUB, 0, 5); b.blob(at(0.42, 0, 0.9), mul(R, 0.035), mul(U, 0.035), mul(F, 0.03), [1, 0.95, 0.8, 5], 11, 6); fig.figure(b, { pel: at(-0.12, 0, 1.06), neck: at(-0.04, 0, 1.56), foot: [at(0.1, -0.04, 0.17), at(-0.2, 0.04, 0.17)], toe: [F, F], hand: [at(0.28, -0.2, 1.12), at(0.28, 0.2, 1.12)], side, face: F, front: F, K, S: 1, helmet: k % 2 }); return; }
  const w = (p.phase = (p.phase || k) + 0) + p.walk * 2.1, st = 0.3, f = (e) => { const a = w + e; return at(Math.sin(a) * st, e ? 0.09 : -0.09, 0.02 + Math.max(0, Math.cos(a)) * 0.13); }, jump = p.leap || 0;
  fig.figure(b, { pel: at(0, 0, 0.93 + Math.abs(Math.sin(w)) * 0.025 + jump), neck: at(0.03, 0, 1.46 + Math.abs(Math.sin(w)) * 0.025 + jump), foot: [f(0), f(3.14)].map((x) => mad(x, U, jump)), toe: [F, F], hand: jump ? [at(0.1, -0.4, 1.8), at(0.1, 0.4, 1.8)] : [at(Math.sin(w + 3.14) * 0.26, -0.24, 0.9), p.kind === 'dog' ? at(0.35, 0.24, 1.0) : at(Math.sin(w) * 0.26, 0.24, 0.9)], side, face: F, front: F, K, S: 1, helmet: false });
  if (p.kind === 'dog') { const c = [[0.35, 0.2, 0.08], [0.06, 0.05, 0.045], [0.75, 0.68, 0.55]][k % 3], D = (z, x, y) => at(1.15 + z, 0.42 + x, y), t = p.walk * 5; b.limb(D(-0.24, 0, 0.42), D(0.22, 0, 0.44), 0.1, 0.12, c, 18, 9); b.blob(D(0.42, 0, 0.62), mul(R, 0.075), mul(U, 0.08), mul(F, 0.1), c, 18, 9); b.limb(D(0.25, 0, 0.48), D(0.4, 0, 0.6), 0.08, 0.06, c, 18, 7); b.limb(D(0.46, 0, 0.59), D(0.58, 0, 0.57), 0.045, 0.032, c, 18, 7); b.blob(D(0.59, 0, 0.585), mul(R, 0.018), mul(U, 0.015), mul(F, 0.015), RUB, 0, 5); for (const e of [-1, 1]) { b.limb(D(0.37, e * 0.05, 0.67), D(0.35, e * 0.08, 0.77), 0.03, 0.008, c, 18, 5); for (const z of [-1, 1]) b.limb(D(z * 0.2, e * 0.065, 0.4), D(z * 0.2 + Math.sin(t + (e * z > 0 ? 0 : 3.14)) * 0.12, e * 0.065, 0.02), 0.038, 0.024, c, 18, 6); } b.limb(D(-0.24, 0, 0.48), D(-0.42, Math.sin(time * 12) * 0.08, 0.68), 0.03, 0.012, c, 18, 5); b.limb(at(0.35, 0.24, 1.0), D(0.27, 0, 0.55), 0.006, 0.006, [0.7, 0.1, 0.1], 0, 3); }
}
