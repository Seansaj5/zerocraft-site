// Rising lines: a glowing horizon low in a section, with thin lines of light that climb from it and tails that stream away,
// and a few drifting sparks. A port of the owner's RisingLines (React + three.js) to plain WebGL2: the shaders (the scene with
// its horizon, lines and sparks, and the bloom's way down and back up) are theirs; the settings are ours. Kept out of the port:
// the click volleys and the pointer updraft (nothing here answers a click), and the light-page mode (the site is dark).
//
//   <link rel="stylesheet" href="css/fx/rising-lines.css">
//   <section data-fx-rising> ... </section>
//   <script type="module" src="js/fx/rising-lines.js"></script>
//
// A layer behind the section's content, along its bottom, dim, with soft edges (css/fx/rising-lines.css); it takes no taps and
// never changes a box. The intro (the horizon opens, the lines rise) plays once when the section comes into view, and then
// everything goes on slowly, drawn at half the screen's rate, only while the section is on screen and the tab is visible.
// Reduced motion: one still picture, drawn settled. No WebGL2 (or only software): no layer, the page as it was. A lost context
// takes the layer away. The state is on the section as data-fx-state: wait, play, live, still, plain.

import { program, rgbOf, target, free, toLinear, webgl2 } from './gl.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const INTRO = 1.6, STILL_CLOCK = 9, LEVELS = 5;

// Ours: the site's violet horizon and a pale lavender line, slow, dim.
const LOOK = {
  glow: '#8b5cf6', line: '#e9ddff', speed: 0.28, brightness: 0.75, lineWidth: 1, lineLength: 1, column: 1, depth: 0.5, spread: 1,
  riseSpeed: 0.1, riseScale: 11.5, riseIntensity: 0.8, flowSpeed: 0.2, flowDensity: 4, flowIntensity: 0.6,
  horizonIntensity: 0.85, haloIntensity: 7.5, horizonHeight: -0.45, circleScale: 0.2, scale: 3.5, dpr: 1.5, threshold: 0.25,
};

const HEAD = '#version 300 es\nprecision highp float;\n';
const PASS_VERTEX = `${HEAD}
out vec2 vUv;
void main() {
  vec2 c = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = c;
  gl_Position = vec4(c * 2.0 - 1.0, 0.0, 1.0);
}`;

const SCENE_FRAGMENT = `${HEAD}
uniform vec2 uRes;
uniform float uDpr;
uniform float uTime;
uniform vec3 uHead;
uniform vec3 uBody;
uniform vec3 uTail;
uniform vec3 uHaze;
uniform float uRiseSpeed;
uniform float uRiseScale;
uniform float uRiseIntensity;
uniform float uFlowSpeed;
uniform float uFlowDensity;
uniform float uHorizonIntensity;
uniform float uHaloIntensity;
uniform float uHorizonHeight;
uniform float uCircleScale;
uniform float uScale;
uniform float uBrightness;
uniform float uColumn;
uniform float uWidth;
uniform float uLength;
uniform float uDepth;
uniform float uSpread;
uniform float uHorizonIn;
uniform float uOpen;
uniform float uReveal;
in vec2 vUv;
out vec4 fragColor;
float hash2D(vec2 coord) {
  vec2 k = fract(coord * vec2(127.82, 311.45));
  k += dot(k, k + 71.83);
  return fract(k.x * k.y);
}
vec2 hash2D_vec2(vec2 coord) {
  float h1 = hash2D(coord);
  float h2 = hash2D(coord + h1);
  return vec2(h1, h2);
}
vec2 computeParticleOffset(vec2 cellIndex, float timeScale) {
  vec2 randVec = hash2D_vec2(cellIndex);
  return sin(randVec * uTime * timeScale) * 0.4;
}
vec3 lineTint(float along, float near) {
  vec3 tint = mix(uHead, uBody, smoothstep(0.0, 0.2, along));
  tint = mix(tint, uTail, smoothstep(0.22, 1.0, along));
  return mix(tint, uTail, (1.0 - near) * 0.55);
}
float generateAscendingGlow(vec2 coordinates, float gridDensity, float aspect) {
  vec2 scaledCoords = coordinates * gridDensity;
  float column = floor(scaledCoords.x);
  float total = 0.0;
  for (int i = -1; i <= 1; i++) {
    float cellX = column + float(i);
    float lifted = scaledCoords.y - uTime * uRiseSpeed * gridDensity;
    float row = floor(lifted);
    for (int j = -1; j <= 1; j++) {
      vec2 cellIndex = vec2(cellX, row + float(j));
      vec2 pick = hash2D_vec2(cellIndex + 17.3);
      if (pick.x > 0.38) continue;
      vec2 localPos = vec2(scaledCoords.x, lifted) - cellIndex - 0.5;
      vec2 particlePos = computeParticleOffset(cellIndex, 0.7);
      vec2 delta = particlePos - localPos;
      float spot = 1.0 / (1.0 + dot(delta, delta) * 22500.0);
      float window = 1.0 - smoothstep(0.25, 0.55, length(delta));
      float phase = particlePos.x * 10.0;
      float oscillation = sin(uTime * 1.6 + phase) * 0.22 + 0.85;
      total += spot * window * oscillation * (0.3 + 1.2 * pick.y * pick.y);
    }
  }
  return total;
}
void main() {
  vec2 cssRes = uRes / uDpr;
  float aspectRatio = uRes.x / uRes.y;
  vec2 screenUV = gl_FragCoord.xy / uRes;
  vec2 centeredUV = (screenUV - 0.5) * 2.0;
  centeredUV.x *= aspectRatio;
  vec2 transformedUV = centeredUV / uScale;
  transformedUV.y -= uHorizonHeight / uScale;
  float rise = transformedUV.y + 0.1;
  float reveal = 1.0 - smoothstep(uReveal - 0.14, uReveal, rise);
  float ceiling = 1.0 - smoothstep(0.6, 0.98, screenUV.y);
  vec2 vignetteCoords = (screenUV - 0.5) * 2.0;
  float vignetteMask = smoothstep(-0.6 + uCircleScale, 0.2 + uCircleScale, 1.0 - length(vignetteCoords));
  vec2 haloOffset = transformedUV * vec2(1.0, 10.0) - vec2(0.0, -1.0);
  float halo = uHaloIntensity * 2.0 / pow(dot(haloOffset, haloOffset) + 0.0004, 1.2) / 15.0;
  float lineAmp = halo / (1.0 + halo / 3.0);
  float combAmp = halo / (1.0 + halo / 10.0);
  float shown = smoothstep(0.0, 0.01, rise + 0.01) * reveal * ceiling;
  vec2 scaledScreenUV = (screenUV - 0.5) / uScale + 0.5;
  vec2 pixelCoords = scaledScreenUV * cssRes;
  float workX = abs((scaledScreenUV.x - 0.5) * 2.0) * uFlowDensity;
  float workY = 1.0 - scaledScreenUV.y + workX;
  float weight = workY * workY * 2.4;
  float horizonScreen = 0.5 + 0.5 * (uHorizonHeight - 0.1 * uScale);
  float horizonPixel = ((horizonScreen - 0.5) / uScale + 0.5) * cssRes.y;
  float unit = 1.0 / (uDpr * uScale);
  float cssUnit = 1.0 / uScale;
  float sx = vignetteCoords.x / max(uOpen * uSpread, 0.05);
  float bell = exp(-2.4 * sx * sx) * (1.0 - smoothstep(0.4, 0.97, abs(sx)));
  float wide = exp(-1.2 * sx * sx) * (1.0 - smoothstep(0.35, 1.0, abs(sx)));
  float lateral = 1.0 - smoothstep(0.5, 1.05, abs(sx));
  vec3 light = vec3(0.0);
  float total = 0.0;
  float cssX = gl_FragCoord.x / uDpr;
  float column = floor(cssX / uColumn);
  float columnX = (column + 0.5) * uColumn;
  float columnU = columnX / cssRes.x;
  float seed = fract(tan(((columnU - 0.5) / uScale + 0.5) * cssRes.x) * 7.0);
  vec2 pick = hash2D_vec2(vec2(column, 5.31));
  vec2 pick2 = hash2D_vec2(vec2(column, 9.77));
  float near = mix(1.0, pick.x, uDepth);
  float animOffset = cssRes.y * (uTime + 60.0) * uFlowSpeed;
  float head = mod(seed * animOffset, cssRes.x);
  float wrapFade = 1.0 - smoothstep(cssRes.x * 0.72, cssRes.x, head);
  float base = horizonPixel + (1.0 - near) * 0.05 * cssRes.y * cssUnit;
  float above = pixelCoords.y - base;
  float gap = head - pixelCoords.y;
  float widthDev = uWidth * mix(0.5, 1.0, near) * uDpr;
  float cover = clamp(0.5 + 0.5 * widthDev - abs(cssX - columnX) * uDpr, 0.0, min(widthDev, 1.0));
  float hero = pow(pick2.x, 5.0);
  float strength = (0.1 + 2.2 * hero) * (0.45 + 0.55 * seed) * mix(0.3, 1.0, near);
  float tailLen = (40.0 + 150.0 * pick2.y + 220.0 * hero) * uLength * mix(0.45, 1.0, near) * cssUnit;
  float along = gap / tailLen;
  float taper = pow(clamp(1.0 - along, 0.0, 1.0), 2.2);
  float headGlow = exp(-max(gap, 0.0) / (3.5 * cssUnit));
  float body = strength * weight * cover * wrapFade * smoothstep(-unit, unit, gap) * smoothstep(0.0, 2.0 * unit, above);
  float needle = body * taper * (0.75 * lineAmp + headGlow * (2.2 + 0.8 * min(lineAmp, 2.0))) * lateral;
  light += lineTint(clamp(along, 0.0, 1.0), near) * needle;
  total += needle;
  float lead = head - base;
  float combHeight = (4.0 + 12.0 * pick.y * pick.y) * cssUnit;
  float comb = seed * weight * cover * wrapFade * smoothstep(0.0, 4.0 * unit, lead) / (1.0 + max(lead, 0.0) / (60.0 * cssUnit))
    * exp(-max(above, 0.0) / combHeight) * smoothstep(-unit, unit, above) * mix(0.4, 1.0, near) * combAmp * 0.55 * pow(wide, 1.5);
  light += mix(uBody, uHead, min(combAmp / 10.0, 1.0) * 0.6) * comb;
  total += comb;
  float sparks = uRiseIntensity > 0.0 ? generateAscendingGlow(transformedUV, uRiseScale, aspectRatio) * uRiseIntensity : 0.0;
  sparks *= (0.6 + min(lineAmp, 2.0)) * 1.6 * lateral;
  light += mix(uBody, uHead, 0.35) * sparks;
  total += sparks;
  light *= shown;
  total *= shown;
  float dyCss = (pixelCoords.y - horizonPixel) * uScale;
  float dyDev = dyCss * uDpr;
  float sigma = (0.4 + 0.55 * bell) * uDpr;
  float sigmaE = sqrt(sigma * sigma + 0.083);
  float coreLine = exp(-0.5 * dyDev * dyDev / (sigmaE * sigmaE)) * (sigma / sigmaE) * pow(bell, 1.3);
  float upward = max(dyCss, 0.0);
  float downward = max(-dyCss, 0.0);
  float reach = 1.0 - smoothstep(0.0, 0.55 * cssRes.y, abs(dyCss));
  float glowBand = exp(-(upward / (4.0 + 20.0 * bell) + downward / (2.5 + 9.0 * bell))) * pow(bell, 0.9) * reach;
  float hazeBand = exp(-(upward / (0.14 * cssRes.y) + downward / (0.035 * cssRes.y))) * wide * reach;
  float horizonLight = uHorizonIntensity * uHorizonIn;
  vec3 horizon = uHead * coreLine * 2.6 + mix(uTail, uBody, bell) * glowBand * 0.6 + uHaze * hazeBand * 0.12 * (0.4 + uDepth);
  light += horizon * horizonLight;
  total += (coreLine * 2.6 + glowBand * 0.6 + hazeBand * 0.12 * (0.4 + uDepth)) * horizonLight;
  float gain = vignetteMask * uBrightness;
  fragColor = vec4(light * gain, total * gain);
}`;

const DOWN_FRAGMENT = `${HEAD}
uniform sampler2D uSource;
uniform vec2 uTexel;
uniform float uThreshold;
in vec2 vUv;
out vec4 fragColor;
vec4 tap(vec2 d) { return texture(uSource, vUv + d * uTexel); }
void main() {
  vec4 color = tap(vec2(0.0)) * 0.125
    + (tap(vec2(-2.0, 2.0)) + tap(vec2(2.0, 2.0)) + tap(vec2(-2.0, -2.0)) + tap(vec2(2.0, -2.0))) * 0.03125
    + (tap(vec2(0.0, 2.0)) + tap(vec2(-2.0, 0.0)) + tap(vec2(2.0, 0.0)) + tap(vec2(0.0, -2.0))) * 0.0625
    + (tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0)) + tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0))) * 0.125;
  if (uThreshold > 0.0) {
    float peak = max(color.r, max(color.g, color.b));
    float knee = uThreshold * 0.8;
    float soft = clamp(peak - uThreshold + knee, 0.0, 2.0 * knee);
    soft = soft * soft / (4.0 * knee + 0.00001);
    color *= max(soft, peak - uThreshold) / max(peak, 0.00001);
  }
  fragColor = color;
}`;

const UP_FRAGMENT = `${HEAD}
uniform sampler2D uSource;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 fragColor;
vec4 tap(vec2 d) { return texture(uSource, vUv + d * uTexel); }
void main() {
  vec4 color = tap(vec2(0.0)) * 4.0
    + (tap(vec2(-1.0, 0.0)) + tap(vec2(1.0, 0.0)) + tap(vec2(0.0, -1.0)) + tap(vec2(0.0, 1.0))) * 2.0
    + tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0));
  fragColor = color / 16.0;
}`;

// Light over the page: premultiplied, so where it is dark it is clear.
const COMPOSITE_FRAGMENT = `${HEAD}
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uBloomStrength;
uniform float uExposure;
in vec2 vUv;
out vec4 fragColor;
vec3 encode(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
void main() {
  vec4 scene = texture(uScene, vUv);
  vec4 bloom = texture(uBloom, vUv);
  float dither = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  vec3 emission = scene.rgb + bloom.rgb * uBloomStrength;
  float peak = max(emission.r, max(emission.g, emission.b));
  emission *= peak / (peak + 0.05);
  vec3 color = encode(1.0 - exp(-emission * uExposure));
  float alpha = max(color.r, max(color.g, color.b));
  color = clamp(color + dither * step(0.004, alpha), 0.0, 1.0);
  fragColor = vec4(color, max(alpha, max(color.r, max(color.g, color.b))));
}`;

// ---- colour: OKLCH, as the original does it ----
const toLch = (rgb) => {
  const [lr, lg, lb] = rgb.map(toLinear);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb), m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb), s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), Math.atan2(B, A)];
};
const fromLch = ([L, C, h]) => {
  const A = C * Math.cos(h), B = C * Math.sin(h);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
};
const fitted = (lch) => {
  const next = [...lch];
  for (let i = 0; i < 24; i++) { if (fromLch(next).every((c) => c >= -0.0005 && c <= 1.0005)) break; next[1] *= 0.93; }
  return fromLch(next).map((c) => clamp(c, 0, 1));
};
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Draws the lines into `stage` (an empty layer in the section `el`). Returns { destroy } or null (no WebGL2). */
export function mountRising(el, stage, options = {}) {
  const S = { ...LOOK, ...options };
  const canvas = document.createElement('canvas');
  const gl = webgl2(canvas);
  if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) { gl?.getExtension('WEBGL_lose_context')?.loseContext(); return null; }
  const P = { scene: program(gl, PASS_VERTEX, SCENE_FRAGMENT), down: program(gl, PASS_VERTEX, DOWN_FRAGMENT), up: program(gl, PASS_VERTEX, UP_FRAGMENT), comp: program(gl, PASS_VERTEX, COMPOSITE_FRAGMENT) };
  if (Object.values(P).some((p) => !p)) { gl.getExtension('WEBGL_lose_context')?.loseContext(); return null; }
  stage.append(canvas);
  const vao = gl.createVertexArray();

  const line = rgbOf(S.line, [0.9, 0.87, 1]), glow = rgbOf(S.glow, [0.55, 0.36, 0.96]);
  const body = toLch(line.map((c) => c * c)), tail = toLch(glow);   // the line tinted by itself, as the original does with its halo colour
  const turn = tail[2] - body[2];
  tail[2] = body[2] + Math.atan2(Math.sin(turn), Math.cos(turn));
  const head = fitted([Math.min(body[0] + 0.16, 0.97), body[1] * 0.45, body[2]]), bodyC = fitted([body[0], body[1] * 1.15, body[2]]), tailC = fitted([tail[0] * 0.92, tail[1] * 1.1, tail[2]]);
  const haze = mixc(tailC, bodyC, 0.3);

  let width = 1, height = 1, ratio = 1, scene = null, down = [], up = [], clock = 0, horizonIn = 0, reveal = 0, introAt = -1;
  let raf = 0, last = 0, visible = false, started = false, destroyed = false, frames = 0;

  const size = () => {
    for (const t of [scene, ...down, ...up]) free(gl, t);
    width = Math.max(2, stage.clientWidth); height = Math.max(2, stage.clientHeight);
    ratio = Math.min(devicePixelRatio || 1, S.dpr, Math.sqrt(2.2e6 / (width * height)));
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    let w = canvas.width, h = canvas.height;
    scene = target(gl, w, h, { filter: gl.LINEAR });
    down = []; up = [];
    for (let k = 0; k < LEVELS; k++) { w = Math.max(1, Math.round(w / 2)); h = Math.max(1, Math.round(h / 2)); down.push(target(gl, w, h, { filter: gl.LINEAR })); up.push(null); }
    if (!scene || down.some((t) => !t)) return false;
    return true;
  };
  const bindTex = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t.tex); return unit; };
  const pass = (t) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null); gl.viewport(0, 0, t ? t.w : canvas.width, t ? t.h : canvas.height); gl.drawArrays(gl.TRIANGLES, 0, 3); };

  function render() {
    if (destroyed || !scene) return;
    gl.bindVertexArray(vao);
    gl.disable(gl.BLEND);
    const s = P.scene;
    gl.useProgram(s.p);
    s.set('uRes', [canvas.width, canvas.height]); s.set('uDpr', canvas.height / height); s.set('uTime', clock);
    s.set('uHead', head); s.set('uBody', bodyC); s.set('uTail', tailC); s.set('uHaze', haze);
    for (const [k, v] of Object.entries({ uRiseSpeed: S.riseSpeed, uRiseScale: S.riseScale, uRiseIntensity: S.riseIntensity, uFlowSpeed: S.flowSpeed, uFlowDensity: S.flowDensity,
      uHorizonIntensity: S.horizonIntensity, uHaloIntensity: S.haloIntensity, uHorizonHeight: S.horizonHeight, uCircleScale: S.circleScale, uScale: S.scale, uBrightness: S.brightness,
      uColumn: Math.max(S.column, S.lineWidth, 1 / ratio), uWidth: S.lineWidth, uLength: S.lineLength, uDepth: S.depth, uSpread: S.spread, uHorizonIn: horizonIn, uOpen: 0.1 + 0.9 * horizonIn, uReveal: reveal })) s.set(k, v);
    gl.clearColor(0, 0, 0, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fbo); gl.clear(gl.COLOR_BUFFER_BIT);
    pass(scene);
    let source = scene;
    down.forEach((t, k) => {
      gl.useProgram(P.down.p);
      P.down.set('uSource', bindTex(0, source)); P.down.set('uTexel', [1 / source.w, 1 / source.h]); P.down.set('uThreshold', k === 0 ? 0.35 : 0);
      pass(t); source = t;
    });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = down.length - 1; i > 0; i--) {
      gl.useProgram(P.up.p);
      P.up.set('uSource', bindTex(0, down[i])); P.up.set('uTexel', [1 / down[i].w, 1 / down[i].h]);
      pass(down[i - 1]);
    }
    gl.disable(gl.BLEND);
    gl.useProgram(P.comp.p);
    P.comp.set('uScene', bindTex(0, scene)); P.comp.set('uBloom', bindTex(1, down[0]));
    P.comp.set('uBloomStrength', 0.85 / LEVELS * 2); P.comp.set('uExposure', 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clear(gl.COLOR_BUFFER_BIT);
    pass(null);
    gl.bindVertexArray(null);
    if (!canvas.dataset.ready) canvas.dataset.ready = '';
  }

  const running = () => visible && started && !document.hidden && !destroyed && !calm.matches;
  function frame(now) {
    raf = 0;
    if (!running()) return;
    const dt = last && now - last < 100 ? Math.min((now - last) / 1000, 0.05) : 1 / 60;
    last = now;
    if (introAt === -2) introAt = now;
    if (introAt >= 0) {
      const t = (now - introAt) / 1000, k = clamp(t / INTRO, 0, 1);
      horizonIn = 1 - (1 - k) ** 3;
      reveal = (1 - (1 - clamp((t - 0.25) / 1.6, 0, 1)) ** 3) * 1.2;
      if (t > INTRO + 0.5) { introAt = -1; horizonIn = 1; reveal = 9; el.dataset.fxState = 'live'; }
    }
    clock += dt * S.speed;
    if (!(frames++ & 1)) render();     // half the screen's rate: it is a dim background
    raf = requestAnimationFrame(frame);
  }
  const wake = () => { if (!raf && running()) { last = 0; raf = requestAnimationFrame(frame); } };
  const still = () => { clock = STILL_CLOCK; horizonIn = 1; reveal = 9; introAt = -1; render(); };

  const watch = new ResizeObserver(() => { if (destroyed) return; if (!size()) { release(); return; } if (calm.matches || introAt === -1 && !started) { if (calm.matches) still(); } else render(); });
  const onVis = () => { last = 0; wake(); };
  const onCalm = () => { if (calm.matches) { cancelAnimationFrame(raf); raf = 0; el.dataset.fxState = 'still'; still(); } else { el.dataset.fxState = 'live'; wake(); } };
  function release() {
    if (destroyed) return;
    destroyed = true;
    cancelAnimationFrame(raf); raf = 0;
    watch.disconnect(); io?.disconnect(); seen?.disconnect();
    document.removeEventListener('visibilitychange', onVis);
    calm.removeEventListener?.('change', onCalm);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    stage.remove();
    if (el.dataset.fxState !== 'plain') el.dataset.fxState = 'plain';
  }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); release(); });
  document.addEventListener('visibilitychange', onVis);
  calm.addEventListener?.('change', onCalm);
  if (!size()) { release(); return null; }

  let io = null, seen = null;
  if (calm.matches) { el.dataset.fxState = 'still'; still(); }
  else {
    el.dataset.fxState = 'wait';
    seen = new IntersectionObserver((entries) => { visible = entries.some((e) => e.isIntersecting); last = 0; if (visible) wake(); }, { rootMargin: '60px' });
    seen.observe(el);
    io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || entry.intersectionRatio < S.threshold - 0.001) return;
      io.disconnect(); started = true; introAt = -2; clock = 0; horizonIn = 0; reveal = 0; el.dataset.fxState = 'play'; wake();
    }, { threshold: [0, S.threshold] });
    io.observe(el);
  }
  watch.observe(stage);
  return { destroy: release };
}

/** Puts the layer into the section `el` and draws the lines in it. */
export function mountSection(el) {
  if (!el || el.dataset.fxState) return null;
  const stage = document.createElement('div');
  stage.className = 'fx-rising-stage';
  stage.setAttribute('aria-hidden', 'true');
  el.prepend(stage);
  const mounted = mountRising(el, stage);
  if (!mounted) { stage.remove(); el.dataset.fxState = 'plain'; return null; }
  return mounted;
}

const start = () => { for (const el of document.querySelectorAll('[data-fx-rising]')) mountSection(el); };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
