// The endless road: a centre line, a downhill profile, and four zones that loop forever.
import { mix, ss, mod, clamp, norm, lerp3 } from './math.js';

export const ZONE = 720, LOOP = ZONE * 4, ROAD = 7, WALK = 10.6, CURB = 0.15;
export const ZONES = [
  { id: 'suburbs', name: 'Suburban Hills', grade: 0.105 },
  { id: 'strip', name: 'Strip Mall District', grade: 0.07 },
  { id: 'downtown', name: 'Downtown', grade: 0.08 },
  { id: 'waterfront', name: 'Sunset Waterfront', grade: 0.035 },
];
// Light, sky and fog per zone (linear HDR).
const PAL = [
  { dir: [-0.62, 0.62, -0.5], sun: [3.5, 3.05, 2.35], amb: [0.42, 0.55, 0.78], zen: [0.09, 0.27, 0.68], hor: [0.58, 0.76, 0.95], glow: [0.7, 0.55, 0.35], fog: 330, lamp: 0, city: 0.0, exp: 0.92, cloud: 0.75 },
  { dir: [-0.6, 0.42, -0.68], sun: [3.7, 2.75, 1.75], amb: [0.44, 0.48, 0.62], zen: [0.12, 0.28, 0.6], hor: [0.85, 0.77, 0.68], glow: [1.0, 0.62, 0.3], fog: 320, lamp: 0.12, city: 0.45, exp: 0.9, cloud: 0.6 },
  { dir: [-0.3, 0.3, -0.9], sun: [2.3, 1.25, 0.95], amb: [0.3, 0.32, 0.56], zen: [0.05, 0.07, 0.25], hor: [0.62, 0.36, 0.47], glow: [1.2, 0.5, 0.35], fog: 270, lamp: 1, city: 1, exp: 1.12, cloud: 0.7 },
  { dir: [0.42, 0.2, -0.88], sun: [4.3, 2.15, 0.85], amb: [0.44, 0.37, 0.5], zen: [0.13, 0.2, 0.46], hor: [1.15, 0.6, 0.32], glow: [1.8, 0.85, 0.3], fog: 390, lamp: 0.5, city: 0.8, exp: 0.86, cloud: 0.9 },
];
export const zoneAt = (d) => Math.floor(mod(d, LOOP) / ZONE);
/** Blend towards the next zone over the last stretch of each one. */
export function blend(d) {
  const z = mod(d, LOOP) / ZONE, i = Math.floor(z);
  return { i, j: (i + 1) % 4, t: ss(0.86, 1, z - i) };
}
export function palette(d) {
  const { i, j, t } = blend(d), a = PAL[i], b = PAL[j], o = {};
  for (const k in a) o[k] = typeof a[k] === 'number' ? mix(a[k], b[k], t) : lerp3(a[k], b[k], t);
  o.dir = norm(o.dir);
  return o;
}
export function grade(d) {
  const { i, j, t } = blend(d);
  return mix(ZONES[i].grade, ZONES[j].grade, t) + mix(1, 0.45, i === 3 ? 1 : 0) * 0.034 * Math.sin((d / LOOP) * Math.PI * 2 * 22);
}
const TABLE = new Float64Array(LOOP + 1);
for (let k = 0; k < LOOP; k++) TABLE[k + 1] = TABLE[k] - grade(k + 0.5);
export function height(d) {
  const n = Math.floor(d / LOOP), m = d - n * LOOP, i = Math.min(Math.floor(m), LOOP - 1);
  return n * TABLE[LOOP] + mix(TABLE[i], TABLE[i + 1], m - i);
}
export const cx = (d) => 42 * Math.sin(d * 0.0072) + 13 * Math.sin(d * 0.0171 + 1);
export const cxd = (d) => 0.3024 * Math.cos(d * 0.0072) + 0.2223 * Math.cos(d * 0.0171 + 1);
export const curve = (d) => -0.002177 * Math.sin(d * 0.0072) - 0.0038 * Math.sin(d * 0.0171 + 1);
/** Horizontal tangent T and right-hand normal N at d. arc is metres of road per metre of d. */
export function frame(d) {
  const k = cxd(d), arc = Math.hypot(1, k);
  return { T: [k / arc, 0, -1 / arc], N: [1 / arc, 0, k / arc], arc };
}
export function world(d, s, h = 0) {
  const { N } = frame(d);
  return [cx(d) + N[0] * s, height(d) + h, -d + N[2] * s];
}
/** Distance to the nearest intersection centre: one every 240 m, at 120 + 240n. */
export const CROSS = 240;
export const crossDist = (d) => mod(d, CROSS) - 120;
export { clamp };
