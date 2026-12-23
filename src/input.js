// Keyboard, touch and on-screen buttons folded into one control state.
import { clamp } from './math.js';
const FLIP = { KeyJ: 'kickflip', KeyL: 'heelflip', KeyK: 'shuvit', KeyI: 'tre', KeyU: 'indy', KeyO: 'melon' };
export class Input {
  constructor(canvas, act) {
    this.k = new Set(); this.pad = new Set(); this.tricks = []; this.drag = 0; this.tap = 0; this.touch = null; this.air = false;
    addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey || e.altKey) return; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) { if (!(e.target.closest && e.target.closest('button') && e.code === 'Space')) e.preventDefault(); } if (e.repeat) return; this.k.add(e.code); if (FLIP[e.code]) this.tricks.push(FLIP[e.code]); act(e.code, e); });
    addEventListener('keyup', (e) => this.k.delete(e.code)); addEventListener('blur', () => { this.k.clear(); this.pad.clear(); });
    canvas.addEventListener('pointerdown', (e) => { if (this.touch) return; this.touch = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now() }; canvas.setPointerCapture(e.pointerId); act('pointer'); });
    canvas.addEventListener('pointermove', (e) => { const t = this.touch; if (!t || t.id !== e.pointerId) return; t.x = e.clientX; t.y = e.clientY; if (!this.air) this.drag = clamp((t.x - t.x0) / 85, -1, 1); });
    const up = (e) => { const t = this.touch; if (!t || t.id !== e.pointerId) return; this.touch = null; this.drag = 0; const dx = t.x - t.x0, dy = t.y - t.y0, q = performance.now() - t.t; if (this.air) { if (Math.hypot(dx, dy) > 28) this.tricks.push(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'heelflip' : 'kickflip') : dy < 0 ? 'tre' : 'shuvit'); } else if (dy < -40 && Math.abs(dy) > Math.abs(dx)) this.tap = clamp(q / 500, 0.35, 1); };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    document.querySelectorAll('#pads button').forEach((b) => { const a = b.dataset.act; b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); this.pad.add(a); if (a === 'flip') this.tricks.push(['kickflip', 'heelflip', 'tre', 'shuvit'][(Math.random() * 4) | 0]); if (a === 'grab') this.tricks.push('indy'); }); for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, () => this.pad.delete(a)); });
  }
  read(r) {
    this.air = r.state === 'air'; const h = (...c) => c.some((x) => this.k.has(x)), p = (x) => this.pad.has(x); if (this.tap > 0 && r.state !== 'air' && r.state !== 'bail') { r.charge = Math.max(r.charge, this.tap); this.tap = 0; }
    const t = this.tricks; this.tricks = [];
    return { steer: clamp((h('KeyD', 'ArrowRight') ? 1 : 0) - (h('KeyA', 'ArrowLeft') ? 1 : 0) + this.drag, -1, 1), push: h('KeyW', 'ArrowUp') || p('push'), brake: h('KeyS', 'ArrowDown') || p('slide'), jump: h('Space') || p('jump'), spin: (h('KeyE') || p('spin') ? 1 : 0) - (h('KeyQ') ? 1 : 0), manual: h('KeyF', 'ShiftLeft', 'ShiftRight') || p('manual'), grab: h('KeyU', 'KeyO') || p('grab'), tricks: t };
  }
}
