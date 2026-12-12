// The shader card: a rounded card with a slow, rising contour glow behind its content, drawn with WebGL2 by hand.
// No library. It is a port of the "ShaderCard" component the owner picked, without three.js and without React.
//
//   import { shaderCard } from './fx/shader-card.js';        (and css/fx/shader-card.css)
//   const card = shaderCard(element, { color: '#5cc8f5', speed: 0.2, intro: 'wait', flash: 0 });
//   card?.replay({ delay: 600 });   // the glow rises in, 600 ms from now
//   card?.destroy();                // takes everything it made away again
//
// `element` is any box that is already laid out (the module gives it the class "shader-card", puts one canvas behind
// its children and rounds that canvas by the element's own corners). It returns null where WebGL2 is not there or
// anything about it fails, and then it has changed nothing: whatever is on the page has to look right without it.
//
// What is drawn, as in the original: a flame of simplex noise and contour lines rising from the bottom of the card,
// at half the card's size; a separable blur over it; a bloom (four steps down, three back up); and a last pass that
// puts them together with film grain. The glow rises into place over INTRO_SECONDS, rises a little further under the
// pointer, and (with a mouse or trackpad only) the card leans gently towards it.
//
// Kept cheap on purpose:
//   - it draws only while it is on the screen and the tab is showing, and at 30 frames a second while it only idles;
//   - render targets are half floats where the browser has them, plain bytes where it does not;
//   - a lost context is given up, then built again when the browser gives it back;
//   - with reduced motion on it draws one still frame: no flame motion, no rise, no lean.
//
// Options (all optional; the defaults are the original's):
//   color "#hex"          the glow; highlight "#hex" its hottest lines (default: the colour, turned a little round)
//   hueShift 0.28         how far the hot lines turn round the colour wheel when there is no highlight, in radians
//   chroma 1              how colourful the flame is against the colour (above 1 a pale colour is pushed to a fuller one)
//   body 1                how light the flame's body is, against the colour (the hot lines keep the colour's own light): below 1 the
//                         flame is a deep shade of the colour with its edges and contour lines bright, as in the original's violet
//   speed 0.5             how fast the flame moves (0 holds it still, a frame that never changes)
//   intro true|false|"wait"   rise in at once, never rise, or hold (nothing drawn) until replay()
//   introSeconds 1.6      how long the rise takes
//   intensity 1, bloom 0.8, blur 4, grain 0.25, flash 0.6, contours 1, fade 0.6, opacity 1
//   positionY, scale, effectRadius, effectBoost, edgeMin, edgeMax, falloffPower, noiseScale, widthFactor, waveAmount,
//   branchIntensity, verticalExtent, horizontalExtent    the shape of the flame, as in the original
//   interactive true, tiltStrength 8, parallax 1, hoverRise 1   the pointer: rise, lean (degrees), and how far `content` slides
//   listen element        what the pointer is watched on (default: the card itself)
//   content element       a child that slides a little against the card as it leans (default: none)
//   dpr 2, minDpr 0       at most, and at least, this many device pixels to a CSS pixel (a small card needs more than a screen gives:
//                         the flame is drawn at half the card's size, and its thin lines need the pixels)
//   reduced bool          force the reduced-motion look (default: whatever the visitor asked for)
//   stillAt 3             which moment of the flame the still frame shows
// What it sets on the element: data-shader ("live" once a frame is on the screen, "wait" before that), data-shader-color
// (the colour it was given) and data-shader-motion ("still" with reduced motion or a speed of 0, else "moving").

const INTRO_SECONDS = 1.6;
const SCENE_SCALE = 0.5;
const IDLE_FRAME = 1000 / 30;

const DEFAULTS = {
  color: '#5227ff', highlight: null, hueShift: 0.28, chroma: 1, body: 1, speed: 0.5, intro: true, introSeconds: INTRO_SECONDS,
  positionY: 0, scale: 4, effectRadius: 0.9, effectBoost: 0.5, edgeMin: 0, edgeMax: 1, falloffPower: 2, noiseScale: 1.5,
  widthFactor: 1.5, waveAmount: 0.15, branchIntensity: 2, verticalExtent: 1.5, horizontalExtent: 1.5, contours: 1,
  flash: 0.6, blur: 4, opacity: 1, intensity: 1, bloom: 0.8, grain: 0.25, fade: 0.6,
  interactive: true, tiltStrength: 8, parallax: 1, hoverRise: 1, dpr: 2, minDpr: 0, reduced: null, stillAt: 3, listen: null, content: null,
};

const VERTEX = `#version 300 es
layout(location = 0) in vec2 position;
out vec2 vUv;
void main() {
  vUv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

const SCENE = `#version 300 es
precision highp float;

uniform float uTime;
uniform vec2 uRes;
uniform vec2 uShift;
uniform vec3 uDeep;
uniform vec3 uMain;
uniform vec3 uHot;
uniform float uPositionY;
uniform float uScale;
uniform float uEffectRadius;
uniform float uEffectBoost;
uniform float uEdgeMin;
uniform float uEdgeMax;
uniform float uFalloffPower;
uniform float uNoiseScale;
uniform float uWidthFactor;
uniform float uWaveAmount;
uniform float uBranchIntensity;
uniform float uVerticalExtent;
uniform float uHorizontalExtent;
uniform float uContours;
uniform float uFlash;
uniform float uLift;
uniform float uFade;
uniform float uIntensity;

in vec2 vUv;
out vec4 fragColor;

vec3 random3(vec3 c) {
  float j = 4096.0 * sin(dot(c, vec3(17.0, 59.4, 15.0)));
  vec3 r;
  r.z = fract(512.0 * j);
  j *= 0.125;
  r.x = fract(512.0 * j);
  j *= 0.125;
  r.y = fract(512.0 * j);
  return r - 0.5;
}

const float F3 = 0.3333333;
const float G3 = 0.1666667;

float simplex3d(vec3 p) {
  vec3 s = floor(p + dot(p, vec3(F3)));
  vec3 x = p - s + dot(s, vec3(G3));
  vec3 e = step(vec3(0.0), x - x.yzx);
  vec3 i1 = e * (1.0 - e.zxy);
  vec3 i2 = 1.0 - e.zxy * (1.0 - e);
  vec3 x1 = x - i1 + G3;
  vec3 x2 = x - i2 + 2.0 * G3;
  vec3 x3 = x - 1.0 + 3.0 * G3;
  vec4 w;
  vec4 d;
  w.x = dot(x, x);
  w.y = dot(x1, x1);
  w.z = dot(x2, x2);
  w.w = dot(x3, x3);
  w = max(0.6 - w, 0.0);
  d.x = dot(random3(s), x);
  d.y = dot(random3(s + i1), x1);
  d.z = dot(random3(s + i2), x2);
  d.w = dot(random3(s + 1.0), x3);
  w *= w;
  w *= w;
  d *= w;
  return dot(d, vec4(52.0));
}

const float PI = 3.14159265359;

void main() {
  float time = 28.22 + 1.25 * uTime;
  float bignessScale = 1.0 / uNoiseScale;

  vec2 uv = ((vUv * uRes + uShift) / uRes) * 2.0 - 1.0;
  float aspect = uRes.x / uRes.y;
  uv.x *= aspect;

  float effectiveScale = max(uScale, 0.5);
  uv = uv / effectiveScale;

  float yOffset = mix(-0.3, 0.8, uPositionY) + uLift / effectiveScale;
  uv.y -= yOffset;
  uv.y *= uVerticalExtent;
  uv.x *= uHorizontalExtent;

  vec2 p = (uv / aspect + 1.0) * 0.5;
  p.x *= aspect;

  vec2 positionFromCenter = uv;
  positionFromCenter /= uEffectRadius;
  positionFromCenter.x /= uWidthFactor;
  float positionFromBottom = 0.5 * (positionFromCenter.y + 1.0);

  vec2 waveOffset = vec2(0.0);
  waveOffset.x += positionFromBottom * sin(4.0 * positionFromCenter.y - 4.0 * time);
  waveOffset.x += 0.1 * positionFromBottom * sin(4.0 * positionFromCenter.x - 1.561 * time);
  waveOffset.x += uBranchIntensity * 0.15 * sin(8.0 * positionFromCenter.y + time * 2.0);
  waveOffset.x += uBranchIntensity * 0.1 * sin(12.0 * positionFromCenter.y - time * 1.5);
  waveOffset.y += uBranchIntensity * 0.08 * sin(6.0 * positionFromCenter.x + time * 1.8);
  positionFromCenter += uWaveAmount * waveOffset;

  positionFromCenter.x += positionFromCenter.x / (1.0 - positionFromCenter.y);

  float effectMask = clamp(1.0 - length(positionFromCenter), 0.0, 1.0);
  effectMask = 1.0 - pow(1.0 - effectMask, uFalloffPower);

  vec3 p3 = bignessScale * 0.25 * vec3(p.x, p.y, 0.0) + vec3(0.0, -time * 0.1, time * 0.025);
  float noise = simplex3d(p3 * 32.0);
  noise += 0.3 * simplex3d(p3 * 64.0 + vec3(time * 0.05, time * 0.03, 0.0));
  noise += 0.15 * simplex3d(p3 * 128.0 - vec3(time * 0.08, 0.0, time * 0.04));
  noise = 0.5 + 0.5 * noise;

  float value = effectMask * noise + uEffectBoost * effectMask;
  float edge = mix(uEdgeMin, uEdgeMax, pow(clamp(0.5 * (positionFromCenter.y + 1.0), 0.0, 1.0), 1.2));
  float edgedValue = clamp(value - edge, 0.0, 1.0);
  float steppedValue = smoothstep(edge, edge + 0.1, value);
  float highlight = 1.0 - edgedValue;

  p3 = bignessScale * 0.1 * vec3(p.x, p.y, 0.0) + vec3(0.0, -time * 0.01, time * 0.025);
  noise = 0.5 + 0.5 * simplex3d(p3 * 32.0);
  float repeatedValue = mix(highlight, noise, 0.65);
  repeatedValue = 0.5 * sin(6.0 * PI * (1.0 - pow(1.0 - repeatedValue, 1.8)) - 0.5 * PI) + 0.5;
  float steppedLines = smoothstep(0.95, 1.0, pow(repeatedValue, 8.0));
  steppedLines = mix(steppedLines, 0.0, 0.8 - noise);
  highlight = max(steppedLines * uContours, highlight);
  highlight = highlight * highlight;

  float wave = sin(time * 3.0);
  float flash = wave * wave * wave * wave * uFlash;
  float heat = clamp(steppedValue * highlight, 0.0, 1.0);
  float height = clamp(vUv.y, 0.0, 1.0);
  vec3 body = mix(uMain, uDeep, smoothstep(0.0, 0.9, height));
  vec3 emission = body * steppedValue * 0.95;
  emission += uHot * heat * (0.9 + 0.4 * flash);
  emission += vec3(1.0, 0.94, 0.98) * heat * heat * heat * (0.15 + 0.35 * flash);
  float cover = steppedValue * mix(0.55, 1.0, heat);

  float fadeStart = mix(1.05, 0.3, uFade);
  float mask = 1.0 - smoothstep(fadeStart, fadeStart + 0.4, vUv.y);
  fragColor = vec4(emission * uIntensity * mask, cover * mask);
}
`;

const BLUR = `#version 300 es
precision highp float;
uniform sampler2D uSource;
uniform vec2 uDirection;
in vec2 vUv;
out vec4 fragColor;
void main() {
  vec4 sum = texture(uSource, vUv) * 0.2270270270;
  sum += texture(uSource, vUv + uDirection * 1.3846153846) * 0.3162162162;
  sum += texture(uSource, vUv - uDirection * 1.3846153846) * 0.3162162162;
  sum += texture(uSource, vUv + uDirection * 3.2307692308) * 0.0702702703;
  sum += texture(uSource, vUv - uDirection * 3.2307692308) * 0.0702702703;
  fragColor = sum;
}
`;

const DOWN = `#version 300 es
precision highp float;
uniform sampler2D uSource;
uniform vec2 uTexel;
uniform float uThreshold;
in vec2 vUv;
out vec4 fragColor;
vec3 tap(vec2 d) { return texture(uSource, vUv + d * uTexel).rgb; }
void main() {
  vec3 a = tap(vec2(-2.0, 2.0));
  vec3 b = tap(vec2(0.0, 2.0));
  vec3 c = tap(vec2(2.0, 2.0));
  vec3 d = tap(vec2(-2.0, 0.0));
  vec3 e = tap(vec2(0.0, 0.0));
  vec3 f = tap(vec2(2.0, 0.0));
  vec3 g = tap(vec2(-2.0, -2.0));
  vec3 h = tap(vec2(0.0, -2.0));
  vec3 i = tap(vec2(2.0, -2.0));
  vec3 j = tap(vec2(-1.0, 1.0));
  vec3 k = tap(vec2(1.0, 1.0));
  vec3 l = tap(vec2(-1.0, -1.0));
  vec3 m = tap(vec2(1.0, -1.0));
  vec3 color = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  if (uThreshold > 0.0) {
    float peak = max(color.r, max(color.g, color.b));
    float knee = 0.5;
    float soft = clamp(peak - uThreshold + knee, 0.0, 2.0 * knee);
    soft = soft * soft / (4.0 * knee + 0.00001);
    color *= max(soft, peak - uThreshold) / max(peak, 0.00001);
  }
  fragColor = vec4(color, 1.0);
}
`;

const UP = `#version 300 es
precision highp float;
uniform sampler2D uSource;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 fragColor;
vec3 tap(vec2 d) { return texture(uSource, vUv + d * uTexel).rgb; }
void main() {
  vec3 color = tap(vec2(0.0)) * 4.0
    + (tap(vec2(-1.0, 0.0)) + tap(vec2(1.0, 0.0)) + tap(vec2(0.0, -1.0)) + tap(vec2(0.0, 1.0))) * 2.0
    + tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0));
  fragColor = vec4(color / 16.0, 1.0);
}
`;

// (The original's second look, for light cards, is left out: this site has only dark ones.)
const COMPOSITE = `#version 300 es
precision highp float;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uBloomStrength;
uniform float uGrain;
uniform float uTime;
in vec2 vUv;
out vec4 fragColor;

vec3 encode(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec4 scene = texture(uScene, vUv);
  vec3 light = max(scene.rgb + texture(uBloom, vUv).rgb * uBloomStrength, 0.0);
  float n = hash(gl_FragCoord.xy + fract(uTime * 7.0) * 517.0) - 0.5;
  float dither = (hash(gl_FragCoord.xy * 1.37 + 0.71) - 0.5) / 255.0;
  vec3 mapped = 1.0 - exp(-light * 1.35);
  vec3 color = encode(mapped);
  float alpha = max(max(color.r, max(color.g, color.b)), scene.a * 0.8);
  color += (n * uGrain * 0.08 + dither) * smoothstep(0.0, 0.1, alpha);
  color = clamp(color, 0.0, 1.0);
  fragColor = vec4(min(color, vec3(alpha)), alpha);
}
`;

// ---- colour: the card is told a hex colour; the flame wants linear light, and Oklch to turn it round ----------------

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** "#rgb", "#rrggbb", "rgb(...)" or any colour the browser knows, as [r, g, b] from 0 to 1; null where it is none. */
function parseColor(value, doc) {
  const text = String(value ?? '').trim();
  let hit = /^#?([\da-f]{3,8})$/i.exec(text);
  if (hit) {
    let hex = hit[1];
    if (hex.length === 3 || hex.length === 4) hex = [...hex].map((c) => c + c).join('');
    if (hex.length === 6 || hex.length === 8) return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  }
  hit = /^rgba?\(([^)]+)\)$/i.exec(text);
  if (hit) {
    const parts = hit[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    if (parts.length >= 3 && parts.slice(0, 3).every(Number.isFinite)) return parts.slice(0, 3).map((v) => clamp(v / 255, 0, 1));
  }
  try {
    const context = doc.createElement('canvas').getContext('2d', { willReadFrequently: true });
    context.fillStyle = '#010203';
    context.fillStyle = text;
    if (context.fillStyle === '#010203' && text.toLowerCase() !== '#010203') return null;
    context.fillRect(0, 0, 1, 1);
    const pixel = context.getImageData(0, 0, 1, 1).data;
    return [pixel[0] / 255, pixel[1] / 255, pixel[2] / 255];
  } catch {
    return null;
  }
}
function linearToOklch([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), Math.atan2(B, A)];
}
function oklchToLinear([L, C, h]) {
  const A = C * Math.cos(h), B = C * Math.sin(h);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, 0, 1),
    clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, 0, 1),
    clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s, 0, 1),
  ];
}
/** A spring step: where `value` is a moment later, and how fast it is going. */
function spring(value, velocity, target, omega, dt) {
  const accel = omega * omega * (target - value) - 2 * omega * velocity;
  const next = velocity + accel * dt;
  return [value + next * dt, next];
}

export function shaderCard(card, options = {}) {
  const doc = card.ownerDocument, view = doc.defaultView;
  if (!view || !view.WebGL2RenderingContext) return null;
  const o = { ...DEFAULTS, ...options };
  const motion = view.matchMedia ? view.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let calm = o.reduced ?? motion?.matches ?? false;

  const host = doc.createElement('div');
  host.className = 'shader-card-host';
  host.setAttribute('aria-hidden', 'true');
  const canvas = doc.createElement('canvas');
  host.append(canvas);
  let gl;
  try {
    gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'low-power' });
  } catch { gl = null; }
  if (!gl) return null;

  // ---- the GL side: programs, the one triangle, and the render targets ------------------------------------------------
  let res = null;   // { programs, vao, buffer, targets, fmt, pending }
  // Where the browser can compile in the background (KHR_parallel_shader_compile) the programs are only asked for here and
  // looked at when they are done (in `tick`), so the first frames of the page never wait on a compile; elsewhere they are
  // checked at once, as always.
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!parallel && !gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(shader); gl.deleteShader(shader); throw new Error(log || 'shader'); }
    return shader;
  };
  const program = (fragment) => {
    const vs = compile(gl.VERTEX_SHADER, VERTEX), fs = compile(gl.FRAGMENT_SHADER, fragment), id = gl.createProgram();
    gl.attachShader(id, vs);
    gl.attachShader(id, fs);
    gl.linkProgram(id);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!parallel && !gl.getProgramParameter(id, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(id) || 'link');
    const places = new Map();
    return { id, at: (name) => { if (!places.has(name)) places.set(name, gl.getUniformLocation(id, name)); return places.get(name); } };
  };
  const target = () => ({ tex: gl.createTexture(), fb: gl.createFramebuffer(), w: 0, h: 0 });
  const attach = (t, w, h, fmt) => {
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, fmt.internal, w, h, 0, gl.RGBA, fmt.type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    t.w = w;
    t.h = h;
    return gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  };
  /** Half floats where the browser can draw to them (the glow is brighter than 1 before it is tone-mapped), bytes where it cannot. */
  const chooseFormat = () => {
    if (gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')) {
      const probe = target(), half = { internal: gl.RGBA16F, type: gl.HALF_FLOAT };
      const ok = attach(probe, 4, 4, half);
      gl.deleteTexture(probe.tex);
      gl.deleteFramebuffer(probe.fb);
      if (ok) return half;
    }
    return { internal: gl.RGBA8, type: gl.UNSIGNED_BYTE };
  };
  const build = () => {
    const programs = { scene: program(SCENE), blur: program(BLUR), down: program(DOWN), up: program(UP), composite: program(COMPOSITE) };
    const vao = gl.createVertexArray(), buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    res = { programs, vao, buffer, fmt: chooseFormat(), scene: target(), blur: target(), bloom: [target(), target(), target(), target()], pending: !!parallel };
    width = 0;
  };
  const release = () => {
    if (!res) return;
    for (const p of Object.values(res.programs)) gl.deleteProgram(p.id);
    for (const t of [res.scene, res.blur, ...res.bloom]) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
    gl.deleteBuffer(res.buffer);
    gl.deleteVertexArray(res.vao);
    res = null;
  };

  // ---- state ----------------------------------------------------------------------------------------------------------
  let width = 0, height = 0, ratio = 0;
  let dirty = true, visible = true, lost = false, gone = false;
  let pageVisible = doc.visibilityState !== 'hidden';
  let frame = 0, last = 0, lastDraw = 0, clock = calm ? o.stillAt : 0;
  let introAge = 0, waiting = false, hover = 0, hoverVelocity = 0, hoverTarget = 0;
  let tiltX = 0, tiltY = 0, tiltVX = 0, tiltVY = 0, aimX = 0, aimY = 0;
  let shown = false;
  const settings = { ...o };
  const colors = { deep: [0, 0, 0], main: [0, 0, 0], hot: [0, 0, 0] };
  let colorKey = '';

  const startIntro = () => {
    if (calm || settings.intro === false) { introAge = settings.introSeconds; waiting = false; return; }
    introAge = 0;
    waiting = settings.intro === 'wait';
  };
  startIntro();
  try { build(); } catch {
    release();
    return null;
  }

  const syncColors = () => {
    const base = parseColor(settings.color, doc) ?? [0.32, 0.15, 1];
    const main = base.map(toLinear), [L, c0, h] = linearToOklch(main), C = c0 * settings.chroma, shade = L * settings.body;
    colors.main = settings.body === 1 && settings.chroma === 1 ? main : oklchToLinear([shade, C, h]);
    colors.deep = oklchToLinear([shade * 0.55, C * 0.9, h - 0.12]);
    const hot = settings.highlight ? parseColor(settings.highlight, doc) : null;
    colors.hot = hot ? hot.map(toLinear) : oklchToLinear([Math.min(L + 0.13, 0.86), C, h + settings.hueShift]);
  };

  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (w < 1 || h < 1) return false;
    const next = Math.max(Math.min(view.devicePixelRatio || 1, Math.max(settings.dpr, 0.5)), settings.minDpr);
    if (w === width && h === height && next === ratio) return true;
    width = w;
    height = h;
    ratio = next;
    canvas.width = Math.max(1, Math.round(w * ratio));
    canvas.height = Math.max(1, Math.round(h * ratio));
    const sw = Math.max(1, Math.round(w * ratio * SCENE_SCALE)), sh = Math.max(1, Math.round(h * ratio * SCENE_SCALE));
    attach(res.scene, sw, sh, res.fmt);
    attach(res.blur, sw, sh, res.fmt);
    let bw = sw, bh = sh;
    for (const t of res.bloom) {
      bw = Math.max(1, Math.round(bw / 2));
      bh = Math.max(1, Math.round(bh / 2));
      attach(t, bw, bh, res.fmt);
    }
    dirty = true;
    return true;
  };

  // ---- drawing ----------------------------------------------------------------------------------------------------------
  const pass = (p, into, w, h) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, into);
    gl.viewport(0, 0, w, h);
    gl.useProgram(p.id);
    return p;
  };
  const bindTexture = (unit, tex) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); };
  const triangle = () => gl.drawArrays(gl.TRIANGLES, 0, 3);

  const draw = (lift, intensity) => {
    const { programs: P, scene, blur, bloom: chain } = res, s = settings;
    gl.disable(gl.BLEND);
    gl.bindVertexArray(res.vao);
    // The flame.
    let p = pass(P.scene, scene.fb, scene.w, scene.h);
    const set1 = (name, v) => gl.uniform1f(p.at(name), v);
    set1('uTime', clock);
    gl.uniform2f(p.at('uRes'), scene.w, scene.h);
    gl.uniform2f(p.at('uShift'), tiltX * s.parallax * 10 * ratio * SCENE_SCALE, tiltY * s.parallax * 10 * ratio * SCENE_SCALE);
    gl.uniform3fv(p.at('uDeep'), colors.deep);
    gl.uniform3fv(p.at('uMain'), colors.main);
    gl.uniform3fv(p.at('uHot'), colors.hot);
    set1('uPositionY', s.positionY);
    set1('uScale', s.scale);
    set1('uEffectRadius', s.effectRadius);
    set1('uEffectBoost', s.effectBoost);
    set1('uEdgeMin', s.edgeMin);
    set1('uEdgeMax', s.edgeMax);
    set1('uFalloffPower', s.falloffPower);
    set1('uNoiseScale', s.noiseScale);
    set1('uWidthFactor', s.widthFactor);
    set1('uWaveAmount', s.waveAmount);
    set1('uBranchIntensity', s.branchIntensity);
    set1('uVerticalExtent', s.verticalExtent);
    set1('uHorizontalExtent', s.horizontalExtent);
    set1('uContours', s.contours);
    set1('uFlash', s.flash);
    set1('uLift', lift);
    set1('uFade', s.fade);
    set1('uIntensity', intensity);
    triangle();
    // A blur, across and then down.
    const spread = (Math.max(s.blur, 0) * ratio * SCENE_SCALE) / 2.2;
    if (spread > 0.05) {
      p = pass(P.blur, blur.fb, blur.w, blur.h);
      bindTexture(0, scene.tex);
      gl.uniform1i(p.at('uSource'), 0);
      gl.uniform2f(p.at('uDirection'), spread / scene.w, 0);
      triangle();
      p = pass(P.blur, scene.fb, scene.w, scene.h);
      bindTexture(0, blur.tex);
      gl.uniform1i(p.at('uSource'), 0);
      gl.uniform2f(p.at('uDirection'), 0, spread / scene.h);
      triangle();
    }
    // The bloom: down through four smaller copies, then back up, each added to the one above.
    const strength = clamp(s.bloom, 0, 3);
    if (strength > 0.001) {
      let source = scene;
      chain.forEach((t, i) => {
        p = pass(P.down, t.fb, t.w, t.h);
        bindTexture(0, source.tex);
        gl.uniform1i(p.at('uSource'), 0);
        gl.uniform2f(p.at('uTexel'), 1 / source.w, 1 / source.h);
        gl.uniform1f(p.at('uThreshold'), i === 0 ? 0.75 : 0);
        triangle();
        source = t;
      });
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = chain.length - 1; i > 0; i--) {
        p = pass(P.up, chain[i - 1].fb, chain[i - 1].w, chain[i - 1].h);
        bindTexture(0, chain[i].tex);
        gl.uniform1i(p.at('uSource'), 0);
        gl.uniform2f(p.at('uTexel'), 1 / chain[i].w, 1 / chain[i].h);
        triangle();
      }
      gl.disable(gl.BLEND);
    }
    // Together, with grain, onto the card.
    p = pass(P.composite, null, canvas.width, canvas.height);
    bindTexture(0, scene.tex);
    bindTexture(1, chain[0].tex);
    gl.uniform1i(p.at('uScene'), 0);
    gl.uniform1i(p.at('uBloom'), 1);
    gl.uniform1f(p.at('uBloomStrength'), strength / chain.length);
    gl.uniform1f(p.at('uGrain'), clamp(s.grain, 0, 1));
    gl.uniform1f(p.at('uTime'), clock);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    triangle();
  };

  const applyTransforms = () => {
    const s = settings;
    if (s.tiltStrength > 0) {
      const rx = -tiltY * s.tiltStrength, ry = tiltX * s.tiltStrength;
      card.style.transform = Math.abs(rx) + Math.abs(ry) > 0.001 ? `perspective(900px) rotateX(${rx.toFixed(3)}deg) rotateY(${ry.toFixed(3)}deg)` : '';
    }
    if (s.content && s.parallax) {
      const shift = s.parallax * 6;
      s.content.style.transform = Math.abs(tiltX) + Math.abs(tiltY) > 0.0005 ? `translate3d(${(tiltX * shift).toFixed(2)}px, ${(tiltY * shift).toFixed(2)}px, 0)` : '';
    }
  };

  const settled = () =>
    Math.abs(tiltX - aimX) < 0.0005 && Math.abs(tiltY - aimY) < 0.0005 && Math.abs(tiltVX) + Math.abs(tiltVY) < 0.0005
    && Math.abs(hover - hoverTarget) < 0.0005 && Math.abs(hoverVelocity) < 0.0005;

  const tick = (now) => {
    frame = 0;
    if (gone || lost || waiting || !visible || !pageVisible || !res) return;
    const s = settings, moving = s.speed > 0 && !calm;
    const intro = introAge < s.introSeconds;
    // Idling is slow and dim: thirty frames a second are plenty.
    if (!dirty && !intro && settled() && last && now - lastDraw < IDLE_FRAME - 2) { frame = view.requestAnimationFrame(tick); return; }
    const dt = last && now - last < 100 ? clamp((now - last) / 1000, 0, 0.05) : 1 / 60;
    if (res.pending) {
      // Still compiling in the background: look again next frame. A program that did not link takes the card away quietly.
      const list = Object.values(res.programs);
      if (!list.every((p) => gl.getProgramParameter(p.id, parallel.COMPLETION_STATUS_KHR))) { frame = view.requestAnimationFrame(tick); return; }
      if (!list.every((p) => gl.getProgramParameter(p.id, gl.LINK_STATUS))) { destroy(); return; }
      res.pending = false;
    }
    last = lastDraw = now;
    if (!resize()) return;
    const key = `${s.color}|${s.highlight ?? ''}|${s.hueShift}|${s.body}|${s.chroma}`;
    if (key !== colorKey) { colorKey = key; syncColors(); }
    if (moving) clock += dt * s.speed * (1 + 0.6 * hover * s.hoverRise);
    if (introAge < s.introSeconds) introAge += calm ? s.introSeconds : dt;
    const introT = clamp(Math.max(introAge, 0) / s.introSeconds, 0, 1);
    const hidden = (1 - introT) ** 3;
    [hover, hoverVelocity] = spring(hover, hoverVelocity, hoverTarget, 6, dt);
    [tiltX, tiltVX] = spring(tiltX, tiltVX, aimX, 9, dt);
    [tiltY, tiltVY] = spring(tiltY, tiltVY, aimY, 9, dt);
    applyTransforms();
    draw(-hidden * 2.2 + hover * s.hoverRise * 0.35, s.intensity * (1 + 0.18 * hover * s.hoverRise));
    dirty = false;
    if (!shown) { shown = true; card.dataset.shader = 'live'; }
    if (moving || introT < 1 || !settled()) frame = view.requestAnimationFrame(tick);
  };
  const wake = () => {
    if (!frame && !gone && !lost && !waiting && visible && pageVisible && res) { last = 0; frame = view.requestAnimationFrame(tick); }
  };

  // ---- the pointer: rise under it, and (mouse and trackpad only) lean towards it ----------------------------------------
  const listen = settings.listen ?? card;
  const onMove = (event) => {
    if (!settings.interactive || calm || waiting) return;
    const box = card.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) return;
    hoverTarget = 1;
    if (event.pointerType !== 'touch') {
      aimX = clamp(((event.clientX - box.left) / box.width) * 2 - 1, -1, 1);
      aimY = clamp(((event.clientY - box.top) / box.height) * 2 - 1, -1, 1);
    }
    wake();
  };
  const onLeave = () => { hoverTarget = 0; aimX = 0; aimY = 0; wake(); };
  for (const type of ['pointermove', 'pointerenter']) listen.addEventListener(type, onMove);
  for (const type of ['pointerleave', 'pointercancel']) listen.addEventListener(type, onLeave);

  const resizer = typeof view.ResizeObserver === 'function' ? new view.ResizeObserver(() => { dirty = true; wake(); }) : null;
  resizer?.observe(host);
  const watcher = typeof view.IntersectionObserver === 'function' ? new view.IntersectionObserver((entries) => { visible = entries.some((entry) => entry.isIntersecting); if (visible) wake(); }, { rootMargin: '120px' }) : null;
  watcher?.observe(card);
  const onVisibility = () => { pageVisible = doc.visibilityState !== 'hidden'; if (pageVisible) wake(); };
  doc.addEventListener('visibilitychange', onVisibility);
  const onMotion = () => { if (o.reduced == null) { calm = !!motion?.matches; card.dataset.shaderMotion = calm || settings.speed <= 0 ? 'still' : 'moving'; if (calm) { introAge = settings.introSeconds; waiting = false; clock = settings.stillAt; } dirty = true; wake(); } };
  motion?.addEventListener?.('change', onMotion);

  // The browser may take the context away (too many on the page, a driver reset) and give it back.
  const onLost = (event) => { event.preventDefault(); lost = true; if (frame) view.cancelAnimationFrame(frame); frame = 0; res = null; };
  const onRestored = () => {
    try { build(); } catch { destroy(); return; }
    lost = false;
    dirty = true;
    colorKey = '';
    wake();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  card.classList.add('shader-card');
  card.style.setProperty('--shader-opacity', String(settings.opacity));
  card.dataset.shader = 'wait';
  card.dataset.shaderColor = String(settings.color);
  card.dataset.shaderMotion = calm || settings.speed <= 0 ? 'still' : 'moving';
  card.prepend(host);
  wake();

  function destroy() {
    if (gone) return;
    gone = true;
    if (frame) view.cancelAnimationFrame(frame);
    frame = 0;
    for (const type of ['pointermove', 'pointerenter']) listen.removeEventListener(type, onMove);
    for (const type of ['pointerleave', 'pointercancel']) listen.removeEventListener(type, onLeave);
    resizer?.disconnect();
    watcher?.disconnect();
    doc.removeEventListener('visibilitychange', onVisibility);
    motion?.removeEventListener?.('change', onMotion);
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onRestored);
    card.style.transform = '';
    card.style.removeProperty('--shader-opacity');
    if (settings.content) settings.content.style.transform = '';
    if (!lost) release();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    host.remove();
    card.classList.remove('shader-card');
    for (const name of ['shader', 'shaderColor', 'shaderMotion']) delete card.dataset[name];
  }

  return {
    canvas,
    /** Rises in (again), `delay` ms from now. With reduced motion it is simply there. */
    replay({ delay = 0 } = {}) {
      if (gone) return;
      if (calm) { introAge = settings.introSeconds; waiting = false; dirty = true; wake(); return; }
      introAge = -delay / 1000;
      waiting = false;
      card.dataset.shader = shown ? 'live' : 'wait';
      wake();
    },
    /** If it is still waiting out a delay, the rise begins now. */
    hurry() {
      if (gone || introAge >= 0) return;
      introAge = 0;
      wake();
    },
    /** Straight to the end of the rise. */
    finish() {
      introAge = settings.introSeconds;
      waiting = false;
      dirty = true;
      wake();
    },
    /** Changes any of the options above (the colour, how fast, how bright). */
    set(next) {
      Object.assign(settings, next);
      if (next.color != null) card.dataset.shaderColor = String(next.color);
      card.dataset.shaderMotion = calm || settings.speed <= 0 ? 'still' : 'moving';
      if (next.opacity != null) card.style.setProperty('--shader-opacity', String(next.opacity));
      dirty = true;
      wake();
    },
    destroy,
  };
}
