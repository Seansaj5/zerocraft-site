// Stardust cursor: a short trail of small lights that a moving mouse drags through the air and leaves behind, swirling a
// little as it fades. A port of the owner's StardustCursor (React + three.js) to plain WebGL2: the fluid and particle
// shaders are theirs (a velocity field stirred by the pointer, a dye that marks where it passed, a grid of particles that
// show where the dye is), the settings are ours.
//
//   <body data-fx-dust> ... <script type="module" src="js/fx/stardust-cursor.js"></script>
//
// One canvas, fixed over the page under the top bar, that never takes a click or a touch. Only a mouse or a pen on a
// device whose main pointer is fine (pointer: fine) stirs it; a finger never does and the canvas is not even made on a
// phone. Nothing is drawn while the mouse is still: the picture is drawn only while the pointer moves and for a moment
// after (the trail's own life), then the canvas is cleared and no frames run until it moves again. It stops with the tab
// hidden or the pointer out of the window. With reduced motion, with only a software renderer (it is a small fluid
// simulation on the graphics chip) or without WebGL2 it is simply not there.
// The canvas keeps count for the tests: data-frames (pictures drawn) and data-running (1 while a loop is going).

import { free, program, resize, rgbOf, target, toOklab, webgl2 } from './gl.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const fine = matchMedia('(pointer: fine)');
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Ours: small, short-lived, in the site's two violets; the original's puffs, ghost cursor and intro stroke are left out.
const LOOK = {
  dotSize: 2.2, sizeVariance: 0.4, density: 0.7, spread: 34, grain: 0.7, cycle: 900, life: 1.2, softness: 0.16, highlight: 0.3,
  echo: 0.35, echoOffset: 1.5, force: 1, radius: 56, swirl: 0.45, turbulence: 0.45, momentum: 1, drift: 1, opacity: 0.85,
  maxParticles: 60000, quality: 0.75, pressureSteps: 14, head: '#e9dcff',
};

const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n';
const QUAD = `${HEAD}out vec2 vUv;
void main() { vec2 p = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const frag = (body) => `${HEAD}in vec2 vUv;\nout vec4 outColor;\n${body.replace(/texture2D/g, 'texture').replace(/gl_FragColor/g, 'outColor')}`;

const SPLAT = frag(`
uniform sampler2D uVelocity;
uniform vec2 uSize;
uniform vec4 uSegment;
uniform vec2 uTarget;
uniform float uRadius;
uniform float uMix;
uniform float uWake;
void main() {
  vec4 state = texture2D(uVelocity, vUv);
  vec2 velocity = state.xy;
  vec2 q = vUv * uSize;
  vec2 a = uSegment.xy;
  vec2 ab = uSegment.zw - a;
  float h = clamp(dot(q - a, ab) / max(dot(ab, ab), 0.0001), 0.0, 1.0);
  vec2 d = q - a - ab * h;
  float g = exp(-dot(d, d) / (uRadius * uRadius));
  velocity += (uTarget - velocity) * g * uMix;
  gl_FragColor = vec4(velocity, max(state.z, g * uWake), 1.0);
}`);

const CURL = frag(`
uniform sampler2D uVelocity;
uniform vec2 uTexel;
uniform float uCell;
void main() {
  float l = texture2D(uVelocity, vUv - vec2(uTexel.x, 0.0)).y;
  float r = texture2D(uVelocity, vUv + vec2(uTexel.x, 0.0)).y;
  float b = texture2D(uVelocity, vUv - vec2(0.0, uTexel.y)).x;
  float t = texture2D(uVelocity, vUv + vec2(0.0, uTexel.y)).x;
  gl_FragColor = vec4((r - l - t + b) / (2.0 * uCell), 0.0, 0.0, 1.0);
}`);

const VORTICITY = frag(`
uniform sampler2D uVelocity;
uniform sampler2D uCurl;
uniform vec2 uTexel;
uniform vec2 uSize;
uniform float uCell;
uniform float uStrength;
uniform float uTurbulence;
uniform float uTime;
uniform float uDt;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float stream(vec2 p, float t) {
  return noise(p + vec2(t * 0.17, -t * 0.11)) + 0.5 * noise(p * 2.03 + vec2(-t * 0.23, t * 0.19) + 7.1);
}
vec2 swirl(vec2 p, float t) {
  float e = 0.05;
  float n = stream(p + vec2(0.0, e), t) - stream(p - vec2(0.0, e), t);
  float m = stream(p + vec2(e, 0.0), t) - stream(p - vec2(e, 0.0), t);
  return vec2(n, -m) / (2.0 * e);
}
void main() {
  float l = abs(texture2D(uCurl, vUv - vec2(uTexel.x, 0.0)).x);
  float r = abs(texture2D(uCurl, vUv + vec2(uTexel.x, 0.0)).x);
  float b = abs(texture2D(uCurl, vUv - vec2(0.0, uTexel.y)).x);
  float t = abs(texture2D(uCurl, vUv + vec2(0.0, uTexel.y)).x);
  float c = texture2D(uCurl, vUv).x;
  vec2 g = vec2(r - l, t - b);
  vec2 n = g / (length(g) + 0.00001);
  vec4 state = texture2D(uVelocity, vUv);
  vec2 velocity = state.xy + vec2(n.y, -n.x) * c * uStrength * uCell * uDt;
  velocity += swirl(vUv * uSize / 240.0, uTime) * uTurbulence * state.z * uDt;
  gl_FragColor = vec4(clamp(velocity, vec2(-8000.0), vec2(8000.0)), state.z, 1.0);
}`);

const DIVERGENCE = frag(`
uniform sampler2D uVelocity;
uniform vec2 uTexel;
uniform float uCell;
void main() {
  float l = texture2D(uVelocity, vUv - vec2(uTexel.x, 0.0)).x;
  float r = texture2D(uVelocity, vUv + vec2(uTexel.x, 0.0)).x;
  float b = texture2D(uVelocity, vUv - vec2(0.0, uTexel.y)).y;
  float t = texture2D(uVelocity, vUv + vec2(0.0, uTexel.y)).y;
  gl_FragColor = vec4((r - l + t - b) / (2.0 * uCell), 0.0, 0.0, 1.0);
}`);

const SCALE = frag(`
uniform sampler2D uSource;
uniform float uScale;
void main() {
  gl_FragColor = texture2D(uSource, vUv) * uScale;
}`);

const PRESSURE = frag(`
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
uniform vec2 uTexel;
uniform float uCell;
void main() {
  float l = texture2D(uPressure, vUv - vec2(uTexel.x, 0.0)).x;
  float r = texture2D(uPressure, vUv + vec2(uTexel.x, 0.0)).x;
  float b = texture2D(uPressure, vUv - vec2(0.0, uTexel.y)).x;
  float t = texture2D(uPressure, vUv + vec2(0.0, uTexel.y)).x;
  float divergence = texture2D(uDivergence, vUv).x;
  gl_FragColor = vec4((l + r + b + t - divergence * uCell * uCell) * 0.25, 0.0, 0.0, 1.0);
}`);

const GRADIENT = frag(`
uniform sampler2D uPressure;
uniform sampler2D uVelocity;
uniform vec2 uTexel;
uniform float uCell;
void main() {
  float l = texture2D(uPressure, vUv - vec2(uTexel.x, 0.0)).x;
  float r = texture2D(uPressure, vUv + vec2(uTexel.x, 0.0)).x;
  float b = texture2D(uPressure, vUv - vec2(0.0, uTexel.y)).x;
  float t = texture2D(uPressure, vUv + vec2(0.0, uTexel.y)).x;
  vec4 state = texture2D(uVelocity, vUv);
  gl_FragColor = vec4(state.xy - vec2(r - l, t - b) / (2.0 * uCell), state.z, 1.0);
}`);

const ADVECT = frag(`
uniform sampler2D uVelocity;
uniform vec2 uSize;
uniform float uDt;
uniform float uDissipation;
uniform float uSettle;
void main() {
  vec2 velocity = texture2D(uVelocity, vUv).xy;
  vec4 moved = texture2D(uVelocity, vUv - uDt * velocity / uSize);
  gl_FragColor = vec4(moved.xy / (1.0 + uDissipation * uDt), moved.z * exp(-uSettle * uDt), 1.0);
}`);

const DYE = frag(`
uniform sampler2D uDye;
uniform sampler2D uVelocity;
uniform vec2 uSize;
uniform float uDt;
uniform float uDecay;
uniform float uCool;
uniform vec4 uSegment;
uniform vec2 uDir;
uniform float uArc;
uniform float uGrain;
uniform float uTone;
uniform float uSpread;
uniform float uPaint;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
void main() {
  vec2 velocity = texture2D(uVelocity, vUv).xy;
  vec4 dye = texture2D(uDye, vUv - uDt * velocity / uSize);
  float density = max(dye.x - uDt * uDecay, 0.0);
  float heat = dye.y * exp(-uDt * uCool);
  vec2 q = vUv * uSize;
  vec2 a = uSegment.xy;
  vec2 ab = uSegment.zw - a;
  float h = clamp(dot(q - a, ab) / max(dot(ab, ab), 0.0001), 0.0, 1.0);
  vec2 d = q - a - ab * h;
  vec2 rel = q - uSegment.zw;
  float along = uArc + dot(rel, uDir);
  float across = dot(rel, vec2(-uDir.y, uDir.x));
  float width = uSpread * (0.8 + 0.4 * noise(vec2(along / 64.0, 3.7)));
  float g = exp(-dot(d, d) / (width * width)) * uPaint;
  float streak = noise(vec2(along / 130.0, across / 7.0)) * 0.65 + noise(vec2(along / 55.0, across / 3.6) + 9.1) * 0.35;
  g *= mix(1.0 - uGrain, 1.0, smoothstep(0.32, 0.68, streak));
  float add = min(1.0, 1.6 * g);
  float tone = mix(dye.z, uTone, clamp((add - density) / max(add, 0.001), 0.0, 1.0));
  density = max(density, add);
  heat = max(heat, add);
  gl_FragColor = vec4(density, heat, tone, 1.0);
}`);

const PARTICLE = frag(`
uniform sampler2D uState;
uniform sampler2D uVelocity;
uniform sampler2D uDye;
uniform vec2 uSize;
uniform float uSpacing;
uniform float uDt;
uniform float uTime;
uniform float uDrift;
uniform float uLifespan;

vec2 hash2(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.103, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
vec2 drift(vec2 q, float t) {
  vec2 k1 = vec2(0.0123, 0.0071);
  vec2 k2 = vec2(-0.0068, 0.0137);
  vec2 k3 = vec2(0.0191, -0.0153);
  vec2 grad = k1 * cos(dot(q, k1) + t * 0.31) + k2 * cos(dot(q, k2) - t * 0.23) * 0.8 + k3 * cos(dot(q, k3) + t * 0.41) * 0.45;
  return vec2(grad.y, -grad.x) * 50.0;
}
void main() {
  vec2 cell = floor(gl_FragCoord.xy);
  vec2 jitter = hash2(cell);
  vec2 home = (cell + 0.5 + (jitter - 0.5) * 0.72) * uSpacing / uSize;
  vec4 state = texture2D(uState, vUv);
  float lifespan = uLifespan * (0.7 + 0.6 * hash2(cell + 19.7).x);
  if (state.w < 0.5 || state.z > lifespan || texture2D(uDye, state.xy).x < 0.003) {
    gl_FragColor = vec4(home, 0.0, 1.0);
    return;
  }
  vec2 v1 = texture2D(uVelocity, state.xy).xy;
  vec2 mid = state.xy + 0.5 * uDt * v1 / uSize;
  vec2 v2 = texture2D(uVelocity, mid).xy;
  state.xy += uDt * (v2 + drift(state.xy * uSize, uTime) * uDrift) / uSize;
  state.z += uDt;
  gl_FragColor = state;
}`);

const POINT_VERTEX = `${HEAD}
uniform sampler2D uState;
uniform sampler2D uDye;
uniform float uColumns;
uniform float uLifespan;
uniform vec2 uOffset;
uniform float uSize;
uniform float uVariance;
uniform float uSoftness;
uniform float uHighlight;
uniform float uOpacity;
uniform float uEcho;
uniform vec3 uHead;
uniform vec3 uTail;
out vec4 vColor;
out float vSize;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hash2(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.103, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
vec3 labToLinear(vec3 c) {
  float l = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
  float m = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
  float s = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
  l = l * l * l;
  m = m * m * m;
  s = s * s * s;
  return vec3(
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  );
}
vec3 encode(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
void main() {
  int columns = int(uColumns);
  ivec2 cell = ivec2(gl_VertexID % columns, gl_VertexID / columns);
  vec4 state = texelFetch(uState, cell, 0);
  vec4 dye = texture(uDye, state.xy);
  vec2 seed = vec2(cell);
  float threshold = 0.02 + 0.9 * pow(hash(seed), 1.4);
  float lifespan = uLifespan * (0.7 + 0.6 * hash2(seed + 19.7).x);
  float visible = smoothstep(threshold, threshold + uSoftness, dye.x) * smoothstep(0.0, 0.2, state.z) * (1.0 - smoothstep(lifespan - 0.35, lifespan, state.z));
  if (state.w < 0.5 || visible < 0.004) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vColor = vec4(0.0);
    vSize = 0.0;
    return;
  }
  gl_Position = vec4(state.xy * 2.0 - 1.0 + uOffset, 0.0, 1.0);
  float size = uSize * (1.0 + uVariance * (hash(seed + 17.31) - 0.5)) * (0.55 + 0.45 * smoothstep(0.0, 0.85, dye.x));
  gl_PointSize = max(size, 1.0);
  vSize = size;
  vec3 lab = mix(uHead, uTail, clamp(dye.z, 0.0, 1.0));
  float fresh = clamp(dye.y, 0.0, 1.0) * uHighlight;
  float lift = max(lab.x, 0.92);
  lab = vec3(mix(lab.x, lift, fresh), lab.yz * (1.0 - fresh * 0.4));
  if (uEcho > 0.0) lab = vec3(lab.x * 0.62, lab.yz * 1.15);
  float shade = 0.78 + 0.22 * hash(seed + 41.7);
  vColor = vec4(encode(labToLinear(lab)), visible * shade * uOpacity * (uEcho > 0.0 ? uEcho : 1.0));
}`;

const POINT_FRAGMENT = `${HEAD}
in vec4 vColor;
in float vSize;
out vec4 outColor;
void main() {
  float a = vColor.a;
  float r = length(gl_PointCoord * 2.0 - 1.0);
  a *= 1.0 - smoothstep(1.0 - min(2.0 / max(vSize, 1.0), 0.5), 1.0, r);
  if (a <= 0.002) discard;
  outColor = vec4(vColor.rgb * a, a);
}`;

/** Puts the trail on the page. Returns { destroy() }, or null where it cannot be drawn or is not wanted. */
export function mountStardust(options = {}) {
  if (calm.matches || !fine.matches || !('PointerEvent' in window)) return null;
  const look = { ...LOOK, ...options };
  const canvas = document.createElement('canvas');
  canvas.className = 'fx-dust';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;display:block;pointer-events:none;z-index:8';
  canvas.dataset.running = '0';
  canvas.dataset.frames = '0';
  const gl = webgl2(canvas);
  if (!gl) return null;
  let floaty = false;   // 32-bit floats for the particles where the card can draw into them, else 16-bit

  const style = getComputedStyle(document.documentElement);
  // The head of the trail is a pale lavender, the tail the site's accent violet.
  const colours = [rgbOf(look.head, [0.91, 0.86, 1]), rgbOf(style.getPropertyValue('--accent').trim(), [0.725, 0.545, 1])].map(toOklab);

  let res = build();
  if (!res) { gl.getExtension('WEBGL_lose_context')?.loseContext(); return null; }
  document.body.append(canvas);

  const size = [1, 1], texel = [1 / 16, 1 / 16];
  let width = 1, height = 1, ratio = 1, spacing = 4.6, cell = 8, columns = 0, rows = 0, simW = 0, simH = 0, dyeW = 0, dyeH = 0;
  let raf = 0, last = 0, liveUntil = 0, lastMove = 0, arc = 0, frames = 0, painted = false, lost = false, destroyed = false;
  const dir = [1, 0];
  const emitter = { x: 0, y: 0, vx: 0, vy: 0, on: false };
  const pointer = { x: 0, y: 0, inside: false };
  const swap = (pair) => { const t = pair.read; pair.read = pair.write; pair.write = t; };
  const now = () => performance.now() / 1000;

  function build() {
    floaty = !!gl.getExtension('EXT_color_buffer_float');   // (extensions are asked for again after a lost context comes back)
    if (!floaty && !gl.getExtension('EXT_color_buffer_half_float')) return null;
    const P = {
      splat: program(gl, QUAD, SPLAT), curl: program(gl, QUAD, CURL), vorticity: program(gl, QUAD, VORTICITY), divergence: program(gl, QUAD, DIVERGENCE),
      scale: program(gl, QUAD, SCALE), pressure: program(gl, QUAD, PRESSURE), gradient: program(gl, QUAD, GRADIENT), advect: program(gl, QUAD, ADVECT),
      dye: program(gl, QUAD, DYE), particle: program(gl, QUAD, PARTICLE), points: program(gl, POINT_VERTEX, POINT_FRAGMENT),
    };
    if (Object.values(P).some((p) => !p)) return null;
    const one = (filter, half = true) => target(gl, 16, 16, { half, filter });
    const pair = (filter, half = true) => ({ read: one(filter, half), write: one(filter, half) });
    const R = {
      P, velocity: pair(gl.LINEAR), pressure: pair(gl.NEAREST), dye: pair(gl.LINEAR), divergence: one(gl.NEAREST), curl: one(gl.NEAREST),
      particles: pair(gl.NEAREST, !floaty), vao: gl.createVertexArray(),
    };
    if (all(R).some((t) => !t)) return null;
    return R;
  }
  function all(R) { return [R.velocity.read, R.velocity.write, R.pressure.read, R.pressure.write, R.dye.read, R.dye.write, R.divergence, R.curl, R.particles.read, R.particles.write]; }

  const clearTarget = (t) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); };
  const clearFields = () => { for (const t of all(res)) clearTarget(t); gl.bindFramebuffer(gl.FRAMEBUFFER, null); };
  const clearCanvas = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); painted = false; };

  /** Sizes everything to the window: the canvas, the fluid grid (about every 12 px), the dye (every 6) and the grid of particles. */
  function layout() {
    if (lost) return;
    const box = canvas.getBoundingClientRect();
    const w = Math.max(1, box.width), h = Math.max(1, box.height), q = clamp(look.quality, 0.5, 1);
    const nextRatio = Math.min(window.devicePixelRatio || 1, 1.5), stride = 9 / q;
    const nextSimW = clamp(Math.round(w / stride), 16, 320), nextSimH = clamp(Math.round(h / stride), 16, 320);
    const nextDyeW = clamp(Math.round(w / (stride / 2)), 16, 640), nextDyeH = clamp(Math.round(h / (stride / 2)), 16, 640);
    const nextSpacing = Math.max(4.6 / Math.sqrt(clamp(look.density, 0.1, 4)), Math.sqrt((w * h) / clamp(look.maxParticles, 4e3, 4e5)));
    const nextColumns = Math.max(1, Math.ceil(w / nextSpacing)), nextRows = Math.max(1, Math.ceil(h / nextSpacing));
    if (Math.abs(w - width) < 0.5 && Math.abs(h - height) < 0.5 && nextRatio === ratio && nextSimW === simW && nextSimH === simH && nextColumns === columns && nextRows === rows) return;
    width = w; height = h; ratio = nextRatio; spacing = nextSpacing;
    canvas.width = Math.max(1, Math.round(w * ratio)); canvas.height = Math.max(1, Math.round(h * ratio));
    size[0] = w; size[1] = h;
    if (nextSimW !== simW || nextSimH !== simH) {
      simW = nextSimW; simH = nextSimH;
      for (const t of [res.velocity.read, res.velocity.write, res.pressure.read, res.pressure.write, res.divergence, res.curl]) resize(gl, t, simW, simH);
      texel[0] = 1 / simW; texel[1] = 1 / simH;
    }
    if (nextDyeW !== dyeW || nextDyeH !== dyeH) { dyeW = nextDyeW; dyeH = nextDyeH; resize(gl, res.dye.read, dyeW, dyeH); resize(gl, res.dye.write, dyeW, dyeH); }
    if (nextColumns !== columns || nextRows !== rows) { columns = nextColumns; rows = nextRows; resize(gl, res.particles.read, columns, rows); resize(gl, res.particles.write, columns, rows); }
    cell = (width / simW + height / simH) / 2;
    clearFields();
    clearCanvas();
  }

  /** Draws one pass of `prog` into `out` (null: the canvas), with the textures `inputs` ([name, texture]) and the `uniforms`. */
  function pass(prog, out, inputs, uniforms) {
    gl.useProgram(prog.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, out ? out.fbo : null);
    gl.viewport(0, 0, out ? out.w : canvas.width, out ? out.h : canvas.height);
    let unit = 0;
    for (const [name, tex] of inputs) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); prog.set(name, unit++); }
    for (const name in uniforms) prog.set(name, uniforms[name]);
  }
  const quad = (prog, out, inputs, uniforms) => { pass(prog, out, inputs, uniforms); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };

  function simulate(dt, x0, y0, gate) {
    const { P, velocity, pressure, divergence, curl } = res;
    const speed = Math.hypot(emitter.vx, emitter.vy);
    const scale = Math.min(look.force, (2600 / Math.max(speed, 1)) * look.force) * 0.3;
    quad(P.splat, velocity.write, [['uVelocity', velocity.read.tex]], { uSize: size, uSegment: [x0, height - y0, emitter.x, height - emitter.y], uTarget: [emitter.vx * scale, -emitter.vy * scale], uRadius: Math.max(4, look.radius), uMix: gate * (1 - Math.exp(-dt * 28)), uWake: gate });
    swap(velocity);
    quad(P.curl, curl, [['uVelocity', velocity.read.tex]], { uTexel: texel, uCell: cell });
    quad(P.vorticity, velocity.write, [['uVelocity', velocity.read.tex], ['uCurl', curl.tex]], { uTexel: texel, uSize: size, uCell: cell, uStrength: 30 * look.swirl, uTurbulence: 260 * look.turbulence, uTime: now() % 4096, uDt: dt });
    swap(velocity);
    quad(P.divergence, divergence, [['uVelocity', velocity.read.tex]], { uTexel: texel, uCell: cell });
    quad(P.scale, pressure.write, [['uSource', pressure.read.tex]], { uScale: 0.8 });
    swap(pressure);
    for (let i = 0; i < look.pressureSteps; i++) {
      quad(P.pressure, pressure.write, [['uPressure', pressure.read.tex], ['uDivergence', divergence.tex]], { uTexel: texel, uCell: cell });
      swap(pressure);
    }
    quad(P.gradient, velocity.write, [['uPressure', pressure.read.tex], ['uVelocity', velocity.read.tex]], { uTexel: texel, uCell: cell });
    swap(velocity);
    quad(P.advect, velocity.write, [['uVelocity', velocity.read.tex]], { uSize: size, uDt: dt, uDissipation: 1.3 / look.momentum, uSettle: 0.7 / look.momentum });
    swap(velocity);
  }

  function paint(dt, x0, y0, gate) {
    const { P, velocity, dye } = res;
    const speed = Math.hypot(emitter.vx, emitter.vy);
    if (speed > 1) { dir[0] = emitter.vx / speed; dir[1] = -emitter.vy / speed; }
    arc = (arc + Math.hypot(emitter.x - x0, emitter.y - y0)) % 20000;
    quad(P.dye, dye.write, [['uDye', dye.read.tex], ['uVelocity', velocity.read.tex]], {
      uSize: size, uDt: dt, uDecay: 1 / look.life, uCool: 2.5 / look.life, uSegment: [x0, height - y0, emitter.x, height - emitter.y], uDir: dir, uArc: arc,
      uGrain: look.grain, uTone: 0.5 - 0.5 * Math.cos(arc / Math.max(40, look.cycle) * Math.PI), uSpread: Math.max(2, look.spread), uPaint: gate,
    });
    swap(dye);
  }

  function advance(dt) {
    const { P, velocity, dye, particles } = res;
    quad(P.particle, particles.write, [['uState', particles.read.tex], ['uVelocity', velocity.read.tex], ['uDye', dye.read.tex]], { uSize: size, uSpacing: spacing, uDt: dt, uTime: now() % 4096, uDrift: 6 * look.drift, uLifespan: life() * 0.875 });
    swap(particles);
  }
  const life = () => clamp(look.life, 0.2, 12);

  function draw() {
    const { P, dye, particles } = res;
    pass(P.points, null, [['uState', particles.read.tex], ['uDye', dye.read.tex]], {
      uColumns: columns, uLifespan: life() * 0.875, uSize: look.dotSize * ratio, uVariance: look.sizeVariance, uSoftness: look.softness, uHighlight: look.highlight,
      uOpacity: look.opacity, uHead: colours[0], uTail: colours[1],
    });
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const count = columns * rows;
    if (look.echo > 0) {   // a dimmer copy a hair down and to the left, for a little depth
      P.points.set('uOffset', [(-look.echoOffset * 2) / width, (-look.echoOffset * 2) / height]);
      P.points.set('uEcho', look.echo);
      gl.drawArrays(gl.POINTS, 0, count);
    }
    P.points.set('uOffset', [0, 0]);
    P.points.set('uEcho', 0);
    gl.drawArrays(gl.POINTS, 0, count);
    gl.disable(gl.BLEND);
    painted = true;
  }

  /** One picture, if there is a trail to draw. Returns whether the loop should go on: true while there is a trail, or the mouse has only just stopped. */
  function step(dt, time) {
    const x0 = emitter.x, y0 = emitter.y;
    let gate = 0;
    if (pointer.inside) {
      if (!emitter.on) { emitter.x = pointer.x; emitter.y = pointer.y; emitter.vx = 0; emitter.vy = 0; emitter.on = true; }
      else {
        emitter.x = pointer.x; emitter.y = pointer.y;
        const blend = 1 - Math.exp(-dt / 0.05);
        emitter.vx += ((emitter.x - x0) / dt - emitter.vx) * blend;
        emitter.vy += ((emitter.y - y0) / dt - emitter.vy) * blend;
        gate = clamp((Math.hypot(emitter.vx, emitter.vy) - 10) / 60, 0, 1);
      }
    }
    if (gate > 0) liveUntil = Math.max(liveUntil, time + life() * 1.15 + 0.3);
    if (time >= liveUntil) return pointer.inside && time - lastMove < 0.15;
    gl.disable(gl.BLEND);
    gl.bindVertexArray(res.vao);
    simulate(dt, x0, y0, gate);
    paint(dt, x0, y0, gate);
    advance(dt);
    draw();
    return true;
  }

  function frame(stamp) {
    raf = 0;
    if (destroyed || lost) return;
    const dt = last ? clamp((stamp - last) / 1000, 1 / 240, 1 / 24) : 1 / 60;
    last = stamp;
    const going = step(dt, now());
    canvas.dataset.frames = String(++frames);
    if (going) { raf = requestAnimationFrame(frame); return; }
    // The trail has faded and the mouse is still (or gone): clear the canvas and stop until it moves again.
    if (painted) { clearFields(); clearCanvas(); }
    last = 0;
    emitter.on = false;
    canvas.dataset.running = '0';
  }
  function schedule() {
    if (raf || lost || destroyed || document.hidden) return;
    canvas.dataset.running = '1';
    raf = requestAnimationFrame(frame);
  }
  function rest() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0; last = 0; emitter.on = false;
    canvas.dataset.running = '0';
    if (!lost && res && painted) { clearFields(); clearCanvas(); }
    liveUntil = 0;
  }

  const onMove = (event) => {
    if (event.pointerType === 'touch' || lost) return;
    pointer.x = event.clientX; pointer.y = event.clientY; pointer.inside = true; lastMove = now();
    schedule();
  };
  const onLeave = () => { pointer.inside = false; };
  const onHidden = () => { if (document.hidden) { pointer.inside = false; rest(); } };
  const onBlur = () => { pointer.inside = false; };
  const onLost = (event) => { event.preventDefault(); lost = true; rest(); };
  const onRestored = () => {
    res = build();
    if (!res) { lost = true; return; }
    lost = false; width = 0; height = 0; ratio = 0; simW = 0; simH = 0; dyeW = 0; dyeH = 0; columns = 0; rows = 0; emitter.on = false; liveUntil = 0;
    layout();
  };
  const onChange = () => { if (calm.matches || !fine.matches) destroy(); };

  window.addEventListener('pointermove', onMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeave);
  window.addEventListener('blur', onBlur);
  document.addEventListener('visibilitychange', onHidden);
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);
  calm.addEventListener('change', onChange);
  fine.addEventListener('change', onChange);
  const watcher = new ResizeObserver(() => layout());
  watcher.observe(canvas);
  layout();

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (raf) cancelAnimationFrame(raf);
    window.removeEventListener('pointermove', onMove);
    document.documentElement.removeEventListener('pointerleave', onLeave);
    window.removeEventListener('blur', onBlur);
    document.removeEventListener('visibilitychange', onHidden);
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onRestored);
    calm.removeEventListener('change', onChange);
    fine.removeEventListener('change', onChange);
    watcher.disconnect();
    if (!gl.isContextLost() && res) { for (const t of all(res)) free(gl, t); for (const p of Object.values(res.P)) gl.deleteProgram(p.p); gl.getExtension('WEBGL_lose_context')?.loseContext(); }
    canvas.remove();
  }
  return { destroy };
}

// The shaders are built a moment after the page has settled, so that nothing else on the page waits for them.
if (document.querySelector('[data-fx-dust]')) {
  const go = () => (window.requestIdleCallback ? window.requestIdleCallback(() => mountStardust(), { timeout: 1500 }) : setTimeout(mountStardust, 400));
  if (document.readyState === 'complete') go(); else addEventListener('load', go, { once: true });
}
