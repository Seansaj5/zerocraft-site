// Eclipse: the owner's background effect (a React + three.js component) in plain WebGL2. The shaders are his, line for
// line; what three.js did around them (a full-screen triangle, a scene target, five bloom targets) is done here by hand.
// Nothing here runs by itself: whoever owns it says what moment to draw, so it can be played, paused and scrubbed.
//
//   const eclipse = createEclipse(host, { colors: ['#8000ff', '#ff5fd2'] });   // null without WebGL2
//   eclipse.draw({ time: seconds, bloom: 0..1 });                             // bloom is how far it has lit
//
// The click flares of the original are left switched off (the shader keeps them; nothing feeds them): on this site the
// effect is quiet.
//
// The canvas it adds to `host` fills it. host should be positioned.

const SHAPES = { circle: [0, 0, 0], blob: [1, 0, 0], triangle: [2, 3, 90], diamond: [2, 4, 45], pentagon: [2, 5, 90], hexagon: [2, 6, 90] };
const MAX_FLARES = 6;
const SCENE_SCALE = 0.5;
const BLOOM_LEVELS = 5;

export const DEFAULTS = {
  colors: ['#8000ff', '#ff5fd2'], backgroundColor: '#020106', shape: 'circle', size: 0.36, offsetX: 0, offsetY: 0, rotation: 0, spin: 2,
  roundness: 0.2, wobble: 0.03, lightAngle: -35, lightOffset: 0.12, corona: 1, intensity: 1, rim: 1, softness: 0.2, contrast: 0.35,
  interior: 0, streaks: 0, ambient: 0.35, parallax: 0.5, bloom: 0.5, grain: 0.3, dpr: 1.5,
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const radians = (degrees) => (degrees * Math.PI) / 180;
const fromHex = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

const toOklab = ([r, g, b]) => {
  const lr = toLinear(r), lg = toLinear(g), lb = toLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
};

const fromOklab = ([L, A, B]) => {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    Math.max(0, 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    Math.max(0, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    Math.max(0, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
};

const passVertex = `#version 300 es
in vec2 position;
out vec2 vUv;
void main() {
  vUv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

const sceneFragment = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uCenter;
uniform vec2 uLight;
uniform float uSize;
uniform float uShape;
uniform float uSides;
uniform float uRound;
uniform float uRotation;
uniform float uWobble;
uniform float uLightAngle;
uniform float uLightScale;
uniform float uContrast;
uniform float uIntensity;
uniform float uReach;
uniform float uRim;
uniform float uSoft;
uniform float uInterior;
uniform float uStreaks;
uniform float uAmbient;
uniform float uColorAngle;
uniform float uBloomIn;
uniform float uHeat;
uniform vec3 uLabA;
uniform vec3 uLabB;
uniform vec3 uDeep;
uniform vec4 uFlares[${MAX_FLARES}];
in vec2 vUv;
out vec4 fragColor;

const float TAU = 6.28318530718;
const float PI = 3.14159265359;

vec3 fromLab(vec3 lab) {
  vec3 lms = mat3(1.0, 1.0, 1.0, 0.3963377774, -0.1055613458, -0.0894841775, 0.2158037573, -0.0638541728, -1.291485548) * lab;
  lms = lms * lms * lms;
  return max(mat3(4.0767416621, -1.2684380046, -0.0041960863, -3.3077115913, 2.6097574011, -0.7034186147, 0.2309699292, -0.3413193965, 1.707614701) * lms, 0.0);
}

vec2 gradient(vec2 cell) {
  float angle = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453) * TAU;
  return vec2(cos(angle), sin(angle));
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(gradient(i), f);
  float b = dot(gradient(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float c = dot(gradient(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
  float d = dot(gradient(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.4;
}

float around(float angle, float scale, float t) {
  return noise(vec2(cos(angle), sin(angle)) * scale + vec2(t, -t * 0.7));
}

float polygon(vec2 p, float apothem, float sides) {
  float w = TAU / sides;
  float a = atan(p.y, p.x);
  float k = floor((a + 0.5 * w) / w);
  float c = cos(k * w);
  float s = sin(k * w);
  vec2 q = vec2(c * p.x + s * p.y, -s * p.x + c * p.y);
  float half_ = apothem * tan(PI / sides);
  return length(q - vec2(apothem, clamp(q.y, -half_, half_))) * sign(q.x - apothem);
}

float outline(float angle) {
  float r = 1.0;
  if (uShape > 0.5 && uShape < 1.5) {
    vec2 direction = vec2(cos(angle - uRotation), sin(angle - uRotation));
    float drift = 0.04 * sin(uTime * 0.11);
    vec2 first = vec2(-0.2 - drift, 0.06);
    vec2 second = vec2(0.46 + drift, -0.14);
    float t = 0.9;
    for (int i = 0; i < 6; i++) {
      vec2 q = direction * t;
      float a = length(q - first) - 0.74;
      float b = length(q - second) - 0.5;
      float h = clamp(0.5 + 0.5 * (b - a) / 0.3, 0.0, 1.0);
      t -= mix(b, a, h) - 0.3 * h * (1.0 - h);
    }
    r = t;
  } else if (uShape > 1.5) {
    float corner = uRound * 0.45;
    float apothem = cos(PI / uSides);
    vec2 direction = vec2(cos(angle - uRotation), sin(angle - uRotation));
    float t = 1.0;
    for (int i = 0; i < 5; i++) t -= polygon(direction * t, apothem - corner, uSides) - corner;
    r = t;
  }
  float sway = uShape > 1.5 ? 0.25 : 1.0;
  return r * (1.0 + uWobble * sway * around(angle, 1.2, uTime * 0.05));
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  float t = uTime;
  vec2 fromCenter = p - uCenter;
  float angle = atan(fromCenter.y, fromCenter.x);
  float radius = outline(angle) * uSize;
  float edge = (length(fromCenter) - radius) / uSize;
  vec2 fromLight = p - (uCenter + uLight * uSize);
  float lightAngle = atan(fromLight.y, fromLight.x);
  float beyond = (length(fromLight) - outline(lightAngle) * uSize * uLightScale) / uSize;
  float reach = max(uReach * uBloomIn, 0.05);
  float outside = max(beyond, 0.0);
  float spread = outside / (0.5 * reach);
  float corona = exp(-spread * spread) * 0.82 + exp(-outside / (0.9 * reach)) * 0.18;
  float facing = pow(max(0.5 + 0.5 * cos(angle - uLightAngle), 0.0), 1.5);
  float patches = mix(1.0 - uContrast, 1.0, facing) * (0.8 + 0.4 * (0.5 + 0.5 * around(angle, 1.4, t * 0.05)));
  float fine = around(lightAngle, 6.0, t * 0.03) * 0.7 + around(lightAngle, 13.0, t * 0.02) * 0.3;
  float streak = max(1.0 + uStreaks * fine * smoothstep(0.0, 0.3, beyond), 0.0);
  float visible = smoothstep(-0.5 * uSoft, uSoft, edge);
  float blend = 0.5 + 0.5 * cos(angle - uColorAngle + 0.4 * around(angle, 1.1, t * 0.04));
  vec3 lab = mix(uLabA, uLabB, blend);
  vec3 tint = fromLab(lab);
  vec3 hot = fromLab(vec3(max(lab.x, 0.93), lab.yz * 0.45));
  vec3 color = mix(tint, hot, uHeat * exp(-outside / (0.09 * reach)) * facing);
  color = mix(color, uDeep * 3.0, smoothstep(0.1, 1.0, outside / reach));
  float flare = 0.0;
  for (int i = 0; i < ${MAX_FLARES}; i++) {
    vec4 f = uFlares[i];
    if (f.z <= 0.0) continue;
    float turn = atan(sin(angle - f.x), cos(angle - f.x));
    float grow = 1.0 - exp(-f.y / 0.6);
    float width = 0.22 + grow * 0.16;
    float plume = 0.06 + grow * 0.26;
    float envelope = f.z * smoothstep(0.0, 0.12, f.y) * exp(-f.y / 1.2);
    float arc = exp(-turn * turn / (width * width));
    flare += envelope * arc * exp(-max(edge, 0.0) / plume);
  }
  vec3 light = color * corona * patches * streak * visible * uIntensity * uBloomIn;
  light += mix(tint, hot, 0.5) * flare * visible * uIntensity * 2.2;
  light += tint * exp(min(edge, 0.0) / max(0.08 * uRim, 0.002)) * (1.0 - visible) * patches * uIntensity * uBloomIn * 0.6 * smoothstep(-0.6, 0.0, beyond);
  float core = clamp(length(fromCenter) / max(radius, 0.0001), 0.0, 1.0);
  vec3 conic = fromLab(mix(uLabA, uLabB, 0.5 + 0.5 * cos(angle - uColorAngle * 0.7 + 1.0)));
  light += conic * uInterior * pow(core, 1.6) * (0.35 + 0.65 * (0.5 + 0.5 * around(angle, 0.9, t * 0.05))) * (1.0 - visible) * 0.6 * uBloomIn;
  float field = exp(-outside / (1.4 * max(uReach, 0.05)));
  float wide = exp(-outside / (2.6 * max(uReach, 0.05)));
  light += uDeep * uAmbient * mix(0.03, mix(0.08 * wide, 1.0, field), visible) * uBloomIn;
  fragColor = vec4(light, 1.0);
}
`;

const downFragment = `#version 300 es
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
    float knee = 0.6;
    float soft = clamp(peak - uThreshold + knee, 0.0, 2.0 * knee);
    soft = soft * soft / (4.0 * knee + 0.00001);
    color *= max(soft, peak - uThreshold) / max(peak, 0.00001);
  }
  fragColor = vec4(color, 1.0);
}
`;

const upFragment = `#version 300 es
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

const compositeFragment = `#version 300 es
precision highp float;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform vec3 uBackground;
uniform float uBloomStrength;
uniform float uGrain;
uniform float uTime;
uniform float uInk;
in vec2 vUv;
out vec4 fragColor;

vec3 neutral(vec3 color) {
  const float start = 0.76;
  const float desaturation = 0.15;
  float x = min(color.r, min(color.g, color.b));
  float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  color -= offset;
  float peak = max(color.r, max(color.g, color.b));
  if (peak < start) return color;
  const float d = 1.0 - start;
  float next = 1.0 - d * d / (peak + d - start);
  color *= next / peak;
  float g = 1.0 - 1.0 / (desaturation * (peak - next) + 1.0);
  return mix(color, vec3(next), g);
}

vec3 encode(vec3 c) {
  c = max(c, 0.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec3 emission = texture(uScene, vUv).rgb + texture(uBloom, vUv).rgb * uBloomStrength;
  float n = hash(gl_FragCoord.xy + fract(uTime * 13.0) * 911.0) - 0.5;
  float dither = (hash(gl_FragCoord.xy * 1.7 + 0.5) - 0.5) / 255.0;
  if (uInk > 0.5) {
    float peak = max(emission.r, max(emission.g, emission.b));
    vec3 hue = emission / max(peak, 0.0001);
    float cover = 1.0 - exp(-peak * 1.4);
    vec3 color = mix(uBackground, encode(hue * 0.62), cover);
    color += (n * uGrain * 0.05 + dither) * smoothstep(0.0, 0.05, cover);
    fragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
    return;
  }
  vec3 light = encode(neutral(max(emission, 0.0))) * 0.88;
  vec3 color = 1.0 - (1.0 - uBackground) * (1.0 - light);
  float mask = smoothstep(0.0, 0.03, max(light.r, max(light.g, light.b)));
  color += (n * uGrain * 0.07 + dither) * mask;
  fragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;

export function createEclipse(host, options = {}) {
  const s = { ...DEFAULTS, ...options };
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false });
  if (!gl) return null;

  const first = toOklab(fromHex(s.colors[0])), second = toOklab(fromHex(s.colors[1]));
  const deep = fromOklab([0.2, first[1] * 0.85, first[2] * 0.85]);
  const background = fromHex(s.backgroundColor);

  let programs, buffer, scene, bloom, width = 0, height = 0, lost = false, floats = false;

  const compile = (fragment) => {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, passVertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, 'position');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`eclipse shader: ${gl.getProgramInfoLog(program)}`);
    const at = {};
    for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
      const { name } = gl.getActiveUniform(program, i);
      at[name.replace('[0]', '')] = gl.getUniformLocation(program, name);
    }
    return { program, at };
  };

  const target = () => ({ texture: gl.createTexture(), frame: gl.createFramebuffer(), width: 0, height: 0 });
  const size = (t, w, h) => {
    t.width = w; t.height = h;
    gl.bindTexture(gl.TEXTURE_2D, t.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, floats ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, floats ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.texture, 0);
  };

  const build = () => {
    floats = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    programs = { scene: compile(sceneFragment), down: compile(downFragment), up: compile(upFragment), composite: compile(compositeFragment) };
    buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    scene = target();
    bloom = Array.from({ length: BLOOM_LEVELS }, target);
    width = height = 0;
  };

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, s.dpr);
    const w = Math.round(host.clientWidth * dpr), h = Math.round(host.clientHeight * dpr);
    if (w < 2 || h < 2) return false;
    if (w === width && h === height) return true;
    width = canvas.width = w;
    height = canvas.height = h;
    // Even sizes all the way down: Safari drew half of a half-float picture for an odd one.
    const even = (n) => Math.max(2, Math.round(n / 2) * 2);
    let bw = even(w * SCENE_SCALE), bh = even(h * SCENE_SCALE);
    size(scene, bw, bh);
    // A machine that says it can draw into half floats and then cannot gets plain bytes: dimmer bloom, same picture.
    if (floats && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { floats = false; size(scene, bw, bh); }
    for (const level of bloom) {
      bw = even(bw / 2);
      bh = even(bh / 2);
      size(level, bw, bh);
    }
    return true;
  };

  const pass = (to) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.frame : null);
    gl.viewport(0, 0, to ? to.width : width, to ? to.height : height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t.texture); gl.activeTexture(gl.TEXTURE0); };

  const draw = ({ time = 0, bloom: bloomIn = 1 } = {}) => {
    if (lost || !resize()) return;
    const [kind, sides, base] = SHAPES[s.shape] ?? SHAPES.circle;
    const aspect = width / height;
    const radius = clamp(s.size, 0.05, 2) * Math.min(1, aspect);
    const angle = radians(s.lightAngle) + 0.3 * Math.sin(time * 0.07);
    const offset = clamp(s.lightOffset, 0, 0.6);
    const light = [Math.cos(angle) * offset, Math.sin(angle) * offset];

    const { program, at } = programs.scene;
    gl.useProgram(program);
    gl.uniform2f(at.uRes, scene.width, scene.height);
    gl.uniform1f(at.uTime, time);
    gl.uniform2f(at.uCenter, clamp(s.offsetX, -1, 1) * aspect, -clamp(s.offsetY, -1, 1));
    gl.uniform2f(at.uLight, light[0], light[1]);
    gl.uniform1f(at.uSize, radius);
    gl.uniform1f(at.uShape, kind);
    gl.uniform1f(at.uSides, Math.max(sides, 3));
    gl.uniform1f(at.uRound, clamp(s.roundness, 0, 1));
    gl.uniform1f(at.uRotation, radians(base + s.rotation) + time * radians(clamp(s.spin, -90, 90)));
    gl.uniform1f(at.uWobble, clamp(s.wobble, 0, 0.3));
    gl.uniform1f(at.uLightAngle, Math.atan2(light[1], light[0]));
    gl.uniform1f(at.uLightScale, 1.04 + offset * 0.35);
    gl.uniform1f(at.uContrast, clamp(s.contrast, 0, 1));
    gl.uniform1f(at.uIntensity, clamp(s.intensity, 0, 4) * 1.8);
    gl.uniform1f(at.uReach, clamp(s.corona, 0.1, 3) * 0.8);
    gl.uniform1f(at.uRim, clamp(s.rim, 0, 3));
    gl.uniform1f(at.uSoft, 0.008 + clamp(s.softness, 0, 1) * 0.08);
    gl.uniform1f(at.uInterior, clamp(s.interior, 0, 1));
    gl.uniform1f(at.uStreaks, clamp(s.streaks, 0, 1));
    gl.uniform1f(at.uAmbient, clamp(s.ambient, 0, 2));
    gl.uniform1f(at.uColorAngle, angle - 0.4 + time * 0.04);
    gl.uniform1f(at.uBloomIn, clamp(bloomIn, 0, 1));
    gl.uniform1f(at.uHeat, 0.65);
    gl.uniform3fv(at.uLabA, first);
    gl.uniform3fv(at.uLabB, second);
    gl.uniform3fv(at.uDeep, deep);
    gl.disable(gl.BLEND);
    pass(scene);

    const strength = clamp(s.bloom, 0, 3);
    let source = scene;
    gl.useProgram(programs.down.program);
    gl.uniform1i(programs.down.at.uSource, 0);
    for (const level of bloom) {
      gl.uniform1f(programs.down.at.uThreshold, source === scene ? 0.85 : 0);
      gl.uniform2f(programs.down.at.uTexel, 1 / source.width, 1 / source.height);
      bind(0, source);
      pass(level);
      source = level;
    }
    gl.useProgram(programs.up.program);
    gl.uniform1i(programs.up.at.uSource, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = bloom.length - 1; i > 0; i--) {
      gl.uniform2f(programs.up.at.uTexel, 1 / bloom[i].width, 1 / bloom[i].height);
      bind(0, bloom[i]);
      pass(bloom[i - 1]);
    }
    gl.disable(gl.BLEND);

    const out = programs.composite;
    gl.useProgram(out.program);
    gl.uniform1i(out.at.uScene, 0);
    gl.uniform1i(out.at.uBloom, 1);
    gl.uniform3fv(out.at.uBackground, background);
    gl.uniform1f(out.at.uBloomStrength, strength / bloom.length);
    gl.uniform1f(out.at.uGrain, clamp(s.grain, 0, 1));
    gl.uniform1f(out.at.uTime, time);
    gl.uniform1f(out.at.uInk, 0);
    bind(0, scene);
    bind(1, bloom[0]);
    pass(null);
    // Let go of the textures, so that none is bound while it is drawn into next frame.
    bind(1, { texture: null });
    bind(0, { texture: null });
  };

  const onLost = (event) => { event.preventDefault(); lost = true; };
  const onRestored = () => { build(); lost = false; };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  try { build(); } catch (error) { console.warn(error); return null; }
  host.appendChild(canvas);

  return {
    canvas,
    draw,
    destroy() {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
    },
  };
}
