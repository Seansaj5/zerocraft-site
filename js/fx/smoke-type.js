// Smoke type: a heading that condenses out of smoke. Each letter starts as a soft, high, drifting cloud and settles, a little
// after its neighbour, into the sharp letter, sweeping along the line. A port of the owner's SmokeType (React + three.js) to
// plain WebGL2: the shaders (a blurred copy of the text per level, a noise field that streams and streaks it, and the settling
// of cloud into letter) are theirs; the settings are ours (lavender smoke, from the left, once, a short sweep).
//
//   <link rel="stylesheet" href="css/fx/smoke-type.css">
//   <h1 data-fx-smoke>Everything worth <i>holding.</i></h1>
//   <script type="module" src="js/fx/smoke-type.js"></script>
//
// The heading keeps its words and its markup exactly (the original splits it into a span per letter; this does not: each
// letter's place is read with a Range, so a screen reader still gets one ordinary heading, and an italic or coloured word inside
// it is drawn in its own font). While it plays the text is transparent and a canvas over it (reaching past its box where
// there is room, never past the window) draws the smoke; when it has settled the real text takes over, with the picture fading from
// over it, and nothing is left running. Plays once, when the heading is mostly in view. No hover replay.
// Reduced motion, no WebGL2, or only a software renderer: the heading is plain text, never blank (until the picture is ready
// css/fx/smoke-type.css holds it unseen for at most two and a half seconds). The state is on the heading as data-fx-state:
// wait, play, done, plain.

import { program, rgbOf, target, free, webgl2 } from './gl.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const LINES = 6, LEVELS = 5;

// Ours: lavender smoke from the left, a short sweep, light rise.
const LOOK = { smoke: '#c9b2ff', delay: 0.1, duration: 0.8, stagger: 0.035, rise: 1, turbulence: 1, softness: 1, density: 1, speed: 1, quality: 1, mode: 0 };

const HEAD = '#version 300 es\nprecision highp float;\n';
const PASS_VERTEX = `${HEAD}
out vec2 vUv;
void main() {
  vec2 c = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = c;
  gl_Position = vec4(c * 2.0 - 1.0, 0.0, 1.0);
}`;

const DOWN_FRAGMENT = `${HEAD}
uniform sampler2D uSource;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 fragColor;
void main() {
  vec4 a = texture(uSource, vUv + uTexel * vec2(-1.0, -1.0));
  vec4 b = texture(uSource, vUv + uTexel * vec2(1.0, -1.0));
  vec4 c = texture(uSource, vUv + uTexel * vec2(-1.0, 1.0));
  vec4 d = texture(uSource, vUv + uTexel * vec2(1.0, 1.0));
  vec4 e = texture(uSource, vUv + uTexel * vec2(-2.0, 0.0));
  vec4 f = texture(uSource, vUv + uTexel * vec2(2.0, 0.0));
  vec4 g = texture(uSource, vUv + uTexel * vec2(0.0, -2.0));
  vec4 h = texture(uSource, vUv + uTexel * vec2(0.0, 2.0));
  fragColor = (a + b + c + d) * 0.15 + (e + f + g + h) * 0.05 + texture(uSource, vUv) * 0.2;
}`;

const SMOKE_FRAGMENT = `${HEAD}
uniform sampler2D uL0;
uniform sampler2D uL1;
uniform sampler2D uL2;
uniform sampler2D uL3;
uniform sampler2D uL4;
uniform sampler2D uL5;
uniform sampler2D uNoise;
uniform vec2 uResolution;
uniform float uEm;
uniform float uTime;
uniform float uClock;
uniform float uDuration;
uniform float uSpan;
uniform float uMode;
uniform vec4 uLines[${LINES}];
uniform float uLineCount;
uniform float uRise;
uniform float uTurbulence;
uniform float uSoftness;
uniform float uDensity;
uniform float uLetterLayer;
uniform vec3 uText;
uniform vec3 uSmoke;
out vec4 fragColor;
float hash1(float n) {
  return fract(sin(n * 127.1) * 43758.5453);
}
vec2 flow(vec2 q, float t) {
  vec4 a = texture(uNoise, q * 0.045 + vec2(t * 0.011, -t * 0.019));
  vec4 b = texture(uNoise, q * 0.11 + vec2(-t * 0.017, -t * 0.031) + a.ba * 0.5);
  return (a.rg - 0.5) * 1.6 + (b.rg - 0.5) * 0.8;
}
vec2 level(vec2 uv, int i) {
  if (i <= 0) return texture(uL0, uv).rg;
  if (i == 1) return texture(uL1, uv).rg;
  if (i == 2) return texture(uL2, uv).rg;
  if (i == 3) return texture(uL3, uv).rg;
  if (i == 4) return texture(uL4, uv).rg;
  return texture(uL5, uv).rg;
}
float blurred(vec2 p, float amount, float parity) {
  vec2 uv = p / uResolution;
  if (uv.x < -0.02 || uv.y < -0.02 || uv.x > 1.02 || uv.y > 1.02) return 0.0;
  float l = clamp(amount, 0.0, ${LEVELS}.0);
  int i = int(floor(l));
  vec2 a = level(uv, i);
  vec2 b = level(uv, min(i + 1, ${LEVELS}));
  vec2 m = mix(a, b, fract(l));
  float boost = 1.0 + l * 0.55;
  return min((parity < 0.5 ? m.x : m.y) * boost, 1.0);
}
float orderFor(int line, vec2 p) {
  vec4 band = uLines[line];
  float u = clamp((p.x - band.x) / max(band.y - band.x, 1.0), 0.0, 1.0);
  float o = u;
  if (uMode > 0.5 && uMode < 1.5) o = 1.0 - u;
  else if (uMode > 1.5 && uMode < 2.5) o = abs(u - 0.5) * 2.0;
  else if (uMode > 2.5 && uMode < 3.5) o = 1.0 - abs(u - 0.5) * 2.0;
  else if (uMode > 3.5) o = hash1(floor((p.x - band.x) / (uEm * 0.55)) + float(line) * 17.0);
  return (float(line) + o) / max(uLineCount, 1.0);
}
float progressFor(int line, vec2 p) {
  return clamp((uClock - orderFor(line, p) * uSpan) / max(uDuration, 0.05), 0.0, 1.0);
}
vec2 cloudFor(int line, vec2 p, vec2 q, vec2 stream, float body, out float prog) {
  prog = progressFor(line, p);
  float k = 1.0 - prog;
  vec2 source = p + vec2(0.0, uRise * uEm * k * k * 1.2) + stream * uTurbulence * uEm * 0.45 * k;
  float shape = blurred(source, k * uSoftness * ${LEVELS}.0, mod(float(line), 2.0));
  float texture_ = mix(1.0, body, smoothstep(0.05, 0.5, k));
  float appear = smoothstep(0.0, 0.45, prog);
  float alpha = clamp(shape * texture_ * appear * mix(1.0, 0.5 * uDensity, smoothstep(0.0, 0.7, k)), 0.0, 1.0);
  alpha *= mix(1.0, uLetterLayer, step(0.999, prog));
  return vec2(alpha, smoothstep(0.62, 0.98, prog));
}
void main() {
  vec2 p = gl_FragCoord.xy;
  float t = uTime;
  vec2 q = p / uEm;
  vec2 stream = flow(q, t);
  float billow = texture(uNoise, q * 0.07 + stream * 0.035 - vec2(0.0, t * 0.035)).g;
  vec2 fibre = q * vec2(0.62, 0.16) + stream * 0.05 - vec2(0.0, t * 0.09);
  float fine = texture(uNoise, fibre).b * 0.6 + texture(uNoise, fibre * 2.2 + vec2(0.31, 0.17)).a * 0.4;
  float streak = pow(1.0 - abs(fine * 2.0 - 1.0), 2.0);
  float body = (0.45 + 0.9 * billow) * (0.25 + 1.3 * streak);
  int first = 0;
  int second = -1;
  float best = 1e9;
  float next = 1e9;
  for (int i = 0; i < ${LINES}; i++) {
    if (float(i) >= uLineCount) break;
    vec4 band = uLines[i];
    float d = abs(p.y - (band.z + band.w) * 0.5);
    if (d < best) {
      next = best;
      second = first;
      best = d;
      first = i;
    } else if (d < next) {
      next = d;
      second = i;
    }
  }
  if (uLineCount < 1.5) second = -1;
  float prog;
  vec2 a = cloudFor(first, p, q, stream, body, prog);
  float progB = 0.0;
  vec2 b = vec2(0.0);
  if (second >= 0) b = cloudFor(second, p, q, stream, body, progB);
  float letter = 1.0 - (1.0 - a.x) * (1.0 - b.x);
  float weight = a.x + b.x;
  float settle = weight > 1e-4 ? (a.y * a.x + b.y * b.x) / weight : a.y;
  vec3 tone = mix(uSmoke, uText, settle);
  fragColor = vec4(tone * letter, letter);
}`;

/** The streaming noise (four channels of layered value noise that tile), made once. */
function noiseData() {
  const size = 256, data = new Uint8Array(size * size * 4);
  const lattice = (period, seed) => {
    const values = new Float32Array(period * period);
    let state = (seed * 2654435761) >>> 0 || 1;
    for (let i = 0; i < values.length; i++) { state = (state ^ (state << 13)) >>> 0; state = (state ^ (state >>> 17)) >>> 0; state = (state ^ (state << 5)) >>> 0; values[i] = (state % 100000) / 100000; }
    const at = (a, b) => values[(((b % period) + period) % period) * period + (((a % period) + period) % period)];
    return (x, y) => {
      const fx = x * period, fy = y * period, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
      const sx = tx * tx * tx * (tx * (tx * 6 - 15) + 10), sy = ty * ty * ty * (ty * (ty * 6 - 15) + 10);
      const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * sx, bottom = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * sx;
      return top + (bottom - top) * sy;
    };
  };
  const channels = [0, 1, 2, 3].map((c) => [4, 8, 16, 32].map((period, o) => lattice(period, c * 13 + o * 7 + 3)));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) for (let c = 0; c < 4; c++) {
    let sum = 0, amplitude = 0.5, total = 0;
    for (const octave of channels[c]) { sum += octave(x / size, y / size) * amplitude; total += amplitude; amplitude *= 0.5; }
    data[(y * size + x) * 4 + c] = Math.round((sum / total) * 255);
  }
  return { data, size };
}

const segmenter = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/** Every letter of the heading: its glyph, its place on the page, and the element whose font it is in. */
function letters(el) {
  const out = [], walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.data;
    const parts = segmenter ? Array.from(segmenter.segment(text), (p) => [p.index, p.segment]) : Array.from(text, (ch, i) => [i, ch]);
    for (const [index, glyph] of parts) {
      if (!glyph.trim()) continue;
      range.setStart(node, index); range.setEnd(node, index + glyph.length);
      const r = range.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) out.push({ glyph, rect: r, owner: node.parentElement });
    }
  }
  return out;
}

/** Condenses the heading `el` once. Returns { destroy } or null (the heading is plain text). */
export function mountSmoke(el, options = {}) {
  if (!el || el.dataset.fxState) return null;
  const S = { ...LOOK, ...options };
  const plain = () => { el.dataset.fxState = 'plain'; return null; };
  if (calm.matches) return plain();
  const late = el.getAnimations().some((a) => a.animationName === 'fx-smoke-failsafe' && a.playState === 'finished');
  if (late) return plain();
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.className = 'fx-smoke-canvas';
  const gl = webgl2(canvas);
  if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) { gl?.getExtension('WEBGL_lose_context')?.loseContext(); return plain(); }
  const P = { down: program(gl, PASS_VERTEX, DOWN_FRAGMENT), smoke: program(gl, PASS_VERTEX, SMOKE_FRAGMENT) };
  if (!P.down || !P.smoke) { gl.getExtension('WEBGL_lose_context')?.loseContext(); return plain(); }

  const text = rgbOf(getComputedStyle(el).color, [0.96, 0.95, 0.98]).map((c) => c);
  const smoke = rgbOf(S.smoke, [0.79, 0.7, 1]);
  const vao = gl.createVertexArray();
  const nd = noiseData(), noise = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, noise);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, nd.size, nd.size, 0, gl.RGBA, gl.UNSIGNED_BYTE, nd.data);
  gl.generateMipmap(gl.TEXTURE_2D);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, k, v);

  let sharp = null, levels = [], width = 1, height = 1, ratio = 1, em = 40, count = 1, lineCount = 1, span = 0;
  let clock = 0, time = Math.random() * 40, letterLayer = 1, raf = 0, last = 0, io = null, gone = false, phase = 'wait', visible = true;
  const bands = new Float32Array(LINES * 4);

  /** Draws the letters (each in its own font) into a 2D picture, a copy of it blurred level on level, and where each line lies. */
  function raster() {
    const rootRect = el.getBoundingClientRect(), style = getComputedStyle(el);
    em = parseFloat(style.fontSize) || 16;
    const all = letters(el);
    count = Math.max(1, all.length);
    // Room round the heading for the smoke: not past the window, so that nothing makes the page wider.
    const side = Math.max(0, Math.min(em * 1.2, rootRect.left, document.documentElement.clientWidth - rootRect.right));
    const top = em * (0.6 + 0.4 * S.rise), bottom = em * (0.5 + 0.9 * S.rise);
    const boxW = rootRect.width + side * 2, boxH = rootRect.height + top + bottom;
    canvas.style.left = `${-side}px`; canvas.style.top = `${-top}px`; canvas.style.width = `${boxW}px`; canvas.style.height = `${boxH}px`;
    ratio = Math.min(devicePixelRatio || 1, 2) * clamp(S.quality, 0.25, 1);
    width = Math.max(1, Math.round(boxW * ratio)); height = Math.max(1, Math.round(boxH * ratio));
    canvas.width = width; canvas.height = height;
    const ink = document.createElement('canvas');
    ink.width = width; ink.height = height;
    const ctx = ink.getContext('2d');
    const found = [];
    if (ctx) {
      ctx.textBaseline = 'alphabetic';
      for (const { glyph, rect, owner } of all) {
        const own = getComputedStyle(owner), px = (parseFloat(own.fontSize) || em) * ratio;
        ctx.font = `${own.fontStyle} ${own.fontWeight} ${px}px ${own.fontFamily}`;
        const m = ctx.measureText('Hg');
        const ascent = m.fontBoundingBoxAscent || px * 0.8, descent = m.fontBoundingBoxDescent || px * 0.2;
        const x = (rect.left - rootRect.left + side) * ratio, y = (rect.top - rootRect.top + top) * ratio, tall = rect.height * ratio;
        let line = found.findIndex((b) => Math.abs((b.top + b.bottom) / 2 - (height - y - tall / 2)) < tall * 0.5);
        if (line < 0) { found.push({ x0: x, x1: x + rect.width * ratio, top: height - y, bottom: height - (y + tall) }); line = found.length - 1; }
        else { found[line].x0 = Math.min(found[line].x0, x); found[line].x1 = Math.max(found[line].x1, x + rect.width * ratio); }
        ctx.fillStyle = line % 2 === 0 ? '#ff0000' : '#00ff00';
        ctx.fillText(glyph, x, y + (tall * ascent) / (ascent + descent));
      }
    }
    lineCount = Math.max(1, Math.min(LINES, found.length));
    for (let i = 0; i < LINES; i++) { const b = found[Math.min(i, found.length - 1)] ?? { x0: 0, x1: width, top: height, bottom: 0 }; bands.set([b.x0, b.x1, b.top, b.bottom], i * 4); }
    span = clamp(S.stagger, 0, 2) * Math.max(0, count - 1);
    // textures
    for (const t of levels) free(gl, t);
    levels = [];
    if (sharp) gl.deleteTexture(sharp);
    sharp = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, sharp);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, ink);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const scale = Math.max(1, (em * ratio) / 60);
    gl.bindVertexArray(vao); gl.disable(gl.BLEND);
    let source = sharp, sw = width, sh = height;
    for (let i = 1; i <= LEVELS; i++) {
      const factor = i === 1 ? Math.max(1, Math.round(scale)) : 2, w = Math.max(2, Math.round(sw / factor)), h = Math.max(2, Math.round(sh / factor));
      const t = target(gl, w, h, { filter: gl.LINEAR });
      if (!t) { gl.bindVertexArray(null); return false; }
      gl.useProgram(P.down.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, source);
      P.down.set('uSource', 0); P.down.set('uTexel', [(1 / sw) * Math.max(1, factor * 0.75), (1 / sh) * Math.max(1, factor * 0.75)]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.viewport(0, 0, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3);
      levels.push(t); source = t.tex; sw = w; sh = h;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null);
    return true;
  }

  function render() {
    if (gone || !sharp || levels.length < LEVELS) return;
    gl.bindVertexArray(vao); gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    if (phase === 'play' || phase === 'fade') {
      const u = P.smoke;
      gl.useProgram(u.p);
      const units = [sharp, ...levels.map((t) => t.tex), noise];
      ['uL0', 'uL1', 'uL2', 'uL3', 'uL4', 'uL5', 'uNoise'].forEach((name, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, units[i]); u.set(name, i); });
      u.set('uResolution', [width, height]); u.set('uEm', em * ratio); u.set('uTime', time); u.set('uClock', clock);
      u.set('uDuration', clamp(S.duration, 0.1, 10)); u.set('uSpan', span); u.set('uMode', S.mode);
      u.set('uLines', bands); u.set('uLineCount', lineCount);
      u.set('uRise', S.rise); u.set('uTurbulence', S.turbulence); u.set('uSoftness', S.softness); u.set('uDensity', S.density); u.set('uLetterLayer', letterLayer);
      u.set('uText', text); u.set('uSmoke', smoke);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindVertexArray(null);
  }

  /** The smoke has settled: the page's own text takes over (the same words in the same places) and the picture fades from over it. */
  function settle() {
    el.dataset.fxState = 'done';
    phase = 'fade';
  }
  function release() {
    if (gone) return;
    gone = true;
    cancelAnimationFrame(raf); raf = 0;
    io?.disconnect(); watch.disconnect();
    document.removeEventListener('visibilitychange', onVis);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    canvas.remove();
    el.dataset.fxState = 'done';
  }
  function frame(now) {
    raf = 0;
    if (gone) return;
    const dt = last ? Math.min(0.05, Math.max(0, (now - last) / 1000)) : 1 / 60;
    last = now;
    time += dt * S.speed;
    if (phase === 'play') {
      clock += dt * S.speed;
      if (clock >= span + clamp(S.duration, 0.1, 10)) settle();
    } else if (phase === 'fade') {
      letterLayer = Math.max(0, letterLayer - dt / 0.35);
      if (letterLayer <= 0) { release(); return; }
    }
    render();
    if (!document.hidden) raf = requestAnimationFrame(frame);
  }
  const wake = () => { if (!gone && !raf) { last = 0; raf = requestAnimationFrame(frame); } };
  const onVis = () => { last = 0; if (!document.hidden && phase !== 'wait') wake(); };
  const refit = () => { if (gone) return; if (!raster()) { release(); return; } render(); };
  const watch = new ResizeObserver(() => { if (watch.seen) refit(); else watch.seen = true; });

  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); release(); });
  document.addEventListener('visibilitychange', onVis);
  el.prepend(canvas);
  if (!raster()) { release(); canvas.remove(); return plain(); }
  el.dataset.fxState = 'wait';
  phase = 'wait';
  render();
  watch.observe(el);
  if (document.fonts?.ready) document.fonts.ready.then(() => { if (!gone) refit(); }).catch(() => {});
  const begin = () => { if (gone || phase !== 'wait') return; phase = 'play'; clock = -clamp(S.delay, 0, 10); el.dataset.fxState = 'play'; wake(); };
  if (typeof IntersectionObserver === 'undefined') begin();
  else { io = new IntersectionObserver(([entry]) => { if (entry.isIntersecting && entry.intersectionRatio >= 0.35) { io.disconnect(); begin(); } }, { threshold: [0, 0.35, 1] }); io.observe(el); }
  return { destroy: release };
}

const start = () => { for (const el of document.querySelectorAll('[data-fx-smoke]')) mountSmoke(el); };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
