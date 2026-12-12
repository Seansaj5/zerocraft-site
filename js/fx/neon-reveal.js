// Neon reveal: a tube of light switches on above a heading (it flickers, catches, and grows outward from the middle) and pours
// its light down over the heading, which is uncovered under it as the tube grows. A port of the owner's NeonReveal (React +
// three.js) to plain WebGL2: the shader (its tube, glow and pour of light, in perceptual colour) and the ignition and growth
// timing are theirs; the settings are ours (a short flicker, no strobing, nothing that keeps moving).
//
//   <link rel="stylesheet" href="css/fx/neon-reveal.css">
//   <section data-fx-neon> ...<h2>The heading</h2>... </section>
//   <script type="module" src="js/fx/neon-reveal.js"></script>
//
// The element is the section the light falls in; its first h2 is the heading. It plays once, when the section is mostly in view,
// and then rests, lit and still (no loop, no hum, nothing to redraw but a resize). The heading is real text all along; it is
// only masked while it is being uncovered, and after that it carries no mask. The picture lies behind the content and takes no
// taps. Reduced motion, no WebGL2 or only a software renderer: no picture, the heading is simply there (with reduced motion the
// tube is drawn once, lit and settled). The state is on the element as data-fx-state: wait, play, done, plain.

import { program, rgbOf, toLinear, webgl2 } from './gl.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const SEED = 0.04;

// Ours: a lavender tube over a violet light, one flicker, a slow growth, light that does not shout.
const LOOK = { colors: ['#e3d3ff', '#8a52ff'], thickness: 3, glow: 1, spill: 0.62, reach: 1.1, intensity: 0.85, feather: 0.15, flicker: 0.5, duration: 2.2, delay: 0.15, dpr: 1.5, threshold: 0.3, lift: 34 };

const HEAD = '#version 300 es\nprecision highp float;\n';
const VERTEX = `${HEAD}
void main() {
  vec2 c = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(c * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT = `${HEAD}
uniform vec2 uRes;
uniform vec2 uSegment;
uniform vec2 uSpan;
uniform float uInset;
uniform float uSpread;
uniform float uTaper;
uniform float uLight;
uniform float uRadius;
uniform float uHalo;
uniform float uBloom;
uniform float uGlow;
uniform float uPower;
uniform float uGlass;
uniform vec3 uTubeColor;
uniform vec3 uTubeLch;
uniform vec3 uMidLch;
uniform vec3 uDeepLch;
out vec4 fragColor;
const float PI = 3.14159265359;
vec3 lchToLinear(vec3 lch) {
  vec3 lab = vec3(lch.x, lch.y * cos(lch.z), lch.y * sin(lch.z));
  vec3 lms = mat3(1.0, 1.0, 1.0, 0.3963377774, -0.1055613458, -0.0894841775, 0.2158037573, -0.0638541728, -1.291485548) * lab;
  lms = lms * lms * lms;
  return clamp(mat3(4.0767416621, -1.2684380046, -0.0041960863, -3.3077115913, 2.6097574011, -0.7034186147, 0.2309699292, -0.3413193965, 1.707614701) * lms, 0.0, 1.0);
}
vec3 lchMix(vec3 a, vec3 b, float t) {
  float turn = mod(b.z - a.z + PI, 2.0 * PI) - PI;
  return vec3(mix(a.x, b.x, t), mix(a.y, b.y, t), a.z + turn * t);
}
vec3 encode(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
float pour(float along, float depth) {
  if (depth <= 0.0 || uSegment.y <= uSegment.x) return 0.0;
  float from = atan(uSegment.x - along, depth);
  float to = atan(uSegment.y - along, depth);
  float stride = (to - from) / 16.0;
  float centre = 0.5 * (uSpan.x + uSpan.y);
  float extent = max(0.5 * (uSpan.y - uSpan.x), 0.0001);
  float sum = 0.0;
  for (int i = 0; i < 16; i++) {
    float angle = from + (float(i) + 0.5) * stride;
    float r = clamp(abs(along + depth * tan(angle) - centre) / extent, 0.0, 1.0);
    sum += (1.0 - uTaper * r * r) * exp(-uSpread * depth / cos(angle));
  }
  return sum * stride / (2.0 * PI);
}
vec4 tube(float along, float depth, vec2 size) {
  float dv = (depth - uInset) * size.y;
  float du = max(max(uSegment.x - along, along - uSegment.y), 0.0) * size.x;
  float d = length(vec2(du, dv));
  float lit = smoothstep(0.0, 1.0, (uSegment.y - uSegment.x) * size.x / max(uRadius, 1.0));
  float body = exp(-d * d / (uRadius * uRadius)) * lit;
  float halo = exp(-d / uHalo) * (1.0 - smoothstep(5.0 * uHalo, 7.0 * uHalo, d)) * lit;
  float bloom = exp(-d / uBloom) * (1.0 - smoothstep(5.0 * uBloom, 7.0 * uBloom, d)) * lit;
  float gu = max(max(uSpan.x - along, along - uSpan.y), 0.0) * size.x;
  float g = length(vec2(gu, dv)) / max(uRadius, 0.75);
  return vec4(body, halo, bloom, exp(-g * g));
}
float dither(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5;
}
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float along = uv.x;
  float depth = 1.0 - uv.y;
  vec2 size = uRes;
  float below = depth - uInset;
  float light = pour(along, below) * smoothstep(0.0, uHalo, below * size.y);
  vec4 glass = tube(along, depth, size);
  float power = uPower;
  float k = light * uLight;
  float a = 1.2 * k;
  float q = k * (a + 1.0 - sqrt((a - 1.0) * (a - 1.0) + 0.01)) * 0.5;
  float grain = dither(gl_FragCoord.xy) / 255.0;
  vec3 lch = lchMix(uDeepLch, uMidLch, smoothstep(0.1, 0.95, q));
  lch = lchMix(lch, uTubeLch, smoothstep(0.9, 1.8, q));
  float raw = 0.576 * pow(max(q, 0.000001), 0.625);
  float L = raw < 0.8 ? raw : 0.8 + 0.17 * (1.0 - exp(-(raw - 0.8) / 0.17));
  float C = lch.y * smoothstep(-0.05, 0.36, L) * clamp((1.0 - L) / 0.12, 0.0, 1.0);
  vec3 dome = encode(lchToLinear(vec3(L, C, lch.z)));
  vec3 emission = (uTubeColor * (glass.x * 9.0 + glass.y * 1.3 * uGlow + glass.z * 0.1 * uGlow) + glass.x * glass.x * 2.2) * power;
  emission += mix(uTubeColor, vec3(1.0), 0.6) * glass.w * uGlass;
  vec3 rim = encode(1.0 - exp(-emission));
  vec3 color = 1.0 - (1.0 - dome) * (1.0 - rim);
  float alpha = max(color.r, max(color.g, color.b));
  fragColor = vec4(clamp(color + grain * step(0.004, alpha), 0.0, 1.0), clamp(alpha + grain, 0.0, 1.0));
}`;

// ---- colour: OKLCH, as the original reads it ----
const toLch = (rgb) => {
  const [lr, lg, lb] = rgb.map(toLinear);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb), m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb), s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), Math.atan2(B, A)];
};
const lchToLinear = ([L, C, h]) => {
  const A = C * Math.cos(h), B = C * Math.sin(h);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
};
const fitLch = (L, C, h) => {
  const inside = (c) => lchToLinear([L, c, h]).every((x) => x >= -0.0005 && x <= 1.0005);
  if (inside(C)) return [L, C, h];
  let lo = 0, hi = C;
  for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (inside(mid)) lo = mid; else hi = mid; }
  return [L, lo, h];
};

const seeded = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/** The tube's switching on: a few flicks, then it holds. */
function ignition(flicker) {
  const next = seeded(7), count = Math.round(clamp(flicker, 0, 2) * 2.2), flicks = [];
  let time = 0.06;
  for (let i = 0; i < count; i++) {
    const length = 0.03 + next() * 0.05, amplitude = Math.min(0.32 + 0.5 * ((i + 1) / (count + 1)) + next() * 0.14, 0.92);
    flicks.push([time, length, amplitude]);
    time += length + 0.05 + next() * 0.1;
  }
  const attack = 0.06 + 0.3 * (1 - Math.min(flicker, 1));
  return { flicks, on: time, attack, growAt: time + attack + 0.06 };
}
function powerAt(ig, t) {
  let value = 0;
  for (const [start, length, amplitude] of ig.flicks) {
    if (t < start) continue;
    const rise = smooth(start, start + 0.014, t), fall = t > start + length ? Math.exp(-(t - start - length) / 0.028) : 1;
    value = Math.max(value, amplitude * rise * fall);
  }
  if (t >= ig.on) { const lit = t - ig.on; value = Math.max(value, smooth(0, ig.attack, lit) * (0.86 + 0.14 * (1 - Math.exp(-lit / 0.35)))); }
  return value;
}

/** Lights the section `el` over its heading `heading`, once. Returns { destroy } or null (left plain). */
export function mountNeon(el, heading, options = {}) {
  const S = { ...LOOK, ...options };
  if (!el || !heading || el.dataset.fxState) return null;
  const canvas = document.createElement('canvas');
  const gl = webgl2(canvas);
  const P = gl && program(gl, VERTEX, FRAGMENT);
  if (!gl || !P) { gl?.getExtension('WEBGL_lose_context')?.loseContext(); el.dataset.fxState = 'plain'; return null; }
  const stage = document.createElement('div');
  stage.className = 'fx-neon-stage';
  stage.setAttribute('aria-hidden', 'true');
  stage.append(canvas);
  el.prepend(stage);

  // colours
  const tubeLch = toLch(rgbOf(S.colors[0], [0.9, 0.8, 1])), glowLch = toLch(rgbOf(S.colors[1], [0.5, 0.3, 1]));
  const vivid = lchToLinear(fitLch(0.72, Math.max(tubeLch[1] * 1.45, 0.16), tubeLch[2])).map((c) => Math.max(c, 0));
  const peak = Math.max(...vivid, 1e-4), tubeColor = vivid.map((c) => c / peak);
  const tubeStop = fitLch(0.8, tubeLch[1], tubeLch[2]), glowC = Math.max(glowLch[1], 0.12);
  const midStop = fitLch(0.56, glowC, glowLch[2]), deepStop = fitLch(0.3, glowC * 0.9, glowLch[2] - 0.36);

  let width = 0, height = 0, ratio = 1, destroyed = false, lost = false, visible = false, started = false, raf = 0, last = 0;
  let phase = 'wait', phaseTime = 0, tubePower = 0, contentAlpha = 0, fraction = SEED, ig = ignition(S.flicker), maskOn = false;
  // where the tube is and how far it reaches, in the picture's own fractions (set from the heading's place)
  let inset = 0.2, length = 0.6, hx = 0, hw = 0;

  const measure = () => {
    const box = el.getBoundingClientRect(), h = heading.getBoundingClientRect();
    width = Math.max(1, Math.round(box.width)); height = Math.max(1, Math.round(box.height));
    inset = clamp((h.top - box.top - S.lift) / height, 0.02, 0.6);
    hx = h.left - box.left; hw = h.width;
    length = clamp((hw * 1.3) / width, 0.3, 0.96);
  };
  const place = () => {
    ratio = Math.min(devicePixelRatio || 1, S.dpr, Math.sqrt(2.2e6 / Math.max(1, width * height)));
    canvas.width = Math.max(1, Math.round(width * ratio)); canvas.height = Math.max(1, Math.round(height * ratio));
  };
  const segment = (amount) => { const lit = length * clamp(amount, 0, 1); return [0.5 - lit / 2, 0.5 + lit / 2]; };

  const draw = () => {
    if (destroyed || lost || !width) return;
    const [from, to] = segment(fraction), [first, final] = segment(1), glow = S.glow, lightPower = tubePower;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.BLEND);
    gl.useProgram(P.p);
    P.set('uRes', [canvas.width, canvas.height]); P.set('uSegment', [from, to]); P.set('uSpan', [first, final]);
    P.set('uInset', inset); P.set('uSpread', 1.5 / S.reach); P.set('uTaper', 0.5);
    P.set('uLight', 4.05 * S.spill * S.intensity * lightPower);
    P.set('uRadius', Math.max(S.thickness * 0.5 * ratio, 0.75));
    P.set('uHalo', (1.5 + S.thickness * 1.2) * (0.6 + 0.4 * glow) * ratio);
    P.set('uBloom', (12 + 16 * glow) * ratio);
    P.set('uGlow', glow); P.set('uPower', tubePower * S.intensity); P.set('uGlass', 0.05 * S.intensity);
    P.set('uTubeColor', tubeColor); P.set('uTubeLch', tubeStop); P.set('uMidLch', midStop); P.set('uDeepLch', deepStop);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  // The heading is uncovered under the tube: masked only while it plays, with the mask's own edges in the heading's pixels.
  const mask = () => {
    let value = 'none';
    if (phase !== 'done') {
      if (contentAlpha <= 0.001) value = 'linear-gradient(#0000, #0000)';
      else {
        const [from, to] = segment(fraction), feather = clamp(S.feather, 0.01, 0.6) * hw, a = from * width - hx, b = to * width - hx;
        const solid = `rgb(0 0 0 / ${contentAlpha.toFixed(3)})`;
        value = `linear-gradient(to right, #0000 ${(a - feather).toFixed(1)}px, ${solid} ${a.toFixed(1)}px, ${solid} ${b.toFixed(1)}px, #0000 ${(b + feather).toFixed(1)}px)`;
      }
    }
    if (value === 'none') { if (maskOn) { heading.style.removeProperty('-webkit-mask-image'); heading.style.removeProperty('mask-image'); maskOn = false; } return; }
    maskOn = true;
    heading.style.setProperty('-webkit-mask-image', value); heading.style.setProperty('mask-image', value);
  };

  const enter = (next) => { phase = next; phaseTime = 0; el.dataset.fxState = next === 'wait' ? 'wait' : next === 'done' ? 'done' : 'play'; };
  const settle = () => { enter('done'); tubePower = 1; contentAlpha = 1; fraction = 1; };
  const step = (dt) => {
    phaseTime += dt;
    if (phase === 'wait') { if (started && phaseTime >= S.delay) enter('ignite'); else if (started) phaseTime = Math.min(phaseTime, S.delay); }
    if (phase === 'ignite' && phaseTime >= ig.growAt) enter('grow');
    if (phase === 'grow' && phaseTime >= S.duration) { settle(); return; }
    if (phase === 'ignite' || phase === 'grow') {
      const lit = phase === 'ignite' ? phaseTime : phaseTime + ig.growAt;
      tubePower = powerAt(ig, lit);
      contentAlpha = smooth(ig.on - 0.1, ig.on + ig.attack + 0.2, lit);
      fraction = phase === 'grow' ? SEED + (1 - SEED) * (1 - (1 - clamp(phaseTime / S.duration, 0, 1)) ** 3) : SEED;
    }
  };
  const frame = (time) => {
    raf = 0;
    if (destroyed || lost) return;
    const dt = last && time - last < 100 ? clamp((time - last) / 1000, 0, 0.05) : 1 / 60;
    last = time;
    step(dt);
    draw(); mask();
    if (phase !== 'done' && !document.hidden) raf = requestAnimationFrame(frame); else last = 0;
  };
  const wake = () => { if (!raf && !destroyed && !lost && started && phase !== 'done' && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } };

  const rebuild = () => { measure(); place(); draw(); mask(); };
  const watch = new ResizeObserver(() => { if (!destroyed) rebuild(); });
  /** The graphics went: the picture is dropped and the heading is simply there. */
  const onLost = (e) => { e.preventDefault(); lost = true; finish(); };
  const onVis = () => { last = 0; wake(); };
  function finish() {
    cancelAnimationFrame(raf); raf = 0;
    destroyed = true;
    watch.disconnect(); io?.disconnect();
    heading.style.removeProperty('-webkit-mask-image'); heading.style.removeProperty('mask-image');
    stage.remove();
    el.dataset.fxState = 'done';
  }
  canvas.addEventListener('webglcontextlost', onLost);
  document.addEventListener('visibilitychange', onVis);

  // start
  measure(); place();
  let io = null;
  if (calm.matches) { settle(); draw(); mask(); }
  else {
    enter('wait'); fraction = SEED; contentAlpha = 0; draw(); mask();
    io = new IntersectionObserver(([entry]) => { if (entry.isIntersecting && entry.intersectionRatio >= S.threshold - 0.001) { started = true; io.disconnect(); wake(); } }, { threshold: [0, S.threshold] });
    io.observe(el);
  }
  watch.observe(el);
  return { destroy: () => { finish(); document.removeEventListener('visibilitychange', onVis); gl.getExtension('WEBGL_lose_context')?.loseContext(); } };
}

const start = () => { for (const el of document.querySelectorAll('[data-fx-neon]')) mountNeon(el, el.querySelector('h2')); };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
