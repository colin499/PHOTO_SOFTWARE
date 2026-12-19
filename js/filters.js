'use strict';
/* Lumen — adjustment + filter library (shaders, parameter specs, LUT builders) */
(() => {
const L = window.L, G = L.GL, SH = G.SH;

/* ================= shaders ================= */
SH.copy = `uniform float uPre, uPost;
void main(){ vec4 t = texture(uSrc, UV); if (uPre > .5) t.rgb *= t.a; if (uPost > .5) t.rgb /= max(t.a, 1e-4); o = t; }`;

SH.adjust = `uniform int uType; uniform float uP[20]; uniform float uOpaque;
void main(){ vec4 s = texture(uSrc, UV); vec3 c = s.rgb; float l = luma(c);
  if (uType == 1) { c += uP[0] * .5 * (1. - (2. * c - 1.) * (2. * c - 1.)); float k = uP[1] > 0. ? 1. / (1. - uP[1] * .9) : 1. + uP[1]; c = (c - .5) * k + .5; }
  else if (uType == 2) { c = vec3(texture(uLut, vec2((c.r * 255. + .5) / 256., .5)).r, texture(uLut, vec2((c.g * 255. + .5) / 256., .5)).g, texture(uLut, vec2((c.b * 255. + .5) / 256., .5)).b); }
  else if (uType == 3) { vec3 lin = pow(c, vec3(2.2)) * exp2(uP[0]) + uP[1]; c = pow(max(lin, 0.), vec3(1. / (2.2 * max(uP[2], .01)))); }
  else if (uType == 4) { float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)); c = mix(vec3(l), c, 1. + uP[0] * (1. - sqrt(mx - mn))); l = luma(c); c = mix(vec3(l), c, 1. + uP[1]); }
  else if (uType == 5) { vec3 h = rgb2hsl(c);
    if (uP[3] > .5) { h.x = fract(uP[0]); h.y = clamp(uP[1], 0., 1.); } else { h.x = fract(h.x + uP[0]); h.y = clamp(h.y * (1. + uP[1]), 0., 1.); }
    c = hsl2rgb(h); c = uP[2] > 0. ? mix(c, vec3(1.), uP[2]) : c * (1. + uP[2]); }
  else if (uType == 6) { float ws = 1. - smoothstep(0., .55, l), wh = smoothstep(.45, 1., l), wm = 1. - ws - wh;
    c += (vec3(uP[0], uP[1], uP[2]) * ws + vec3(uP[3], uP[4], uP[5]) * max(wm, 0.) + vec3(uP[6], uP[7], uP[8]) * wh) * .5;
    if (uP[9] > .5) c += l - luma(c); }
  else if (uType == 7) { float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)); float h = rgb2hsl(c).x * 6.; int i = int(floor(h)) % 6; float f = fract(h);
    float w = mix(uP[i], uP[(i + 1) % 6], f); float g = clamp(mn + (mx - mn) * w, 0., 1.); c = vec3(g);
    if (uP[6] > .5) { vec3 t = vec3(uP[7], uP[8], uP[9]); c = g < .5 ? 2. * g * t : 1. - 2. * (1. - g) * (1. - t); c = mix(vec3(g), c, .6); } }
  else if (uType == 8) { vec3 f = c * vec3(uP[0], uP[1], uP[2]); vec3 r = mix(c, f, uP[3]); if (uP[4] > .5) r *= l / max(luma(r), 1e-4); c = r; }
  else if (uType == 9) { vec3 r = vec3(dot(c, vec3(uP[0], uP[1], uP[2])) + uP[9], dot(c, vec3(uP[3], uP[4], uP[5])) + uP[10], dot(c, vec3(uP[6], uP[7], uP[8])) + uP[11]); c = uP[12] > .5 ? vec3(r.r) : r; }
  else if (uType == 10) { c = 1. - c; }
  else if (uType == 11) { float n = max(uP[0], 2.); c = floor(c * n) / (n - 1.); }
  else if (uType == 12) { c = vec3(step(uP[0], l)); }
  else if (uType == 13) { c = texture(uLut, vec2((l * 255. + .5) / 256., .5)).rgb; }
  else if (uType == 14) { vec3 r = c * vec3(1. + uP[0] * .35, 1. - uP[1] * .25, 1. - uP[0] * .35); r += l - luma(r); c = r; }
  else if (uType == 15) { c = vec3(l); }
  o = vec4(clamp(c, 0., 1.), uOpaque > .5 ? 1. : s.a); }`;

SH.gauss = `uniform vec2 uDir; uniform float uSigma, uPre, uPost;
void main(){ float s = max(uSigma, .001); int R = int(ceil(s * 3.)); vec4 acc = vec4(0.); float ws = 0.;
  for (int i = -R; i <= R; i++) { float w = exp(-.5 * float(i * i) / (s * s)); vec4 t = texture(uSrc, UV + uDir * uTexel * float(i)); if (uPre > .5) t.rgb *= t.a; acc += t * w; ws += w; }
  acc /= ws; if (uPost > .5) acc.rgb /= max(acc.a, 1e-4); o = acc; }`;

SH.combine = `uniform int uMode; uniform float uA, uB, uC; uniform vec2 uV;
void main(){ vec4 b = texture(uSrc, UV), a = texture(uOrig, UV); vec3 c = a.rgb; float al = a.a;
  if (uMode == 0) { vec3 d = a.rgb - b.rgb; float m = smoothstep(uB, uB * 2. + .0005, abs(luma(d))); c = a.rgb + d * uA * m; }
  else if (uMode == 1) { c = a.rgb - b.rgb + .5; }
  else if (uMode == 2) { vec3 g = max(b.rgb - uB, 0.) / max(1. - uB, .01); c = 1. - (1. - a.rgb) * (1. - g * uA); }
  else if (uMode == 3) { float lb = luma(b.rgb); float ws = 1. - smoothstep(0., .6, lb), wh = smoothstep(.4, 1., lb);
    c = pow(c, vec3(1. / (1. + uA * 1.6 * ws))); c = 1. - pow(1. - c, vec3(1. / (1. + uB * 1.6 * wh))); c = mix(vec3(luma(c)), c, 1. + uC); }
  else if (uMode == 4) { c = a.rgb + (a.rgb - b.rgb) * uA * (1. - abs(2. * luma(a.rgb) - 1.)); }
  else if (uMode == 5) { vec2 n = (pix() - uRectO) / uRectS - uV; float d = abs(n.y * cos(uC) - n.x * sin(uC)); float t = smoothstep(uA, uA + uB + .001, d); c = mix(a.rgb, b.rgb, t); al = mix(a.a, b.a, t); }
  else if (uMode == 6) { vec2 n = (pix() - uRectO) / uRectS - uV; n.x *= uRectS.x / uRectS.y; float t = smoothstep(uA, uA + uB + .001, length(n)); c = mix(a.rgb, b.rgb, t); al = mix(a.a, b.a, t); }
  o = vec4(clamp(c, 0., 1.), al); }`;

SH.motion = `uniform vec2 uV; uniform int uMode; uniform float uA;
void main(){ vec4 acc = vec4(0.); float n = 0.;
  if (uMode == 0) { int N = clamp(int(length(uV)), 1, 96); for (int i = 0; i <= N; i++) { float t = float(i) / float(N) - .5; vec4 s = texture(uSrc, UV + uV * t * uTexel); s.rgb *= s.a; acc += s; n += 1.; } }
  else { vec2 ctr = uRectO + uV * uRectS; vec2 d = pix() - ctr;
    for (int i = 0; i < 48; i++) { float t = float(i) / 47. - .5; vec2 p;
      if (uMode == 1) p = ctr + d * (1. + t * uA); else { float an = t * uA; float cs = cos(an), sn = sin(an); p = ctr + vec2(d.x * cs - d.y * sn, d.x * sn + d.y * cs); }
      vec4 s = texture(uSrc, p / uSize); s.rgb *= s.a; acc += s; n += 1.; } }
  acc /= n; acc.rgb /= max(acc.a, 1e-4); o = acc; }`;

SH.noise = `uniform float uA, uB, uC;
void main(){ vec4 s = texture(uSrc, UV); vec2 p = floor(pix() / max(uScale, 1.)) + uC;
  vec3 n = vec3(hash(p) + hash(p + 17.3) + hash(p + 41.7), hash(p + 5.1) + hash(p + 91.3) + hash(p + 63.9), hash(p + 11.9) + hash(p + 29.5) + hash(p + 77.1)) / 3. - .5;
  if (uB > .5) n = vec3(n.r); o = vec4(clamp(s.rgb + n * uA * 2., 0., 1.), s.a); }`;

SH.bilateral = `uniform float uA, uB;
void main(){ vec4 c0 = texture(uSrc, UV); vec3 acc = vec3(0.); float ws = 0.; float st = max(uB, 1.);
  for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) { vec3 t = texture(uSrc, UV + vec2(x, y) * st * uTexel).rgb; vec3 d = t - c0.rgb;
    float w = exp(-dot(d, d) / (2. * uA * uA + 1e-6)) * exp(-float(x * x + y * y) / 12.); acc += t * w; ws += w; }
  o = vec4(acc / ws, c0.a); }`;

SH.median = `uniform float uB;
void main(){ vec4 c0 = texture(uSrc, UV); vec3 v[9]; int k = 0; float st = max(uB, 1.);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) v[k++] = texture(uSrc, UV + vec2(x, y) * st * uTexel).rgb;
  for (int i = 0; i < 9; i++) for (int j = i + 1; j < 9; j++) { vec3 a = min(v[i], v[j]), b = max(v[i], v[j]); v[i] = a; v[j] = b; }
  o = vec4(v[4], c0.a); }`;

SH.stylize = `uniform int uMode; uniform float uA, uB; uniform vec2 uV;
void main(){ vec2 p = pix(); vec4 s = texture(uSrc, UV); vec3 c = s.rgb;
  if (uMode == 0) { float cell = max(uA, 1.); vec2 q = floor((p - uRectO) / cell) * cell + cell * .5 + uRectO; s = texture(uSrc, q / uSize); c = s.rgb; }
  else if (uMode == 1) { vec3 d = texture(uSrc, (p + uV) / uSize).rgb - texture(uSrc, (p - uV) / uSize).rgb; c = vec3(.5 + luma(d) * uA); }
  else if (uMode == 2) { float st = max(uScale, 1.); vec3 gx = vec3(0.), gy = vec3(0.);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 t = texture(uSrc, (p + vec2(x, y) * st) / uSize).rgb; gx += t * float(x) * (y == 0 ? 2. : 1.); gy += t * float(y) * (x == 0 ? 2. : 1.); }
    vec3 e = sqrt(gx * gx + gy * gy) * uA; c = uB > .5 ? 1. - e : e; }
  else if (uMode == 3) { vec2 n = (p - uRectO) / uRectS - .5; n.x *= mix(1., uRectS.x / uRectS.y, uV.y); float d = length(n) * 1.4142;
    float v = smoothstep(uV.x - uB * .5, uV.x + uB * .5 + .001, d); c = uA < 0. ? c * (1. + uA * v) : mix(c, vec3(1.), uA * v); }
  else if (uMode == 4) { float cell = max(uA, 2.); float an = .5; mat2 r = mat2(cos(an), -sin(an), sin(an), cos(an)); vec2 q = r * (p - uRectO); vec2 g = floor(q / cell) * cell + cell * .5;
    float l = luma(texture(uSrc, (transpose(r) * g + uRectO) / uSize).rgb); float rad = sqrt(1. - l) * cell * .72; float d = length(q - g);
    c = vec3(smoothstep(rad - 1., rad + 1., d)); }
  else if (uMode == 5) { float l = luma(c); vec3 sep = vec3(l) * vec3(1.07, .92, .72) + vec3(.03, .01, 0.); c = mix(c, sep, uA); }
  o = vec4(clamp(c, 0., 1.), s.a); }`;

SH.distort = `uniform int uMode; uniform float uA, uB;
void main(){ vec2 asp = vec2(uRectS.x / uRectS.y, 1.); vec2 n = ((pix() - uRectO) / uRectS - .5) * asp; float r = length(n);
  if (uMode == 0) { float R = max(uB, .01); if (r < R) { float t = 1. - r / R; float an = uA * t * t; float cs = cos(an), sn = sin(an); n = vec2(n.x * cs - n.y * sn, n.x * sn + n.y * cs); } }
  else if (uMode == 1) { float R = max(uB, .01); if (r < R) { float t = r / R; float k = uA > 0. ? pow(t, 1. + uA * 1.5) : pow(t, 1. / (1. - uA * 1.5)); n *= k / max(t, 1e-4); } }
  else if (uMode == 2) { float wl = max(uB, 2.) * uScale / uRectS.y; float am = uA * uScale / uRectS.y; n += vec2(sin(n.y / wl * 6.2832), sin(n.x / wl * 6.2832)) * am; }
  else if (uMode == 3) { float wl = max(uB, 2.) * uScale / uRectS.y; float am = uA * uScale / uRectS.y; n += normalize(n + 1e-5) * sin(r / wl * 6.2832) * am; }
  else if (uMode == 4) { float r2 = r * r / .5; n *= (1. + uA * r2) / (1. + min(uA, 0.) * .5); }
  vec2 q = (n / asp + .5) * uRectS + uRectO; vec2 uv = q / uSize;
  o = (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) ? vec4(0.) : texture(uSrc, uv); }`;

SH.clouds = `uniform float uA, uC; uniform vec3 uC1, uC2;
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y); }
void main(){ vec2 p = (pix() - uRectO) / uRectS.y * uA + uC; float v = 0., a = .5; for (int i = 0; i < 7; i++) { v += a * vn(p); p = p * 2.03 + 11.7; a *= .5; }
  o = vec4(mix(uC2, uC1, smoothstep(.2, .8, v)), 1.); }`;

SH.thresh = `uniform int uMode; uniform float uA, uB, uC;
void main(){ float b = texture(uSrc, UV).a, a0 = texture(uOrig, UV).a, a;
  if (uMode == 0) a = smoothstep(uA - uB, uA + uB, b);
  else if (uMode == 1) a = smoothstep(uA - uB, uA + uB, b) * (1. - smoothstep(uC - uB, uC + uB, b));
  else if (uMode == 2) a = smoothstep(uA - uB, uA + uB, b) * (1. - a0);
  else a = a0 * (1. - smoothstep(uA - uB, uA + uB, b));
  o = vec4(0., 0., 0., a); }`;

/* ================= helpers ================= */
/* gaussian blur passes with automatic down-sampling for big radii (keeps it fast on 26MP+ images) */
const blurPasses = (sigma, W, H) => {
  sigma = Math.max(sigma, 0.01);
  let f = 1; while (sigma / f > 6 && f < 128) f *= 2;
  const ps = []; let w = W, h = H;
  for (let k = 1; k < f; k *= 2) { w = Math.max(1, Math.ceil(w / 2)); h = Math.max(1, Math.ceil(h / 2)); ps.push({ p: 'copy', w, h, u: {} }); }
  ps.push({ p: 'gauss', w, h, u: { uDir: [1, 0], uSigma: sigma / f } });
  ps.push({ p: 'gauss', w, h, u: { uDir: [0, 1], uSigma: sigma / f } });
  if (f > 1) ps.push({ p: 'copy', w: W, h: H, u: {} });
  ps[0].u.uPre = 1; ps[ps.length - 1].u.uPost = 1;
  return ps;
};
L.blurPasses = blurPasses;
const rectU = R => ({ uRectO: R.o, uRectS: R.s });
const rgb1 = hex => L.hexToRgb(hex).map(v => v / 255);

/* monotone cubic curve through points [[x,y]…] (0-255) → Uint8Array(256) */
L.curveLut = pts => {
  const p = pts.slice().sort((a, b) => a[0] - b[0]), n = p.length, out = new Uint8Array(256);
  if (n < 2) { for (let i = 0; i < 256; i++) out[i] = n ? p[0][1] : i; return out; }
  const dx = [], m = [], t = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = Math.max(p[i + 1][0] - p[i][0], 1e-6); m[i] = (p[i + 1][1] - p[i][1]) / dx[i]; }
  t[0] = m[0]; t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  for (let i = 0; i < n - 1; i++) { if (m[i] === 0) { t[i] = t[i + 1] = 0; continue; } const a = t[i] / m[i], b = t[i + 1] / m[i], s = a * a + b * b; if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; } }
  let j = 0;
  for (let x = 0; x < 256; x++) {
    if (x <= p[0][0]) { out[x] = p[0][1]; continue; } if (x >= p[n - 1][0]) { out[x] = p[n - 1][1]; continue; }
    while (x > p[j + 1][0]) j++;
    const h = dx[j], s = (x - p[j][0]) / h, s2 = s * s, s3 = s2 * s;
    out[x] = L.clamp(Math.round((2 * s3 - 3 * s2 + 1) * p[j][1] + (s3 - 2 * s2 + s) * h * t[j] + (-2 * s3 + 3 * s2) * p[j + 1][1] + (s3 - s2) * h * t[j + 1]), 0, 255);
  }
  return out;
};
const levelLut = a => { const [b, g, w, ob, ow] = a, out = new Uint8Array(256); for (let i = 0; i < 256; i++) { let v = L.clamp((i - b) / Math.max(w - b, 1), 0, 1); v = Math.pow(v, 1 / Math.max(g, 0.01)); out[i] = Math.round(ob + (ow - ob) * v); } return out; };
const pack = (m, r, g, b) => { const o = new Uint8Array(1024); for (let i = 0; i < 256; i++) { o[i * 4] = r[m[i]]; o[i * 4 + 1] = g[m[i]]; o[i * 4 + 2] = b[m[i]]; o[i * 4 + 3] = m[i]; } return o; };
L.curvesLut = p => pack(L.curveLut(p.rgb), L.curveLut(p.r), L.curveLut(p.g), L.curveLut(p.b));
L.levelsLut = p => pack(levelLut(p.rgb), levelLut(p.r), levelLut(p.g), levelLut(p.b));

/* gradients */
L.GRADS = [['fgbg', 'Foreground → Background'], ['fgt', 'Foreground → Transparent'], ['bw', 'Black → White'], ['sunset', 'Sunset'], ['ocean', 'Ocean'], ['gold', 'Gold'], ['sepia', 'Sepia tone'], ['duo', 'Teal & Orange'], ['rainbow', 'Rainbow'], ['chrome', 'Chrome']];
L.gradStops = id => ({
  fgbg: [[0, L.fg], [1, L.bg]], fgt: [[0, L.fg], [1, L.rgba(L.fg, 0)]], bw: [[0, '#000000'], [1, '#ffffff']],
  sunset: [[0, '#1a1040'], [.35, '#a0306a'], [.65, '#f0703a'], [1, '#ffe08a']], ocean: [[0, '#02142e'], [.5, '#0f6fa8'], [1, '#bff3ee']],
  gold: [[0, '#2b1700'], [.5, '#c98a1b'], [.8, '#ffe08a'], [1, '#fffbe6']], sepia: [[0, '#1a0f05'], [.5, '#8a6a45'], [1, '#f7ecd8']],
  duo: [[0, '#06343c'], [.5, '#8a8a80'], [1, '#ffb070']], rainbow: [[0, '#ff0000'], [.17, '#ffff00'], [.33, '#00ff00'], [.5, '#00ffff'], [.67, '#0000ff'], [.83, '#ff00ff'], [1, '#ff0000']],
  chrome: [[0, '#2a2a2a'], [.3, '#f4f4f4'], [.5, '#6a6a6a'], [.52, '#101010'], [.8, '#e0e0e0'], [1, '#808080']],
}[id] || [[0, '#000000'], [1, '#ffffff']]);
L.gradLut = (stops, reverse) => {
  const cv = L.mk(256, 1), x = L.cx(cv, { willReadFrequently: true }), g = x.createLinearGradient(0, 0, 256, 0);
  for (const [t, col] of stops) g.addColorStop(reverse ? 1 - t : t, col);
  x.fillStyle = g; x.fillRect(0, 0, 256, 1); return new Uint8Array(x.getImageData(0, 0, 256, 1).data.buffer);
};

/* histogram of a canvas (down-sampled) */
L.histOf = cv => {
  const s = Math.min(1, 512 / Math.max(cv.width, cv.height)), w = Math.max(1, Math.round(cv.width * s)), h = Math.max(1, Math.round(cv.height * s));
  const t = L.mk(w, h), x = L.cx(t, { willReadFrequently: true }); x.drawImage(cv, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, H = { r: new Uint32Array(256), g: new Uint32Array(256), b: new Uint32Array(256), l: new Uint32Array(256), n: 0 };
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) continue; H.r[d[i]]++; H.g[d[i + 1]]++; H.b[d[i + 2]]++; H.l[(d[i] * 54 + d[i + 1] * 183 + d[i + 2] * 19) >> 8]++; H.n++; }
  return H;
};
const ends = (h, n, clip) => { let lo = 0, hi = 255, a = 0; const t = n * clip; while (lo < 254 && (a += h[lo]) < t) lo++; a = 0; while (hi > lo + 1 && (a += h[hi]) < t) hi--; return [lo, hi]; };
L.autoLevels = (cv, mode) => {
  const H = L.histOf(cv), p = { rgb: [0, 1, 255, 0, 255], r: [0, 1, 255, 0, 255], g: [0, 1, 255, 0, 255], b: [0, 1, 255, 0, 255] };
  if (!H.n) return p;
  if (mode === 'contrast') { const [lo, hi] = ends(H.l, H.n, 0.002); p.rgb = [lo, 1, hi, 0, 255]; return p; }
  const means = {};
  for (const ch of ['r', 'g', 'b']) { const [lo, hi] = ends(H[ch], H.n, 0.002); p[ch] = [lo, 1, hi, 0, 255]; let s = 0; for (let i = 0; i < 256; i++) s += H[ch][i] * L.clamp((i - lo) / Math.max(hi - lo, 1), 0, 1); means[ch] = s / H.n; }
  if (mode === 'color') { const avg = (means.r + means.g + means.b) / 3; for (const ch of ['r', 'g', 'b']) if (means[ch] > 0.01 && means[ch] < 0.99) p[ch][1] = L.clamp(Math.log(means[ch]) / Math.log(L.clamp(avg, 0.01, 0.99)), 0.5, 2); }
  return p;
};

/* ================= registry ================= */
const FX = L.FX = {};
const R = (k, label, min, max, def, step = 1, unit = '') => ({ k, label, min, max, def, step, unit });
const adj = (id, name, type, ui, toU, extra) => {
  FX[id] = Object.assign({ name, cat: 'adjust', adj: true, ui }, extra);
  G.F[id] = p => { const r = toU(p) || {}; return [{ p: 'adjust', u: { uType: type, uP: Float32Array.from(Object.assign(new Array(20).fill(0), r.P || [])), uLut: r.lut, uOpaque: p._opaque ? 1 : 0 } }]; };
};
const D5 = () => [0, 1, 255, 0, 255];
adj('brightness', 'Brightness/Contrast', 1, [R('b', 'Brightness', -100, 100, 0), R('c', 'Contrast', -100, 100, 0)], p => ({ P: [p.b / 100, p.c / 100] }));
adj('levels', 'Levels', 2, [{ type: 'levels' }], p => ({ lut: L.levelsLut(p) }), { def: () => ({ rgb: D5(), r: D5(), g: D5(), b: D5() }) });
adj('curves', 'Curves', 2, [{ type: 'curves' }], p => ({ lut: L.curvesLut(p) }), { def: () => ({ rgb: [[0, 0], [255, 255]], r: [[0, 0], [255, 255]], g: [[0, 0], [255, 255]], b: [[0, 0], [255, 255]] }) });
adj('exposure', 'Exposure', 3, [R('ev', 'Exposure', -5, 5, 0, 0.01, ' EV'), R('offset', 'Offset', -0.5, 0.5, 0, 0.001), R('gamma', 'Gamma', 0.1, 3, 1, 0.01)], p => ({ P: [p.ev, p.offset, p.gamma] }));
adj('vibrance', 'Vibrance', 4, [R('vib', 'Vibrance', -100, 100, 0), R('sat', 'Saturation', -100, 100, 0)], p => ({ P: [p.vib / 100, p.sat / 100] }));
adj('huesat', 'Hue/Saturation', 5, [R('h', 'Hue', -180, 180, 0, 1, '°'), R('s', 'Saturation', -100, 100, 0), R('l', 'Lightness', -100, 100, 0), { k: 'colorize', type: 'check', label: 'Colorize', def: false }],
  p => ({ P: p.colorize ? [(p.h + 360) / 360, (p.s + 100) / 200, p.l / 100, 1] : [p.h / 360, p.s / 100, p.l / 100, 0] }));
adj('colorbalance', 'Color Balance', 6, [{ type: 'head', label: 'Shadows' }, R('sr', 'Cyan – Red', -100, 100, 0), R('sg', 'Magenta – Green', -100, 100, 0), R('sb', 'Yellow – Blue', -100, 100, 0),
  { type: 'head', label: 'Midtones' }, R('mr', 'Cyan – Red', -100, 100, 0), R('mg', 'Magenta – Green', -100, 100, 0), R('mb', 'Yellow – Blue', -100, 100, 0),
  { type: 'head', label: 'Highlights' }, R('hr', 'Cyan – Red', -100, 100, 0), R('hg', 'Magenta – Green', -100, 100, 0), R('hb', 'Yellow – Blue', -100, 100, 0), { k: 'keep', type: 'check', label: 'Preserve luminosity', def: true }],
  p => ({ P: [p.sr, p.sg, p.sb, p.mr, p.mg, p.mb, p.hr, p.hg, p.hb].map(v => v / 100).concat(p.keep ? 1 : 0) }));
adj('bw', 'Black & White', 7, [R('r', 'Reds', -200, 300, 40), R('y', 'Yellows', -200, 300, 60), R('g', 'Greens', -200, 300, 40), R('c', 'Cyans', -200, 300, 60), R('b', 'Blues', -200, 300, 20), R('m', 'Magentas', -200, 300, 80),
  { k: 'tint', type: 'check', label: 'Tint', def: false }, { k: 'col', type: 'color', label: 'Tint colour', def: '#e1d3b3' }],
  p => ({ P: [p.r, p.y, p.g, p.c, p.b, p.m].map(v => v / 100).concat(p.tint ? 1 : 0, rgb1(p.col)) }));
adj('photofilter', 'Photo Filter', 8, [{ k: 'col', type: 'color', label: 'Filter colour', def: '#ec8a00' }, R('d', 'Density', 0, 100, 25, 1, '%'), { k: 'keep', type: 'check', label: 'Preserve luminosity', def: true }],
  p => ({ P: [...rgb1(p.col), p.d / 100, p.keep ? 1 : 0] }));
adj('mixer', 'Channel Mixer', 9, [{ type: 'head', label: 'Red output' }, R('rr', 'Red', -200, 200, 100), R('rg', 'Green', -200, 200, 0), R('rb', 'Blue', -200, 200, 0),
  { type: 'head', label: 'Green output' }, R('gr', 'Red', -200, 200, 0), R('gg', 'Green', -200, 200, 100), R('gb', 'Blue', -200, 200, 0),
  { type: 'head', label: 'Blue output' }, R('br', 'Red', -200, 200, 0), R('bg', 'Green', -200, 200, 0), R('bb', 'Blue', -200, 200, 100), { k: 'mono', type: 'check', label: 'Monochrome (uses Red output)', def: false }],
  p => ({ P: [p.rr, p.rg, p.rb, p.gr, p.gg, p.gb, p.br, p.bg, p.bb].map(v => v / 100).concat(0, 0, 0, p.mono ? 1 : 0) }));
adj('invert', 'Invert', 10, [], () => ({}));
adj('posterize', 'Posterize', 11, [R('n', 'Levels', 2, 32, 4)], p => ({ P: [p.n] }));
adj('threshold', 'Threshold', 12, [R('t', 'Threshold level', 1, 255, 128)], p => ({ P: [p.t / 255] }));
adj('gradmap', 'Gradient Map', 13, [{ k: 'stops', type: 'gradient', label: 'Gradient', def: 'bw' }, { k: 'rev', type: 'check', label: 'Reverse', def: false }], p => ({ lut: L.gradLut(p.stops, p.rev) }));
adj('temp', 'Temperature/Tint', 14, [R('t', 'Temperature (blue – yellow)', -100, 100, 0), R('ti', 'Tint (green – magenta)', -100, 100, 0)], p => ({ P: [p.t / 100, p.ti / 100] }));
adj('desaturate', 'Desaturate', 15, [], () => ({}));

const flt = (id, name, cat, ui, passes, extra) => { FX[id] = Object.assign({ name, cat, ui }, extra); G.F[id] = passes; };
flt('shadhigh', 'Shadows/Highlights', 'adjust', [R('s', 'Shadows (brighten)', 0, 100, 35, 1, '%'), R('h', 'Highlights (darken)', 0, 100, 0, 1, '%'), R('r', 'Radius', 5, 200, 40, 1, ' px'), R('c', 'Colour', -50, 50, 10)],
  (p, s, W, H) => [...blurPasses(p.r * s, W, H), { p: 'combine', u: { uMode: 3, uA: p.s / 100, uB: p.h / 100, uC: p.c / 100 } }]);

flt('gaussian', 'Gaussian Blur', 'blur', [R('r', 'Radius', 0.1, 250, 4, 0.1, ' px')], (p, s, W, H) => blurPasses(p.r * s, W, H));
flt('motion', 'Motion Blur', 'blur', [R('a', 'Angle', -90, 90, 0, 1, '°'), R('d', 'Distance', 1, 400, 30, 1, ' px')],
  (p, s) => { const a = p.a * Math.PI / 180, d = Math.max(1, p.d * s); return [{ p: 'motion', u: { uMode: 0, uV: [Math.cos(a) * d, -Math.sin(a) * d] } }]; });
flt('zoomblur', 'Radial Blur', 'blur', [{ k: 'm', type: 'select', label: 'Method', def: 'zoom', opts: [['zoom', 'Zoom'], ['spin', 'Spin']] }, R('a', 'Amount', 1, 100, 15), R('x', 'Centre X', 0, 100, 50, 1, '%'), R('y', 'Centre Y', 0, 100, 50, 1, '%')],
  (p, s, W, H, Rc) => [{ p: 'motion', u: { uMode: p.m === 'zoom' ? 1 : 2, uA: p.a / 100 * (p.m === 'zoom' ? 0.6 : 0.5), uV: [p.x / 100, p.y / 100], ...rectU(Rc) } }]);
flt('tiltshift', 'Tilt-Shift', 'blur', [R('r', 'Blur', 1, 100, 15, 1, ' px'), R('y', 'Focus position', 0, 100, 50, 1, '%'), R('w', 'Focus width', 0, 80, 15, 1, '%'), R('f', 'Transition', 1, 80, 25, 1, '%'), R('a', 'Angle', -90, 90, 0, 1, '°')],
  (p, s, W, H, Rc) => [...blurPasses(p.r * s, W, H), { p: 'combine', u: { uMode: 5, uA: p.w / 200, uB: p.f / 100, uC: p.a * Math.PI / 180, uV: [0.5, p.y / 100], ...rectU(Rc) } }]);
flt('irisblur', 'Iris Blur (background blur)', 'blur', [R('r', 'Blur', 1, 100, 15, 1, ' px'), R('x', 'Centre X', 0, 100, 50, 1, '%'), R('y', 'Centre Y', 0, 100, 50, 1, '%'), R('w', 'Sharp area', 0, 100, 25, 1, '%'), R('f', 'Transition', 1, 100, 30, 1, '%')],
  (p, s, W, H, Rc) => [...blurPasses(p.r * s, W, H), { p: 'combine', u: { uMode: 6, uA: p.w / 100, uB: p.f / 100, uV: [p.x / 100, p.y / 100], ...rectU(Rc) } }]);

flt('unsharp', 'Unsharp Mask', 'sharpen', [R('a', 'Amount', 1, 500, 80, 1, '%'), R('r', 'Radius', 0.1, 100, 1.5, 0.1, ' px'), R('t', 'Threshold', 0, 50, 0)],
  (p, s, W, H) => [...blurPasses(p.r * s, W, H), { p: 'combine', u: { uMode: 0, uA: p.a / 100, uB: p.t / 255 } }]);
flt('sharpen', 'Sharpen', 'sharpen', [], (p, s, W, H) => [...blurPasses(1 * s, W, H), { p: 'combine', u: { uMode: 0, uA: 0.7, uB: 0 } }]);
flt('sharpenmore', 'Sharpen More', 'sharpen', [], (p, s, W, H) => [...blurPasses(1.2 * s, W, H), { p: 'combine', u: { uMode: 0, uA: 1.6, uB: 0 } }]);
flt('clarity', 'Clarity (local contrast)', 'sharpen', [R('a', 'Amount', -100, 100, 40), R('r', 'Radius', 10, 200, 60, 1, ' px')],
  (p, s, W, H) => [...blurPasses(p.r * s, W, H), { p: 'combine', u: { uMode: 4, uA: p.a / 100 * 1.2 } }]);
flt('highpass', 'High Pass', 'sharpen', [R('r', 'Radius', 0.1, 250, 10, 0.1, ' px')], (p, s, W, H) => [...blurPasses(p.r * s, W, H), { p: 'combine', u: { uMode: 1 } }]);

flt('addnoise', 'Add Noise (film grain)', 'noise', [R('a', 'Amount', 0.5, 100, 8, 0.5, '%'), { k: 'mono', type: 'check', label: 'Monochromatic', def: true }], (p, s) => [{ p: 'noise', u: { uA: p.a / 100, uB: p.mono ? 1 : 0, uC: 3.7, uScale: s } }]);
flt('denoise', 'Reduce Noise', 'noise', [R('a', 'Strength', 1, 100, 30), R('r', 'Size', 1, 4, 1, 0.5)], (p, s) => [{ p: 'bilateral', u: { uA: p.a / 100 * 0.25, uB: p.r * s } }]);
flt('median', 'Median (dust & speckles)', 'noise', [R('r', 'Radius', 1, 6, 1, 0.5, ' px')], (p, s) => [{ p: 'median', u: { uB: p.r * s } }]);

flt('twirl', 'Twirl', 'distort', [R('a', 'Angle', -720, 720, 120, 1, '°'), R('r', 'Size', 5, 100, 70, 1, '%')], (p, s, W, H, Rc) => [{ p: 'distort', u: { uMode: 0, uA: p.a * Math.PI / 180, uB: p.r / 100 * 0.75, ...rectU(Rc) } }]);
flt('pinch', 'Pinch / Bulge', 'distort', [R('a', 'Amount (− pinch, + bulge)', -100, 100, 50), R('r', 'Size', 5, 100, 70, 1, '%')], (p, s, W, H, Rc) => [{ p: 'distort', u: { uMode: 1, uA: -p.a / 100, uB: p.r / 100 * 0.75, ...rectU(Rc) } }]);
flt('wave', 'Wave', 'distort', [R('a', 'Amplitude', 1, 200, 12, 1, ' px'), R('w', 'Wavelength', 4, 800, 120, 1, ' px')], (p, s, W, H, Rc) => [{ p: 'distort', u: { uMode: 2, uA: p.a, uB: p.w, uScale: s, ...rectU(Rc) } }]);
flt('ripple', 'Ripple', 'distort', [R('a', 'Amplitude', 1, 200, 10, 1, ' px'), R('w', 'Wavelength', 4, 800, 80, 1, ' px')], (p, s, W, H, Rc) => [{ p: 'distort', u: { uMode: 3, uA: p.a, uB: p.w, uScale: s, ...rectU(Rc) } }]);
flt('lens', 'Lens Correction', 'distort', [R('k', 'Distortion (− barrel, + pincushion)', -100, 100, 0), R('v', 'Vignette (− darken, + lighten)', -100, 100, 0), R('m', 'Vignette midpoint', 0, 100, 50)],
  (p, s, W, H, Rc) => [{ p: 'distort', u: { uMode: 4, uA: p.k / 100 * 0.5, ...rectU(Rc) } }, { p: 'stylize', u: { uMode: 3, uA: p.v / 100, uB: 0.6, uV: [p.m / 100, 1], ...rectU(Rc) } }]);

flt('vignette', 'Vignette', 'stylize', [R('a', 'Amount (− dark, + light)', -100, 100, -40), R('m', 'Midpoint', 0, 100, 50), R('f', 'Feather', 1, 100, 60), R('r', 'Roundness', 0, 100, 60)],
  (p, s, W, H, Rc) => [{ p: 'stylize', u: { uMode: 3, uA: p.a / 100, uB: p.f / 100, uV: [p.m / 100, p.r / 100], ...rectU(Rc) } }]);
flt('glow', 'Soft Glow', 'stylize', [R('r', 'Radius', 1, 200, 25, 1, ' px'), R('a', 'Strength', 0, 100, 50, 1, '%'), R('t', 'Threshold', 0, 95, 40, 1, '%')],
  (p, s, W, H) => [...blurPasses(p.r * s, W, H), { p: 'combine', u: { uMode: 2, uA: p.a / 100, uB: p.t / 100 } }]);
flt('sepia', 'Sepia', 'stylize', [R('a', 'Amount', 0, 100, 100, 1, '%')], p => [{ p: 'stylize', u: { uMode: 5, uA: p.a / 100 } }]);
flt('pixelate', 'Mosaic (pixelate)', 'stylize', [R('c', 'Cell size', 2, 300, 16, 1, ' px')], (p, s, W, H, Rc) => [{ p: 'stylize', u: { uMode: 0, uA: p.c * s, ...rectU(Rc) } }]);
flt('halftone', 'Halftone', 'stylize', [R('c', 'Dot size', 3, 100, 10, 1, ' px')], (p, s, W, H, Rc) => [{ p: 'stylize', u: { uMode: 4, uA: p.c * s, ...rectU(Rc) } }]);
flt('emboss', 'Emboss', 'stylize', [R('a', 'Angle', -180, 180, 135, 1, '°'), R('h', 'Height', 1, 20, 2, 0.5, ' px'), R('s', 'Amount', 10, 500, 150, 1, '%')],
  (p, s) => { const a = p.a * Math.PI / 180, d = p.h * s; return [{ p: 'stylize', u: { uMode: 1, uA: p.s / 100, uV: [Math.cos(a) * d, -Math.sin(a) * d] } }]; });
flt('edges', 'Find Edges', 'stylize', [R('a', 'Strength', 10, 400, 100, 1, '%'), { k: 'inv', type: 'check', label: 'White background', def: true }], (p, s) => [{ p: 'stylize', u: { uMode: 2, uA: p.a / 100, uB: p.inv ? 1 : 0, uScale: s } }]);
flt('clouds', 'Clouds', 'render', [R('s', 'Scale', 1, 20, 4, 0.1), R('seed', 'Variation', 0, 100, 1)],
  (p, s, W, H, Rc) => [{ p: 'clouds', u: { uA: p.s, uC: p.seed * 13.37, uC1: rgb1(L.fg), uC2: rgb1(L.bg), ...rectU(Rc) } }]);

/* selection helpers (operate on the alpha channel) */
G.F.selfeather = (p, s, W, H) => blurPasses(p.r, W, H);
G.F.selgrow = (p, s, W, H) => [...blurPasses(Math.abs(p.r), W, H), { p: 'thresh', u: { uMode: 0, uA: p.r > 0 ? 0.1587 : 0.8413, uB: Math.min(0.12, 0.4 / Math.max(Math.abs(p.r), 1)) } }];
G.F.selborder = (p, s, W, H) => { const e = Math.min(0.12, 0.4 / Math.max(p.r, 1)); const mode = { center: 1, outside: 2, inside: 3 }[p.pos || 'center'];
  return [...blurPasses(mode === 1 ? p.r / 2 : p.r, W, H), { p: 'thresh', u: { uMode: mode, uA: mode === 3 ? 0.8413 : 0.1587, uB: e, uC: 0.8413 } }]; };

L.fxDefaults = id => { const f = FX[id]; const p = f.def ? f.def() : {}; for (const u of f.ui) if (u.k) p[u.k] = u.type === 'gradient' ? L.gradStops(u.def) : u.def; return p; };
L.FXCATS = [['blur', 'Blur'], ['sharpen', 'Sharpen'], ['noise', 'Noise'], ['distort', 'Distort'], ['stylize', 'Stylize'], ['render', 'Render']];
})();
