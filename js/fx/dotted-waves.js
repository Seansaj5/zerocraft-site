// Dotted waves: a field of dim violet dots rolling slowly like waves across a floor tipped back a little, faded away at
// the edges, with a gentle wake behind the mouse. A second sky that rises over the starfield on one page and gives it
// back. A port of the owner's DottedWaves (three.js) to plain WebGL2: the shaders are theirs, the settings are ours.
//
//   <link rel="stylesheet" href="css/fx/dotted-waves.css">
//   <main data-fx-waves> ... </main>
//   <script type="module" src="js/fx/dotted-waves.js"></script>
//
// It is a layer of its own just above the starfield (.sky), which keeps running underneath. It is never cut off at an
// edge and never switched: only its strength changes, slowly. It comes in from nothing when the page opens, and it is
// as strong as the marked element fills the window, so scrolling past that element hands the screen back to the stars.
// Going to another page, the site's page transition fades it with everything else.
//
// It draws only while some of it shows, the tab is visible and the phone menu is closed (thirty pictures a second, sixty
// while the mouse is stirring it). Only a mouse stirs it, never a finger. With reduced motion it is one still picture.
// Without WebGL2, or with only a software one, nothing is added and the starfield is all there is.
// Optional attributes on the marked element: data-opacity, data-speed, data-tilt, data-spacing, data-size, data-wake
// (numbers) and data-color-a, data-color-b (any CSS colour).

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth01 = (v) => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };

const MAX_DOTS = 90000;
const MIN_GAP = 3.2;
const MAX_STROKES = 12;
const FIELD_CELL = 1.25;
const FIELD_LIMIT = 256;
const FIELD_IDLE = 7;
const EVERY = 31;      // milliseconds between pictures when nothing is stirring it
const FILL = 0.6;      // the share of the window the element must cover for it to be at full strength
const MAX_PIXELS = 2.2e6;

// Ours: a floor of small deep-violet dots, no glow, no softness, back dots dimmer than front ones, faded at the edges.
const LOOK = {
  colorA: '#4a1d9c', colorB: '#9a63f0', opacity: 0.3, spacing: 30, size: 3.0, jump: 2.6, speed: 0.16, frequency: 0.075,
  turbulence: 0.25, drift: 0.05, depth: 0.55, tilt: 60, perspective: 1.2, centerY: 0.5, fade: 0.9, wake: 0.55, rippleSpeed: 10,
};

const VERTEX = `#version 300 es
precision highp float;
precision highp int;

uniform vec2 uResolution;
uniform vec2 uView;
uniform vec2 uBleed;
uniform vec2 uOrigin;
uniform int uCol0;
uniform int uRow0;
uniform int uCols;
uniform float uSpacing;
uniform float uSize;
uniform float uJump;
uniform float uPhase;
uniform float uDrift;
uniform int uPattern;
uniform float uFrequency;
uniform float uTurbulence;
uniform vec2 uDirection;
uniform float uArms;
uniform float uShrink;
uniform float uDepth;
uniform float uStagger;
uniform vec2 uRot;
uniform vec2 uTilt;
uniform float uDistance;
uniform float uFar;
uniform int uColorBy;
uniform vec3 uLabA;
uniform vec3 uLabB;
uniform float uGlow;
uniform float uSoftness;
uniform float uOpacity;
uniform float uFade;
uniform float uMaxPoint;
uniform sampler2D uField;
uniform vec4 uFieldRect;
uniform float uFieldOn;

out vec3 vColor;
out float vAlpha;
out float vRadius;
out float vSpan;
out float vSoft;
out float vHalo;

const float TAU = 6.28318530718;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float ga = hash(i) * TAU;
  float gb = hash(i + vec2(1.0, 0.0)) * TAU;
  float gc = hash(i + vec2(0.0, 1.0)) * TAU;
  float gd = hash(i + vec2(1.0, 1.0)) * TAU;
  float a = dot(vec2(cos(ga), sin(ga)), f);
  float b = dot(vec2(cos(gb), sin(gb)), f - vec2(1.0, 0.0));
  float c = dot(vec2(cos(gc), sin(gc)), f - vec2(0.0, 1.0));
  float d = dot(vec2(cos(gd), sin(gd)), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

vec3 labToLinear(vec3 lab) {
  float l = lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z;
  float m = lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z;
  float s = lab.x - 0.0894841775 * lab.y - 1.2914855480 * lab.z;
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
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}

float field(vec2 q) {
  if (uPattern == 0) {
    vec2 p = q * uFrequency - uDirection * uDrift;
    vec2 r = mat2(0.8, -0.6, 0.6, 0.8) * p * 2.31 + vec2(17.3, 5.1);
    return 0.5 + 0.95 * noise(p) + uTurbulence * 0.6 * noise(r);
  }
  float base;
  if (uPattern == 1) {
    base = -dot(q, uDirection) * uFrequency;
  } else if (uPattern == 2) {
    base = -length(q) * uFrequency;
  } else {
    base = -length(q) * uFrequency + uArms * atan(q.y, q.x + 1e-4) / TAU;
  }
  return base + uTurbulence * 0.8 * noise(q * 0.09 - uDirection * uDrift);
}

void cull() {
  vColor = vec3(0.0);
  vAlpha = 0.0;
  vRadius = 0.0;
  vSpan = 1.0;
  vSoft = 1.0;
  vHalo = 0.0;
  gl_PointSize = 1.0;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}

void main() {
  int id = gl_InstanceID;
  vec2 cell = vec2(float(uCol0 + id % uCols), float(uRow0 + id / uCols));
  cell.x += uStagger * 0.5 * mod(cell.y, 2.0);
  vec2 lattice = cell * uSpacing;
  vec2 plane = vec2(uRot.x * lattice.x - uRot.y * lattice.y, uRot.y * lattice.x + uRot.x * lattice.y);
  float depth = uDistance + plane.y * uTilt.y;
  if (depth < uDistance * 0.12 || depth > uFar) {
    cull();
    return;
  }
  float scale = uDistance / depth;
  vec2 base = uOrigin + vec2(plane.x, -plane.y * uTilt.x) * scale;
  float reach = ((uJump * 0.95 + 1.2) * uSpacing + uSize * (2.0 + 4.0 * uGlow + 2.0 * uSoftness)) * scale + 4.0;
  if (base.x < -reach || base.x > uResolution.x + reach || base.y < -reach || base.y > uResolution.y + reach) {
    cull();
    return;
  }

  float wave = 0.0;
  if (uFieldOn > 0.001) {
    vec2 at = (plane - uFieldRect.xy) * uFieldRect.zw;
    if (at.x > 0.0 && at.y > 0.0 && at.x < 1.0 && at.y < 1.0) wave = clamp(texture(uField, at).r * uFieldOn, -2.0, 2.0);
  }
  float e = 1.0 - exp(-2.6 * max(wave, 0.0));
  float dip = 1.0 - exp(-2.2 * max(-wave, 0.0));

  vec2 q = plane / uSpacing;
  float turn = (uPhase + field(q) + 0.05 * wave) * TAU;
  float s = sin(turn);
  float c = cos(turn);
  float lift = (uJump * 0.5 * s + 0.85 * wave) * uSpacing;
  vec2 screen = base - vec2(0.0, lift * scale);
  float front = 0.5 + 0.5 * c;
  float radius = uSize * scale * mix(mix(1.0, front, uShrink), 1.2, e) * (1.0 - 0.55 * dip);
  float alpha = mix(mix(1.0 - uDepth, 1.0, front), 1.0, e) * (1.0 - 0.45 * dip) * uOpacity;
  float gap = uSpacing * scale;
  alpha *= smoothstep(3.2, 14.0, gap) * (1.0 - smoothstep(uFar * 0.6, uFar, depth));

  vec2 uv = (screen - uBleed) / uView;
  float edge = length((uv - 0.5) * 2.0);
  alpha *= mix(1.0, 1.0 - smoothstep(0.3, 1.32, edge), uFade);

  float tone;
  if (uColorBy == 0) {
    tone = front;
  } else if (uColorBy == 1) {
    tone = 0.5 + 0.5 * s;
  } else if (uColorBy == 2) {
    tone = clamp(0.5 + dot(uv - 0.5, vec2(0.86, -0.5)), 0.0, 1.0);
  } else {
    tone = hash(cell * 1.37 + 11.0);
  }
  tone = mix(tone, 1.0, 0.85 * e);

  float halo = uGlow * radius * 2.2;
  float soft = 1.0 + uSoftness * radius * 1.2;
  if (radius < 0.6) {
    alpha *= (radius / 0.6) * (radius / 0.6);
    radius = 0.6;
  }
  float span = 2.0 * (radius + max(halo, soft)) + 2.0;
  if (span > uMaxPoint) {
    float k = uMaxPoint / span;
    radius *= k;
    halo *= k;
    soft = max(soft * k, 1.0);
    span = uMaxPoint;
  }
  if (alpha < 0.003) {
    cull();
    return;
  }

  vColor = encode(labToLinear(mix(uLabA, uLabB, tone)));
  vAlpha = min(alpha, 1.0);
  vRadius = radius;
  vSpan = span;
  vSoft = soft;
  vHalo = halo;
  gl_PointSize = span;
  gl_Position = vec4(screen.x / uResolution.x * 2.0 - 1.0, 1.0 - screen.y / uResolution.y * 2.0, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;

uniform int uShape;
uniform vec2 uRot;
uniform float uGlow;

in vec3 vColor;
in float vAlpha;
in float vRadius;
in float vSpan;
in float vSoft;
in float vHalo;

out vec4 fragColor;

void main() {
  vec2 p = (gl_PointCoord - 0.5) * vSpan;
  vec2 l = vec2(uRot.x * p.x - uRot.y * p.y, uRot.y * p.x + uRot.x * p.y);
  float r = vRadius;
  float d;
  if (uShape == 1) {
    d = abs(length(p) - r * 0.8) - max(r * 0.2, 0.6);
  } else if (uShape == 2) {
    vec2 b = abs(l) - vec2(r * 0.84);
    d = length(max(b, 0.0)) + min(max(b.x, b.y), 0.0) - r * 0.06;
  } else if (uShape == 3) {
    d = (abs(l.x) + abs(l.y)) * 0.70710678 - r * 0.9;
  } else {
    d = length(p) - r;
  }
  float core = clamp(0.5 - d / vSoft, 0.0, 1.0);
  float halo = 0.0;
  if (vHalo > 0.0) {
    float o = max(d, 0.0) / vHalo;
    halo = exp(-o * o * 3.0) * uGlow * 0.45;
  }
  float a = max(core, halo) * vAlpha;
  if (a < 0.002) discard;
  fragColor = vec4(vColor * a, a);
}`;

const PASS = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FIELD = `#version 300 es
precision highp float;
precision highp int;

uniform sampler2D uState;
uniform vec2 uTexel;
uniform vec2 uCells;
uniform float uDt;
uniform float uSpeed2;
uniform float uDamp;
uniform float uRelax;
uniform int uCount;
uniform vec4 uStrokeA[${MAX_STROKES}];
uniform vec4 uStrokeB[${MAX_STROKES}];

in vec2 vUv;
out vec4 fragColor;

void main() {
  vec4 here = texture(uState, vUv);
  float left = texture(uState, vUv - vec2(uTexel.x, 0.0)).r;
  float right = texture(uState, vUv + vec2(uTexel.x, 0.0)).r;
  float down = texture(uState, vUv - vec2(0.0, uTexel.y)).r;
  float up = texture(uState, vUv + vec2(0.0, uTexel.y)).r;
  float laplace = left + right + down + up - 4.0 * here.r;
  float velocity = here.g + (uSpeed2 * laplace - uDamp * here.g) * uDt;
  vec2 cell = vUv * uCells;
  float kick = 0.0;
  for (int i = 0; i < ${MAX_STROKES}; i++) {
    if (i >= uCount) break;
    vec4 a = uStrokeA[i];
    vec4 b = uStrokeB[i];
    vec2 offset = cell - a.xy;
    vec2 path = a.zw - a.xy;
    float t = clamp(dot(offset, path) / max(dot(path, path), 1e-4), 0.0, 1.0);
    vec2 apart = offset - path * t;
    kick += b.x * exp(-dot(apart, apart) / (b.y * b.y));
  }
  float height = (here.r + velocity * uDt) * exp(-uRelax * uDt) + kick;
  vec2 edge = min(vUv, 1.0 - vUv) * uCells;
  float keep = smoothstep(0.0, 5.0, min(edge.x, edge.y));
  fragColor = vec4(height * keep, velocity * keep, 0.0, 1.0);
}`;

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

function webgl2(canvas) {
  let gl = null;
  try { gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true }); } catch { return null; }
  if (!gl) return null;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  if (SOFTWARE.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)))) { gl.getExtension('WEBGL_lose_context')?.loseContext(); return null; }
  return gl;
}

function program(gl, vertex, fragment) {
  const p = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { if (!gl.isContextLost()) console.warn(gl.getShaderInfoLog(shader)); return null; }
    gl.attachShader(p, shader);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
  const info = new Map();
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const { name, type } = gl.getActiveUniform(p, i);
    info.set(name.replace(/\[0\]$/, ''), { type, at: gl.getUniformLocation(p, name) });
  }
  /** Sets a uniform by name, whatever its type; a sampler takes the unit it is on. */
  const set = (name, value) => {
    const u = info.get(name);
    if (!u) return;
    if (u.type === gl.FLOAT) gl.uniform1f(u.at, value);
    else if (u.type === gl.INT || u.type === gl.SAMPLER_2D) gl.uniform1i(u.at, value);
    else if (u.type === gl.FLOAT_VEC2) gl.uniform2fv(u.at, value);
    else if (u.type === gl.FLOAT_VEC3) gl.uniform3fv(u.at, value);
    else if (u.type === gl.FLOAT_VEC4) gl.uniform4fv(u.at, value);
  };
  return { p, set };
}

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function toOklab([r, g, b]) {
  const lr = toLinear(r), lg = toLinear(g), lb = toLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
let ink = null;
function rgbOf(value, fallback) {
  ink ||= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!ink) return fallback;
  ink.clearRect(0, 0, 1, 1);
  ink.fillStyle = '#010203';
  ink.fillStyle = value;
  ink.fillRect(0, 0, 1, 1);
  const d = ink.getImageData(0, 0, 1, 1).data;
  return [d[0] / 255, d[1] / 255, d[2] / 255];
}

/** Puts the waves on the page for `marked`. Returns { stop() }, or null where they cannot be drawn. */
export function mountDottedWaves(marked) {
  if (!marked) return null;
  const look = { ...LOOK };
  for (const key of ['opacity', 'speed', 'tilt', 'spacing', 'size', 'wake']) { const v = parseFloat(marked.dataset[key]); if (Number.isFinite(v)) look[key] = v; }
  if (marked.dataset.colorA) look.colorA = marked.dataset.colorA;
  if (marked.dataset.colorB) look.colorB = marked.dataset.colorB;

  const layer = document.createElement('div'), canvas = document.createElement('canvas');
  layer.className = 'fx-waves';
  layer.setAttribute('aria-hidden', 'true');
  layer.append(canvas);
  const gl = webgl2(canvas);
  if (!gl) return null;
  let made = build();
  if (!made) return null;
  const sky = document.querySelector('.sky');
  if (sky) sky.after(layer); else document.body.prepend(layer);

  function build() {
    const dots = program(gl, VERTEX, FRAGMENT), wave = program(gl, PASS, FIELD);
    if (!dots || !wave) return null;
    const half = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    const blank = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, blank);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return { dots, wave, half, blank, maxPoint: Math.max(16, gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)?.[1] ?? 64) };
  }

  const off = [];
  const listen = (target, type, fn, options) => { target.addEventListener(type, fn, options); off.push(() => target.removeEventListener(type, fn, options)); };
  const root = document.documentElement;
  let raf = 0, last = 0, drawn = -1e9, strength = 0, frames = 0, dirty = true, lost = false;
  let width = 1, height = 1, ratio = 1, phase = 3.7, drift = 0;
  let layout = null, field = null, fieldKey = '', fieldRect = null, lastImpulse = -Infinity, settled = true;
  let aim = null, glide = null;
  const strokes = [];
  const lab = [toOklab(rgbOf(look.colorA, [0.29, 0.11, 0.61])), toOklab(rgbOf(look.colorB, [0.6, 0.39, 0.94]))];
  const nowS = () => performance.now() / 1000;

  /** How strong it should be: how much of the window the marked element covers, eased at both ends. */
  const wanted = () => {
    const box = marked.getBoundingClientRect();
    const covered = Math.min(box.bottom, innerHeight) - Math.max(box.top, 0);
    return smooth01(covered / (innerHeight * FILL));
  };

  function size() {
    const w = Math.max(1, layer.offsetWidth), h = Math.max(1, layer.offsetHeight);
    const next = Math.min(Math.max(window.devicePixelRatio || 1, 1), 1.5, Math.sqrt(MAX_PIXELS / (w * h)));
    if (w === width && h === height && next === ratio && canvas.width > 1) return;
    width = w; height = h; ratio = next;
    canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
    dirty = true;
  }

  /** Where the dots are laid out: the floor's size on the screen and which of its cells are worth drawing. */
  function lay() {
    const spacing = clamp(look.spacing, 4, 240) * ratio, size = clamp(look.size, 0.25, 80) * ratio;
    const jump = look.jump, tilt = (clamp(look.tilt, 0, 80) * Math.PI) / 180;
    const cosT = Math.cos(tilt), sinT = Math.sin(tilt);
    const distance = clamp(look.perspective, 0.3, 6) * Math.max(width, height) * ratio;
    const cw = canvas.width, ch = canvas.height;
    const ox = cw * 0.5, oy = ch * 0.5 * (1 + look.centerY);
    const lift = spacing * (jump * 0.95 + 0.6) + size * 3, margin = spacing * 2 + size * 4;
    let uMin, uMax, vMin, vMax, far = 1e30;
    if (sinT < 0.01) {
      uMin = -ox - margin; uMax = cw - ox + margin; vMin = -(ch - oy) - lift - margin; vMax = oy + lift + margin;
    } else {
      const below = ch - oy + margin;
      vMin = -(below * distance) / (distance * cosT + below * sinT);
      const above = oy + lift + margin, limit = (spacing * distance) / (MIN_GAP * ratio);
      let vFar = (limit - distance) / sinT;
      const denominator = distance * cosT - above * sinT;
      if (denominator > distance * 0.002) vFar = Math.min(vFar, (above * distance) / denominator);
      const half = Math.max(ox, cw - ox) + margin;
      for (let i = 0; i < 32; i++) {
        const reach = (half * (distance + vFar * sinT)) / distance;
        if ((2 * reach * (vFar - vMin)) / (spacing * spacing) <= MAX_DOTS) break;
        vFar = vMin + (vFar - vMin) * 0.85;
      }
      far = distance + vFar * sinT;
      const reach = (half * far) / distance;
      uMin = -reach; uMax = reach; vMax = vFar;
    }
    const col0 = Math.floor(uMin / spacing) - 1, row0 = Math.floor(vMin / spacing) - 1;
    const cols = Math.max(1, Math.ceil(uMax / spacing) - col0 + 2), rows = Math.max(1, Math.ceil(vMax / spacing) - row0 + 2);
    return { spacing, size, jump, cosT, sinT, distance, ox, oy, far, col0, row0, cols, count: Math.min(cols * rows, MAX_DOTS), uMin, uMax, vMin, vMax };
  }

  const dropField = () => {
    if (field) for (const t of [field.read, field.write]) { gl.deleteFramebuffer(t.fbo); gl.deleteTexture(t.tex); }
    field = null; fieldKey = '';
  };
  const target = (w, h) => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return { tex, fbo };
  };
  const clearField = () => {
    if (!field) return;
    for (const t of [field.read, field.write]) { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
  };
  /** The surface the ripples run on: a small grid laid over the floor. */
  function prepareField(frame) {
    if (!made.half) return;
    const cell = frame.spacing * FIELD_CELL;
    const columns = Math.round(clamp(Math.ceil((frame.uMax - frame.uMin) / cell), 16, FIELD_LIMIT));
    const rows = Math.round(clamp(Math.ceil((frame.vMax - frame.vMin) / cell), 16, FIELD_LIMIT));
    const key = `${columns}x${rows}|${frame.uMin.toFixed(0)}|${frame.vMin.toFixed(0)}|${frame.uMax.toFixed(0)}|${frame.vMax.toFixed(0)}`;
    if (key === fieldKey && field) return;
    if (!field || field.columns !== columns || field.rows !== rows) {
      dropField();
      field = { read: target(columns, rows), write: target(columns, rows), columns, rows };
    }
    fieldKey = key;
    fieldRect = { u: frame.uMin, v: frame.vMin, width: frame.uMax - frame.uMin, height: frame.vMax - frame.vMin };
    clearField();
    lastImpulse = -Infinity; settled = true;
  }

  function advanceField(dt) {
    if (!field || dt <= 0) return;
    const cellW = fieldRect.width / field.columns;
    strokes.length = 0;
    if (aim && glide && strength > 0.05) {
      const follow = 1 - Math.exp(-dt / 0.035);
      const x = glide.x + (aim.x - glide.x) * follow, y = glide.y + (aim.y - glide.y) * follow;
      const travel = Math.hypot(x - glide.x, y - glide.y) / cellW;
      if (travel > 1e-4) {
        const pace = travel / dt, radius = 1.3;
        const rate = (0.6 * look.wake * clamp(pace / 14, 0.35, 1.6) * pace) / (2 * radius);
        if (rate > 1e-4) { strokes.push({ x0: glide.x, y0: glide.y, x1: x, y1: y, rate, radius }); lastImpulse = nowS(); }
      }
      glide.x = x; glide.y = y;
    }
    if (nowS() - lastImpulse > FIELD_IDLE) { if (!settled) { clearField(); settled = true; } return; }
    settled = false;
    const speed = look.rippleSpeed / FIELD_CELL;
    const steps = Math.min(6, Math.max(1, Math.ceil((speed * dt) / 0.45)));
    const step = dt / steps, cellH = fieldRect.height / field.rows;
    const count = Math.min(strokes.length, MAX_STROKES);
    const a = new Float32Array(MAX_STROKES * 4), b = new Float32Array(MAX_STROKES * 4);
    for (let i = 0; i < count; i++) {
      const s = strokes[i];
      a.set([(s.x0 - fieldRect.u) / cellW, (s.y0 - fieldRect.v) / cellH, (s.x1 - fieldRect.u) / cellW, (s.y1 - fieldRect.v) / cellH], i * 4);
      b.set([s.rate * step, s.radius, 0, 0], i * 4);
    }
    const { wave } = made;
    gl.useProgram(wave.p);
    gl.disable(gl.BLEND);
    wave.set('uTexel', [1 / field.columns, 1 / field.rows]);
    wave.set('uCells', [field.columns, field.rows]);
    wave.set('uSpeed2', speed * speed); wave.set('uDamp', 0.75); wave.set('uRelax', 0.35);
    wave.set('uDt', step); wave.set('uCount', count);
    wave.set('uStrokeA', a); wave.set('uStrokeB', b);
    wave.set('uState', 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.viewport(0, 0, field.columns, field.rows);
    for (let i = 0; i < steps; i++) {
      gl.bindTexture(gl.TEXTURE_2D, field.read.tex);
      gl.bindFramebuffer(gl.FRAMEBUFFER, field.write.fbo);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      [field.read, field.write] = [field.write, field.read];
    }
  }
  const fieldGain = () => (field ? 1 - smooth01((nowS() - lastImpulse - (FIELD_IDLE - 2)) / 2) : 0);

  function paint() {
    const frame = lay();
    layout = frame;
    prepareField(frame);
    const gain = fieldGain();
    const { dots, blank, maxPoint } = made;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(dots.p);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    gl.blendFunc(gl.ONE, gl.ONE);
    const set = dots.set;
    set('uResolution', [canvas.width, canvas.height]); set('uView', [canvas.width, canvas.height]); set('uBleed', [0, 0]);
    set('uOrigin', [frame.ox, frame.oy]);
    set('uCol0', frame.col0); set('uRow0', frame.row0); set('uCols', frame.cols);
    set('uSpacing', frame.spacing); set('uSize', frame.size); set('uJump', frame.jump);
    set('uPhase', phase); set('uDrift', drift); set('uPattern', 0);
    set('uFrequency', look.frequency); set('uTurbulence', look.turbulence); set('uDirection', [1, 0]); set('uArms', 2);
    set('uShrink', 1); set('uDepth', look.depth); set('uStagger', 0); set('uRot', [1, 0]);
    set('uTilt', [frame.cosT, frame.sinT]); set('uDistance', frame.distance); set('uFar', frame.far);
    set('uColorBy', 0); set('uLabA', lab[0]); set('uLabB', lab[1]);
    set('uGlow', 0); set('uSoftness', 0); set('uOpacity', look.opacity); set('uFade', look.fade);
    set('uMaxPoint', maxPoint); set('uShape', 0);
    set('uFieldOn', gain);
    set('uFieldRect', fieldRect ? [fieldRect.u, fieldRect.v, 1 / fieldRect.width, 1 / fieldRect.height] : [0, 0, 1, 1]);
    set('uField', 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, gain > 0 && field ? field.read.tex : blank);
    gl.drawArraysInstanced(gl.POINTS, 0, 1, frame.count);
  }

  /** A point on the screen as a point on the floor, in the floor's own units; null above the horizon. */
  function toPlane(x, y) {
    const f = layout;
    if (!f) return null;
    const across = x * ratio - f.ox, up = f.oy - y * ratio;
    if (f.sinT < 0.01) return { u: across, v: up };
    const denominator = f.distance * f.cosT - up * f.sinT;
    if (denominator <= f.distance * 0.02) return null;
    const v = (up * f.distance) / denominator;
    return { u: (across * (f.distance + v * f.sinT)) / f.distance, v };
  }

  const seen = () => !document.hidden && !root.classList.contains('menu-open') && !lost;
  const rest = () => { cancelAnimationFrame(raf); raf = 0; layer.dataset.running = '0'; };
  function wake() {
    if (raf || !seen()) return;
    last = 0;
    layer.dataset.running = '1';
    raf = requestAnimationFrame(tick);
  }
  function tick(now) {
    raf = 0;
    if (!seen()) { rest(); return; }
    const dt = last ? clamp((now - last) / 1000, 0, 0.05) : 1 / 60;
    last = now;
    const goal = wanted(), still = calm.matches;
    // Never a jump: it closes on what is wanted over about a second and a half. A still picture has no motion to ease.
    strength += (goal - strength) * (still ? 1 : 1 - Math.exp(-dt * 2.2));
    if (Math.abs(goal - strength) < 0.004) strength = goal;
    if (!still) { phase += dt * look.speed; drift += dt * 0.05 * (look.drift / 0.05); }
    if (strength > 0) {
      size();
      const busy = !settled;
      if (!still) advanceField(dt);
      if (dirty || (!still && (busy || now - drawn >= EVERY - 4))) { paint(); drawn = now; dirty = false; layer.dataset.frames = String(++frames); }
    }
    layer.dataset.wake = settled ? '0' : '1';
    layer.style.opacity = strength.toFixed(3);
    layer.style.visibility = strength > 0 ? 'visible' : 'hidden';
    if (strength !== goal || (!still && strength > 0)) raf = requestAnimationFrame(tick);
    else layer.dataset.running = '0';
  }

  // Only a mouse stirs it. A finger, or a pen laid on a phone, does nothing.
  listen(window, 'pointermove', (e) => {
    if (e.pointerType !== 'mouse' || calm.matches || !field || strength < 0.05) return;
    const at = toPlane(e.clientX, e.clientY);
    if (!at) { aim = null; return; }
    aim = { x: at.u * ratio, y: at.v * ratio };
    glide ||= { ...aim };
    wake();
  }, { passive: true });
  listen(document.documentElement, 'pointerleave', () => { aim = null; glide = null; }, { passive: true });
  listen(window, 'scroll', wake, { passive: true });
  listen(window, 'resize', () => { size(); wake(); }, { passive: true });
  listen(document, 'visibilitychange', () => { if (seen()) wake(); else rest(); });
  listen(calm, 'change', () => { dirty = true; wake(); });
  listen(canvas, 'webglcontextlost', (e) => { e.preventDefault(); lost = true; rest(); strength = 0; layer.style.visibility = 'hidden'; layer.style.opacity = '0'; });
  listen(canvas, 'webglcontextrestored', () => { made = build(); lost = !made; field = null; fieldKey = ''; dirty = true; wake(); });
  const menu = new MutationObserver(() => { if (seen()) wake(); else rest(); });
  menu.observe(root, { attributes: true, attributeFilter: ['class'] });
  const grown = new ResizeObserver(wake);
  grown.observe(marked);
  size();
  wake();

  return {
    stop() {
      rest();
      menu.disconnect(); grown.disconnect();
      for (const undo of off.splice(0)) undo();
      layer.remove();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

mountDottedWaves(document.querySelector('[data-fx-waves]'));
