'use strict';
/* Sol — Develop module ("camera raw"): non-destructive tone/colour/detail processing on 16-bit linear data, GPU accelerated */
(() => {
const L = window.L, G = L.GL, SH = G.SH, el = L.el;

SH.dev_in = `uniform highp usampler2D uRawT; uniform float uEnc;
void main(){ vec3 c = vec3(texelFetch(uRawT, ivec2(gl_FragCoord.xy), 0).rgb) / 65535.; if (uEnc > .5) c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); o = vec4(c, 1.); }`;
const COMMON = `uniform float uSrgbIn;
vec3 toLin(vec3 c){ return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
vec3 toSrgb(vec3 c){ c = max(c, 0.); return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
vec3 fetch(vec2 uv){ vec3 c = texture(uSrc, uv).rgb; return uSrgbIn > .5 ? toLin(c) : c; }
`;
SH.dev_small = COMMON + `uniform float uMode;
void main(){ vec3 c = fetch(UV); float l = luma(c); o = uMode > .5 ? vec4(log2(max(l, 1e-4)), min(c.r, min(c.g, c.b)), l, 1.) : vec4(c, 1.); }`;
SH.dev_a = COMMON + `uniform sampler2D uAux, uCurve; uniform vec2 uVO, uVS, uSrcSize, uCA;
uniform float uRawF, uDist, uExp, uDehaze, uAir, uClarity, uBase, uContrast, uHi, uSh, uWh, uBl, uVib, uSat, uMono, uBal, uHslOn;
uniform vec3 uWB, uGS, uGH; uniform float uHH[8], uHS[8], uHL[8];
const float HC[9] = float[9](0., 30., 60., 120., 180., 240., 270., 300., 360.);
float sig(float v, float g){ v = clamp(v, 0., 1.); return v < .5 ? .5 * pow(2. * v, g) : 1. - .5 * pow(2. * (1. - v), g); }
void main(){
  vec2 sp = uVO + pix() * uVS; vec2 n = sp / uSrcSize - .5; float asp = uSrcSize.x / uSrcSize.y; vec2 na = vec2(n.x * asp, n.y); float r2 = dot(na, na) / (.25 * asp * asp + .25);
  float sc = uDist >= 0. ? 1. + uDist * (r2 - 1.) : (1. + uDist * (r2 - 1.)) / (1. - uDist); vec2 uv = .5 + n * sc;
  vec3 c; if (abs(uCA.x) + abs(uCA.y) > 0.) { c.r = fetch(.5 + (uv - .5) * (1. + uCA.x * r2)).r; c.g = fetch(uv).g; c.b = fetch(.5 + (uv - .5) * (1. + uCA.y * r2)).b; } else c = fetch(uv);
  vec4 aux = texture(uAux, uv); float l0 = luma(c);
  if (uDehaze > 0.) { float t = 1. - uDehaze * .85 * clamp(aux.g / uAir, 0., 1.); c = max((c - uAir) / max(t, .12) + uAir, 0.); } else if (uDehaze < 0.) c = mix(c, vec3(uAir), -uDehaze * .6);
  if (uClarity != 0.) { float d = clamp(log2(max(l0, 1e-4)) - aux.r, -2., 2.); c *= exp2(uClarity * d * .8); }
  c *= uWB * exp2(uExp);
  vec3 v = toSrgb(c); float Lm = max(luma(v), 1e-4), L2 = Lm;
  float hm = smoothstep(.35, 1., Lm); L2 += uHi * .38 * hm * (uHi < 0. ? Lm : max(1. - Lm, .15));
  float sm = 1. - smoothstep(0., .55, Lm); L2 *= 1. + uSh * (uSh > 0. ? 1.3 : .7) * sm;
  v *= L2 / Lm; Lm = max(luma(v), 1e-4);
  v *= 1. + uWh * .28 * smoothstep(0., 1., Lm);
  v += uBl * .1 * (1. - smoothstep(0., .6, Lm)) * (1. - min(v, 1.));
  if (uRawF > .5) v = mix(v, .85 + .15 * tanh((v - .85) / .15), step(.85, v));
  float g = exp((uBase + uContrast) * .62); if (abs(g - 1.) > .001) v = vec3(sig(v.r, g), sig(v.g, g), sig(v.b, g));
  v = clamp(v, 0., 1.);
  v = vec3(texture(uCurve, vec2((v.r * 255. + .5) / 256., .5)).r, texture(uCurve, vec2((v.g * 255. + .5) / 256., .5)).g, texture(uCurve, vec2((v.b * 255. + .5) / 256., .5)).b);
  if (uHslOn > .5) { vec3 h = rgb2hsl(v); float hd = h.x * 360., aH = 0., aS = 0., aL = 0.;
    for (int i = 0; i < 8; i++) if (hd >= HC[i] && hd < HC[i + 1]) { float t = (hd - HC[i]) / (HC[i + 1] - HC[i]); int j = (i + 1) % 8; aH = mix(uHH[i], uHH[j], t); aS = mix(uHS[i], uHS[j], t); aL = mix(uHL[i], uHL[j], t); }
    float sw = smoothstep(0., .25, h.y); h.x = fract(h.x + aH * .0833 * sw); h.y = clamp(h.y * (1. + aS), 0., 1.); v = hsl2rgb(h); v *= 1. + aL * .7 * sw; }
  float l = luma(v); float mx = max(v.r, max(v.g, v.b)), mn = min(v.r, min(v.g, v.b));
  v = mix(vec3(l), v, 1. + uVib * (1. - sqrt(max(mx - mn, 0.)))); l = luma(v); v = mix(vec3(l), v, 1. + uSat);
  if (uMono > .5) v = vec3(luma(v));
  l = luma(v); v += uGS * (1. - smoothstep(0., .6 + uBal * .3, l)) + uGH * smoothstep(.4 + uBal * .3, 1., l);
  o = vec4(v, 1.); }`;
SH.dev_b = `uniform vec2 uASize, uVO, uVS, uSrcSize; uniform float uMargin, uDS, uSK, uSharp, uSharpR, uNR, uNRC, uVig, uVigMid, uGrain, uGrainSize;
vec3 A(vec2 p){ return texture(uSrc, (p + uMargin) / uASize).rgb; }
void main(){ vec2 p = pix(); vec3 c = A(p);
  if (uNR > 0. || uNRC > 0. || uSharp > 0.) { float st = max(1., uDS), lc = luma(c), sn = .015 + uNR * .09, scc = .04 + uNRC * .3, rr = max(uSharpR, .5);
    float sum = 0., ws = 0., gsum = 0., gw = 0., cw = 0.; vec3 cs = vec3(0.);
    for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 of = vec2(x, y); float d2 = float(x * x + y * y); vec3 t = A(p + of * st); float lt = luma(t), d = lt - lc;
      float w = exp(-d2 / 4.5) * exp(-d * d / (2. * sn * sn)); sum += lt * w; ws += w;
      float g1 = exp(-d2 / (2. * rr * rr)); gsum += lt * g1; gw += g1;
      if (uNRC > 0.) { vec3 t2 = A(p + of * st * 2.5); float l2 = luma(t2), dd = l2 - lc; float w2 = exp(-dd * dd / (2. * scc * scc)); cs += (t2 - l2) * w2; cw += w2; } }
    float ln = uNR > 0. ? mix(lc, sum / ws, min(1., uNR * 1.6)) : lc; vec3 ch = uNRC > 0. ? mix(c - lc, cs / cw, min(1., uNRC * 1.2)) : c - lc;
    float det = lc - gsum / gw; ln += det * uSharp * 2.2 * smoothstep(.002 + uNR * .02, .012 + uNR * .05, abs(det)) * uSK;
    c = ln + ch; }
  vec2 sp = uVO + p * uVS; vec2 n = sp / uSrcSize - .5;
  if (uVig != 0.) { float d = length(n) * 1.4142; float vv = smoothstep(uVigMid - .35, uVigMid + .55, d); c = uVig < 0. ? c * (1. + uVig * vv) : mix(c, vec3(1.), uVig * vv * .8); }
  if (uGrain > 0.) { vec2 gp = floor(sp / max(uGrainSize, 1.)); float h = (hash(gp) + hash(gp + 13.7) + hash(gp + 71.3)) / 3. - .5; c += h * uGrain * .5 * (1. - abs(2. * luma(c) - 1.) * .6); }
  o = vec4(clamp(c, 0., 1.), 1.); }`;

const PROFILES = { standard: ['Standard', .32, .08], vivid: ['Vivid', .5, .28], portrait: ['Portrait (soft)', .2, 0], flat: ['Neutral / Flat', 0, 0], mono: ['Monochrome', .4, 0] };
const HSLN = ['Reds', 'Oranges', 'Yellows', 'Greens', 'Aquas', 'Blues', 'Purples', 'Magentas'];
const z8 = () => [0, 0, 0, 0, 0, 0, 0, 0];
const lin = () => [[0, 0], [255, 255]];
L.devDefaults = raw => ({ profile: raw ? 'standard' : 'flat', wbT: 0, wbTi: 0, exp: 0, contrast: 0, hi: 0, sh: 0, wh: 0, bl: 0, clarity: 0, dehaze: 0, vib: 0, sat: 0,
  curve: { rgb: lin(), r: lin(), g: lin(), b: lin() }, hh: z8(), hs: z8(), hl: z8(), gsH: 220, gsS: 0, ghH: 40, ghS: 0, gBal: 0,
  sharp: raw ? 35 : 0, sharpR: 1, nr: 0, nrc: raw ? 25 : 0, dist: 0, caR: 0, caB: 0, vig: 0, vigMid: 50, grain: 0, grainSize: 2 });
const PRESETS = { 'Presets…': null,
  'Punchy': { contrast: 25, hi: -30, sh: 25, vib: 30, clarity: 20 }, 'Soft & airy': { exp: 0.3, contrast: -15, hi: -40, sh: 45, vib: 10, clarity: -10, curve: { rgb: [[0, 18], [128, 132], [255, 250]], r: lin(), g: lin(), b: lin() } },
  'Golden hour': { wbT: 22, wbTi: 6, hi: -25, sh: 20, vib: 25, ghH: 40, ghS: 18 }, 'Cool & moody': { wbT: -14, contrast: 20, hi: -35, bl: -25, sat: -15, gsH: 215, gsS: 22, vig: -25 },
  'Film fade': { contrast: -10, sat: -12, grain: 22, curve: { rgb: [[0, 28], [70, 74], [255, 240]], r: lin(), g: lin(), b: lin() }, gsH: 200, gsS: 10, ghH: 45, ghS: 10 },
  'B&W high contrast': { profile: 'mono', contrast: 40, hi: -20, sh: 10, clarity: 25, grain: 15 }, 'B&W soft': { profile: 'mono', contrast: 5, sh: 30, hi: -30 }, 'Landscape': { hi: -45, sh: 40, dehaze: 15, vib: 30, clarity: 15 }, 'Portrait': { profile: 'portrait', sh: 20, hi: -20, clarity: -12, vib: 8, sharp: 25 } };

const hueRGB = (h, s) => { const [r, g, b] = L.hsv2rgb(h / 360, 1, 1).map(v => v / 255), m = (r + g + b) / 3; return [(r - m) * s, (g - m) * s, (b - m) * s]; };
let D = null;

function setupSource(src) {
  const gl = G.gl, w = src.w, h = src.h, levels = Math.floor(Math.log2(Math.max(w, h))) + 1;
  if (w > G.maxTex || h > G.maxTex) throw new Error('This image is larger than your graphics card supports (' + G.maxTex + ' px).');
  let tex, srgbIn = 0;
  if (src.data) {
    const rt = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, rt); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB16UI, w, h, 0, gl.RGB_INTEGER, gl.UNSIGNED_SHORT, src.data);
    const f = G.fbo(w, h, true, levels); srgbIn = G.floatOK ? 0 : 1;
    G.draw(G.prog('dev_in'), { uRawT: rt, uEnc: srgbIn }, w, h); gl.deleteTexture(rt); gl.deleteFramebuffer(f.fb); tex = f.tex;
  } else {
    tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src.canvas); srgbIn = 1;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  gl.bindTexture(gl.TEXTURE_2D, tex); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  /* small copies: statistics + blurred helper maps for clarity / dehaze */
  const k = 384 / Math.max(w, h), aw = Math.max(8, Math.round(w * k)), ah = Math.max(8, Math.round(h * k));
  const base = { uSrc: tex, uSrgbIn: srgbIn, uSize: [aw, ah], uFlip: 0 };
  let stats = null;
  try { const f = G.fbo(aw, ah, true); G.draw(G.prog('dev_small'), { ...base, uMode: 0 }, aw, ah); const px = new Float32Array(aw * ah * 4); gl.readPixels(0, 0, aw, ah, gl.RGBA, gl.FLOAT, px); G.free(f);
    const lum = new Float32Array(aw * ah); let sr = 0, sg = 0, sb = 0, n = 0; for (let i = 0; i < aw * ah; i++) { const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2]; lum[i] = r * .2126 + g * .7152 + b * .0722; if (lum[i] > .02 && lum[i] < .8) { sr += r; sg += g; sb += b; n++; } }
    const s = Float32Array.from(lum).sort(), q = t => s[Math.min(s.length - 1, Math.floor(t * s.length))];
    if (isFinite(q(.5))) stats = { p10: q(.1), p50: q(.5), p99: q(.99), p999: q(.999), gray: n ? [sr / n, sg / n, sb / n] : null };
  } catch (e) { console.warn('stats', e); }
  const a1 = G.fbo(aw, ah, true), a2 = G.fbo(aw, ah, true), a3 = G.fbo(aw, ah, true);
  gl.bindFramebuffer(gl.FRAMEBUFFER, a1.fb); G.draw(G.prog('dev_small'), { ...base, uMode: 1 }, aw, ah);
  const gb = { uSize: [aw, ah], uTexel: [1 / aw, 1 / ah], uSigma: 9, uFlip: 0, uPre: 0, uPost: 0 };
  gl.bindFramebuffer(gl.FRAMEBUFFER, a2.fb); G.draw(G.prog('gauss'), { ...gb, uSrc: a1.tex, uDir: [1, 0] }, aw, ah);
  gl.bindFramebuffer(gl.FRAMEBUFFER, a3.fb); G.draw(G.prog('gauss'), { ...gb, uSrc: a2.tex, uDir: [0, 1] }, aw, ah);
  G.free(a1); G.free(a2); gl.deleteFramebuffer(a3.fb);
  return { tex, aux: a3.tex, srgbIn, stats, air: stats ? L.clamp(stats.p999, .3, 1) : 1 };
}

function uniforms(s, T, raw) {
  const pr = PROFILES[s.profile] || PROFILES.flat, a = s.wbT / 100 * .6, b = s.wbTi / 100 * .4; let wb = [Math.exp(a), Math.exp(-b), Math.exp(-a)]; const nl = wb[0] * .2126 + wb[1] * .7152 + wb[2] * .0722; wb = wb.map(v => v / nl);
  const hslOn = s.hh.some(v => v) || s.hs.some(v => v) || s.hl.some(v => v);
  return { uSrc: T.tex, uAux: T.aux, uCurve: G.lut(L.curvesLut(s.curve), 1), uSrgbIn: T.srgbIn, uRawF: raw ? 1 : 0, uDist: s.dist / 100 * .35, uCA: [s.caR / 100 * .01, s.caB / 100 * .01], uWB: wb, uExp: s.exp, uDehaze: s.dehaze / 100, uAir: T.air, uClarity: s.clarity / 100,
    uBase: pr[1], uContrast: s.contrast / 100, uHi: s.hi / 100, uSh: s.sh / 100, uWh: s.wh / 100, uBl: s.bl / 100, uVib: s.vib / 100, uSat: s.sat / 100 + pr[2], uMono: s.profile === 'mono' ? 1 : 0, uBal: s.gBal / 100, uHslOn: hslOn ? 1 : 0,
    uHH: s.hh.map(v => v / 100), uHS: s.hs.map(v => v / 100), uHL: s.hl.map(v => v / 100), uGS: hueRGB(s.gsH, s.gsS / 100 * .35), uGH: hueRGB(s.ghH, s.ghS / 100 * .35) };
}
let fa = null;
/* render source rect (sx,sy,sw,sh) → ow×oh on the shared GL canvas */
function renderRegion(T, src, s, raw, sx, sy, sw, sh, ow, oh) {
  const gl = G.gl, mg = 8, aw = ow + mg * 2, ah = oh + mg * 2, vs = [sw / ow, sh / oh], vo = [sx - mg * vs[0], sy - mg * vs[1]];
  if (!fa || fa.w !== aw || fa.h !== ah) { G.free(fa); fa = G.fbo(aw, ah, true); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, fa.fb);
  G.draw(G.prog('dev_a'), { ...uniforms(s, T, raw), uVO: vo, uVS: vs, uSrcSize: [src.w, src.h], uFlip: 0, uSize: [aw, ah] }, aw, ah);
  const ds = ow / sw;
  return G.toCanvas(G.prog('dev_b'), { uSrc: fa.tex, uASize: [aw, ah], uMargin: mg, uVO: [sx, sy], uVS: vs, uSrcSize: [src.w, src.h], uDS: ds, uSK: Math.min(1, ds), uSharp: s.sharp / 100, uSharpR: Math.max(.5, s.sharpR * Math.min(1, ds)), uNR: s.nr / 100, uNRC: s.nrc / 100,
    uVig: s.vig / 100, uVigMid: s.vigMid / 100, uGrain: s.grain / 100, uGrainSize: s.grainSize, uSize: [ow, oh] }, ow, oh);
}
/* full-resolution render → new 2D canvas */
L.devRender = (src, s, raw) => {
  const T = setupSource(src), out = L.mk(src.w, src.h), x = L.cx(out), TS = 2048;
  try { for (let ty = 0; ty < src.h; ty += TS) for (let tx = 0; tx < src.w; tx += TS) { const tw = Math.min(TS, src.w - tx), th = Math.min(TS, src.h - ty); const c = renderRegion(T, src, s, raw, tx, ty, tw, th, tw, th); x.drawImage(c, 0, c.height - th, tw, th, tx, ty, tw, th); } }
  finally { G.gl.deleteTexture(T.tex); G.gl.deleteTexture(T.aux); }
  return out;
};
const fullRender = () => { const { src, s, raw, T } = D, out = L.mk(src.w, src.h), x = L.cx(out), TS = 2048;
  for (let ty = 0; ty < src.h; ty += TS) for (let tx = 0; tx < src.w; tx += TS) { const tw = Math.min(TS, src.w - tx), th = Math.min(TS, src.h - ty); const c = renderRegion(T, src, s, raw, tx, ty, tw, th, tw, th); x.drawImage(c, 0, c.height - th, tw, th, tx, ty, tw, th); }
  return out; };

L.devAuto = (s, st) => { if (!st) return; let ev = L.clamp(Math.log2(0.19 / Math.max(st.p50, 1e-4)), -1.5, 3); ev = Math.min(ev, Math.max(0, Math.log2(1.5 / Math.max(st.p99, 1e-4)))); s.exp = Math.round(ev * 20) / 20;
  const k = Math.pow(2, s.exp); s.hi = st.p99 * k > 0.8 ? -45 : -15; s.sh = st.p10 * k < 0.03 ? 40 : 15; s.wh = 0; s.bl = -5; s.vib = 12; s.contrast = 5; };

/* ---------- the Develop screen ---------- */
L.openDevelop = (opt) => {
  if (D) return Promise.resolve();
  if (!G.ok) { L.toast('The Develop screen needs WebGL2, which is not available.'); return Promise.resolve(); }
  let src, raw = false, s, layer = null, title;
  if (opt && opt.raw) { src = opt.raw; raw = true; s = L.devDefaults(true); title = opt.name; }
  else { const d = L.doc, l = d && L.active(); if (!l) { L.toast('Open a photo first.'); return Promise.resolve(); }
    if (l.type !== 'raster' || !l.canvas) { L.toast('Select a photo layer to develop.'); return Promise.resolve(); } if (l.locked) { L.toast('This layer is locked.'); return Promise.resolve(); }
    L.cancelModes(); layer = l;
    if (l.raw && d.raws[l.raw.key] && !d.raws[l.raw.key].data) { const rw = d.raws[l.raw.key]; return L.busy('Decoding the original RAW file…', async () => { const r = await L.decodeRaw(rw.bytes); rw.data = r.data; rw.w = r.w; rw.h = r.h; }).then(() => { if (rw.data) return L.openDevelop(); }); }
    if (l.raw && d.raws[l.raw.key]) { src = d.raws[l.raw.key]; raw = true; s = JSON.parse(JSON.stringify(l.raw.s)); } else { src = { canvas: l.canvas, w: l.canvas.width, h: l.canvas.height }; s = L.devDefaults(false); }
    title = d.name; }
  return new Promise(resolve => {
    let T; try { T = setupSource(src); } catch (e) { console.error(e); L.toast(e.message, 6000); return resolve(); }
    const base = L.devDefaults(raw);
    if (opt && opt.raw && T.stats) { const k = L.clamp(Math.log2(0.16 / Math.max(T.stats.p50, 1e-4)), 0, 1.5); s.exp = Math.round(Math.min(k, Math.max(0, Math.log2(1.3 / Math.max(T.stats.p99, 1e-4)))) * 20) / 20; base.exp = s.exp; }
    D = { src, s, raw, T, z: 1, px: 0, py: 0, before: false, wbPick: false };
    const root = L.$('#develop'); root.textContent = ''; root.hidden = false; L.modal++;
    const cv = el('canvas', { class: 'dv-canvas' }), wrap = el('div', { class: 'dv-view' }, cv), hc = el('canvas', { width: 256, height: 90, class: 'dv-hist' });
    const side = el('div', { class: 'dv-side' }), ctx = cv.getContext('2d'); let vw = 1, vh = 1, dpr = 1, q = 0, rows = [], histT = 0;
    const fit = () => { D.z = Math.min((vw - 40) / src.w, (vh - 40) / src.h); D.px = (vw - src.w * D.z) / 2; D.py = (vh - src.h * D.z) / 2; };
    const draw = () => { q = 0; if (!D) return; const W = cv.width, H = cv.height; ctx.fillStyle = L.workColor || '#e5a89b'; ctx.fillRect(0, 0, W, H);
      const x0 = Math.max(0, D.px), y0 = Math.max(0, D.py), x1 = Math.min(vw, D.px + src.w * D.z), y1 = Math.min(vh, D.py + src.h * D.z); if (x1 - x0 < 1 || y1 - y0 < 1) return;
      const ow = Math.round((x1 - x0) * dpr), oh = Math.round((y1 - y0) * dpr), zz = D.z;
      try { const c = renderRegion(T, src, D.before ? base : s, raw, (x0 - D.px) / zz, (y0 - D.py) / zz, (x1 - x0) / zz, (y1 - y0) / zz, ow, oh); ctx.drawImage(c, 0, c.height - oh, ow, oh, Math.round(x0 * dpr), Math.round(y0 * dpr), ow, oh); } catch (e) { console.error(e); return; }
      const now = performance.now(); if (now - histT > 250) { histT = now; const t = L.mk(128, 96), tc = L.cx(t, { willReadFrequently: true }); tc.drawImage(cv, Math.round(x0 * dpr), Math.round(y0 * dpr), ow, oh, 0, 0, 128, 96); const dd = tc.getImageData(0, 0, 128, 96).data, R = new Uint32Array(256), Gg = new Uint32Array(256), B = new Uint32Array(256); for (let i = 0; i < dd.length; i += 4) { R[dd[i]]++; Gg[dd[i + 1]]++; B[dd[i + 2]]++; }
        let mx = 1; for (let i = 2; i < 254; i++) mx = Math.max(mx, R[i], Gg[i], B[i]); const hx = hc.getContext('2d'); hx.clearRect(0, 0, 256, 90); hx.globalCompositeOperation = 'lighter'; for (const [a, col] of [[R, '#e04848'], [Gg, '#3fb950'], [B, '#4f7dff']]) { hx.fillStyle = col; hx.beginPath(); hx.moveTo(0, 90); for (let i = 0; i < 256; i++) hx.lineTo(i, 90 - Math.min(1, a[i] / mx) * 90); hx.lineTo(256, 90); hx.fill(); }
        hx.globalCompositeOperation = 'source-over'; hx.fillStyle = '#ff4040'; if (R[255] + Gg[255] + B[255] > dd.length / 4 * 0.02) hx.fillRect(250, 2, 5, 5); hx.fillStyle = '#4080ff'; if (R[0] + Gg[0] + B[0] > dd.length / 4 * 0.02) hx.fillRect(1, 2, 5, 5); } };
    const rq = () => { if (!q) q = requestAnimationFrame(draw); };
    const ro = new ResizeObserver(() => { const first = vw === 1; vw = wrap.clientWidth; vh = wrap.clientHeight; dpr = Math.min(devicePixelRatio || 1, 2); cv.width = Math.max(1, Math.round(vw * dpr)); cv.height = Math.max(1, Math.round(vh * dpr)); cv.style.width = vw + 'px'; cv.style.height = vh + 'px'; if (first || D.fitted) { fit(); D.fitted = true; } rq(); }); ro.observe(wrap);
    const zoomAt = (z, cx, cy) => { z = L.clamp(z, 0.02, 8); const ix = (cx - D.px) / D.z, iy = (cy - D.py) / D.z; D.z = z; D.px = cx - ix * z; D.py = cy - iy * z; D.fitted = false; rq(); zl.textContent = Math.round(z * 100) + '%'; };
    cv.addEventListener('wheel', e => { e.preventDefault(); const r = cv.getBoundingClientRect(); if (e.ctrlKey || e.metaKey || e.altKey) zoomAt(D.z * Math.exp(-e.deltaY * (e.ctrlKey && !e.metaKey ? .012 : .004)), e.clientX - r.left, e.clientY - r.top); else { D.px -= e.deltaX; D.py -= e.deltaY; D.fitted = false; rq(); } }, { passive: false });
    const sample = (ix, iy) => { ix = Math.round(ix); iy = Math.round(iy); if (ix < 2 || iy < 2 || ix >= src.w - 2 || iy >= src.h - 2) return null; let r = 0, g = 0, b = 0;
      if (src.data) { for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const i = ((iy + y) * src.w + ix + x) * 3; r += src.data[i]; g += src.data[i + 1]; b += src.data[i + 2]; } return [r / 25 / 65535, g / 25 / 65535, b / 25 / 65535]; }
      const t = L.mk(5, 5), tc = L.cx(t, { willReadFrequently: true }); tc.drawImage(src.canvas, -(ix - 2), -(iy - 2)); const dd = tc.getImageData(0, 0, 5, 5).data, tl = v => { v /= 255; return v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; for (let i = 0; i < dd.length; i += 4) { r += tl(dd[i]); g += tl(dd[i + 1]); b += tl(dd[i + 2]); } return [r / 25, g / 25, b / 25]; };
    const setWB = rgb => { if (!rgb || Math.min(...rgb) < 1e-4) return; const a = 0.5 * Math.log(rgb[2] / rgb[0]), be = Math.log(rgb[1] / (rgb[0] * Math.exp(a))); s.wbT = Math.round(L.clamp(a / .6 * 100, -150, 150)); s.wbTi = Math.round(L.clamp(be / .4 * 100, -150, 150)); sync(); };
    cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      if (D.wbPick) { setWB(sample((x - D.px) / D.z, (y - D.py) / D.z)); D.wbPick = false; cv.style.cursor = 'grab'; wbB.classList.remove('on'); return; }
      const sx = x - D.px, sy = y - D.py; const mv = ev => { D.px = ev.clientX - r.left - sx; D.py = ev.clientY - r.top - sy; D.fitted = false; rq(); }; cv.addEventListener('pointermove', mv); cv.addEventListener('pointerup', () => cv.removeEventListener('pointermove', mv), { once: true }); });
    cv.addEventListener('dblclick', e => { const r = cv.getBoundingClientRect(); if (D.z < 0.99) zoomAt(1, e.clientX - r.left, e.clientY - r.top); else { fit(); D.fitted = true; zl.textContent = 'Fit'; rq(); } });
    const sync = () => { rows.forEach(r => r.update && r.update()); rq(); };
    const R = (k, label, min, max, step = 1, unit = '') => { const r = L.rangeRow({ label, min, max, step, unit, def: base[k] }, () => s[k], v => { s[k] = v; rq(); }); rows.push(r); return r; };
    const RA = (arr, i, label) => { const r = L.rangeRow({ label, min: -100, max: 100, step: 1, def: 0 }, () => s[arr][i], v => { s[arr][i] = v; rq(); }); rows.push(r); return r; };
    const sec = (title, open, ...kids) => { const d = el('details', { class: 'dv-sec' }, el('summary', null, title), ...kids); d.open = open; return d; };
    const profSel = el('select', { onchange: () => { s.profile = profSel.value; rq(); } }, Object.entries(PROFILES).map(([k, v]) => el('option', { value: k }, v[0]))); profSel.value = s.profile; rows.push({ update: () => { profSel.value = s.profile; } });
    const wbB = el('button', { class: 'btn small', title: 'Then click something in the photo that should be neutral grey or white', onclick: () => { D.wbPick = !D.wbPick; wbB.classList.toggle('on', D.wbPick); cv.style.cursor = D.wbPick ? 'crosshair' : 'grab'; } }, '⌖ Pick neutral');
    const wbSel = el('select', { onchange: () => { const v = wbSel.value; if (v === 'shot') { s.wbT = 0; s.wbTi = 0; } else if (v === 'auto') setWB(T.stats && T.stats.gray); else { const [t, ti] = { day: [4, 2], cloudy: [14, 4], shade: [24, 6], tungsten: [-38, 0], fluor: [-18, 14], flash: [8, 2] }[v]; s.wbT = t; s.wbTi = ti; } sync(); } },
      [['shot', raw ? 'As shot (camera)' : 'Original'], ['auto', 'Auto'], ['day', 'Daylight'], ['cloudy', 'Cloudy'], ['shade', 'Shade'], ['tungsten', 'Tungsten (indoor bulbs)'], ['fluor', 'Fluorescent'], ['flash', 'Flash']].map(([v, t]) => el('option', { value: v }, t)));
    const curveP = s.curve, cw = L.curvesWidget(curveP, () => rq(), {}); rows.push({ update: () => { for (const k of ['rgb', 'r', 'g', 'b']) curveP[k] = s.curve[k]; cw.update(); } });
    const hslTabs = el('div', { class: 'dv-tabs' }), hslBody = el('div'); let hslMode = 'hs';
    const hslBuild = () => { hslBody.textContent = ''; HSLN.forEach((n, i) => hslBody.append(RA(hslMode, i, n))); for (const b of hslTabs.children) b.classList.toggle('on', b.dataset.m === hslMode); };
    for (const [m, t] of [['hh', 'Hue'], ['hs', 'Saturation'], ['hl', 'Luminance']]) hslTabs.append(el('button', { class: 'btn small', 'data-m': m, onclick: () => { hslMode = m; hslBuild(); } }, t)); hslBuild();
    const preSel = el('select', { onchange: () => { const p = PRESETS[preSel.value]; preSel.selectedIndex = 0; if (!p) return; const keepWB = [s.wbT, s.wbTi], ex = s.exp; Object.assign(s, JSON.parse(JSON.stringify(base)), { wbT: keepWB[0], wbTi: keepWB[1], exp: ex }, JSON.parse(JSON.stringify(p))); if (p.exp != null) s.exp = ex + p.exp; sync(); } }, Object.keys(PRESETS).map(k => el('option', null, k)));
    const zl = el('span', { class: 'dv-z' }, 'Fit');
    const meta = opt && opt.meta ? opt.meta : (layer && layer.raw && L.doc.raws[layer.raw.key].meta) || '';
    side.append(el('div', { class: 'dv-head' }, hc, el('div', { class: 'dv-meta' }, meta), el('div', { class: 'row2' }, el('button', { class: 'btn', title: 'Let Sol pick exposure and tone', onclick: () => { L.devAuto(s, T.stats); sync(); } }, '✨ Auto'), preSel, el('button', { class: 'btn', onclick: () => { const b2 = JSON.parse(JSON.stringify(base)); for (const k in b2) s[k] = b2[k]; sync(); } }, 'Reset'))),
      sec('Profile & White Balance', true, el('label', { class: 'sel' }, el('span', null, 'Look'), profSel), el('div', { class: 'row2' }, el('label', { class: 'sel' }, el('span', null, 'White balance'), wbSel), wbB), R('wbT', 'Temperature (blue ↔ yellow)', -150, 150), R('wbTi', 'Tint (green ↔ magenta)', -150, 150)),
      sec('Light', true, R('exp', 'Exposure', -5, 5, 0.05, ' EV'), R('contrast', 'Contrast', -100, 100), R('hi', 'Highlights', -100, 100), R('sh', 'Shadows', -100, 100), R('wh', 'Whites', -100, 100), R('bl', 'Blacks', -100, 100)),
      sec('Colour & Presence', true, R('vib', 'Vibrance', -100, 100), R('sat', 'Saturation', -100, 100), R('clarity', 'Clarity', -100, 100), R('dehaze', 'Dehaze', -100, 100)),
      sec('Tone Curve', false, cw),
      sec('Colour Mixer (HSL)', false, hslTabs, hslBody),
      sec('Colour Grading', false, R('gsH', 'Shadows hue', 0, 360, 1, '°'), R('gsS', 'Shadows amount', 0, 100), R('ghH', 'Highlights hue', 0, 360, 1, '°'), R('ghS', 'Highlights amount', 0, 100), R('gBal', 'Balance', -100, 100)),
      sec('Detail', false, R('sharp', 'Sharpening', 0, 150), R('sharpR', 'Sharpen radius', 0.5, 3, 0.1, ' px'), R('nr', 'Noise reduction', 0, 100), R('nrc', 'Colour noise reduction', 0, 100), el('p', { class: 'note' }, 'Double-click the photo to view at 100% — the only accurate way to judge sharpening and noise.')),
      sec('Lens', false, R('dist', 'Distortion', -100, 100), R('caR', 'Fringing: red/cyan', -100, 100), R('caB', 'Fringing: blue/yellow', -100, 100), R('vig', 'Vignette (− dark, + light)', -100, 100), R('vigMid', 'Vignette midpoint', 0, 100)),
      sec('Effects', false, R('grain', 'Film grain', 0, 100), R('grainSize', 'Grain size', 1, 8, 0.5)));
    const baB = el('button', { class: 'btn', title: 'Hold to compare with the starting point (or hold the \\ key)' }, 'Before / After');
    const ba = on => { if (!D) return; D.before = on; baB.classList.toggle('on', on); rq(); }; baB.addEventListener('pointerdown', () => ba(true)); baB.addEventListener('pointerup', () => ba(false)); baB.addEventListener('pointerleave', () => ba(false));
    const close = () => { ro.disconnect(); window.removeEventListener('keydown', onKey, true); window.removeEventListener('keyup', onKeyUp, true); G.gl.deleteTexture(T.tex); G.gl.deleteTexture(T.aux); root.hidden = true; root.textContent = ''; D = null; L.modal--; L.setCursor(); resolve(); };
    const apply = () => L.busy('Developing at full resolution…', async () => {
      const out = fullRender(), keep = JSON.parse(JSON.stringify(s));
      if (opt && opt.raw) { const key = 'raw' + L.uid(), d = L.newDocFromCanvas(out, title.replace(/\.[^.]+$/, ''), { name: 'RAW photo', raw: { key, s: keep } }); d.raws[key] = { data: src.data, w: src.w, h: src.h, bytes: opt.bytes, fileName: title, meta: opt.meta }; d.saved = false; L.emit('docs'); }
      else { const d = L.doc, l = d.layers.find(q2 => q2.id === layer.id); L.edit(raw ? 'Develop RAW' : 'Develop', () => { let res = out; if (d.sel && !raw) { const n = L.copyCanvas(l.canvas), c = L.cx(n), rc = L.cx(res); c.globalCompositeOperation = 'destination-out'; c.drawImage(d.sel, -l.x, -l.y); rc.globalCompositeOperation = 'destination-in'; rc.drawImage(d.sel, -l.x, -l.y); c.globalCompositeOperation = 'lighter'; c.drawImage(res, 0, 0); res = n; } else if (!raw) { const rc = L.cx(res); rc.globalCompositeOperation = 'destination-in'; rc.drawImage(l.canvas, 0, 0); }
        l.canvas = res; if (raw) l.raw = { key: l.raw.key, s: keep }; }); }
    }).then(close);
    const onKey = e => { if (e.target.matches('input[type=text],textarea')) return; e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); close(); } else if (e.key === 'Enter') { e.preventDefault(); apply(); } else if (e.key === '\\') ba(true); };
    const onKeyUp = e => { if (e.key === '\\') ba(false); };
    window.addEventListener('keydown', onKey, true); window.addEventListener('keyup', onKeyUp, true);
    root.append(el('div', { class: 'dv-main' }, el('div', { class: 'dv-bar' }, el('b', null, (raw ? 'Develop RAW — ' : 'Develop — ') + title), el('span', { class: 'sp' }), baB, el('button', { class: 'btn', onclick: () => { fit(); D.fitted = true; zl.textContent = 'Fit'; rq(); } }, 'Fit'), el('button', { class: 'btn', onclick: () => zoomAt(1, vw / 2, vh / 2) }, '100%'), zl), wrap),
      el('div', { class: 'dv-right' }, side, el('div', { class: 'dv-foot' }, el('button', { class: 'btn', onclick: close }, 'Cancel'), el('button', { class: 'btn primary', onclick: apply }, opt && opt.raw ? 'Open photo' : 'Apply'))));
    cv.style.cursor = 'grab';
  });
};
})();
