import { ZONES } from './road.js';
const $ = (id) => document.getElementById(id);
export class Hud {
  constructor() { this.e = Object.fromEntries(['speed', 'dist', 'score', 'best', 'zone', 'zonebox', 'combo', 'mult', 'pts', 'bar', 'feed', 'needle', 'balance', 'charge', 'flash'].map((k) => [k, $(k)])); this.best = 0; try { this.best = +localStorage.getItem('endless-skate-best') || 0; } catch {} this.z = -1; this.last = {}; }
  set(k, v) { if (this.last[k] !== v) { this.last[k] = v; this.e[k].textContent = v; } }
  update(r, zone) {
    this.set('speed', String(Math.round(r.v * 3.6))); this.set('dist', r.dist < 1000 ? `${Math.floor(r.dist)} m` : `${(r.dist / 1000).toFixed(2)} km`); this.set('score', r.score.toLocaleString('en-US')); if (r.score > this.best) { this.best = r.score; try { localStorage.setItem('endless-skate-best', this.best); } catch {} } this.set('best', `Best ${this.best.toLocaleString('en-US')}`);
    if (zone !== this.z) { this.z = zone; this.set('zone', ZONES[zone].name); this.e.zonebox.classList.remove('swing'); void this.e.zonebox.offsetWidth; this.e.zonebox.classList.add('swing'); }
    const on = r.combo.length > 0; this.e.combo.classList.toggle('on', on); if (on) { this.set('mult', `×${r.mult}`); this.set('pts', r.comboPts.toLocaleString('en-US')); this.e.bar.style.transform = `scaleX(${Math.max(0, r.comboT / 2.4)})`; }
    this.e.balance.classList.toggle('on', r.manual > 0); if (r.manual) this.e.needle.style.transform = `translateX(${r.bal * 90}px)`; this.e.charge.style.transform = `scaleX(${r.charge})`; this.e.charge.parentNode.classList.toggle('on', r.charge > 0.02);
  }
  trick(name, pts, kind = '') { const d = document.createElement('div'); d.className = kind; const b = document.createElement('b'); b.textContent = name; d.append(b); if (pts) { const s = document.createElement('span'); s.textContent = `+${pts}`; d.append(s); } this.e.feed.prepend(d); while (this.e.feed.children.length > 4) this.e.feed.lastChild.remove(); setTimeout(() => d.classList.add('gone'), 1900); setTimeout(() => d.remove(), 2300); }
}
