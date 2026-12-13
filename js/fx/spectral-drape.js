// Spectral drape: a sheet of glowing dots, lifted into slow ribbons of light, behind the Field guide's heading (the owner's
// SpectralDrape, ported from React Three Fiber to plain WebGL2 and set in the site's colours: deep violet dots that glow
// orchid and pink where the ribbons rise). A mouse drags a wake through the dots and leans the sheet a little; a click or
// a tap sends a ripple across it. It stops when it is off screen or the tab is hidden, and with less motion asked for it
// draws one still frame and does not answer the pointer. No WebGL2 (or only a software one): nothing at all.
import { webgl2, program, rgbOf } from './gl.js';

const FOV = 38, DISTANCE = 9, PLANE = 11, MAX_STRANDS = 12, MAX_RIPPLES = 4;

const VERTEX = `#version 300 es
#define MAX_STRANDS ${MAX_STRANDS}
#define MAX_RIPPLES ${MAX_RIPPLES}
in vec2 aGrid;
uniform mat4 uModel, uView, uProj;
uniform float uTime, uClock, uSeed, uStrands, uAmplitude, uFrequency, uThickness, uDepth, uSpacing, uSize, uViewHeight, uIntensity, uShift, uWakeRadius, uAspect;
uniform vec3 uBodyLab, uGlowLab, uWake, uWakeVector;
uniform vec4 uRipple[MAX_RIPPLES];
out vec3 vColor;
out float vGlow;

float hash(float n) { return fract(sin(n * 127.1 + uSeed * 311.7) * 43758.5453); }

vec3 labToLinear(vec3 lab) {
  float l = lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z;
  float m = lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z;
  float s = lab.x - 0.0894841775 * lab.y - 1.2914855480 * lab.z;
  l = l * l * l; m = m * m * m; s = s * s * s;
  return vec3(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s);
}

vec3 toSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

float strands(vec2 g, float t) {
  float sum = 0.0;
  for (int k = 0; k < MAX_STRANDS; k++) {
    float index = float(k);
    if (index >= uStrands) break;
    float a = hash(index + 1.0), b = hash(index + 17.0), c = hash(index + 43.0);
    float frequency = uFrequency * (0.55 + 0.9 * a);
    float phase = b * 6.2831853;
    float along = g.x * 6.2831853 * frequency;
    float wave = sin(along + phase + t * (0.35 + 0.45 * a)) * 0.62
      + sin(along * 2.07 - phase * 1.31 - t * (0.27 + 0.36 * b)) * 0.26
      + sin(along * 0.47 + phase * 0.7 + t * (0.19 + 0.2 * c)) * 0.3;
    float line = 0.5 + (c - 0.5) * 0.8 + uAmplitude * 0.16 * wave;
    float width = uThickness * (0.022 + 0.05 * c) * (0.75 + 0.5 * sin(along * 0.5 + t * 0.4 + phase));
    float d = (g.y - line) / max(width, 0.004);
    sum += exp(-d * d);
  }
  float edge = smoothstep(0.0, 0.12, g.y) * (1.0 - smoothstep(0.88, 1.0, g.y)) * smoothstep(0.0, 0.05, g.x) * (1.0 - smoothstep(0.95, 1.0, g.x));
  return (1.0 - exp(-sum * 1.1)) * edge;
}

void main() {
  float field = strands(aGrid, uTime);
  vec3 local = vec3((aGrid.x - 0.5) * ${PLANE}.0, (aGrid.y - 0.5) * ${PLANE}.0, field * uDepth);

  float reveal = 0.0;
  for (int k = 0; k < MAX_RIPPLES; k++) {
    vec4 ripple = uRipple[k];
    float age = uClock - ripple.z;
    if (ripple.w <= 0.0 || age < 0.0 || age > 6.0) continue;
    float radius = length((aGrid - ripple.xy) * ${PLANE}.0);
    float front = radius - age * 3.4;
    float envelope = exp(-front * front * 3.0) * exp(-age * 0.5) * ripple.w;
    local.z += sin(front * 3.2) * 0.3 * envelope;
    reveal += envelope;
  }

  vec4 world = uModel * vec4(local, 1.0);
  vec4 clip = uProj * uView * world;
  vec2 ndc = clip.xy / clip.w;
  vec2 offset = (ndc - uWake.xy) * vec2(uAspect, 1.0);
  float touch = exp(-dot(offset, offset) / max(uWakeRadius * uWakeRadius, 1e-4)) * uWake.z;
  world.xyz += uWakeVector * touch;

  vec4 view = uView * world;
  gl_Position = uProj * view;

  float eye = -view.z;
  float size = uSpacing * uSize * uProj[1][1] * uViewHeight * 0.5 / max(eye, 0.1);
  float nearness = clamp(${DISTANCE}.0 / max(eye, 0.1), 0.35, 1.8);
  float shade = mix(0.35, 1.0, smoothstep(0.55, 1.2, nearness));

  float lift = smoothstep(0.06, 0.95, field);
  float glow = (pow(lift, 1.35) * 1.3 + reveal * 1.1) * shade * uIntensity;
  float shown = max(size, 1.35);
  vGlow = glow * min(size * size / (shown * shown), 1.0);
  gl_PointSize = shown * (1.0 + touch * 0.35);

  float tone = clamp(lift * 0.9 + (aGrid.x - 0.5) * uShift + reveal * 0.25, 0.0, 1.0);
  vColor = toSrgb(max(labToLinear(mix(uBodyLab, uGlowLab, tone)), vec3(0.0)));
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform float uSoftness;
in vec3 vColor;
in float vGlow;
out vec4 color;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c) * 2.0;
  float disc = 1.0 - smoothstep(mix(0.55, 0.0, uSoftness), 1.0, r);
  float amount = disc * vGlow;
  if (amount < 0.003) discard;
  color = vec4(vColor * amount, clamp(amount, 0.0, 1.0));
}`;

// ZeroCraft's colours: the dots are the site's violet, the ribbons lift into orchid and pink.
const DEFAULTS = {
  colors: ['#5b16c9', '#ff9de6'], density: 1, dotSize: 1, strands: 7, amplitude: 1, frequency: 1, thickness: 0.75, depth: 1.2,
  softness: 0.6, intensity: 0.85, colorShift: 0.35, tilt: -40, turn: -45, roll: 110, zoom: 1, speed: 0.8, brush: 1,
  brushRadius: 0.2, parallax: 1, seed: 3, dpr: 2,
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const rad = (d) => (d * Math.PI) / 180;

/** An sRGB colour (0..1) as OKLab, by way of linear light, as three.js's colours are. */
function oklab(hex) {
  const [r, g, b] = rgbOf(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

/** The rotation of Euler angles in XYZ order (Rx·Ry·Rz, as three.js builds it) times a scale, column-major. */
function model(x, y, z, k) {
  const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z);
  const ae = a * e, af = a * f, be = b * e, bf = b * f;
  return new Float32Array([
    c * e * k, (af + be * d) * k, (bf - ae * d) * k, 0,
    -c * f * k, (ae - bf * d) * k, (be + af * d) * k, 0,
    d * k, -b * c * k, a * c * k, 0,
    0, 0, 0, 1,
  ]);
}

function perspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2), nf = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
}

/** Puts the drape in `host` (which should be position: relative). Returns { destroy } or null when it cannot draw. */
export function spectralDrape(host, options = {}) {
  const o = { ...DEFAULTS, ...options };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = document.createElement('canvas');
  canvas.className = 'fx-drape';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = webgl2(canvas);
  if (!gl) return null;
  const prog = program(gl, VERTEX, FRAGMENT);
  if (!prog) return null;
  host.prepend(canvas);

  // The sheet: a grid of dots, fewer on a small screen.
  const small = matchMedia('(max-width: 700px)').matches;
  const scale = Math.sqrt(clamp(o.density * (small ? 0.55 : 1), 0.2, 2.5));
  const columns = Math.max(24, Math.round(260 * scale)), rows = Math.max(16, Math.round(170 * scale));
  const grid = new Float32Array(columns * rows * 2);
  for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < columns; c++) { grid[i++] = c / (columns - 1); grid[i++] = r / (rows - 1); }
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, grid, gl.STATIC_DRAW);
  const at = gl.getAttribLocation(prog.p, 'aGrid');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  gl.useProgram(prog.p);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  prog.set('uBodyLab', oklab(o.colors[0]));
  prog.set('uGlowLab', oklab(o.colors[1] ?? o.colors[0]));
  prog.set('uSeed', o.seed * 0.137);
  prog.set('uStrands', Math.round(clamp(o.strands, 1, MAX_STRANDS)));
  prog.set('uAmplitude', clamp(o.amplitude, 0, 3));
  prog.set('uFrequency', clamp(o.frequency, 0.05, 4) * 0.6);
  prog.set('uThickness', clamp(o.thickness, 0.2, 4));
  prog.set('uDepth', clamp(o.depth, 0, 3) * 1.6);
  prog.set('uSpacing', PLANE / (columns - 1));
  prog.set('uSize', clamp(o.dotSize, 0.1, 4) * 0.5);
  prog.set('uIntensity', clamp(o.intensity, 0, 4));
  prog.set('uShift', clamp(o.colorShift, -1, 1));
  prog.set('uSoftness', clamp(o.softness, 0, 1));
  prog.set('uWakeRadius', clamp(o.brushRadius, 0.03, 1));
  prog.set('uView', new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -DISTANCE, 1]));

  // What moves: time, the lean towards the pointer, the wake it drags, and up to four ripples.
  const m = { time: 0, clock: 0, leanX: 0, leanY: 0, wakeX: 9, wakeY: 9, lastX: 0.5, lastY: 0.5, hasLast: false, vx: 0, vy: 0, strength: 0, next: 0, ripples: Array.from({ length: MAX_RIPPLES }, () => [0, 0, -99, 0]) };
  const input = { x: 0.5, y: 0.5, inside: false, presses: [] };
  let raf = 0, last = 0, onScreen = false, lost = false, dead = false, aspect = 1, rot = null;

  const size = () => {
    const ratio = Math.min(devicePixelRatio || 1, o.dpr);
    const w = Math.max(1, Math.round(canvas.clientWidth * ratio)), h = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    aspect = w / h;
    // A wide, short band would show the sheet's ends: draw it bigger there so it always fills the width.
    prog.set('uProj', perspective(rad(FOV), aspect, 0.1, 100));
    prog.set('uViewHeight', h);
    prog.set('uAspect', aspect);
  };

  // Where a click lands on the (turned) sheet, in the sheet's own 0..1 grid.
  const onSheet = (nx, ny) => {
    const t = Math.tan(rad(FOV) / 2), dir = [nx * t * aspect, ny * t, -1], from = [0, 0, DISTANCE];
    const k = rot.k, n = [rot.m[8] / k, rot.m[9] / k, rot.m[10] / k];
    const dn = n[0] * dir[0] + n[1] * dir[1] + n[2] * dir[2];
    if (Math.abs(dn) < 1e-6) return null;
    const s = -(n[0] * from[0] + n[1] * from[1] + n[2] * from[2]) / dn;
    if (s <= 0) return null;
    const p = [from[0] + dir[0] * s, from[1] + dir[1] * s, from[2] + dir[2] * s];
    // Back into the sheet: the transpose of the rotation, and the scale undone.
    const lx = (rot.m[0] * p[0] + rot.m[1] * p[1] + rot.m[2] * p[2]) / (k * k), ly = (rot.m[4] * p[0] + rot.m[5] * p[1] + rot.m[6] * p[2]) / (k * k);
    return [clamp(lx / PLANE + 0.5, -0.5, 1.5), clamp(ly / PLANE + 0.5, -0.5, 1.5)];
  };

  const step = (dt) => {
    const animate = !still;
    if (animate) { m.time += dt * o.speed * 0.3; m.clock += dt; }
    const tracking = !still && input.inside;
    const tx = tracking ? (input.x - 0.5) * 2 : 0, ty = tracking ? (input.y - 0.5) * 2 : 0;
    const ease = 1 - Math.exp(-dt * 2.2);
    m.leanX += (tx - m.leanX) * ease; m.leanY += (ty - m.leanY) * ease;
    const fill = Math.max(1, aspect / 2.1);
    rot = { m: model(rad(o.tilt) - m.leanY * 0.06 * o.parallax, rad(o.turn) + m.leanX * 0.08 * o.parallax, rad(o.roll), o.zoom * fill), k: o.zoom * fill };
    prog.set('uModel', rot.m);

    let vx = 0, vy = 0;
    if (tracking) {
      if (!m.hasLast) { m.lastX = m.wakeX = input.x; m.lastY = m.wakeY = input.y; m.hasLast = true; }
      if (dt > 0) { vx = (input.x - m.lastX) / dt; vy = (input.y - m.lastY) / dt; }
      m.lastX = input.x; m.lastY = input.y;
    } else m.hasLast = false;
    const smooth = 1 - Math.exp(-dt * 6);
    m.vx += (clamp(vx, -5, 5) - m.vx) * smooth; m.vy += (clamp(vy, -5, 5) - m.vy) * smooth;
    const follow = 1 - Math.exp(-dt * 7);
    if (tracking) { m.wakeX += (input.x - m.wakeX) * follow; m.wakeY += (input.y - m.wakeY) * follow; }
    const speed = Math.hypot(m.vx * aspect, m.vy);
    m.strength += ((tracking ? clamp(speed * 0.9, 0, 1.4) : 0) - m.strength) * (1 - Math.exp(-dt * 4));
    const reach = DISTANCE * Math.tan(rad(FOV) / 2);
    prog.set('uWake', [m.wakeX * 2 - 1, m.wakeY * 2 - 1, m.strength * o.brush]);
    prog.set('uWakeVector', [(m.vx / Math.max(speed, 1e-4)) * aspect * reach * 0.16, (m.vy / Math.max(speed, 1e-4)) * reach * 0.16, 0]);

    for (const [nx, ny] of input.presses.splice(0)) {
      if (still) continue;
      const hit = onSheet(nx, ny);
      if (hit) { m.ripples[m.next] = [hit[0], hit[1], m.clock, 1]; m.next = (m.next + 1) % MAX_RIPPLES; }
    }
    prog.set('uRipple', new Float32Array(m.ripples.flat()));
    prog.set('uTime', m.time);
    prog.set('uClock', m.clock);
  };

  const draw = () => {
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS, 0, columns * rows);
  };
  const frame = (now) => {
    raf = 0;
    if (dead || lost || !onScreen || document.hidden) return;
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
    last = now;
    step(dt);
    draw();
    raf = requestAnimationFrame(frame);
  };
  const wake = () => {
    if (dead || lost) return;
    size();
    canvas.classList.add('on');
    if (still) { step(0); draw(); return; }
    if (!raf && onScreen && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); }
  };

  // The pointer is read on the heading's band; the canvas itself never takes it.
  const locate = (e) => {
    const box = canvas.getBoundingClientRect();
    input.x = (e.clientX - box.left) / Math.max(box.width, 1);
    input.y = 1 - (e.clientY - box.top) / Math.max(box.height, 1);
    input.inside = e.pointerType === 'mouse';
  };
  const onMove = (e) => locate(e);
  const onDown = (e) => { locate(e); input.presses.push([input.x * 2 - 1, input.y * 2 - 1]); if (input.presses.length > MAX_RIPPLES) input.presses.shift(); };
  const onLeave = () => { input.inside = false; };
  host.addEventListener('pointermove', onMove, { passive: true });
  host.addEventListener('pointerdown', onDown, { passive: true });
  host.addEventListener('pointerleave', onLeave, { passive: true });
  host.addEventListener('pointercancel', onLeave, { passive: true });

  const seen = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; if (onScreen) wake(); }, { rootMargin: '80px' });
  seen.observe(canvas);
  const resized = new ResizeObserver(() => { if (!dead && !lost) { size(); if (still || !raf) { step(0); draw(); } } });
  resized.observe(canvas);
  const onVisible = () => { if (!document.hidden) wake(); };
  document.addEventListener('visibilitychange', onVisible);
  const onLost = (e) => { e.preventDefault(); lost = true; cancelAnimationFrame(raf); raf = 0; canvas.classList.remove('on'); };
  const onRestored = () => { destroy(); spectralDrape(host, options); };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  function destroy() {
    dead = true;
    cancelAnimationFrame(raf);
    seen.disconnect();
    resized.disconnect();
    document.removeEventListener('visibilitychange', onVisible);
    host.removeEventListener('pointermove', onMove);
    host.removeEventListener('pointerdown', onDown);
    host.removeEventListener('pointerleave', onLeave);
    host.removeEventListener('pointercancel', onLeave);
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onRestored);
    canvas.remove();
  }
  return { destroy };
}

const head = document.querySelector('[data-fx-drape]');
if (head) spectralDrape(head);
