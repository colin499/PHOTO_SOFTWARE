'use strict';
/* Lumen — WebGL2 image-processing engine. Runs fragment-shader passes over a canvas and returns a canvas. */
(() => {
const L = window.L, G = L.GL = { SH: {}, F: {}, ok: false };
let gl, c, MAXC = 4096, progs = {}, srcTex = null, lutTex = [], floatOK = false;

const VS = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;
G.HEAD = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D uSrc, uOrig, uLut;
uniform vec2 uSize, uTexel, uOrigin, uRectO, uRectS; uniform float uTileH, uFlip, uScale;
out vec4 o;
vec2 pix(){ return uFlip > .5 ? vec2(gl_FragCoord.x + uOrigin.x, uTileH - gl_FragCoord.y + uOrigin.y) : gl_FragCoord.xy; }
#define UV (pix() / uSize)
float luma(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 rgb2hsl(vec3 c){ float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), d = mx - mn, l = (mx + mn) * .5, h = 0., s = 0.;
  if (d > 1e-5) { s = d / (1. - abs(2. * l - 1.) + 1e-5); if (mx == c.r) h = mod((c.g - c.b) / d, 6.); else if (mx == c.g) h = (c.b - c.r) / d + 2.; else h = (c.r - c.g) / d + 4.; h /= 6.; }
  return vec3(h, clamp(s, 0., 1.), l); }
vec3 hsl2rgb(vec3 c){ vec3 k = clamp(abs(mod(c.x * 6. + vec3(0., 4., 2.), 6.) - 3.) - 1., 0., 1.); return c.z + c.y * (k - .5) * (1. - abs(2. * c.z - 1.)); }
`;

G.init = () => {
  c = G.canvas = document.createElement('canvas');
  gl = G.gl = c.getContext('webgl2', { premultipliedAlpha: false, alpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true });
  if (!gl) return false;
  c.addEventListener('webglcontextlost', e => { e.preventDefault(); G.ok = false; });
  c.addEventListener('webglcontextrestored', () => { progs = {}; srcTex = null; lutTex = []; setup(); L.emit('glrestored'); });
  setup();
  return true;
};
function setup() {
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  floatOK = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  gl.getExtension('OES_texture_float_linear');
  G.floatOK = floatOK;
  G.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  MAXC = Math.min(4096, G.maxTex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
  G.ok = true;
}

G.prog = name => {
  let P = progs[name]; if (P) return P;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Shader ' + name + ': ' + gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, G.HEAD + G.SH[name]));
  gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Link ' + name + ': ' + gl.getProgramInfoLog(p));
  P = progs[name] = { p, u: {} };
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i), nm = info.name.replace(/\[0\]$/, ''); P.u[nm] = { loc: gl.getUniformLocation(p, info.name), type: info.type, size: info.size }; }
  return P;
};

G.texture = (w, h, o = {}) => {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  const f = o.filter || gl.LINEAR;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, o.mag || (f === gl.NEAREST ? gl.NEAREST : gl.LINEAR));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  if (w) { if (o.float && floatOK) gl.texStorage2D(gl.TEXTURE_2D, o.levels || 1, gl.RGBA16F, w, h); else gl.texStorage2D(gl.TEXTURE_2D, o.levels || 1, gl.RGBA8, w, h); }
  return t;
};
G.fbo = (w, h, float = true, levels = 1) => {
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  const tex = G.texture(w, h, { float, levels, filter: levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR });
  const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  return { tex, fb, w, h };
};
G.free = f => { if (!f) return; gl.deleteFramebuffer(f.fb); gl.deleteTexture(f.tex); };
G.lut = (arr, slot = 0) => {
  let t = lutTex[slot]; if (!t) { t = lutTex[slot] = G.texture(0, 0); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); }
  gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, arr.length / 4, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, arr); return t;
};

/* draw one full-screen pass with uniforms u into the currently bound framebuffer */
G.draw = (P, u, w, h) => {
  gl.useProgram(P.p); gl.viewport(0, 0, w, h);
  let unit = 0;
  for (const k in u) {
    const d = P.u[k], v = u[k]; if (!d || v == null) continue;
    switch (d.type) {
      case gl.SAMPLER_2D: case gl.UNSIGNED_INT_SAMPLER_2D: gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(d.loc, unit++); break;
      case gl.FLOAT: d.size > 1 ? gl.uniform1fv(d.loc, v) : gl.uniform1f(d.loc, +v); break;
      case gl.INT: case gl.BOOL: gl.uniform1i(d.loc, v | 0); break;
      case gl.FLOAT_VEC2: gl.uniform2fv(d.loc, v); break;
      case gl.FLOAT_VEC3: gl.uniform3fv(d.loc, v); break;
      case gl.FLOAT_VEC4: gl.uniform4fv(d.loc, v); break;
      case gl.FLOAT_MAT3: gl.uniformMatrix3fv(d.loc, false, v); break;
    }
  }
  gl.drawArrays(gl.TRIANGLES, 0, 3);
};

/* final pass → canvas (the shared GL canvas when it fits, otherwise tiled into a new 2D canvas) */
G.toCanvas = (P, u, W, H) => {
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  u.uFlip = 1;
  if (W <= MAXC && H <= MAXC) {
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    u.uOrigin = [0, 0]; u.uTileH = H; G.draw(P, u, W, H); return c;
  }
  const out = L.mk(W, H), x = L.cx(out);
  if (c.width !== MAXC || c.height !== MAXC) { c.width = MAXC; c.height = MAXC; }
  for (let ty = 0; ty < H; ty += MAXC) for (let tx = 0; tx < W; tx += MAXC) {
    const tw = Math.min(MAXC, W - tx), th = Math.min(MAXC, H - ty);
    u.uOrigin = [tx, ty]; u.uTileH = th; G.draw(P, u, tw, th);
    x.drawImage(c, 0, MAXC - th, tw, th, tx, ty, tw, th);
  }
  return out;
};

/* run a list of passes [{p:'shader', u:{…}, w, h}] over src (canvas). Result must be used before the next GL call. */
G.run = (src, passes) => {
  if (!G.ok) throw new Error('WebGL2 is not available in this browser');
  const W = src.width, H = src.height;
  if (W > G.maxTex || H > G.maxTex) throw new Error('Image is too large for this graphics card (' + G.maxTex + 'px max)');
  if (!srcTex) srcTex = G.texture(0, 0);
  gl.bindTexture(gl.TEXTURE_2D, srcTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  let cur = { tex: srcTex, w: W, h: H }, out = null; const tmp = [];
  passes.forEach((ps, i) => {
    const last = i === passes.length - 1, ow = last ? W : Math.round(ps.w || cur.w), oh = last ? H : Math.round(ps.h || cur.h);
    const P = G.prog(ps.p);
    const u = Object.assign({ uSrc: cur.tex, uOrig: srcTex, uSize: [ow, oh], uTexel: [1 / cur.w, 1 / cur.h], uScale: 1, uRectO: [0, 0], uRectS: [ow, oh], uFlip: 0, uOrigin: [0, 0], uTileH: oh }, ps.u);
    if (u.uLut && u.uLut.length) u.uLut = G.lut(u.uLut);
    if (!last) { const f = G.fbo(ow, oh); tmp.push(f); G.draw(P, u, ow, oh); cur = f; }
    else out = G.toCanvas(P, u, W, H);
  });
  tmp.forEach(G.free);
  return out;
};
G.apply = (src, type, params, scale = 1, rect) => {
  const W = src.width, H = src.height;
  return G.run(src, G.F[type](params, scale, W, H, rect || { o: [0, 0], s: [W, H] }));
};
/* same as apply but always returns a fresh 2D canvas you can keep */
G.applyCopy = (src, type, params, scale, rect) => { const r = G.apply(src, type, params, scale, rect); return r === c ? L.copyCanvas(r) : r; };
})();
