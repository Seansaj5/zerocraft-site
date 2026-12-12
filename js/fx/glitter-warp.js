// Glitter warp: a slow drift forward through a field of small stars, behind the Field guide's heading (the owner's
// GlitterWarp, ported to plain WebGL2 and set in the site's colours: lavender and violet stars, some nearer and brighter).
// It is slow and dim, fades out at its bottom edge (css/fx/glitter-warp.css), stops when it is off screen or the tab is
// hidden, and with less motion asked for it draws one still frame. No WebGL2 (or only a software one): nothing at all.
import { webgl2, program, rgbOf } from './gl.js';

const VERTEX = `#version 300 es
in vec2 at;
void main() { gl_Position = vec4(at, 0.0, 1.0); }`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform float uTime;
uniform vec2 uRes;
uniform vec3 uNear;
uniform vec3 uFar;
uniform float uDensity;
uniform float uBrightness;
uniform float uSize;
uniform float uFocal;
uniform float uTurbulence;
out vec4 color;

float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }

// One layer of the field: the star in this cell, if it is near enough.
vec4 layer(vec3 dir, float shift) {
  vec3 at = dir * uDensity + vec3(shift, shift * 0.6, uTime);
  if (uTurbulence > 0.0) {
    at.x += sin(at.z * 0.5 + uTime) * uTurbulence;
    at.y += cos(at.z * 0.3 + uTime * 0.7) * uTurbulence;
  }
  vec3 cell = floor(at);
  vec3 star = fract(cross(cell, vec3(2.154, -6.21, 0.42))) * 0.5 + 0.25;
  float d = distance(fract(at), star);
  float glow = max(0.0, (uSize - d) * 10.0 * uBrightness);
  glow *= glow;
  float pick = hash(cell);
  // A few twinkle slowly; most hold still.
  glow *= mix(1.0, 0.55 + 0.45 * sin(uTime * 2.3 + pick * 40.0), step(0.8, pick));
  vec3 tint = mix(uFar, uNear, smoothstep(0.25, 0.95, pick));
  return vec4(tint * glow, glow);
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  vec3 dir = normalize(vec3(p, uFocal));
  vec4 a = layer(dir, 0.0);
  vec4 b = layer(dir, 17.3) * 0.6;
  vec4 sum = a + b;
  float alpha = clamp(sum.a, 0.0, 1.0);
  color = vec4(clamp(sum.rgb, 0.0, 1.0), alpha);
}`;

const DEFAULTS = { speed: 0.18, near: '#efe6ff', far: '#8b5cf6', density: 15, brightness: 1.15, starSize: 0.1, focalDepth: 0.06, turbulence: 0, dpr: 1.5 };

/** Puts the warp in `host` (which should be position: relative). Returns { destroy } or null when it cannot draw. */
export function glitterWarp(host, options = {}) {
  const o = { ...DEFAULTS, ...options };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = document.createElement('canvas');
  canvas.className = 'fx-warp';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = webgl2(canvas);
  if (!gl) return null;
  const prog = program(gl, VERTEX, FRAGMENT);
  if (!prog) return null;
  host.prepend(canvas);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(prog.p, 'at');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  gl.useProgram(prog.p);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const lin = (hex) => rgbOf(hex);
  prog.set('uNear', lin(o.near));
  prog.set('uFar', lin(o.far));
  prog.set('uDensity', o.density);
  prog.set('uBrightness', o.brightness);
  prog.set('uSize', o.starSize);
  prog.set('uFocal', o.focalDepth);
  prog.set('uTurbulence', o.turbulence);

  let raf = 0, last = 0, time = 3.7, onScreen = false, lost = false, dead = false;
  const size = () => {
    const ratio = Math.min(devicePixelRatio || 1, o.dpr);
    const w = Math.max(1, Math.round(canvas.clientWidth * ratio)), h = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    prog.set('uRes', [w, h]);
  };
  const draw = () => {
    prog.set('uTime', time);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const frame = (now) => {
    raf = 0;
    if (dead || lost || !onScreen || document.hidden) return;
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
    last = now;
    time += dt * o.speed;
    draw();
    raf = requestAnimationFrame(frame);
  };
  const wake = () => {
    if (dead || lost) return;
    size();
    if (still) { draw(); canvas.classList.add('on'); return; }
    canvas.classList.add('on');
    if (!raf && onScreen && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); }
  };

  const seen = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; if (onScreen) wake(); });
  seen.observe(canvas);
  const resized = new ResizeObserver(() => { if (!dead && !lost) { size(); if (still || !raf) draw(); } });
  resized.observe(canvas);
  const onVisible = () => { if (!document.hidden) wake(); };
  document.addEventListener('visibilitychange', onVisible);
  const onLost = (e) => { e.preventDefault(); lost = true; cancelAnimationFrame(raf); raf = 0; canvas.classList.remove('on'); };
  const onRestored = () => { canvas.remove(); destroy(); glitterWarp(host, options); };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  function destroy() {
    dead = true;
    cancelAnimationFrame(raf);
    seen.disconnect();
    resized.disconnect();
    document.removeEventListener('visibilitychange', onVisible);
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onRestored);
    canvas.remove();
  }
  return { destroy };
}

const head = document.querySelector('[data-fx-warp]');
if (head) glitterWarp(head);
