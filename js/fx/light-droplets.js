// Light droplets: thin streaks of light that run across the whole How to join page, behind everything (the owner's
// LightDroplets, ported from three.js to plain WebGL2 and set in the site's colours: most streaks violet, some orchid,
// a few pink). The field turns gently with the distance from the middle, so the streaks sweep rather than fall straight.
// It sits fixed behind the page (outside <main>), stops when the tab is hidden, and with less motion asked for it draws
// one still frame. No WebGL2 (or only a software one): nothing at all, and the starfield is there as ever.
import { webgl2, program, rgbOf } from './gl.js';

const VERTEX = `#version 300 es
in vec2 at;
void main() { gl_Position = vec4(at, 0.0, 1.0); }`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform float iTime;
uniform vec2 iResolution;
uniform vec3 uA, uB, uC;
uniform float uColumnCount, uStretch, uTrailLength, uRotation, uIntensity, uThickness;
out vec4 color;

const float HALF_PI = 1.57079632679;

mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

void main() {
  vec2 coord = (gl_FragCoord.xy - 0.5 * iResolution.xy) / iResolution.y;
  coord *= turn(length(coord * 0.2) + uRotation);

  coord.x *= uColumnCount;
  float fraction = fract(coord.x);
  float column = floor(coord.x);
  float t = iTime * 0.4;
  coord.y *= uStretch;

  float offset = sin(column * 215.4);
  float pace = cos(column * 33.1) * 0.3 + 0.7;
  float trail = mix(uTrailLength * 1.5, uTrailLength * 0.5, pace);
  float v = fract(coord.y + t * pace + offset) * trail;
  v = 1.0 / v;
  v = smoothstep(0.0, 1.0, v * v);
  v = sin(v * HALF_PI * 2.0) * (pace * 5.0);

  float across = sin(fraction * HALF_PI * 2.0);
  across = pow(across, 1.0 / max(uThickness, 0.1));
  v *= across * across;

  // Each streak keeps one colour: most violet, some orchid, a few pink.
  float pick = fract(sin(column * 91.7) * 4375.85);
  vec3 tint = pick < 0.6 ? uA : (pick < 0.88 ? uB : uC);
  vec3 c = tint * v * uIntensity;
  float a = clamp(max(max(c.r, c.g), c.b), 0.0, 1.0);
  color = vec4(min(c, vec3(1.0)), a);
}`;

const DEFAULTS = { speed: 0.3, colors: ['#8a3dff', '#c77dff', '#ff5fd2'], columnCount: 64, stretch: 0.25, trailLength: 50, rotation: 90, intensity: 1, thickness: 0.25, dpr: 1.5 };

/** Puts the droplets in a fixed layer at the back of the page. Returns { destroy } or null when it cannot draw. */
export function lightDroplets(options = {}) {
  const o = { ...DEFAULTS, ...options };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const layer = document.createElement('div');
  layer.className = 'fx-drops';
  layer.setAttribute('aria-hidden', 'true');
  const canvas = document.createElement('canvas');
  layer.append(canvas);
  const gl = webgl2(canvas);
  if (!gl) return null;
  const prog = program(gl, VERTEX, FRAGMENT);
  if (!prog) return null;
  // Just after the starfield, so it is over the stars and under everything else.
  const sky = document.querySelector('body > .sky');
  if (sky) sky.after(layer); else document.body.prepend(layer);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(prog.p, 'at');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  gl.useProgram(prog.p);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);
  const [a, b, c] = o.colors;
  prog.set('uA', rgbOf(a));
  prog.set('uB', rgbOf(b ?? a));
  prog.set('uC', rgbOf(c ?? b ?? a));
  prog.set('uColumnCount', o.columnCount);
  prog.set('uStretch', o.stretch);
  prog.set('uTrailLength', o.trailLength);
  prog.set('uRotation', (o.rotation * Math.PI) / 180);
  prog.set('uIntensity', o.intensity);
  prog.set('uThickness', o.thickness);

  let raf = 0, last = 0, time = 7.3, lost = false, dead = false;
  const size = () => {
    const ratio = Math.min(devicePixelRatio || 1, o.dpr);
    const w = Math.max(1, Math.round(canvas.clientWidth * ratio)), h = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    prog.set('iResolution', [w, h]);
  };
  const draw = () => {
    prog.set('iTime', time);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const frame = (now) => {
    raf = 0;
    if (dead || lost || document.hidden) return;
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
    last = now;
    time += dt * o.speed;
    draw();
    layer.dataset.frames = String(Number(layer.dataset.frames ?? 0) + 1);
    raf = requestAnimationFrame(frame);
  };
  const wake = () => {
    if (dead || lost) return;
    size();
    layer.classList.add('on');
    if (still) { draw(); return; }
    if (!raf && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); }
  };

  const resized = new ResizeObserver(() => { if (!dead && !lost) { size(); if (still || !raf) draw(); } });
  resized.observe(canvas);
  const onVisible = () => { if (!document.hidden) wake(); };
  document.addEventListener('visibilitychange', onVisible);
  const onLost = (e) => { e.preventDefault(); lost = true; cancelAnimationFrame(raf); raf = 0; layer.classList.remove('on'); };
  const onRestored = () => { destroy(); lightDroplets(options); };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);
  wake();

  function destroy() {
    dead = true;
    cancelAnimationFrame(raf);
    resized.disconnect();
    document.removeEventListener('visibilitychange', onVisible);
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onRestored);
    layer.remove();
  }
  return { destroy };
}

if (document.querySelector('[data-fx-drops]')) lightDroplets();
