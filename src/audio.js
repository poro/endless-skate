// Every sound is synthesized: rolling urethane, wood pops, grind scrape, horns, city air, chimes.
import { clamp } from './math.js';
export class Sound {
  constructor() { this.muted = false; }
  start() {
    if (this.c) { this.c.resume(); return; } const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; const c = (this.c = new AC()); this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 0.8; const k = c.createDynamicsCompressor(); this.out.connect(k).connect(c.destination);
    const N = c.sampleRate * 2, b = (this.buf = c.createBuffer(1, N, c.sampleRate)), d = b.getChannelData(0); for (let i = 0; i < N; i++) d[i] = Math.random() * 2 - 1;
    const loop = (type, f, q) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl).connect(g).connect(this.out); s.start(0, Math.random()); return { f: fl, g: g.gain, s: s.playbackRate }; };
    this.roll = loop('lowpass', 300, 1.2); this.hiss = loop('bandpass', 1800, 0.8); this.wind = loop('bandpass', 500, 0.5); this.grind = loop('bandpass', 2600, 5); this.grind2 = loop('bandpass', 950, 9); this.skid = loop('bandpass', 1500, 7); this.city = loop('lowpass', 170, 0.6); this.sea = loop('lowpass', 480, 0.4);
    this.clack = 0;
  }
  mute(m) { this.muted = m; if (this.c) this.out.gain.setTargetAtTime(m ? 0 : 0.8, this.c.currentTime, 0.05); }
  frame(dt, r, zone, time) {
    if (!this.c) return; const t = this.c.currentTime, S = (p, v, k = 0.05) => p.setTargetAtTime(v, t, k), on = r.state === 'ride' ? 1 : 0, v = r.v / 20, walk = r.kind === 'walk' || r.kind === 'pipe' || r.kind === 'ledge';
    S(this.roll.g, on * clamp(v) * 0.5); S(this.roll.f.frequency, 160 + v * 520 + (walk ? 220 : 0)); S(this.hiss.g, on * v * v * (walk ? 0.14 : 0.09)); S(this.wind.g, v * v * 0.13); S(this.wind.f.frequency, 350 + v * 700);
    const g = r.state === 'grind' ? 1 : 0, wood = r.rail && (r.rail.kind === 'ledge' || r.rail.kind === 'curb'); S(this.grind.g, g * (wood ? 0.12 : 0.34), 0.02); S(this.grind.f.frequency, (wood ? 1300 : 2500) + Math.sin(time * 31) * 260); S(this.grind2.g, g * 0.3, 0.02); S(this.skid.g, on * (r.slide > 0.3 ? r.slide * clamp(r.v / 9) * 0.5 : 0), 0.03); S(this.skid.f.frequency, 1050 + r.v * 45 + Math.sin(time * 47) * 90);
    S(this.city.g, zone === 0 ? 0.05 : zone === 3 ? 0.1 : 0.3, 1); S(this.sea.g, zone === 3 ? 0.07 + 0.05 * Math.sin(time * 0.6) : 0, 0.4);
    if (on && walk) { this.clack += r.v * dt; if (this.clack > 1.75) { this.clack = 0; this.hit(900, 0.07, 0.03); } }
    if (zone === 0 && Math.random() < dt * 0.5) { const f = 2600 + Math.random() * 1800; for (let i = 0; i < 3; i++) this.tone(f * (1 + i * 0.06), 0.06, 0.018, 'sine', i * 0.09, f * 1.25); }
  }
  tone(f, len, vol, type = 'sine', at = 0, to = f) { if (!this.c) return; const t = this.c.currentTime + at, o = this.c.createOscillator(), g = this.c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(this.out); o.start(t); o.stop(t + len + 0.02); }
  hit(f, vol, len, q = 1.5) { if (!this.c) return; const t = this.c.currentTime, s = this.c.createBufferSource(), fl = this.c.createBiquadFilter(), g = this.c.createGain(); s.buffer = this.buf; fl.type = 'bandpass'; fl.frequency.value = f; fl.Q.value = q; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(fl).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + len + 0.02); }
  pop() { this.hit(1500, 1.3, 0.06); this.hit(480, 1.1, 0.09, 3); this.tone(210, 0.08, 0.35, 'triangle', 0, 90); }
  land(k = 0.5) { this.hit(700, 0.6 + k, 0.08); this.hit(220, 1 + k, 0.13); this.tone(110, 0.11, 0.4, 'sine', 0, 55); }
  flip() { this.hit(2600, 0.16, 0.13, 3); }
  lock() { this.hit(3200, 0.7, 0.09, 8); this.tone(1450, 0.24, 0.07, 'triangle'); this.tone(2190, 0.18, 0.045, 'triangle'); }
  crash() { this.hit(300, 1.7, 0.3); this.hit(1100, 0.8, 0.16); this.tone(90, 0.25, 0.6, 'sine', 0, 38); }
  chime(n) { const b = 523 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16][Math.min(n, 7)] / 12); this.tone(b, 0.22, 0.09, 'triangle'); this.tone(b * 1.5, 0.3, 0.06, 'triangle', 0.06); }
  bank(n) { for (let i = 0; i < Math.min(3 + n, 7); i++) this.tone(523 * 2 ** ([0, 4, 7, 12, 16, 19, 24][i] / 12), 0.28, 0.06, 'triangle', i * 0.055); }
  honk(type, vol = 0.12) { const f = type === 'bus' ? 185 : type === 'van' ? 300 : 410, n = type === 'bus' ? 1 : 2; for (let i = 0; i < n; i++) { this.tone(f, n > 1 ? 0.16 : 0.6, vol, 'sawtooth', i * 0.22); this.tone(f * 1.26, n > 1 ? 0.16 : 0.6, vol * 0.8, 'square', i * 0.22); } }
  splash() { this.hit(1900, 0.9, 0.7, 0.5); }
}
