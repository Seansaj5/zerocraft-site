// The sky behind every page: a faint nebula and slow stars, drawn with WebGL in one cheap pass.
//
// Kept light on purpose:
//   - one opaque canvas (nothing to blend with the page behind it), at most 2x and about 2.4 million pixels;
//   - the nebula is two soft clouds worked out per pixel, with a little noise so the dark fades do not band;
//   - the stars are points, a few bytes each, moved by the graphics chip;
//   - at rest it draws 30 times a second (the sky moves slowly), every frame only while the page scrolls;
//   - it stops while the tab is hidden or the canvas is off screen.
// Without WebGL, or with reduced motion on, the body gets the class "no-webgl" and the stylesheet shows
// img/space-still.jpg instead (the same sky, drawn once by tools/sky.mjs).
//
// One sky for the whole site: on the way out of a page the sky leaves its clock and how far it has drifted in
// sessionStorage, and the next page picks them up, so the stars you arrive under are exactly the ones you left
// (the same stars are made on every page; only when and how far they have moved needed handing on).

const BACK_VERT = 'attribute vec2 aPos; void main() { gl_Position = vec4(aPos, 0.0, 1.0); }';
const BACK_FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes;
uniform float uNoise;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec2 at = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  float big = max(uRes.x, uRes.y);
  vec2 a = (at - vec2(0.13 * big, 0.31 * big)) / (vec2(0.40, 0.27) * big);
  vec2 b = (at - vec2(uRes.x - 0.09 * big, 0.07 * big)) / (vec2(0.27, 0.18) * big);
  vec3 violet = vec3(0.50, 0.0, 1.0);
  vec3 pink = vec3(1.0, 0.37, 0.82);
  vec3 col = vec3(0.0078, 0.0039, 0.0235);
  col += violet * 0.085 * exp(-dot(a, a) * 1.5);
  col += pink * 0.05 * exp(-dot(b, b) * 1.5);
  col += (hash(gl_FragCoord.xy) - 0.5) * uNoise / 255.0;
  gl_FragColor = vec4(col, 1.0);
}`;
const STAR_VERT = `
attribute vec4 aStar;
attribute vec4 aMore;
uniform vec2 uSize;
uniform float uScale;
uniform float uTime;
uniform float uLift;
uniform vec4 uWell;
uniform vec4 uZoom;
varying vec4 vColor;
varying vec3 vShape;
void main() {
  float k = 0.3 + aMore.w;
  float y = fract(aStar.y - (uLift + uTime * 1.2) * k / uSize.y);
  // The two hooks (see well() and zoom() below), in CSS pixels from the top left. At rest neither moves a star.
  vec2 at = uZoom.xy + (vec2(aStar.x, y) * uSize - uZoom.xy) * uZoom.zw;
  vec2 away = at - uWell.xy;
  float pull = uWell.z * uWell.z / (dot(away, away) + uWell.z * uWell.z * 0.2);
  at += away * uWell.w * pull;
  gl_Position = vec4(at.x / uSize.x * 2.0 - 1.0, 1.0 - at.y / uSize.y * 2.0, 0.0, 1.0);
  float twinkle = 0.72 + 0.28 * sin(aMore.x + uTime * aMore.y);
  float wide = aStar.z * 2.0 * uScale;
  float bright = step(1.0, aStar.z);
  float size = mix(max(wide, 1.0) + 2.0, 18.0 * uScale, bright);
  gl_PointSize = size;
  vShape = vec3(max(wide, 1.0) / size, size, bright);
  vec3 tint = aMore.z < 0.12 ? vec3(1.0, 0.79, 0.94) : (aMore.z < 0.30 ? vec3(0.80, 0.74, 1.0) : vec3(1.0));
  vColor = vec4(tint, aStar.w * twinkle * min(1.0, wide * wide) * (1.0 + abs(uWell.w) * pull * 0.5));
}`;
const STAR_FRAG = `
precision mediump float;
varying vec4 vColor;
varying vec3 vShape;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float core = clamp((vShape.x - r) * vShape.y * 0.5 + 0.5, 0.0, 1.0);
  float halo = r < 0.25 ? mix(0.8, 0.25, r / 0.25) : mix(0.25, 0.0, clamp((r - 0.25) / 0.75, 0.0, 1.0));
  float a = vColor.a * (core + vShape.z * 0.55 * halo);
  gl_FragColor = vec4(vColor.rgb * a, 1.0);
}`;

/** The same stars every time: a small seeded generator, so the still picture and the live sky agree. */
function starData(width, height) {
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const count = Math.min(2400, Math.round((width * height) / 1500));
  const data = new Float32Array(count * 8);
  for (let i = 0; i < count; i++) {
    const depth = rand(), o = i * 8;
    data[o] = rand(); data[o + 1] = rand();
    data[o + 2] = depth < 0.965 ? 0.3 + rand() * 0.55 : 1.1 + rand() * 0.7;   // radius, in CSS pixels
    data[o + 3] = 0.25 + rand() * 0.75;                                       // brightness
    data[o + 4] = rand() * 6.28; data[o + 5] = 0.3 + rand() * 1.2;            // twinkle: where in its cycle, how fast
    data[o + 6] = rand(); data[o + 7] = depth;                                // tint, depth
  }
  return { data, count };
}

/** Sets up the two programs on a WebGL context. Returns draw(width, height, scale, time, lift, noise, fx), or null. */
function painter(gl) {
  const program = (vert, frag) => {
    const p = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null;
      gl.attachShader(p, shader);
    }
    gl.linkProgram(p);
    return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
  };
  const back = program(BACK_VERT, BACK_FRAG), stars = program(STAR_VERT, STAR_FRAG);
  if (!back || !stars) return null;
  const uniform = (p, names) => Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, n)]));
  const backAt = uniform(back, ['uRes', 'uNoise']), starAt = uniform(stars, ['uSize', 'uScale', 'uTime', 'uLift', 'uWell', 'uZoom']);
  const backPos = gl.getAttribLocation(back, 'aPos'), starA = gl.getAttribLocation(stars, 'aStar'), starB = gl.getAttribLocation(stars, 'aMore');
  const triangle = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, triangle);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);   // one triangle that covers the screen
  const points = gl.createBuffer();
  let count = 0, madeFor = '';
  gl.disable(gl.DEPTH_TEST);

  return function draw(width, height, scale, time, lift, noise, fx = REST) {
    const key = `${width}x${height}`;
    if (key !== madeFor) {
      const made = starData(width, height);
      gl.bindBuffer(gl.ARRAY_BUFFER, points); gl.bufferData(gl.ARRAY_BUFFER, made.data, gl.STATIC_DRAW);
      count = made.count; madeFor = key;
    }
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.disable(gl.BLEND);
    gl.useProgram(back);
    gl.uniform2f(backAt.uRes, gl.drawingBufferWidth, gl.drawingBufferHeight); gl.uniform1f(backAt.uNoise, noise);
    gl.bindBuffer(gl.ARRAY_BUFFER, triangle);
    gl.enableVertexAttribArray(backPos); gl.vertexAttribPointer(backPos, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);   // stars add their light to the sky
    gl.useProgram(stars);
    gl.uniform2f(starAt.uSize, width, height); gl.uniform1f(starAt.uScale, scale); gl.uniform1f(starAt.uTime, time); gl.uniform1f(starAt.uLift, lift);
    gl.uniform4fv(starAt.uWell, fx.well); gl.uniform4fv(starAt.uZoom, fx.zoom);
    gl.bindBuffer(gl.ARRAY_BUFFER, points);
    gl.enableVertexAttribArray(starA); gl.vertexAttribPointer(starA, 4, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(starB); gl.vertexAttribPointer(starB, 4, gl.FLOAT, false, 32, 16);
    gl.drawArrays(gl.POINTS, 0, count);
  };
}

/** The hooks at rest: no well, no zoom. */
const REST = { well: [0, 0, 1, 0], zoom: [0, 0, 1, 1] };
const OPTIONS = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' };
const HANDOVER = 'zc-sky', FRESH = 5000;   // where one page leaves the sky for the next, and for how long (ms) it is worth taking

/**
 * Starts the sky on `canvas`. Returns { stop(), well(), zoom() }.
 *   well(x, y, radius, strength)  bends the stars around a point, like light round something heavy (the home page's
 *                                 wordmark does this under the pointer). Strength 0 is off.
 *   zoom(x, y, sx, sy)            spreads the stars from a point (sx, sy above 1) or gathers them to it (below 1):
 *                                 the unfold of a foldable, the welcome at the end of the join steps. 1, 1 is off.
 * Both are in CSS pixels from the top left of the window, cost nothing at rest, and do nothing on the still picture.
 * Falls back to the still picture (body class "no-webgl") when WebGL is missing or reduced motion is on.
 * canvas.dataset.running is "1" while it is drawing and "0" while it rests.
 */
export function mountSpace(canvas) {
  const started = Date.now();   // before the shaders are built, which can take a while on a cold start
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const off = [];
  const listen = (target, type, fn, options) => { target.addEventListener(type, fn, options); off.push(() => target.removeEventListener(type, fn, options)); };
  let frame = 0, stopped = false, draw = null, gl = null;
  let width = 0, height = 0, scale = 1, clock = 0, last = 0, drawn = -1e9, lastY = -1, onScreen = true;
  let carry = 0;   // how far the stars had already drifted (in the shader's "lift") on the page this one was reached from
  const fx = { well: [0, 0, 1, 0], zoom: [0, 0, 1, 1] };
  let moved = false;   // a hook changed since the last frame: draw the next one whatever the clock says
  const well = (x, y, radius, strength) => { fx.well = [x, y, Math.max(1, radius), strength]; moved = true; };
  const zoom = (x, y, sx = 1, sy = 1) => { fx.zoom = [x, y, sx, sy]; moved = true; };

  function fallback() {
    stop();
    document.body.classList.add('no-webgl');
  }
  function stop() {
    stopped = true;
    cancelAnimationFrame(frame); frame = 0;
    canvas.dataset.running = '0';
    for (const undo of off.splice(0)) undo();
  }
  if (calm.matches) { fallback(); return { stop, well, zoom }; }
  try { gl = canvas.getContext('webgl', OPTIONS) || canvas.getContext('experimental-webgl', OPTIONS); } catch { gl = null; }
  draw = gl && painter(gl);
  if (!draw) { fallback(); return { stop, well, zoom }; }

  function size() {
    const box = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(box.width)), h = Math.max(1, Math.round(box.height));
    if (w === width && h === height) return;
    width = w; height = h;
    scale = Math.max(0.75, Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2.4e6 / (w * h))));
    canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
    drawn = -1e9;
  }
  function tick(now) {
    frame = requestAnimationFrame(tick);
    const y = window.scrollY;
    if (y === lastY && !moved && now - drawn < 30) return;   // at rest, every other frame is plenty
    clock += Math.min(100, now - (last || now)) / 1000; last = now;
    drawn = now; lastY = y; moved = false;
    draw(width, height, scale, clock, carry + y * 0.06, 1.6, fx);
    if (!canvas.dataset.ready) canvas.dataset.ready = '1';
  }
  /** Leaves this sky for the next page. */
  function hand() {
    try { sessionStorage.setItem(HANDOVER, JSON.stringify({ at: Date.now(), clock, lift: carry + window.scrollY * 0.06 })); } catch { /* private mode: every page starts its own sky */ }
  }
  /**
   * Takes up the sky the last page left. True if it did. `arriving`: this page is just starting, and the sky is taken
   * if it was left during the very navigation that brought us here (however long that took on a slow connection),
   * or a moment before this script started. Otherwise (a page the browser kept whole, shown again): a moment ago.
   */
  function adopt(arriving = false) {
    try {
      const left = JSON.parse(sessionStorage.getItem(HANDOVER) ?? 'null');
      if (!left || !Number.isFinite(left.at) || !Number.isFinite(left.clock) || !Number.isFinite(left.lift)) return false;
      const since = (arriving ? started : Date.now()) - left.at;
      const fresh = (since >= 0 && since < FRESH) || (arriving && left.at >= performance.timeOrigin - 250 && left.at <= Date.now());
      if (!fresh) return false;
      clock = left.clock + Math.max(0, Date.now() - left.at) / 1000;
      carry = left.lift - window.scrollY * 0.06;
      last = 0; drawn = -1e9;
      return true;
    } catch { return false; }
  }
  function run() {
    const should = !stopped && !document.hidden && onScreen;
    if (should && !frame) { last = 0; frame = requestAnimationFrame(tick); }
    if (!should && frame) { cancelAnimationFrame(frame); frame = 0; }
    canvas.dataset.running = frame ? '1' : '0';
  }

  size();
  if (adopt(true)) {
    // Arriving from another page of the site: the sky is there in the first frame, where it was, instead of fading up from black.
    canvas.style.transition = 'none';
    draw(width, height, scale, clock, carry + window.scrollY * 0.06, 1.6);
    canvas.dataset.ready = '1'; canvas.dataset.adopted = '1';
    lastY = window.scrollY;
  }
  listen(window, 'pagehide', hand);
  listen(window, 'pageshow', (e) => { if (e.persisted) adopt(); });   // back to a page the browser kept whole
  listen(window, 'resize', size);
  listen(document, 'visibilitychange', run);
  listen(calm, 'change', () => { if (calm.matches) fallback(); });
  listen(canvas, 'webglcontextlost', (e) => { e.preventDefault(); fallback(); });
  if ('IntersectionObserver' in window) {
    const watch = new IntersectionObserver((entries) => { onScreen = entries.at(-1).isIntersecting; run(); });
    watch.observe(canvas); off.push(() => watch.disconnect());
  }
  run();
  return { stop, well, zoom };
}

/** One frame of the sky on a canvas of its own, for tools/sky.mjs to save as the still picture. Null without WebGL. */
export function renderStill(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const gl = canvas.getContext('webgl', { ...OPTIONS, preserveDrawingBuffer: true });
  const draw = gl && painter(gl);
  if (!draw) return null;
  draw(width, height, 1, 0, 0, 2.2);   // a little noise, or the dark fades band once it is a JPEG
  return canvas;
}
