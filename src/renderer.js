// WebGL2 renderer: sun shadow map, HDR MSAA scene, billboards, bloom, light shafts, filmic post.
import { program, use, set, mesh, upload, texture, target } from './gl.js';
import * as S from './shaders.js';
import { Builder } from './builder.js';
import { vehicle, cone, DIM } from './props.js';
import { CH } from './world.js';
import { frame, world } from './road.js';
import { perspective, viewMatrix, mulMat, dot, cross, norm, clamp, frameMatrix, IDENT, hash, mix } from './math.js';
const MAXFX = 2600;

export class Renderer {
  constructor(canvas, { mobile = false } = {}) {
    const gl = (this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' }));
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    const dbg = gl.getExtension('WEBGL_debug_renderer_info'), name = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '';
    this.quality = /swiftshader|llvmpipe|basic render/i.test(name) ? 0.35 : mobile ? 0.6 : 1; this.canvas = canvas; this.scale = this.quality < 0.5 ? 0.7 : 1;
    this.hdr = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    this.empty = gl.createVertexArray();
    this.prog = Object.fromEntries(Object.entries({ sky: [S.FULL_VS, S.SKY_FS], model: [S.MODEL_VS, S.MODEL_FS], depth: [S.DEPTH_VS, S.DEPTH_FS], fx: [S.FX_VS, S.FX_FS], bright: [S.FULL_VS, S.BRIGHT_FS], down: [S.FULL_VS, S.DOWN_FS], up: [S.FULL_VS, S.UP_FS], post: [S.FULL_VS, S.POST_FS] }).map(([k, [v, f]]) => [k, program(gl, v, f, k)]));
    this.noise = this.makeNoise(); this.models = {};
    for (const t in DIM) { const b = new Builder(); vehicle(b, t); this.models[t] = mesh(gl, b.attrs(), b.index()); }
    const cb = new Builder(); cone(cb); this.models.cone = mesh(gl, cb.attrs(), cb.index());
    const N = (this.sn = this.quality > 0.8 ? 3072 : this.quality > 0.5 ? 2048 : 1024), tex = texture(gl, N, N, { format: gl.DEPTH_COMPONENT24 });
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    this.shadow = target(gl, tex, N, N, gl.DEPTH_ATTACHMENT); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    this.fxd = [0, 1, 2].map(() => new Float32Array(MAXFX * 4)); this.fxm = mesh(gl, this.fxd.map((a) => [4, a]), null, true); gl.bindVertexArray(this.fxm.vao); for (let i = 0; i < 3; i++) gl.vertexAttribDivisor(i, 1); gl.bindVertexArray(null);
    this.resize();
  }
  /** Tileable value-noise fbm, four independent channels. */
  makeNoise() {
    const gl = this.gl, N = 256, d = new Uint8Array(N * N * 4), f = (t) => t * t * (3 - 2 * t);
    for (let c = 0; c < 4; c++) { const acc = new Float32Array(N * N); let amp = 1, tot = 0; for (let P = c === 2 ? 32 : 4; P <= 128; P *= 2) { const cell = N / P; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const X = x / cell, Y = y / cell, i = X | 0, j = Y | 0, u = f(X - i), v = f(Y - j), h = (a, b) => hash(a % P, b % P, c * 31 + P); acc[y * N + x] += amp * mix(mix(h(i, j), h(i + 1, j), u), mix(h(i, j + 1), h(i + 1, j + 1), u), v); } tot += amp; amp *= 0.55; } for (let i = 0; i < N * N; i++) d[i * 4 + c] = clamp((acc[i] / tot - 0.5) * 1.5 + 0.5) * 255; }
    const t = texture(gl, N, N, { wrap: gl.REPEAT, mips: true }); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, d); gl.generateMipmap(gl.TEXTURE_2D);
    const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, this.quality > 0.8 ? 8 : 2); return t;
  }
  full(fbo, w, h) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, w, h); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  resize() {
    const gl = this.gl, c = this.canvas, dpr = Math.min(window.devicePixelRatio || 1, this.quality > 0.8 ? 1.75 : 1.5) * this.scale, w = Math.max(16, Math.round(c.clientWidth * dpr)), h = Math.max(16, Math.round(c.clientHeight * dpr));
    if (this.w === w && this.h === h) return; c.width = this.w = w; c.height = this.h = h;
    if (this.ms) { gl.deleteFramebuffer(this.ms); this.rbs.forEach((r) => gl.deleteRenderbuffer(r)); [this.scene, ...this.bloom].forEach((t) => { gl.deleteFramebuffer(t.fbo); gl.deleteTexture(t.tex); }); }
    const format = this.hdr ? gl.RGBA16F : gl.RGBA8, max = gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES), samples = this.quality < 0.5 ? 0 : Math.min(4, (max && max[0]) || 0);
    this.ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms);
    this.rbs = [[format, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].map(([f, a]) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, f, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, a, gl.RENDERBUFFER, r); return r; });
    this.scene = target(gl, texture(gl, w, h, { format }), w, h); this.bloom = [];
    for (let i = 1; i <= 6; i++) { const a = Math.max(1, w >> i), b = Math.max(1, h >> i); this.bloom.push(target(gl, texture(gl, a, b, { format }), a, b)); }
  }
  adapt(ms) { this.avg = (this.avg || 14) * 0.97 + Math.min(ms, 80) * 0.03; this.cool = (this.cool ?? 200) - 1; if (this.cool > 0) return; if (this.avg > 21 && this.scale > 0.5) { this.scale = Math.max(0.5, this.scale * 0.87); this.cool = 90; } else if (this.avg < 11 && this.scale < 1) { this.scale = Math.min(1, this.scale * 1.1); this.cool = 240; } }
  dynamic(b) {
    const gl = this.gl; let m = this.dyn;
    if (!m || m.cap < b.n || m.icap < b.k) { if (m) { gl.deleteVertexArray(m.vao); m.buffers.forEach((x) => gl.deleteBuffer(x)); gl.deleteBuffer(m.ibo); } const cap = Math.ceil(b.n * 1.6), icap = Math.ceil(b.k * 1.6); m = this.dyn = { ...mesh(gl, [[3, cap * 12], [3, cap * 12], [4, cap * 16], [4, cap * 16]], new Uint32Array(icap), true), cap, icap }; }
    upload(gl, m.buffers[0], b.pos, b.n * 3); upload(gl, m.buffers[1], b.nor, b.n * 3); upload(gl, m.buffers[2], b.col, b.n * 4); upload(gl, m.buffers[3], b.ext, b.n * 4);
    gl.bindVertexArray(m.vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ibo); gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, b.idx, 0, b.k); m.count = b.k; return m;
  }
  one(p, m, off, M = IDENT, tint = [1, 1, 1]) { const gl = this.gl; set(gl, p, { uOff: off, uM: M, uTint: tint }); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0); }
  models_(p, v, eye, depth) {
    const gl = this.gl, rel = (q) => [q[0] - eye[0], q[1] - eye[1], q[2] - eye[2]], at = Math.floor(v.d / CH);
    set(gl, p, { uTime: v.time % 1000, uSway: 1 });
    for (const c of v.world.live.values()) { if (depth && (c.i < at - 2 || c.i > at + 2)) continue; this.one(p, c.mesh, rel(c.o)); }
    for (const c of v.cars) if (!depth || Math.abs(c.d - v.d) < 90) this.one(p, this.models[c.type], rel(c.pos), c.M, c.tint);
    for (const c of v.cones) this.one(p, this.models.cone, rel(c.pos), c.M);
    this.one(p, this.dynMesh, rel(v.origin));
  }
  render(v) {
    const { gl, prog } = this, { cam, pal, fx } = v; this.resize(); this.dynMesh = this.dynamic(v.builder);
    const eye = cam.eye, aspect = this.w / this.h, fov = cam.fov * (aspect < 1 ? 1.25 : 1), tan = Math.tan(fov / 2), VP = mulMat(perspective(fov, aspect, 0.12, 1500), viewMatrix(cam.right, cam.up, cam.fwd)), SUN = pal.dir;
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    const sR = norm(cross([0, 1, 0], SUN)), sU = cross(SUN, sR), Rd = 52, Dp = 150, texel = (2 * Rd) / this.sn, SM = new Float32Array(16), fl = Math.hypot(cam.fwd[0], cam.fwd[2]) || 1, fo = [v.origin[0] + (cam.fwd[0] / fl) * 34, v.origin[1] - 2, v.origin[2] + (cam.fwd[2] / fl) * 34];
    [sR, sU, SUN].forEach((ax, r) => { const c = dot(ax, fo), sn = r < 2 ? Math.round(c / texel) * texel : c, k = r < 2 ? 1 / Rd : -1 / Dp; for (let i = 0; i < 3; i++) SM[i * 4 + r] = ax[i] * k; SM[12 + r] = (dot(ax, eye) - sn) * k; }); SM[15] = 1;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow.fbo); gl.viewport(0, 0, this.sn, this.sn); gl.clear(gl.DEPTH_BUFFER_BIT); use(gl, prog.depth, { uVP: SM }); this.models_(prog.depth, v, eye, true);
    // Nearest things standing on the ground, for analytic contact shade.
    const occ = [], add = (p, T, w, l, k, r) => { const x = p[0] - eye[0], z = p[2] - eye[2], q = x * cam.fwd[0] + z * cam.fwd[2]; if (q > -7 && q < 75) occ.push([q, x, z, w, l, T[0], T[1], k, r]); };
    for (const c of v.cars) add(c.pos, [c.F[0], c.F[2]], c.W - 0.12, c.L - 0.15, 0.86, 0.55);
    for (const c of v.world.near(v.d, 1, 2)) for (const o of c.solids) { const T = (o.T ||= frame(o.d).T); if (o.type !== 'ledge') add((o.at ||= world(o.d, o.s)), [T[0], T[2]], Math.max(o.hw - 0.12, 0.03), Math.max(o.hl - 0.15, 0.03), o.hl > 1 ? 0.86 : 0.55, o.hl > 1 ? 0.55 : 0.4); }
    for (const p of v.feet || []) p.T ? add(p, p.T, 0.07, 0.38, 0.8, 0.2) : add(p, [0, 1], 0.08, 0.08, 0.6, 0.42);
    occ.sort((a, b) => a[0] - b[0]); const nO = Math.min(occ.length, 20), oA = new Float32Array(80), oB = new Float32Array(80); for (let i = 0; i < nO; i++) { oA.set(occ[i].slice(1, 5), i * 4); oB.set(occ[i].slice(5, 9), i * 4); }
    const C = { uOcc: oA, uOcd: oB, uVP: VP, uTime: v.time % 1000, uNoise: this.noise, uSun: SUN, uSunCol: pal.sun, uAmb: pal.amb, uZen: pal.zen, uHor: pal.hor, uGlow: pal.glow, uFog: pal.fog, uCity: pal.city, uCloud: pal.cloud, uLamp: pal.lamp, uShadow: this.shadow.tex, uShadowM: SM, uTexel: 1 / this.sn, uEnd: 432, uRight: cam.right, uUp: cam.up, uFwd: cam.fwd, uTan: [tan * aspect, tan], uBlob: v.blob };
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms); gl.viewport(0, 0, this.w, this.h); gl.clear(gl.DEPTH_BUFFER_BIT); use(gl, prog.model, C); gl.uniform1i(prog.model.u.uOcn.loc, nO); this.models_(prog.model, v, eye, false);
    use(gl, prog.sky, C); this.full(this.ms, this.w, this.h);
    const n = Math.min(fx.fill(eye, cam.fwd, this.fxd, MAXFX), MAXFX);
    if (n) { gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); for (let i = 0; i < 3; i++) upload(gl, this.fxm.buffers[i], this.fxd[i], n * 4); use(gl, prog.fx, C); gl.bindVertexArray(this.fxm.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n); }
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(true);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.scene.fbo); gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    let src = this.scene; this.bloom.forEach((t, i) => { use(gl, i ? prog.down : prog.bright, { uTex: src.tex, uT: [1 / src.w, 1 / src.h] }); this.full(t.fbo, t.w, t.h); src = t; });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = 5; i > 0; i--) { const a = this.bloom[i], t = this.bloom[i - 1]; use(gl, prog.up, { uTex: a.tex, uT: [0.6 / a.w, 0.6 / a.h] }); this.full(t.fbo, t.w, t.h); } gl.disable(gl.BLEND);
    const sf = dot(SUN, cam.fwd), sx = dot(SUN, cam.right) / (sf * tan * aspect), sy = dot(SUN, cam.up) / (sf * tan);
    use(gl, prog.post, C, { uTex: this.scene.tex, uBloom: this.bloom[0].tex, uSoft: this.bloom[3].tex, uExp: pal.exp, uRush: v.rush, uAspect: aspect, uHit: v.hit, uSunUv: [sx * 0.5 + 0.5, sy * 0.5 + 0.5], uSunVis: sf > 0 ? clamp(1.8 - Math.max(Math.abs(sx), Math.abs(sy))) : 0 }); this.full(null, this.w, this.h);
  }
}
export { frameMatrix };
