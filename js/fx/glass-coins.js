// Glass coins: thick coins of tinted glass, ray-traced one pixel at a time (in the shader) through a made-up studio of
// soft boxes and light bands, drifting slowly, with a bloom over the brightest edges. A port of the owner's GlassCoins
// (React + three.js) to plain WebGL2: the shaders are theirs, the coin geometry, the two patterns kept (ring and float) and the
// motion are theirs, the settings are ours. The page behind is a starfield, so the picture is premultiplied light over
// transparent instead of an opaque rectangle: where the glass is clear the stars still show through.
//
//   <link rel="stylesheet" href="css/fx/glass-coins.css">
//   <header data-fx-coins="ring">...</header>
//   <script type="module" src="js/fx/glass-coins.js"></script>
//
// The coins are drawn into a layer behind the header's own content (pointer-events none, aria-hidden), which reaches a
// little past the header and fades out at its bottom edge (css/fx/glass-coins.css). It never changes the header's box.
// A mouse brushing across a coin sets it spinning for a moment and leans the whole ring a little; touch does nothing.
// Reduced motion: one still frame. No WebGL2 (or only a software renderer): no layer at all, the page is as it was.
// It draws only while the header is on screen and the tab is visible; the pixel ratio is capped (lower on phones) and
// lowers itself if frames run slow. A lost graphics context stops it; a restored one builds it again.
// The state is on the header as data-fx-state: live (moving), still (one frame), plain (left alone).

import { program, rgbOf, toLinear, webgl2 } from './gl.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const fin = (v, d) => (Number.isFinite(v) ? v : d);
const TAU = Math.PI * 2, RAD = Math.PI / 180;
const MAX_COINS = 40, SEGMENTS = 128, RINGS = 10, ENV = 1024, SOFT = 128, FOV = 30, LOOP = 5, BOUNCES = 6;
const DISTANCE = 1 / Math.tan((FOV * RAD) / 2);

// Ours: the site's violets, a slow ring, no more light than a still night needs.
const LOOK = {
  colors: ['#5227ff', '#b48cff'], backgroundColor: '#020106', pattern: 'ring',
  count: 7, size: 0.22, thickness: 0.22, bevel: 0.16, spacing: 1.15, speed: 0.3, turn: 90, spin: 0, twist: 0, rock: 42, ripple: 0.22,
  drift: 1, sway: 1, depth: 1, tilt: 12, angle: 0, pitch: 0, yaw: 0, centerX: 0, centerY: 0,
  ior: 1.45, dispersion: 0.5, density: 0.4, frost: 0.2, glow: 1, intensity: 0.6, lightAngle: 0,
  flick: 0.8, parallax: 0.4, quality: 1,
};

const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\n';

const COIN_VERTEX = `${HEAD}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aTrue;
layout(location = 2) in vec3 aSmooth;
layout(location = 3) in vec3 aOffset;
layout(location = 4) in vec4 aQuat;
layout(location = 5) in float aScale;
uniform mat4 uViewProjection;
uniform vec3 uCamera;
out vec3 vLocal;
out vec3 vTrue;
out vec3 vSmooth;
flat out vec3 vEye;
flat out vec3 vEnvX;
flat out vec3 vEnvY;
flat out vec3 vEnvZ;
vec3 turn(vec4 q, vec3 v) {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}
void main() {
  float size = max(aScale, 1e-4);
  vec3 world = aOffset + turn(aQuat, aPos * size);
  vLocal = aPos;
  vTrue = aTrue;
  vSmooth = aSmooth;
  vEye = turn(vec4(-aQuat.xyz, aQuat.w), uCamera - aOffset) / size;
  vEnvX = turn(aQuat, vec3(1.0, 0.0, 0.0));
  vEnvY = turn(aQuat, vec3(0.0, 1.0, 0.0));
  vEnvZ = turn(aQuat, vec3(0.0, 0.0, 1.0));
  gl_Position = uViewProjection * vec4(world, 1.0);
}`;

const COIN_FRAGMENT = `${HEAD}
uniform sampler2D uEnv;
uniform sampler2D uSoft;
uniform float uEnvSize;
uniform float uSoftSize;
uniform float uFrost;
uniform vec3 uShape;
uniform float uIor;
uniform float uSpread;
uniform vec3 uSigma;
uniform vec3 uBackdrop;
uniform vec3 uAmbient;
uniform float uPeak;
uniform float uDome;
in vec3 vLocal;
in vec3 vTrue;
in vec3 vSmooth;
flat in vec3 vEye;
flat in vec3 vEnvX;
flat in vec3 vEnvY;
flat in vec3 vEnvZ;
out vec4 fragColor;
const float RADIUS = 0.5;
const float FAR = 1e9;
vec2 spot(vec3 d) {
  vec3 n = mat3(vEnvX, vEnvY, vEnvZ) * d;
  n.z = -n.z;
  n /= abs(n.x) + abs(n.y) + abs(n.z);
  vec2 e = n.z >= 0.0 ? n.xy : (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
  return e * 0.5 + 0.5;
}
vec3 crisp(vec3 d) {
  return textureLod(uEnv, spot(d) * ((uEnvSize - 1.0) / uEnvSize) + 0.5 / uEnvSize, 0.0).rgb;
}
vec3 hazy(vec3 d) {
  return textureLod(uSoft, spot(d) * ((uSoftSize - 1.0) / uSoftSize) + 0.5 / uSoftSize, 0.0).rgb;
}
float leave(float a, float b, float c) {
  float root = sqrt(max(b * b - a * c, 0.0));
  if (b < 0.0) return a > 1e-7 ? (root - b) / a : FAR;
  float q = -(b + root);
  return q < -1e-9 ? max(c / q, 0.0) : FAR;
}
float fresnelIn(float cosi, float n) {
  float cost = sqrt(1.0 - (1.0 - cosi * cosi) / (n * n));
  float rs = (cosi - n * cost) / (cosi + n * cost);
  float rp = (n * cosi - cost) / (n * cosi + cost);
  return 0.5 * (rs * rs + rp * rp);
}
float fresnelOut(float cosi, float n) {
  float s2 = n * n * (1.0 - cosi * cosi);
  if (s2 >= 1.0) return 1.0;
  float cost = sqrt(1.0 - s2);
  float rs = (n * cosi - cost) / (n * cosi + cost);
  float rp = (cosi - n * cost) / (cosi + n * cost);
  return 0.5 * (rs * rs + rp * rp);
}
void main() {
  float h = uShape.x;
  float slope = uShape.y / uShape.z;
  float K = RADIUS - uShape.y + slope * h;
  vec3 D = normalize(vLocal - vEye);
  vec3 N = normalize(vTrue);
  vec3 S = normalize(vSmooth + vec3(vLocal.x, 0.0, vLocal.z) * (2.0 * uDome * step(0.999, abs(N.y))));
  float haze = abs(N.y) < 0.3 ? uFrost : 0.0;
  float gloss = fresnelIn(clamp(-dot(D, S), 0.0, 1.0), uIor);
  vec3 mirror = reflect(D, S);
  vec3 light = crisp(mirror);
  if (haze > 0.0) light = mix(light, hazy(mirror), haze);
  light *= gloss;
  vec3 weight = vec3(gloss);
  float cosN = clamp(-dot(D, N), 0.001, 1.0);
  vec3 d = refract(D, N, 1.0 / uIor);
  vec3 o = vLocal - N * 2e-4;
  vec3 power = vec3(1.0 - fresnelIn(cosN, uIor));
  vec3 through = vec3(0.0);
  for (int k = 0; k < ${BOUNCES}; k++) {
    float ty = d.y > 1e-6 ? (h - o.y) / d.y : (d.y < -1e-6 ? (-h - o.y) / d.y : FAR);
    float a = dot(d.xz, d.xz);
    float b = dot(o.xz, d.xz);
    float r2 = dot(o.xz, o.xz);
    float tc = leave(a, b, r2 - RADIUS * RADIUS);
    float wt = K - slope * o.y;
    float wb = K + slope * o.y;
    float ac = a - slope * slope * d.y * d.y;
    float tt = leave(ac, b + slope * d.y * wt, r2 - wt * wt);
    float tb = leave(ac, b - slope * d.y * wb, r2 - wb * wb);
    float t = min(min(ty, tc), min(tt, tb));
    vec3 q = o + d * t;
    vec3 n;
    if (t == ty) {
      n = vec3(0.0, d.y > 0.0 ? 1.0 : -1.0, 0.0);
    } else {
      vec2 radial = normalize(q.xz);
      if (t == tc) n = vec3(radial.x, 0.0, radial.y);
      else n = normalize(vec3(radial.x, t == tt ? slope : -slope, radial.y));
    }
    power *= exp(-uSigma * t);
    float F = fresnelOut(clamp(dot(d, n), 0.0, 1.0), uIor);
    if (F < 1.0) {
      vec3 share = power * (1.0 - F);
      vec3 mid = refract(d, -n, uIor);
      vec3 seen;
      if (uSpread > 0.0) {
        float fan = uSpread * smoothstep(0.0, 0.5, dot(mid, n));
        vec3 warm = refract(d, -n, uIor - fan);
        vec3 cold = refract(d, -n, uIor + fan);
        if (dot(cold, cold) < 0.5) cold = mid;
        seen = vec3(crisp(warm).r, crisp(mid).g, crisp(cold).b);
      } else {
        seen = crisp(mid);
      }
      if (haze > 0.0) seen = mix(seen, hazy(mid), haze);
      light += share * seen;
      through += share;
    }
    power *= F;
    if (max(power.r, max(power.g, power.b)) < 0.012) {
      power = vec3(0.0);
      break;
    }
    o = q - n * 2e-4;
    d = reflect(d, n);
  }
  light += power * uAmbient;
  weight += through + power;
  float clear = min(through.r, min(through.g, through.b));
  vec3 color = light + (weight - clear) * uBackdrop;
  float level = max(color.r, max(color.g, color.b));
  if (level > 0.0) color *= uPeak * (1.0 - exp(-level / uPeak)) / level;
  fragColor = vec4(color, 1.0 - clear);
}`;

const PASS_VERTEX = `${HEAD}
out vec2 vUv;
void main() {
  vec2 c = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = c;
  gl_Position = vec4(c * 2.0 - 1.0, 0.0, 1.0);
}`;

const ENV_FRAGMENT = `${HEAD}
uniform float uSize;
uniform vec3 uLight;
uniform vec3 uGlass;
uniform float uAngle;
out vec4 fragColor;
const float TAU = 6.283185307179586;
const float RAD = 0.017453292519943295;
float hash(float n) {
  return fract(sin(n * 12.9898 + 4.1414) * 43758.5453);
}
vec3 decode(vec2 e) {
  vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y));
  float t = max(-n.z, 0.0);
  n.x += n.x >= 0.0 ? -t : t;
  n.y += n.y >= 0.0 ? -t : t;
  n.z = -n.z;
  return normalize(n);
}
float box(vec3 d, float az, float pol, vec2 reach, vec2 soft, out vec2 at) {
  az *= RAD;
  pol *= RAD;
  at = vec2(0.0);
  vec3 c = vec3(sin(pol) * cos(az), sin(pol) * sin(az), cos(pol));
  float k = dot(d, c);
  if (k <= 0.05) return 0.0;
  vec3 u = vec3(-sin(az), cos(az), 0.0);
  vec3 v = cross(c, u);
  vec2 p = vec2(dot(d, u), dot(d, v)) / k;
  at = p / reach;
  vec2 e = 1.0 - smoothstep(reach - soft, reach + soft, abs(p));
  return e.x * e.y;
}
vec2 band(float a, float p, vec2 span, float count, float seed, vec2 fill) {
  float mid = 0.5 * (span.x + span.y) * RAD;
  float tall = 0.5 * (span.y - span.x) * RAD;
  float inside = 1.0 - smoothstep(tall - 0.008, tall + 0.008, abs(p - mid));
  float x = (a / TAU + 0.5 + seed) * count;
  float id = mod(floor(x), count);
  float wide = mix(fill.x, fill.y, hash(id + seed * 17.0));
  float edge = 0.008 * count / (TAU * max(sin(p), 0.3));
  float segment = 1.0 - smoothstep(wide - edge, wide + edge, abs(fract(x) - 0.5));
  return vec2(inside * segment, hash(id * 3.1 + seed * 29.0));
}
float panes(float x, float count, float seed) {
  float t = (clamp(x, -1.0, 1.0) * 0.5 + 0.5) * count;
  float id = min(floor(t), count - 1.0);
  float f = abs(t - id - 0.5);
  return (1.0 - 0.8 * smoothstep(0.46, 0.49, f)) * mix(0.6, 1.0, hash(id + seed));
}
void main() {
  vec2 e = (gl_FragCoord.xy - 0.5) / (uSize - 1.0) * 2.0 - 1.0;
  vec3 d = decode(e);
  float ca = cos(uAngle);
  float sa = sin(uAngle);
  d = vec3(ca * d.x + sa * d.y, ca * d.y - sa * d.x, d.z);
  float p = acos(clamp(d.z, -1.0, 1.0));
  float a = atan(d.y, d.x + 1e-6);   // (a pole, where x and y are both 0, is not an angle: atan(0, 0) is NaN on some cards, and it was the black blocks)
  vec3 hot = mix(uLight, vec3(1.0), 0.25);
  vec3 lilac = mix(uLight, uGlass, 0.25);
  vec3 cool = mix(uGlass, uLight, 0.25);
  float lean = dot(d.xy, vec2(-0.866, 0.5));
  vec2 g = d.xy / (1.0 + max(d.z, -0.6));
  vec2 r = vec2(g.x * 0.8 + g.y * 0.6, g.y * 0.8 - g.x * 0.6);
  float blob = 0.5 + 0.5 * sin(r.x * 11.0 + 0.9) * sin(r.y * 9.0 - 0.4);
  float shift = 0.5 + 0.5 * sin(r.x * 5.0 - r.y * 6.0 + 2.2);
  float w = clamp(0.5 + 1.1 * lean + 0.25 * (shift - 0.5), 0.0, 1.0);
  vec3 ramp = mix(mix(cool, lilac, smoothstep(0.0, 0.35, w)), mix(uLight, hot, smoothstep(0.6, 1.0, w)), smoothstep(0.3, 0.65, w));
  float front = 1.0 - smoothstep(92.0 * RAD, 100.0 * RAD, p);
  float pane = r.x * 2.2 + 0.3;
  float sheet = mix(0.72, 1.0, mix(hash(floor(pane)), hash(floor(pane) + 1.0), smoothstep(0.3, 0.7, fract(pane))));
  vec3 light = ramp * (mix(4.0, 42.0, pow(w, 1.2)) * mix(0.55, 1.0, smoothstep(0.2, 0.8, blob)) * sheet * front);
  vec2 at;
  float k = box(d, -40.0, 98.0, vec2(0.6, 0.3), vec2(0.012), at);
  light += cool * (9.0 * k * mix(0.4, 1.0, smoothstep(-1.0, 0.8, at.x)) * panes(at.x, 2.0, 5.3));
  float warm = 0.5 + 0.5 * cos(a - 155.0 * RAD);
  vec3 tone = mix(lilac, uLight, smoothstep(0.05, 0.6, warm));
  float belt = smoothstep(116.0 * RAD, 119.0 * RAD, p) * (1.0 - smoothstep(158.0 * RAD, 160.5 * RAD, p));
  float rise = smoothstep(116.0 * RAD, 158.0 * RAD, p);
  float level = mix(0.6, 2.0, rise) * mix(0.7, 1.0, warm);
  vec2 b = band(a, p, vec2(124.0, 150.0), 5.0, 0.13, vec2(0.12, 0.3));
  level *= 1.0 + 0.9 * b.x * step(0.35, b.y);
  b = band(a, p, vec2(114.0, 162.0), 4.0, 0.57, vec2(0.455, 0.475));
  level *= mix(0.12, 1.0, b.x);
  level *= mix(0.2, 1.0, smoothstep(0.0, 0.012, abs(p - 138.0 * RAD) - 0.01));
  light += tone * (level * belt);
  k = box(d, 60.0, 140.0, vec2(0.3, 0.16), vec2(0.012), at);
  light += hot * (6.0 * k);
  light += mix(cool, vec3(1.0), 0.3) * 10.0 * box(d, 20.0, 78.0, vec2(0.04, 0.4), vec2(0.008), at);
  light += hot * 14.0 * box(d, 52.0, 74.0, vec2(0.3, 0.035), vec2(0.008), at);
  light += hot * 12.0 * box(d, -120.0, 84.0, vec2(0.035, 0.3), vec2(0.008), at);
  float behind = smoothstep(120.0 * RAD, 175.0 * RAD, p);
  light += mix(uGlass, uLight, 0.35) * (0.015 + 0.06 * behind);
  fragColor = vec4(light, 1.0);
}`;

const BLUR_FRAGMENT = `${HEAD}
uniform sampler2D uSource;
uniform float uSourceSize;
uniform float uSize;
uniform float uSpread;
out vec4 fragColor;
vec3 decode(vec2 e) {
  vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y));
  float t = max(-n.z, 0.0);
  n.x += n.x >= 0.0 ? -t : t;
  n.y += n.y >= 0.0 ? -t : t;
  n.z = -n.z;
  return normalize(n);
}
vec2 encode(vec3 d) {
  vec3 n = vec3(d.xy, -d.z);
  n /= abs(n.x) + abs(n.y) + abs(n.z);
  vec2 e = n.z >= 0.0 ? n.xy : (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
  return (e * 0.5 + 0.5) * ((uSourceSize - 1.0) / uSourceSize) + 0.5 / uSourceSize;
}
void main() {
  vec2 e = (gl_FragCoord.xy - 0.5) / (uSize - 1.0) * 2.0 - 1.0;
  vec3 n = decode(e);
  vec3 u = normalize(cross(n, abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  vec3 v = cross(n, u);
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < 144; i++) {
    float f = (float(i) + 0.5) / 144.0;
    float turn = float(i) * 2.39996323;
    vec3 d = normalize(n + (u * cos(turn) + v * sin(turn)) * (sqrt(f) * uSpread));
    float weight = 1.0 - 0.75 * f;
    sum += textureLod(uSource, encode(d), 3.0).rgb * weight;
    total += weight;
  }
  fragColor = vec4(sum / total, 1.0);
}`;

const DOWN_FRAGMENT = `${HEAD}
uniform sampler2D uSource;
uniform vec2 uTexel;
uniform float uFirst;
uniform float uThreshold;
uniform float uPeak;
uniform vec3 uBackdrop;
in vec2 vUv;
out vec4 fragColor;
void main() {
  vec4 a = texture(uSource, vUv + uTexel * vec2(-1.0, -1.0));
  vec4 b = texture(uSource, vUv + uTexel * vec2(1.0, -1.0));
  vec4 c = texture(uSource, vUv + uTexel * vec2(-1.0, 1.0));
  vec4 d = texture(uSource, vUv + uTexel * vec2(1.0, 1.0));
  vec4 color = (a + b + c + d) * 0.125 + texture(uSource, vUv) * 0.5;
  if (uFirst > 0.5) {
    vec3 x = max(color.rgb - color.a * uBackdrop, 0.0);
    float level = max(x.r, max(x.g, x.b));
    float peak = -uPeak * log(1.0 - min(level / uPeak, 0.985));
    float knee = uThreshold * 0.6 + 1e-4;
    float soft = clamp(peak - uThreshold + knee, 0.0, 2.0 * knee);
    float keep = max(soft * soft / (4.0 * knee), peak - uThreshold) / max(level, 1e-4);
    color.rgb = x * keep;
  }
  fragColor = color;
}`;

const UP_FRAGMENT = `${HEAD}
uniform sampler2D uSource;
uniform sampler2D uBase;
uniform vec2 uTexel;
uniform float uKeep;
in vec2 vUv;
out vec4 fragColor;
void main() {
  vec4 sum = texture(uSource, vUv) * 4.0;
  sum += texture(uSource, vUv + uTexel * vec2(-1.0, 0.0)) * 2.0;
  sum += texture(uSource, vUv + uTexel * vec2(1.0, 0.0)) * 2.0;
  sum += texture(uSource, vUv + uTexel * vec2(0.0, -1.0)) * 2.0;
  sum += texture(uSource, vUv + uTexel * vec2(0.0, 1.0)) * 2.0;
  sum += texture(uSource, vUv + uTexel * vec2(-1.0, -1.0));
  sum += texture(uSource, vUv + uTexel * vec2(1.0, -1.0));
  sum += texture(uSource, vUv + uTexel * vec2(-1.0, 1.0));
  sum += texture(uSource, vUv + uTexel * vec2(1.0, 1.0));
  fragColor = texture(uBase, vUv) + sum * (uKeep / 16.0);
}`;

// Over the page the picture is premultiplied light: where it is dark it is clear, so the stars behind show through.
const COMPOSITE_FRAGMENT = `${HEAD}
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform vec3 uBackdrop;
uniform vec3 uTint;
uniform float uGlow;
uniform float uExposure;
uniform float uSeed;
in vec2 vUv;
out vec4 fragColor;
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 encode(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}
void main() {
  vec4 scene = texture(uScene, vUv);
  vec3 bloom = texture(uBloom, vUv).rgb;
  float cover = clamp(scene.a, 0.0, 1.0);
  vec3 base = uBackdrop * (1.0 - cover);
  vec3 lit = max(scene.rgb + bloom * uTint * uGlow, 0.0) * uExposure;
  vec3 seen = 1.0 - exp(-lit);
  float peak = max(seen.r, max(seen.g, seen.b));
  seen = mix(seen, vec3(peak), smoothstep(0.8, 1.0, peak) * 0.6);
  vec3 color = encode(base + (1.0 - base) * seen);
  float a = max(color.r, max(color.g, color.b));
  float grain = (hash(gl_FragCoord.xy + uSeed * 311.0) - 0.5) / 255.0;
  color = clamp(color + grain * step(0.004, a), 0.0, 1.0);
  fragColor = vec4(color, max(a, max(color.r, max(color.g, color.b))));
}`;

// ---- a little vector and quaternion arithmetic (the coins' arrangement) ----
const fract = (v) => v - Math.floor(v);
const mod = (v, n) => ((v % n) + n) % n;
const noise = (seed) => fract(Math.sin(seed * 127.1 + 311.7) * 43758.5453);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const comb = (a, s, b, t) => [a[0] * s + b[0] * t, a[1] * s + b[1] * t, a[2] * s + b[2] * t];
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qaxis = (x, y, z, angle) => { const s = Math.sin(angle / 2); return [x * s, y * s, z * s, Math.cos(angle / 2)]; };
const qturn = (q, v) => { const c = cross([q[0], q[1], q[2]], v); const k = cross([q[0], q[1], q[2]], [c[0] + q[3] * v[0], c[1] + q[3] * v[1], c[2] + q[3] * v[2]]); return [v[0] + 2 * k[0], v[1] + 2 * k[1], v[2] + 2 * k[2]]; };
/** The rotation whose columns are x, y, z. */
function qbasis(x, y, z) {
  const m11 = x[0], m21 = x[1], m31 = x[2], m12 = y[0], m22 = y[1], m32 = y[2], m13 = z[0], m23 = z[1], m33 = z[2], tr = m11 + m22 + m33;
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); return [(m32 - m23) * s, (m13 - m31) * s, (m21 - m12) * s, 0.25 / s]; }
  if (m11 > m22 && m11 > m33) { const s = 2 * Math.sqrt(1 + m11 - m22 - m33); return [0.25 * s, (m12 + m21) / s, (m13 + m31) / s, (m32 - m23) / s]; }
  if (m22 > m33) { const s = 2 * Math.sqrt(1 + m22 - m11 - m33); return [(m12 + m21) / s, 0.25 * s, (m23 + m32) / s, (m13 - m31) / s]; }
  const s = 2 * Math.sqrt(1 + m33 - m11 - m22);
  return [(m13 + m31) / s, (m23 + m32) / s, 0.25 * s, (m21 - m12) / s];
}
function springTo(value, velocity, target, dt, response, ratio) {
  const omega = TAU / Math.max(response, 0.02), n = Math.max(1, Math.ceil(dt / (1 / 240))), h = dt / n;
  let v = velocity, x = value;
  for (let i = 0; i < n; i++) { v += (omega * omega * (target - x) - 2 * ratio * omega * v) * h; x += v * h; }
  return [x, v];
}
const linear = (css, fallback) => rgbOf(css, fallback).map(toLinear);
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Draws coins into the layer `stage` (a div holding nothing yet) for the header `el`. Returns { destroy, still } or null (no WebGL2). */
export function mountCoins(el, stage, options = {}) {
  const S = { ...LOOK, ...(innerWidth < 700 ? { count: 5, size: 0.2 } : {}), ...options };
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const gl = webgl2(canvas);
  if (!gl) return null;
  const floats = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
  if (!floats) { gl.getExtension('WEBGL_lose_context')?.loseContext(); return null; }
  gl.getExtension('OES_texture_float_linear');
  stage.append(canvas);

  const ring = SEGMENTS + 1;
  const phone = matchMedia('(pointer: coarse)').matches || innerWidth < 700;
  let R = null;                      // everything on the graphics card (made again after a lost context)
  let destroyed = false, lost = false, visible = false, raf = 0, last = 0, ready = false;
  let width = 1, height = 1, ratio = 1, governor = 1, warm = 40, counted = 0, slow = 0;
  let clock = 0, phase = 0.37, seed = 0, live = 0;
  let aimX = 0, aimY = 0, leanX = 0, leanY = 0, leanVX = 0, leanVY = 0, trail = null;
  const px = new Float32Array(MAX_COINS * 3), pq = new Float32Array(MAX_COINS * 4), ps = new Float32Array(MAX_COINS);
  const sx = new Float32Array(MAX_COINS), sy = new Float32Array(MAX_COINS), sr = new Float32Array(MAX_COINS);
  const extra = new Float32Array(MAX_COINS), rate = new Float32Array(MAX_COINS), rest = new Float32Array(MAX_COINS).fill(NaN);
  const axisX = new Float32Array(MAX_COINS).fill(1), axisY = new Float32Array(MAX_COINS);
  const order = [];
  const inst = { o: new Float32Array(MAX_COINS * 3), q: new Float32Array(MAX_COINS * 4), s: new Float32Array(MAX_COINS) };

  const buffer = (data, usage = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage); return b; };
  const texture = (w, h, filter = gl.LINEAR) => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return tex;
  };
  const target = (w, h, filter) => {
    w = Math.max(1, w); h = Math.max(1, h);
    const tex = texture(w, h, filter), fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return ok ? { tex, fbo, w, h } : null;
  };
  const drop = (t) => { if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); } };
  const bind = (unit, tex) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); return unit; };

  /** The shapes of the coin: ten rings of vertices (flat top, bevel, edge, bevel, flat bottom). Rebuilt when thickness or bevel change. */
  function shape(half, cut) {
    const key = `${half.toFixed(5)}|${cut.toFixed(5)}`;
    if (R.shapeKey === key) return;
    R.shapeKey = key;
    const s = Math.SQRT1_2, rows = [
      [0, half, 0, 1, 0, 1], [0.5 - cut, half, 0, 1, 0, 1], [0.5 - cut, half, s, s, 0, 1], [0.5, half - cut, s, s, 1, 0], [0.5, half - cut, 1, 0, 1, 0],
      [0.5, cut - half, 1, 0, 1, 0], [0.5, cut - half, s, -s, 1, 0], [0.5 - cut, -half, s, -s, 0, -1], [0.5 - cut, -half, 0, -1, 0, -1], [0, -half, 0, -1, 0, -1]];
    const pos = new Float32Array(RINGS * ring * 3), tru = new Float32Array(RINGS * ring * 3), smo = new Float32Array(RINGS * ring * 3);
    rows.forEach(([r, y, tr, ty, sr2, sy2], j) => {
      for (let k = 0; k <= SEGMENTS; k++) {
        const a = (k / SEGMENTS) * TAU, c = Math.cos(a), n = Math.sin(a), at = (j * ring + k) * 3;
        pos[at] = r * c; pos[at + 1] = y; pos[at + 2] = r * n;
        tru[at] = tr * c; tru[at + 1] = ty; tru[at + 2] = tr * n;
        smo[at] = sr2 * c; smo[at + 1] = sy2; smo[at + 2] = sr2 * n;
      }
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, R.bufPos); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, R.bufTrue); gl.bufferData(gl.ARRAY_BUFFER, tru, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, R.bufSmooth); gl.bufferData(gl.ARRAY_BUFFER, smo, gl.STATIC_DRAW);
  }

  /** The colours: the generated studio (drawn once into a 1024 square, and a blurred 128 square of it for the frosted edge) and the tints. */
  function lights() {
    const glass = linear(S.colors[0], [0.08, 0.02, 1]), glint = linear(S.colors[1], [0.45, 0.26, 1]), page = linear(S.backgroundColor, [0, 0, 0]);
    const soft = mixc(glint, glass, 0.5), tint = mixc(glass, [1, 1, 1], 0.3), density = clamp(fin(S.density, 0.4), 0, 4);
    const sigma = tint.map((c) => -Math.log(clamp(c, 0.03, 1)) * density);
    const halo = mixc(glass, glint, 0.6), top = Math.max(...halo, 1e-3);
    R.look = { sigma, page, ambient: soft.map((c) => c * 0.9), tint: halo.map((c) => 0.1 + (0.9 * c) / top) };
    const key = [glass.join(' '), glint.join(' '), S.lightAngle].join('|');
    if (R.envKey === key) return;
    R.envKey = key;
    gl.disable(gl.BLEND);
    const P = R.P;
    gl.useProgram(P.env.p);
    P.env.set('uSize', ENV); P.env.set('uLight', glint); P.env.set('uGlass', glass); P.env.set('uAngle', fin(S.lightAngle, 0) * RAD);
    gl.bindFramebuffer(gl.FRAMEBUFFER, R.env.fbo); gl.viewport(0, 0, ENV, ENV);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, R.env.tex); gl.generateMipmap(gl.TEXTURE_2D);
    gl.useProgram(P.blur.p);
    P.blur.set('uSource', bind(0, R.env.tex)); P.blur.set('uSourceSize', ENV); P.blur.set('uSize', SOFT); P.blur.set('uSpread', 0.5);
    gl.bindFramebuffer(gl.FRAMEBUFFER, R.soft.fbo); gl.viewport(0, 0, SOFT, SOFT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Everything the card holds: programs, geometry, the studio. Null if anything is refused. */
  function build() {
    const P = {
      coin: program(gl, COIN_VERTEX, COIN_FRAGMENT), env: program(gl, PASS_VERTEX, ENV_FRAGMENT), blur: program(gl, PASS_VERTEX, BLUR_FRAGMENT),
      down: program(gl, PASS_VERTEX, DOWN_FRAGMENT), up: program(gl, PASS_VERTEX, UP_FRAGMENT), comp: program(gl, PASS_VERTEX, COMPOSITE_FRAGMENT),
    };
    if (Object.values(P).some((p) => !p)) return false;
    R = { P, shapeKey: '', envKey: '', targets: [], vao: gl.createVertexArray(), empty: gl.createVertexArray() };
    gl.bindVertexArray(R.vao);
    R.bufPos = buffer(new Float32Array(RINGS * ring * 3));
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    R.bufTrue = buffer(new Float32Array(RINGS * ring * 3));
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    R.bufSmooth = buffer(new Float32Array(RINGS * ring * 3));
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 0, 0);
    R.bufO = buffer(inst.o, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(3, 1);
    R.bufQ = buffer(inst.q, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(4, 1);
    R.bufS = buffer(inst.s, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 1, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(5, 1);
    const index = [];
    for (let j = 0; j < RINGS; j += 2) for (let k = 0; k < SEGMENTS; k++) {
      const a0 = j * ring + k, b0 = (j + 1) * ring + k;
      if (j > 0) index.push(a0, a0 + 1, b0);
      if (j < RINGS - 2) index.push(a0 + 1, b0 + 1, b0);
    }
    R.indices = index.length;
    R.bufI = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, R.bufI);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    R.env = target(ENV, ENV, gl.LINEAR_MIPMAP_LINEAR);
    R.soft = target(SOFT, SOFT, gl.LINEAR);
    if (!R.env || !R.soft) return false;
    R.mvp = gl.getUniformLocation(P.coin.p, 'uViewProjection');
    return true;
  }

  /** Targets for the drawing size: the scene (multisampled where the card can), and the bloom's way down and back up. */
  function sized() {
    for (const t of R.targets) drop(t);
    R.targets = [];
    if (R.msaa) { gl.deleteFramebuffer(R.msaa.fbo); gl.deleteRenderbuffer(R.msaa.rb); R.msaa = null; }
    const w = canvas.width, h = canvas.height;
    R.scene = target(w, h);
    if (!R.scene) return false;
    R.targets.push(R.scene);
    try {
      const counts = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES);
      const samples = counts && counts.length ? Math.min(4, counts[0]) : 0;
      if (samples > 1) {
        const rb = gl.createRenderbuffer(), fbo = gl.createFramebuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA16F, w, h);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) R.msaa = { fbo, rb };
        else { gl.deleteFramebuffer(fbo); gl.deleteRenderbuffer(rb); }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
    } catch { /* single-sampled it is */ }
    const levels = Math.round(clamp(Math.floor(Math.log2(Math.min(w, h) / 8)), 3, 7));
    R.down = []; R.up = [];
    for (let k = 1; k <= levels; k++) {
      const d = target(w >> k, h >> k), u = target(w >> k, h >> k);
      if (!d || !u) return false;
      R.down.push(d); R.up.push(u); R.targets.push(d, u);
    }
    return true;
  }

  /** Where every coin is, for this moment (the ring turning slowly, or the loose float), as the instance data, back to front. */
  function arrange() {
    const pattern = S.pattern === 'float' ? 'float' : 'ring';
    const n = Math.round(clamp(fin(S.count, 10), 1, MAX_COINS)), aspect = width / height, reach = Math.min(1, aspect);
    const diameter = clamp(fin(S.size, 0.36), 0.04, 1.2) * 2 * reach, gap = clamp(fin(S.spacing, 1), 0.2, 6), step = gap * diameter;
    const closed = pattern === 'ring';
    const twist = closed ? Math.round(fin(S.twist, 0) * n) / n : fin(S.twist, 0);
    const ripple = closed ? Math.round(fin(S.ripple, 0.22) * n) / n : fin(S.ripple, 0.22);
    const spin = fin(S.spin, 0), rock = Math.sign(S.rock) * Math.min(Math.abs(fin(S.rock, 42)), 360) * RAD, base = fin(S.turn, 90) * RAD, drift = fin(S.drift, 1);
    const sway = clamp(fin(S.sway, 1), 0, 3), deep = clamp(fin(S.depth, 1), 0, 3), lean = clamp(fin(S.tilt, 12), -90, 90) * RAD, p = phase;
    const fit = closed ? Math.min(1, (reach - 0.05) / ((n * step) / TAU + diameter * 0.55)) : 1;
    let qGroup = qmul(qmul(qaxis(0, 1, 0, fin(S.yaw, 0) * RAD), qaxis(1, 0, 0, fin(S.pitch, 0) * RAD)), qaxis(0, 0, 1, fin(S.angle, 0) * RAD));
    qGroup = qmul(qmul(qaxis(0, 1, 0, leanX), qaxis(1, 0, 0, leanY)), qGroup);
    const cx = clamp(fin(S.centerX, 0), -2, 2) * aspect, cy = -clamp(fin(S.centerY, 0), -2, 2), tanHalf = Math.tan((FOV * RAD) / 2);
    for (let i = 0; i < n; i++) {
      let x = 0, y = 0, z = 0, m = i, grow = 1, vt = [1, 0, 0];
      const vb0 = [0, 0, 1];
      if (pattern === 'ring') {
        m = i + drift * p;
        const around = (TAU * m) / n + Math.PI / 2, radius = (n * step) / TAU;
        x = radius * Math.cos(around); y = radius * Math.sin(around);
        z = deep * 0.5 * diameter * Math.sin(TAU * (ripple * m - p));
        vt = [-Math.sin(around), Math.cos(around), 0];
      } else {
        const a = noise(i * 3.1 + 1), b = noise(i * 5.7 + 2), c = noise(i * 7.3 + 3), bob = TAU * drift * p;
        // kept to the sides (and, on a narrow window, the top) so that nothing crosses the words in the middle
        const side = i % 2 ? -1 : 1;
        if (aspect > 1.2) { x = side * (0.62 + 0.33 * b) * aspect; y = (fract(0.5 + i * 0.618034) - 0.5) * 1.5; }
        else { x = side * (0.3 + 0.6 * b) * aspect; y = 0.55 + 0.4 * c; }
        z = (a - 0.5) * 1.3 * deep;
        x += sway * 0.07 * Math.sin(bob + TAU * b);
        y += sway * 0.1 * Math.cos(bob * (c > 0.5 ? 2 : 1) + TAU * c);
        z += sway * 0.12 * deep * Math.sin(bob + TAU * a);
        vt = [Math.cos(TAU * c), Math.sin(TAU * c), 0];
        grow = 0.75 + 0.5 * noise(i * 9.1 + 4);
      }
      const wobble = 0.72 * Math.sin(TAU * (p - ripple * m)) + 0.28 * Math.sin(TAU * (2 * p + 2 * ripple * m) + 1.3);
      const turn = base + Math.PI * (twist * m + spin * p) + rock * wobble;
      let vx = cross(vb0, vt);
      if (vx[0] * vx[0] + vx[1] * vx[1] + vx[2] * vx[2] < 1e-8) vx = [0, 1, 0];
      vx = norm(vx);
      let vb = norm(cross(vt, vx));
      vb = comb(vb, Math.cos(lean), vx, Math.sin(lean));
      vx = norm(cross(vb, vt));
      const vy = comb(vb, Math.cos(turn), vt, Math.sin(turn)), vz = cross(vx, vy);
      let q = qmul(qGroup, qbasis(vx, vy, vz));
      if (extra[i] !== 0) q = qmul(qaxis(axisX[i], axisY[i], 0, extra[i]), q);
      const vp = qturn(qGroup, [x * fit, y * fit, z * fit]);
      const wx = vp[0] + cx, wy = vp[1] + cy, wz = Math.min(vp[2], DISTANCE - 0.6), scale = diameter * fit * grow;
      px[i * 3] = wx; px[i * 3 + 1] = wy; px[i * 3 + 2] = wz;
      pq[i * 4] = q[0]; pq[i * 4 + 1] = q[1]; pq[i * 4 + 2] = q[2]; pq[i * 4 + 3] = q[3];
      ps[i] = scale;
      const range = (DISTANCE - wz) * tanHalf;
      sx[i] = width / 2 + (wx / range) * (height / 2);
      sy[i] = height / 2 - (wy / range) * (height / 2);
      sr[i] = ((scale * 0.5) / range) * (height / 2);
    }
    live = n;
    order.length = 0;
    for (let i = 0; i < n; i++) if (ps[i] > 0.004) order.push(i);
    order.sort((a, b) => px[a * 3 + 2] - px[b * 3 + 2]);
    order.forEach((index, slot) => {
      inst.o.set(px.subarray(index * 3, index * 3 + 3), slot * 3);
      inst.q.set(pq.subarray(index * 4, index * 4 + 4), slot * 4);
      inst.s[slot] = ps[index];
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, R.bufO); gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst.o);
    gl.bindBuffer(gl.ARRAY_BUFFER, R.bufQ); gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst.q);
    gl.bindBuffer(gl.ARRAY_BUFFER, R.bufS); gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst.s);
    return order.length;
  }

  /** One picture of the coins at this moment. */
  function render() {
    if (destroyed || lost || !R || !R.scene) return;
    const P = R.P, half = clamp(fin(S.thickness, 0.22), 0.04, 0.7) / 2, cut = clamp(fin(S.bevel, 0.16), 0.02, 0.95) * half;
    shape(half, cut);
    lights();
    const count = arrange();
    const f = 1 / Math.tan((FOV * RAD) / 2), aspect = width / height, near = 0.1, far = 60;
    // the lens times a camera that sits DISTANCE in front of the coins, looking at them (column-major)
    const mvp = new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far) - DISTANCE * ((far + near) / (near - far)), DISTANCE]);
    const ior = clamp(fin(S.ior, 1.45), 1.05, 2.4);
    // the coins, added up over each other, into the scene
    const into = R.msaa ? R.msaa.fbo : R.scene.fbo;
    gl.bindFramebuffer(gl.FRAMEBUFFER, into);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    if (count) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
      gl.useProgram(P.coin.p);
      gl.uniformMatrix4fv(R.mvp, false, mvp);
      P.coin.set('uCamera', [0, 0, DISTANCE]);
      P.coin.set('uEnv', bind(0, R.env.tex)); P.coin.set('uSoft', bind(1, R.soft.tex));
      P.coin.set('uEnvSize', ENV); P.coin.set('uSoftSize', SOFT);
      P.coin.set('uFrost', clamp(fin(S.frost, 0.2), 0, 1));
      P.coin.set('uShape', [half, cut, cut]);
      P.coin.set('uIor', ior);
      P.coin.set('uSpread', Math.min(clamp(fin(S.dispersion, 0.5), 0, 4) * 0.008, ior - 1.02));
      P.coin.set('uSigma', R.look.sigma); P.coin.set('uBackdrop', R.look.page); P.coin.set('uAmbient', R.look.ambient);
      P.coin.set('uPeak', 3.5); P.coin.set('uDome', 0.12);
      gl.bindVertexArray(R.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, R.indices, gl.UNSIGNED_SHORT, 0, count);
      gl.bindVertexArray(null);
      gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    }
    if (R.msaa) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, R.msaa.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, R.scene.fbo);
      gl.blitFramebuffer(0, 0, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    }
    // the bloom: the bright part of the scene, down through smaller and smaller pictures and back up
    gl.bindVertexArray(R.empty);
    let source = R.scene;
    R.down.forEach((t, k) => {
      gl.useProgram(P.down.p);
      P.down.set('uSource', bind(0, source.tex)); P.down.set('uTexel', [1 / source.w, 1 / source.h]); P.down.set('uFirst', k === 0 ? 1 : 0);
      P.down.set('uThreshold', 2.4); P.down.set('uPeak', 3.5); P.down.set('uBackdrop', R.look.page);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.viewport(0, 0, t.w, t.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      source = t;
    });
    let sum = R.down[R.down.length - 1];
    for (let k = R.down.length - 2; k >= 0; k--) {
      gl.useProgram(P.up.p);
      P.up.set('uSource', bind(0, sum.tex)); P.up.set('uBase', bind(1, R.down[k].tex)); P.up.set('uTexel', [1 / sum.w, 1 / sum.h]); P.up.set('uKeep', 0.42);
      gl.bindFramebuffer(gl.FRAMEBUFFER, R.up[k].fbo); gl.viewport(0, 0, R.up[k].w, R.up[k].h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      sum = R.up[k];
    }
    gl.useProgram(P.comp.p);
    P.comp.set('uScene', bind(0, R.scene.tex)); P.comp.set('uBloom', bind(1, sum.tex));
    P.comp.set('uBackdrop', R.look.page); P.comp.set('uTint', R.look.tint);
    P.comp.set('uGlow', clamp(fin(S.glow, 1), 0, 3) * 0.55); P.comp.set('uExposure', clamp(fin(S.intensity, 1), 0, 4));
    seed = (seed + 0.618034) % 1; P.comp.set('uSeed', seed);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    if (!ready) { ready = true; canvas.dataset.ready = ''; }
  }

  /** Fits the picture to the layer: the pixel ratio is capped (lower on a phone, lower still if frames run slow). */
  function resize() {
    if (destroyed || lost || !R) return;
    width = Math.max(1, stage.clientWidth); height = Math.max(1, stage.clientHeight);
    ratio = Math.min(devicePixelRatio || 1, phone ? 1.25 : 1.5) * clamp(S.quality, 0.25, 1) * governor;
    ratio = Math.min(ratio, Math.sqrt(2.6e6 / Math.max(1, width * height)));
    canvas.width = Math.max(1, Math.round(width * ratio)); canvas.height = Math.max(1, Math.round(height * ratio));
    warm = 24;
    if (!sized()) { stop(); return; }
    render();
    wake();
  }

  function kick(i, ax, ay, amount) {
    if (extra[i] === 0 && rate[i] === 0) { axisX[i] = ax; axisY[i] = ay; rate[i] = amount; }
    else { const along = ax * axisX[i] + ay * axisY[i]; rate[i] += amount * (along >= 0 ? 1 : -1) * Math.max(Math.abs(along), 0.4); }
    rate[i] = clamp(rate[i], -30, 30);
    rest[i] = NaN;
  }
  function advance(dt) {
    clock += dt;
    phase += (dt * clamp(fin(S.speed, 1), -8, 8)) / LOOP;
    const amount = clamp(fin(S.parallax, 0.5), 0, 2);
    [leanX, leanVX] = springTo(leanX, leanVX, aimX * 0.2 * amount, dt, 0.9, 1);
    [leanY, leanVY] = springTo(leanY, leanVY, aimY * 0.14 * amount, dt, 0.9, 1);
    for (let i = 0; i < MAX_COINS; i++) {
      if (extra[i] === 0 && rate[i] === 0) continue;
      if (Math.abs(rate[i]) > 2.6) { rate[i] *= Math.exp(-dt * 1.5); extra[i] += rate[i] * dt; rest[i] = NaN; continue; }
      if (Number.isNaN(rest[i])) rest[i] = TAU * Math.round((extra[i] + rate[i] * 0.32) / TAU);
      const [angle, velocity] = springTo(extra[i], rate[i], rest[i], dt, 0.75, 1);
      if (Math.abs(angle - rest[i]) < 2e-3 && Math.abs(velocity) < 2e-2) { extra[i] = 0; rate[i] = 0; rest[i] = NaN; }
      else { extra[i] = angle; rate[i] = velocity; }
    }
  }

  const running = () => visible && !document.hidden && !calm.matches && !destroyed && !lost;
  function tick(time) {
    raf = 0;
    if (!running()) return;
    const pause = last ? Math.max(0, (time - last) / 1000) : 0, dt = last ? Math.min(0.05, pause) : 1 / 60;
    last = time;
    advance(dt);
    let rescale = false;
    if (warm > 0) warm--;
    else if (pause > 0) {
      counted++;
      if (pause > 0.034) slow++;
      if (counted >= 60) { if (slow > 36 && governor > 0.5) { governor = Math.max(0.5, governor * 0.8); rescale = true; } counted = 0; slow = 0; }
    }
    if (rescale) resize(); else render();
    if (running() && !raf) raf = requestAnimationFrame(tick);
  }
  function wake() { if (running() && !raf) { last = 0; raf = requestAnimationFrame(tick); } }
  function stop() { cancelAnimationFrame(raf); raf = 0; }

  // ---- a mouse over the header: coins it brushes across spin for a moment, and the ring leans a little towards it ----
  function local(cx, cy) {
    const r = stage.getBoundingClientRect();
    return r.width > 0 && r.height > 0 ? { x: (cx - r.left) * (width / r.width), y: (cy - r.top) * (height / r.height) } : null;
  }
  const onMove = (event) => {
    if (event.pointerType !== 'mouse' || calm.matches || !running()) return;
    const spot = local(event.clientX, event.clientY);
    if (!spot) { trail = null; return; }
    aimX = clamp((spot.x / width) * 2 - 1, -1, 1); aimY = clamp((spot.y / height) * 2 - 1, -1, 1);
    const time = performance.now() / 1000, from = trail;
    trail = { x: spot.x, y: spot.y, t: time };
    const strength = clamp(fin(S.flick, 1), 0, 3);
    if (!from || strength <= 0) { wake(); return; }
    const dx = spot.x - from.x, dy = spot.y - from.y, move = Math.hypot(dx, dy);
    if (move < 0.5) return;
    const pace = move / Math.max(time - from.t, 0.004) / Math.min(width, height), mx = (spot.x + from.x) / 2, my = (spot.y + from.y) / 2;
    for (let i = 0; i < live; i++) {
      const rad = sr[i];
      if (rad < 3) continue;
      const ox = mx - sx[i], oy = my - sy[i];
      if (ox * ox + oy * oy > rad * rad) continue;
      kick(i, dy / move, dx / move, clamp(pace * 9, 1.5, 24) * strength * Math.min(move / (2 * rad), 1));
    }
    wake();
  };
  const onLeave = () => { aimX = 0; aimY = 0; trail = null; };
  const onVisibility = () => { last = 0; wake(); };
  const onCalm = () => { if (calm.matches) { stop(); el.dataset.fxState = 'still'; render(); } else { el.dataset.fxState = 'live'; wake(); } };
  const onLost = (event) => { event.preventDefault(); lost = true; stop(); };
  const onRestored = () => {
    lost = false; R = null;
    if (!build()) { lost = true; return; }
    resize();
  };

  if (!build()) { gl.getExtension('WEBGL_lose_context')?.loseContext(); canvas.remove(); R = null; return null; }
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerleave', onLeave);
  document.addEventListener('visibilitychange', onVisibility);
  calm.addEventListener?.('change', onCalm);
  const watch = new ResizeObserver(() => resize());
  watch.observe(stage);
  const seen = new IntersectionObserver((entries) => { visible = entries.some((e) => e.isIntersecting); last = 0; if (visible) { if (calm.matches && ready) return; wake(); } }, { rootMargin: '80px' });
  seen.observe(el);
  el.dataset.fxState = calm.matches ? 'still' : 'live';
  resize();
  if (!R) return null;
  return {
    still: () => { stop(); render(); },
    destroy: () => {
      destroyed = true; stop();
      watch.disconnect(); seen.disconnect();
      el.removeEventListener('pointermove', onMove); el.removeEventListener('pointerleave', onLeave);
      document.removeEventListener('visibilitychange', onVisibility);
      calm.removeEventListener?.('change', onCalm);
      canvas.removeEventListener('webglcontextlost', onLost); canvas.removeEventListener('webglcontextrestored', onRestored);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
    },
  };
}

/** Puts the layer into the header `el` and draws the coins in it. The pattern is the attribute's value (ring or float). */
export function mountHeader(el, options = {}) {
  if (!el || el.dataset.fxState) return null;
  const stage = document.createElement('div');
  stage.className = 'fx-coins-stage';
  stage.setAttribute('aria-hidden', 'true');
  el.prepend(stage);
  const pattern = el.dataset.fxCoins === 'float' ? 'float' : 'ring';
  const mounted = mountCoins(el, stage, { pattern, ...options });
  if (!mounted) { stage.remove(); el.dataset.fxState = 'plain'; return null; }
  return mounted;
}

const start = () => { for (const el of document.querySelectorAll('[data-fx-coins]')) mountHeader(el); };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
