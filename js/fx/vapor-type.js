// Vapor type: a heading that condenses out of vapour. The letters are not there at first, only a haze of small particles
// that drifts and rises; a front sweeps across the line and the haze draws in and sets into letters. A port of the owner's
// VaporType (React + three.js) to plain WebGL2: the text is drawn into a texture, a grid of points is sampled from the ink,
// and the shaders (theirs) dissolve the one into the other as a phase runs from 0 to 1. The settings are ours.
//
//   <link rel="stylesheet" href="css/fx/vapor-type.css">
//   <h1 data-fx-vapor>Find your way around.</h1>
//   <script type="module" src="js/fx/vapor-type.js"></script>
//
// The original cycles through a list of words, lets the mouse blow the vapour about and advances on a click. Here it is
// one heading, played once and then still: no loop, no mouse, no click. When it has condensed the real text takes over
// from the picture of it (the text is the heading's own text node all along, only invisible while the picture plays), so
// what is left is ordinary selectable type, drawn by the page, and no canvas or loop remains.
//
// The picture is laid over the heading and never changes its box (the text node keeps its place in the page, only
// transparent). If the window is resized or the graphics context is lost while it plays, the effect is dropped and the
// text is simply there. Without WebGL2, or with reduced motion, the heading is left as plain text. It waits until the
// heading is on screen to start (a link straight to a part further down the page does not play it unseen). Until
// the picture is ready the heading is held invisible by css/fx/vapor-type.css, for at most two and a half seconds; if the
// page was that slow the heading has already been shown and is left alone.
// The state is on the heading as data-fx-state: wait (built, not started), play, done, plain (left alone).

import { program, rgbOf, toLinear, webgl2 } from './gl.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const fonts = () => Promise.race([document.fonts?.ready ?? Promise.resolve(), new Promise((r) => setTimeout(r, 1200))]);

// Ours: a short condense, sweeping in from the left, a haze that stays close to the line, in the site's own violet.
const LOOK = {
  density: 0.6, particleSize: 1.25, spread: 1.0, rise: 1, turbulence: 0.8, diffusion: 0.35, grain: 1, stagger: 0.7, condense: 0.9, dpr: 2,
  sweep: 0,      // 0 from the left, 1 from the right, 2 from the middle out, 3 from the top, 4 scattered
};

const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n';
const COMMON = `
uniform vec2 uCanvas;
uniform vec4 uBounds;
uniform float uSweep;
uniform float uStagger;
uniform float uPhase;
uniform float uGrain;
uniform float uDpr;
uniform float uEm;
const float TRAVEL = 0.75;

float hash12(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float orderAt(vec2 p) {
  vec2 size = max(uBounds.zw - uBounds.xy, vec2(1.0));
  vec2 q = clamp((p - uBounds.xy) / size, 0.0, 1.0);
  float o;
  if (uSweep < 0.5) o = q.x;
  else if (uSweep < 1.5) o = 1.0 - q.x;
  else if (uSweep < 2.5) o = abs(q.x - 0.5) * 2.0;
  else if (uSweep < 3.5) o = 1.0 - q.y;
  else o = noise(p / (uEm * 0.5) + 3.7);
  return clamp(mix(o, noise(p / (uEm * 0.35) + 11.0), 0.2), 0.0, 1.0);
}
float frontAt(vec2 p) {
  float t = clamp(uPhase * (1.0 + uStagger) - orderAt(p) * uStagger, 0.0, 1.0);
  t = t * t * (3.0 - 2.0 * t);
  return 1.0 - t;
}
float releaseAt(vec2 p) {
  float g = noise(p / uGrain) * 0.6 + hash12(floor(p * uDpr) + 0.5) * 0.4;
  return 0.02 + 0.98 * clamp((g - 0.5) * 1.4 + 0.5, 0.0, 1.0);
}
vec3 toSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}`;

const TEXT_VERTEX = `${HEAD}
uniform vec2 uCanvas;
uniform vec2 uCenter;
uniform vec2 uBox;
out vec2 vUv;
out vec2 vWorld;
void main() {
  vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  vUv = c;
  vec2 world = uCenter + (c - 0.5) * uBox;
  vWorld = world;
  gl_Position = vec4(world / (uCanvas * 0.5), 0.0, 1.0);
}`;

const TEXT_FRAGMENT = `${HEAD}${COMMON}
uniform sampler2D uText;
uniform vec3 uColor;
in vec2 vUv;
in vec2 vWorld;
out vec4 outColor;
void main() {
  float ink = texture(uText, vUv).a;
  if (ink < 0.004) discard;
  if (frontAt(vWorld) >= releaseAt(vWorld) * (1.0 - TRAVEL)) discard;
  outColor = vec4(toSrgb(uColor), ink);
}`;

const PARTICLE_VERTEX = `${HEAD}${COMMON}
in vec2 aHome;
in vec4 aSeed;
uniform float uTime;
uniform float uSpread;
uniform float uRise;
uniform float uTurbulence;
uniform float uDiffusion;
uniform float uSize;
out float vAlpha;
out float vTint;

vec2 flow(vec2 p, float t) {
  p += 0.45 * sin(p.yx * vec2(1.3, 1.7) + vec2(t * 0.21, -t * 0.17));
  vec2 v = vec2(0.0);
  vec2 k = normalize(vec2(1.0, 0.6));
  v += vec2(k.y, -k.x) * cos(dot(k, p) * 1.1 + t * 0.55 + 1.3);
  k = normalize(vec2(-0.7, 1.1));
  v += vec2(k.y, -k.x) * cos(dot(k, p) * 1.9 - t * 0.47 + 4.1) * 0.55;
  k = normalize(vec2(1.3, -0.4));
  v += vec2(k.y, -k.x) * cos(dot(k, p) * 3.3 + t * 0.71 + 2.2) * 0.3;
  return v;
}
void main() {
  vec2 home = aHome;
  float front = frontAt(home);
  float s = clamp((front - releaseAt(home) * (1.0 - TRAVEL)) / TRAVEL, 0.0, 1.0);
  if (s <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    vTint = 0.0;
    return;
  }
  float eased = s * s;
  float angle = aSeed.x * 6.2831853;
  vec2 jitter = vec2(cos(angle), sin(angle) * 0.7);
  vec2 drift = vec2(0.0, uRise);
  float reach = uSpread * eased * (0.3 + 0.7 * sqrt(aSeed.y));
  float stride = reach / 6.0;
  vec2 p = home;
  for (int i = 0; i < 6; i++) {
    vec2 f = flow(p / uEm * 0.9 + aSeed.z * 0.06, uTime);
    vec2 direction = drift + f * uTurbulence + jitter * uDiffusion * (0.2 + s);
    p += direction / max(length(direction), 0.35) * stride;
  }
  gl_Position = vec4(p / (uCanvas * 0.5), 0.0, 1.0);
  gl_PointSize = max(uSize * uDpr * mix(1.0, 1.25, s), 1.0);
  vAlpha = (1.0 - smoothstep(0.45, 1.0, s)) * (0.5 + 0.5 * aSeed.w);
  vTint = smoothstep(0.0, 0.5, s);
}`;

const PARTICLE_FRAGMENT = `${HEAD}
uniform vec3 uColor;
uniform vec3 uVaporColor;
in float vAlpha;
in float vTint;
out vec4 outColor;
vec3 toSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
void main() {
  float d = length(gl_PointCoord - 0.5);
  float soft = 1.0 - smoothstep(0.3, 0.5, d);
  vec3 color = mix(uColor, uVaporColor, vTint);
  outColor = vec4(toSrgb(color), vAlpha * soft);
}`;

const seeded = (seed) => {
  let state = Math.imul(seed + 1, 2654435761) >>> 0 || 1;
  return () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; state >>>= 0; return state / 4294967296; };
};
const segment = (text) => (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
  ? Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), (part) => part.segment)
  : Array.from(text));
const linear = (css, fallback) => rgbOf(css, fallback).map(toLinear);

/** Condenses the heading `el` once. Resolves to { destroy } (the heading plays, or has played) or null (it is left as plain text). */
export async function mountVapor(el, options = {}) {
  if (!el || el.dataset.fxState) return null;
  const look = { ...LOOK, ...options };
  const plain = () => { el.dataset.fxState = 'plain'; return null; };
  const node = el.firstChild;
  const late = el.getAnimations().some((a) => a.animationName === 'fx-vapor-failsafe' && a.playState === 'finished');   // the page was slow: the heading is already on show
  if (calm.matches || late || el.childNodes.length !== 1 || node.nodeType !== Node.TEXT_NODE || !node.data.trim()) return plain();

  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'display:block;position:absolute;left:0;top:0;pointer-events:none';
  const gl = webgl2(canvas, { software: true });
  if (!gl) return plain();
  const give = () => gl.getExtension('WEBGL_lose_context')?.loseContext();
  const P = { text: program(gl, TEXT_VERTEX, TEXT_FRAGMENT), dust: program(gl, PARTICLE_VERTEX, PARTICLE_FRAGMENT) };
  if (!P.text || !P.dust) { give(); return plain(); }

  await fonts();
  if (el.dataset.fxState || el.getAnimations().some((a) => a.animationName === 'fx-vapor-failsafe' && a.playState === 'finished')) { give(); return el.dataset.fxState ? null : plain(); }

  // ---- measure the heading where it is now, and lay the stage over it ----
  const box = el.getBoundingClientRect(), cs = getComputedStyle(el);
  const em = parseFloat(cs.fontSize) || 16, inkColor = cs.color;   // (read now: while it plays the text is transparent)
  const dpr = Math.min(window.devicePixelRatio || 1, look.dpr);
  const bleed = (look.spread + 0.35) * em, view = document.documentElement.clientWidth;
  // the haze reaches past the heading, but never past the window (that would make the page wider)
  const bl = Math.min(bleed, Math.max(0, box.left));
  let br = Math.min(bleed, Math.max(0, view - box.right));
  // on an open foldable the heading is on the left screen: the haze must not drift across the hinge
  const probe = document.createElement('i');
  probe.style.cssText = 'position:fixed;left:0;top:0;height:0;visibility:hidden;width:var(--fold-a, 50vw)';
  document.body.append(probe);
  const screen = probe.getBoundingClientRect().width;   // the left screen's right edge (the middle of the window where nothing folds)
  probe.remove();
  if (box.left < screen && box.right <= screen + 0.5) br = Math.min(br, Math.max(0, screen - 10 - box.right));
  const stage = document.createElement('span');
  stage.className = 'fx-vapor-stage';
  stage.setAttribute('aria-hidden', 'true');
  const width = Math.max(2, Math.ceil((box.width + bl + br) * dpr / 2) * 2 / dpr), height = Math.max(2, Math.ceil((box.height + 2 * bleed) * dpr / 2) * 2 / dpr);
  Object.assign(stage.style, { left: `${-bl}px`, top: `${-bleed}px`, width: `${width}px`, height: `${height}px` });
  canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
  canvas.style.width = `${width}px`; canvas.style.height = `${height}px`;
  stage.append(canvas);
  el.dataset.fxState = 'wait';
  el.append(stage);
  const sbox = stage.getBoundingClientRect();

  // ---- the text into a picture, letter by letter where the page has put each one ----
  const range = document.createRange();
  const glyphs = [];
  let at = 0;
  for (const part of segment(node.data)) {
    range.setStart(node, at); range.setEnd(node, at + part.length); at += part.length;
    const r = range.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && !/^\s+$/.test(part)) glyphs.push({ ch: part, left: r.left - sbox.left, top: r.top - sbox.top, bottom: r.bottom - sbox.top, right: r.right - sbox.left });
  }
  if (!glyphs.length) { stage.remove(); give(); return plain(); }
  const pad = em * 0.3;
  const x0 = Math.floor((Math.min(...glyphs.map((g) => g.left)) - pad) * dpr) / dpr, y0 = Math.floor((Math.min(...glyphs.map((g) => g.top)) - pad) * dpr) / dpr;
  const x1 = Math.max(...glyphs.map((g) => g.right)) + pad, y1 = Math.max(...glyphs.map((g) => g.bottom)) + pad;
  const pw = Math.max(1, Math.ceil((x1 - x0) * dpr)), ph = Math.max(1, Math.ceil((y1 - y0) * dpr));
  const surface = document.createElement('canvas');
  surface.width = pw; surface.height = ph;
  const ctx = surface.getContext('2d', { willReadFrequently: true });
  if (!ctx) { stage.remove(); give(); return plain(); }
  ctx.setTransform(dpr, 0, 0, dpr, -x0 * dpr, -y0 * dpr);
  ctx.font = [cs.fontStyle, cs.fontWeight, `${em}px`, cs.fontFamily].join(' ');
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const m = ctx.measureText('Hg');
  const ascent = m.fontBoundingBoxAscent || em * 0.8, descent = m.fontBoundingBoxDescent || em * 0.2;
  for (const g of glyphs) ctx.fillText(g.ch, g.left, g.top + (g.bottom - g.top) * ascent / (ascent + descent));
  const ink = ctx.getImageData(0, 0, pw, ph).data;

  // ---- a grid of points over the ink: where the haze will gather ----
  const step = 1 / Math.sqrt(clamp(look.density, 0.1, 4)), random = seeded(0), homes = [];
  const cw = pw / dpr, ch = ph / dpr;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let y = step / 2; y < ch; y += step) {
    for (let x = step / 2; x < cw; x += step) {
      const sx = x + (random() - 0.5) * step, sy = y + (random() - 0.5) * step;
      const px = clamp(Math.floor(sx * dpr), 0, pw - 1), py = clamp(Math.floor(sy * dpr), 0, ph - 1);
      if (ink[(py * pw + px) * 4 + 3] < 96) continue;
      const wx = x0 + sx - width / 2, wy = height / 2 - (y0 + sy);   // the stage's middle is (0, 0), up is positive
      homes.push(wx, wy);
      minX = Math.min(minX, wx); maxX = Math.max(maxX, wx); minY = Math.min(minY, wy); maxY = Math.max(maxY, wy);
    }
  }
  const count = homes.length / 2;
  if (!count) { stage.remove(); give(); return plain(); }
  const data = new Float32Array(count * 6);
  for (let i = 0; i < count; i++) { data[i * 6] = homes[i * 2]; data[i * 6 + 1] = homes[i * 2 + 1]; for (let k = 0; k < 4; k++) data[i * 6 + 2 + k] = random(); }

  // ---- the graphics objects ----
  let gone = false;
  const buffer = gl.createBuffer(), vao = gl.createVertexArray(), texture = gl.createTexture();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  for (const [name, size, offset] of [['aHome', 2, 0], ['aSeed', 4, 8]]) {
    const loc = gl.getAttribLocation(P.dust.p, name);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 24, offset);
  }
  gl.bindVertexArray(null);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, surface);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);

  const style = getComputedStyle(document.documentElement);
  const colour = linear(inkColor, [1, 1, 1]), vapour = linear(style.getPropertyValue('--accent').trim() || '#b98bff', [0.5, 0.3, 1]);
  const shared = (prog, phase) => {
    prog.set('uCanvas', [width, height]); prog.set('uBounds', [minX, minY, maxX, maxY]); prog.set('uSweep', look.sweep);
    prog.set('uStagger', look.stagger); prog.set('uPhase', phase); prog.set('uGrain', Math.max(look.grain, 0.05) * em * 0.035);
    prog.set('uDpr', dpr); prog.set('uEm', em);
  };
  const render = (phase, time) => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(P.text.p);
    shared(P.text, phase);
    P.text.set('uCenter', [x0 + cw / 2 - width / 2, height / 2 - (y0 + ch / 2)]); P.text.set('uBox', [cw, ch]); P.text.set('uColor', colour);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texture); P.text.set('uText', 0);
    gl.bindVertexArray(null);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.useProgram(P.dust.p);
    shared(P.dust, phase);
    P.dust.set('uTime', time); P.dust.set('uSpread', Math.max(look.spread, 0) * em); P.dust.set('uRise', look.rise); P.dust.set('uTurbulence', look.turbulence);
    P.dust.set('uDiffusion', look.diffusion); P.dust.set('uSize', look.particleSize); P.dust.set('uColor', colour); P.dust.set('uVaporColor', vapour);
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.POINTS, 0, count);
    gl.bindVertexArray(null);
  };
  render(0, 0);

  // ---- the one run ----
  let raf = 0, t0 = 0, io = null, fade = 0, over = false;
  const watch = new ResizeObserver(() => { if (!watch.seen) { watch.seen = true; return; } drop(); });
  const onSize = () => { if (Math.abs(document.documentElement.clientWidth - view) > 1) drop(); };
  const onLost = (event) => { event.preventDefault(); drop(); };
  /** Stops everything that runs or listens, and lets go of the graphics. */
  function release() {
    if (gone) return;
    gone = over = true;
    cancelAnimationFrame(raf); raf = 0;
    io?.disconnect(); watch.disconnect();
    removeEventListener('resize', onSize);
    canvas.removeEventListener('webglcontextlost', onLost);
    if (!gl.isContextLost()) { gl.deleteBuffer(buffer); gl.deleteVertexArray(vao); gl.deleteTexture(texture); gl.deleteProgram(P.text.p); gl.deleteProgram(P.dust.p); give(); }
  }
  /** Gives up at once (the window changed shape, or the graphics went): the text is there, plain. */
  function drop() {
    clearTimeout(fade);
    release();
    stage.remove();
    el.dataset.fxState = 'done';
  }
  /** The picture has condensed: the page's own text takes over (the same words in the same places), and the picture fades from over it. */
  function finish() {
    over = true;
    cancelAnimationFrame(raf); raf = 0;
    el.dataset.fxState = 'done';
    stage.style.transition = 'opacity .2s linear';
    stage.style.opacity = '0';
    fade = setTimeout(drop, 260);
  }
  const frame = (stamp) => {
    raf = 0;
    if (over) return;
    if (!t0) t0 = stamp;
    const elapsed = (stamp - t0) / 1000, phase = clamp(elapsed / look.condense, 0, 1);
    render(phase, elapsed);
    if (phase >= 1) { finish(); return; }
    raf = requestAnimationFrame(frame);
  };
  const start = () => {
    if (over || raf || t0) return;
    el.dataset.fxState = 'play';
    raf = requestAnimationFrame(frame);
  };
  canvas.addEventListener('webglcontextlost', onLost);
  addEventListener('resize', onSize);
  watch.observe(el);
  if (typeof IntersectionObserver === 'undefined') start();
  else {
    io = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { io.disconnect(); start(); } }, { threshold: 0.2 });
    io.observe(el);
  }
  return { destroy: drop };
}

const start = () => { for (const el of document.querySelectorAll('[data-fx-vapor]')) mountVapor(el); };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
