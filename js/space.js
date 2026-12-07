// The sky behind every page: a living one. Drawn with WebGL on one canvas, and always gently moving:
//
//   dust      a faint nebula in the brand's light, rolling very slowly. It is worked out on a tiny hidden picture
//             (about 190 pixels on its long side) and stretched over the window, so it costs next to nothing;
//   stars     points at many depths, drifting at their own pace (the near ones faster), each with its own irregular
//             twinkle; a handful of bright ones carry a soft four-point glint;
//   meteors   now and then a shooting star crosses. Rare: this is a sky, not a fireworks show;
//   bending   the pointer, or a finger, is something heavy: the stars and the dust near it bend round it. Scrolling
//             fast stretches the stars a little along the way you are going.
//
// mountSpace(canvas) returns the sky's handles:
//   stop()                         stops it for good
//   well(x, y, radius, strength)   bends the stars round a point, like light round something heavy. 0 is off.
//   zoom(x, y, sx, sy)             spreads the stars from a point (above 1) or gathers them to it (below 1). 1, 1 is off.
//   -- added with the living sky; the three above are exactly as they were --
//   pulse(x, y, strength = 1)      a ring of light rolls out from a point and pushes the stars as it passes
//   shoot({ x, y, angle, speed, life, gold })   sends a shooting star now (every part optional). Returns its id.
//   meteors()                      the shooting stars in the sky right now: [{ id, x, y, vx, vy, gold }]
//   take(id)                       catches one: it breaks into sparks. Returns { x, y, gold }, or null if it had gone.
//   skip(seconds)                  moves the whole sky on as if that long had passed (for the tests and for pictures)
//   peek()                         { clock, running, stars, meteors, well, lens, warp, nebula }: how things stand. well is the
//                                  strength well() was last given, lens the pointer's own pull, warp the scroll's stretch,
//                                  nebula the brightest the dust gets (a luminance, 0 to 1)
// Everything is in CSS pixels from the top left of the window, costs nothing at rest, and does nothing on the
// still picture. The same handles are left on the canvas itself as canvas.sky.
//
// Kept light on purpose:
//   - one opaque canvas, at most 2x and about 2.4 million pixels; nothing here is blurred or blended by the page;
//   - at rest it draws 30 times a second, and every frame only while something asks for it (a scroll, a touch, a
//     shooting star); the dust is redrawn ten times a second;
//   - it stops while the tab is hidden, while the canvas is off screen, and while the phone menu covers the page;
//   - if the graphics chip drops the drawing context the still picture stands in, and the sky starts again when
//     the context comes back.
// Without WebGL, or with reduced motion on, the body gets the class "no-webgl" and the stylesheet shows
// img/space-still.jpg instead: the same sky, drawn once by tools/sky.mjs, and nothing moves by itself.
//
// One sky for the whole site: on the way out of a page the sky leaves its clock and how far it has drifted in
// sessionStorage, and the next page picks them up. Every star's place is worked out from that clock, so the stars
// you arrive under are exactly the ones you left, still moving the way they were.

const HIGH = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif`;
const HASH = 'float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }';
const DUST_SLIDE = 0.0011;   // how far the dust slides for each pixel of the stars' lift: it is the farthest thing in the sky
const QUAD_VERT = 'attribute vec2 aPos; varying vec2 vUv; void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }';

// The dust. Soft noise, folded through itself so it has wisps and threads, lit where the sky has always been lit:
// a violet cloud on the left, a pink one in the top right corner, and now a slow river between them.
// It is kept dark on purpose (text is read over it): tests/shell.test.mjs measures it.
const DUST_FRAG = `${HIGH}
varying vec2 vUv;
uniform vec2 uShape;
uniform float uTime;
uniform float uLift;
${HASH}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float sum = 0.0, amp = 0.5;
  for (int i = 0; i < 4; i++) { sum += amp * noise(p); p = p * 2.02 + vec2(13.7, 7.3); amp *= 0.5; }
  return sum / 0.9375;
}
void main() {
  vec2 s = vec2(vUv.x, 1.0 - vUv.y) * uShape;   // from the top left; 1 is the longer side of the window
  vec2 p = s * 2.3 + vec2(3.1, 1.7 + uLift * ${DUST_SLIDE});
  float t = uTime * 0.013;
  vec2 q = vec2(fbm(p + vec2(t, t * 0.4)), fbm(p + vec2(5.2 - t * 0.7, 1.3 + t * 0.2)));
  float n = fbm(p + (q - 0.5) * 2.6 + vec2(-t * 0.5, t * 0.3));
  float wisp = smoothstep(0.30, 0.78, n);
  float thread = smoothstep(0.50, 0.86, fbm(p * 2.7 + (q - 0.5) * 3.4 + vec2(t, -t)));
  vec2 a = (s - vec2(0.13, 0.31)) / vec2(0.44, 0.30);
  vec2 b = (s - vec2(uShape.x - 0.09, 0.07)) / vec2(0.30, 0.20);
  float left = exp(-dot(a, a) * 1.4), right = exp(-dot(b, b) * 1.4);
  float lie = (s.y - 0.14 - s.x * 0.42) / 0.30;
  float river = exp(-lie * lie);
  vec3 violet = vec3(0.50, 0.0, 1.0), pink = vec3(1.0, 0.37, 0.82), indigo = vec3(0.34, 0.04, 1.0);
  // How much light, never more than 1, and that 1 is still dark: about 12% violet. (Pink is brighter to the eye, so it gets less.)
  float amount = min(1.0, left * (0.34 + 0.60 * wisp) + river * wisp * (0.14 + 0.30 * q.y) + thread * wisp * (0.16 * left + 0.20 * river));
  vec3 hue = mix(mix(violet, indigo, clamp(river * 1.2 - left, 0.0, 1.0)), pink, 0.12 * thread * q.x);
  vec3 col = hue * amount * 0.118 + pink * right * (0.016 + 0.024 * wisp);
  gl_FragColor = vec4(col * 4.0, 1.0);   // kept four times too bright in the small picture, for finer steps in the dark
}`;

// What bends the sky, shared by the dust and the stars: the two wells (the page's and the pointer's), the zoom,
// and up to two rings of light rolling out.
const BEND = `
uniform vec4 uWell;
uniform vec4 uTouch;
uniform vec4 uZoom;
uniform vec4 uPulseA;
uniform vec4 uPulseB;
vec2 lens(vec2 p, vec4 w) { vec2 away = p - w.xy; return away * (w.w * w.z * w.z / (dot(away, away) + w.z * w.z * 0.2)); }
float wave(vec2 p, vec4 ring) { float b = (length(p - ring.xy) - ring.z) / (20.0 + ring.z * 0.055); return exp(-b * b) * ring.w; }
vec2 shove(vec2 p, vec4 ring) { vec2 d = p - ring.xy; return d / (length(d) + 0.001) * wave(p, ring) * 24.0; }`;

// The sky itself: the dark, the dust stretched over it, and a little noise so the fades do not band.
// Two of these are built: the plain one, used at rest, and one that also bends (wells, rings, the zoom).
const backFrag = (bent) => `${HIGH}
uniform vec2 uRes;
uniform vec2 uSize;
uniform float uNoise;
uniform float uSlide;
uniform sampler2D uDust;
${bent ? BEND : ''}
${HASH}
void main() {
  vec2 at = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) * uSize / uRes;
  vec3 col = vec3(0.0078, 0.0039, 0.0235);
${bent ? `
  // Where the light at this pixel has come from: the bend, undone (near enough for something this soft).
  float ring = wave(at, uPulseA) + wave(at, uPulseB);
  at -= lens(at, uWell) + lens(at, uTouch) + shove(at, uPulseA) + shove(at, uPulseB);
  at = uZoom.xy + (at - uZoom.xy) / uZoom.zw;
  col += vec3(0.46, 0.22, 0.74) * ring * 0.2;` : ''}
  col += texture2D(uDust, vec2(at.x / uSize.x, 1.0 - at.y / uSize.y - uSlide)).rgb * 0.25;
  col += (hash(gl_FragCoord.xy) - 0.5) * uNoise / 255.0;
  gl_FragColor = vec4(col, 1.0);
}`;

const STAR_VERT = `
attribute vec4 aStar;
attribute vec4 aMore;
attribute vec4 aKind;
uniform vec2 uSize;
uniform float uScale;
uniform float uTime;
uniform float uLift;
uniform float uWarp;
uniform float uMaxPoint;
${BEND}
varying vec4 vColor;
varying vec4 vShape;
void main() {
  // Depth: far stars barely move, near ones drift and scroll several times as fast. They leave and arrive off screen.
  float k = 0.16 + aMore.w * 1.14;
  vec2 span = uSize + 96.0;
  vec2 at = fract(aStar.xy + (vec2(-3.4, -1.1) * uTime - vec2(0.0, uLift)) * k / span) * span - 48.0;
  at = uZoom.xy + (at - uZoom.xy) * uZoom.zw;
  vec2 bent = lens(at, uWell) + lens(at, uTouch);
  float ring = wave(at, uPulseA) + wave(at, uPulseB);
  at += bent + shove(at, uPulseA) + shove(at, uPulseB);
  gl_Position = vec4(at.x / uSize.x * 2.0 - 1.0, 1.0 - at.y / uSize.y * 2.0, 0.0, 1.0);
  // Twinkle: two waves that never line up the same way twice, a slower swell, and now and then a flare.
  float beat = uTime * aMore.y;
  float sway = sin(aMore.x + beat * 2.1) * sin(aKind.y + beat * 3.3) * 0.65 + sin(aKind.y * 1.7 + beat * 0.53) * 0.35;
  float flare = pow(max(0.0, sin(aMore.x * 2.3 + beat * 0.37)), 28.0);
  float twinkle = max(0.0, 1.0 + aKind.x * (sway + 1.5 * flare));
  float wide = aStar.z * 2.0 * uScale;
  float size = aKind.z > 1.5 ? 46.0 * uScale : (aKind.z > 0.5 ? 18.0 * uScale : max(wide, 1.0) + 2.0);
  size = min(size, uMaxPoint);
  float stretch = min(abs(uWarp) * k * uScale, uMaxPoint - size);
  float full = size + stretch;
  gl_PointSize = full;
  vShape = vec4(max(wide, 1.0) / size, size, aKind.z, stretch / full);
  vec3 tint = aMore.z < 0.12 ? vec3(1.0, 0.79, 0.94) : (aMore.z < 0.30 ? vec3(0.80, 0.74, 1.0) : vec3(1.0));
  tint += vec3(0.07, 0.0, -0.07) * sway * step(0.5, aKind.z);   // the bright ones shimmer in colour too
  float lit = 1.0 + min(1.4, length(bent) * 0.03) + ring * 1.2;
  vColor = vec4(tint, aStar.w * twinkle * min(1.0, wide * wide) * lit * (1.0 - 0.35 * vShape.w));
}`;
// Two of these are built too: nearly every star is a plain point, and only the few bright ones pay for a glow.
const starFrag = (lit) => `
precision mediump float;
varying vec4 vColor;
varying vec4 vShape;
void main() {
  vec2 p = (gl_PointCoord - 0.5) * 2.0;
  // Stretched by a fast scroll, a star is a short stroke: the same star, pulled out along the way the page is going.
  vec2 q = vec2(p.x, max(abs(p.y) - vShape.w, 0.0)) / (1.0 - vShape.w);
  float r = length(q);
  float a = clamp((vShape.x - r) * vShape.y * 0.5 + 0.5, 0.0, 1.0);
${lit ? `
  if (vShape.z > 1.5) {
    // One of the very few with a glint: a tight glow, a wide faint one, and four thin rays.
    float glint = exp(-abs(q.x) * 40.0 - abs(q.y) * 4.0) + exp(-abs(q.y) * 40.0 - abs(q.x) * 4.0);
    a += (exp(-r * r * 70.0) * 0.75 + exp(-r * 6.0) * 0.10 + glint * 0.5) * smoothstep(1.0, 0.55, r);
  } else {
    a += 0.55 * (r < 0.25 ? mix(0.8, 0.25, r / 0.25) : mix(0.25, 0.0, clamp((r - 0.25) / 0.75, 0.0, 1.0)));
  }` : ''}
  gl_FragColor = vec4(vColor.rgb * (a * vColor.a), 1.0);
}`;

// A shooting star (and the sparks one breaks into): a thin stroke of light, bright at the head, fading down the tail.
const STREAK_VERT = `
attribute vec2 aAt;
attribute vec4 aLook;
attribute float aRatio;
uniform vec2 uSize;
varying vec4 vLook;
varying float vRatio;
void main() {
  vLook = aLook; vRatio = aRatio;
  gl_Position = vec4(aAt.x / uSize.x * 2.0 - 1.0, 1.0 - aAt.y / uSize.y * 2.0, 0.0, 1.0);
}`;
const STREAK_FRAG = `
precision mediump float;
varying vec4 vLook;
varying float vRatio;
void main() {
  float u = vLook.x, v = vLook.y, along = clamp(u, 0.0, 1.0);
  float tail = pow(along, 2.4) * exp(-v * v * mix(70.0, 20.0, along)) * (1.0 - smoothstep(1.0, 1.0 + 0.6 / vRatio, u));
  vec2 h = vec2((u - 1.0) * vRatio, v);
  float head = exp(-dot(h, h) * 3.6);
  vec3 cool = mix(vec3(0.55, 0.26, 1.0), vec3(1.0, 0.72, 0.93), along);
  vec3 warm = mix(vec3(1.0, 0.45, 0.12), vec3(1.0, 0.82, 0.42), along);
  vec3 col = mix(mix(cool, warm, vLook.z), vec3(1.0, 0.97, 0.94), head * 0.8);
  gl_FragColor = vec4(col * ((tail * 0.8 + head * 1.15) * vLook.w), 1.0);
}`;

/**
 * The same stars every time: a small seeded generator, so the still picture and the live sky agree.
 * The few bright ones come first in the list (`lit` of them), so they can be drawn with the costlier program.
 */
function starData(width, height) {
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const count = Math.min(2600, Math.round((width * height) / 1000));
  const jewels = Math.max(3, Math.min(10, Math.round((width * height) / 130000))), lit = jewels + Math.round(count * 0.028);
  const data = new Float32Array(count * 12);
  for (let i = 0; i < count; i++) {
    const o = i * 12;
    const kind = i < jewels ? 2 : i < lit ? 1 : 0;   // one of the few with a glint, a bright star, or dust
    const depth = kind === 2 ? 0.5 + rand() * 0.3 : kind === 1 ? 0.55 + rand() * 0.45 : rand() ** 1.5;
    data[o] = rand(); data[o + 1] = rand();
    data[o + 2] = kind === 2 ? 1.25 + rand() * 0.45 : kind === 1 ? 1.05 + rand() * 0.6 : 0.26 + depth * 0.46 + rand() * 0.14;   // radius, in CSS pixels
    data[o + 3] = kind === 2 ? 0.8 + rand() * 0.2 : kind === 1 ? 0.5 + rand() * 0.5 : (0.25 + rand() * 0.75) * (0.6 + 0.4 * depth);   // brightness
    data[o + 4] = rand() * 6.28; data[o + 5] = 0.45 + rand() * 1.5;   // twinkle: where in its cycle, how fast
    data[o + 6] = rand(); data[o + 7] = depth;                        // tint, depth
    data[o + 8] = kind ? 0.2 + rand() * 0.25 : rand() < 0.72 ? 0.05 + rand() * 0.15 : 0.3 + rand() * 0.42;   // how deep its twinkle goes: most are steady
    data[o + 9] = rand() * 6.28; data[o + 10] = kind; data[o + 11] = 0;
  }
  return { data, count, lit };
}

/** Sets up the programs on a WebGL context. Returns { draw(scene), peak(), count() }, or null. */
function painter(gl) {
  const made = new Map();
  const shader = (type, source) => {
    if (made.has(source)) return made.get(source);
    const s = gl.createShader(type);
    gl.shaderSource(s, source); gl.compileShader(s);
    const ok = gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    made.set(source, ok);
    return ok;
  };
  const program = (vert, frag, uniforms, attributes) => {
    const v = shader(gl.VERTEX_SHADER, vert), f = shader(gl.FRAGMENT_SHADER, frag);
    if (!v || !f) return null;
    const p = gl.createProgram();
    gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
    return { p, u: Object.fromEntries(uniforms.map((n) => [n, gl.getUniformLocation(p, n)])), a: Object.fromEntries(attributes.map((n) => [n, gl.getAttribLocation(p, n)])) };
  };
  const BENT = ['uWell', 'uTouch', 'uZoom', 'uPulseA', 'uPulseB'];
  const BACK = ['uRes', 'uSize', 'uNoise', 'uSlide', 'uDust'], STAR = ['uSize', 'uScale', 'uTime', 'uLift', 'uWarp', 'uMaxPoint', ...BENT], SPOT = ['aStar', 'aMore', 'aKind'];
  const dust = program(QUAD_VERT, DUST_FRAG, ['uShape', 'uTime', 'uLift'], ['aPos']);
  const back = program(QUAD_VERT, backFrag(false), BACK, ['aPos']), backBent = program(QUAD_VERT, backFrag(true), [...BACK, ...BENT], ['aPos']);
  const plain = program(STAR_VERT, starFrag(false), STAR, SPOT), bright = program(STAR_VERT, starFrag(true), STAR, SPOT);
  const streak = program(STREAK_VERT, STREAK_FRAG, ['uSize'], ['aAt', 'aLook', 'aRatio']);
  if (!dust || !back || !backBent || !plain || !bright || !streak) return null;

  const triangle = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, triangle);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);   // one triangle that covers the screen
  const points = gl.createBuffer(), strokes = gl.createBuffer();
  const maxPoint = Math.min(256, gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)?.[1] ?? 64);
  // The small picture the dust is drawn on.
  const dustTex = gl.createTexture(), dustBuf = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, dustTex);
  for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
  let count = 0, lit = 0, madeFor = '', dustW = 0, dustH = 0, dustAt = -1e9, dustLift = 0, dustFor = '';
  gl.disable(gl.DEPTH_TEST);

  const full = (prog) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, triangle);
    gl.enableVertexAttribArray(prog.a.aPos); gl.vertexAttribPointer(prog.a.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const bend = (prog, s) => {
    gl.uniform4fv(prog.u.uWell, s.well); gl.uniform4fv(prog.u.uTouch, s.touch); gl.uniform4fv(prog.u.uZoom, s.zoom);
    gl.uniform4fv(prog.u.uPulseA, s.pulseA); gl.uniform4fv(prog.u.uPulseB, s.pulseB);
  };

  /** scene: { width, height, scale, time, lift, noise, warp, well, touch, zoom, pulseA, pulseB, strokes, strokeCount } */
  function draw(s) {
    const { width, height } = s, key = `${width}x${height}`, big = Math.max(width, height);
    if (key !== madeFor) {
      const stars = starData(width, height);
      gl.bindBuffer(gl.ARRAY_BUFFER, points); gl.bufferData(gl.ARRAY_BUFFER, stars.data, gl.STATIC_DRAW);
      count = stars.count; lit = stars.lit; madeFor = key;
    }
    // The dust, on its small picture: when the window changes, and otherwise ten times a second. Between two of
    // those a scroll simply slides the picture (uSlide), so the dust keeps up with the page without being redrawn.
    if (key !== dustFor || Math.abs(s.time - dustAt) >= 0.1) {
      if (key !== dustFor) {
        dustW = Math.max(16, Math.round(192 * width / big)); dustH = Math.max(16, Math.round(192 * height / big));
        gl.bindTexture(gl.TEXTURE_2D, dustTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, dustW, dustH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, dustBuf);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, dustTex, 0);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, dustBuf);
      gl.viewport(0, 0, dustW, dustH);
      gl.disable(gl.BLEND);
      gl.useProgram(dust.p);
      gl.uniform2f(dust.u.uShape, width / big, height / big); gl.uniform1f(dust.u.uTime, s.time); gl.uniform1f(dust.u.uLift, s.lift);
      full(dust);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      dustFor = key; dustLift = s.lift; dustAt = s.time;
    }

    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.disable(gl.BLEND);
    const bent = s.well[3] !== 0 || s.touch[3] !== 0 || s.pulseA[3] !== 0 || s.pulseB[3] !== 0 || s.zoom[2] !== 1 || s.zoom[3] !== 1;
    const sky = bent ? backBent : back;
    gl.useProgram(sky.p);
    gl.uniform2f(sky.u.uRes, gl.drawingBufferWidth, gl.drawingBufferHeight); gl.uniform2f(sky.u.uSize, width, height);
    gl.uniform1f(sky.u.uNoise, s.noise); gl.uniform1f(sky.u.uSlide, (s.lift - dustLift) * DUST_SLIDE / 2.3 / (height / big));
    if (bent) bend(sky, s);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, dustTex); gl.uniform1i(sky.u.uDust, 0);
    full(sky);

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);   // stars add their light to the sky
    gl.bindBuffer(gl.ARRAY_BUFFER, points);
    for (const [prog, from, to] of [[bright, 0, lit], [plain, lit, count]]) {
      gl.useProgram(prog.p);
      gl.uniform2f(prog.u.uSize, width, height); gl.uniform1f(prog.u.uScale, s.scale); gl.uniform1f(prog.u.uTime, s.time);
      gl.uniform1f(prog.u.uLift, s.lift); gl.uniform1f(prog.u.uWarp, s.warp); gl.uniform1f(prog.u.uMaxPoint, maxPoint);
      bend(prog, s);
      for (const [name, offset] of [['aStar', 0], ['aMore', 16], ['aKind', 32]]) { gl.enableVertexAttribArray(prog.a[name]); gl.vertexAttribPointer(prog.a[name], 4, gl.FLOAT, false, 48, offset); }
      gl.drawArrays(gl.POINTS, from, to - from);
    }

    if (s.strokeCount > 0) {
      gl.useProgram(streak.p);
      gl.uniform2f(streak.u.uSize, width, height);
      gl.bindBuffer(gl.ARRAY_BUFFER, strokes);
      gl.bufferData(gl.ARRAY_BUFFER, s.strokes.subarray(0, s.strokeCount * 42), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(streak.a.aAt); gl.vertexAttribPointer(streak.a.aAt, 2, gl.FLOAT, false, 28, 0);
      gl.enableVertexAttribArray(streak.a.aLook); gl.vertexAttribPointer(streak.a.aLook, 4, gl.FLOAT, false, 28, 8);
      gl.enableVertexAttribArray(streak.a.aRatio); gl.vertexAttribPointer(streak.a.aRatio, 1, gl.FLOAT, false, 28, 24);
      gl.drawArrays(gl.TRIANGLES, 0, s.strokeCount * 6);
    }
  }

  /** The brightest the dust gets right now, as a relative luminance (0 to 1) with the sky's own dark under it: for the tests. */
  function peak() {
    if (!dustW) return 0;
    const px = new Uint8Array(dustW * dustH * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, dustBuf);
    gl.readPixels(0, 0, dustW, dustH, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    let most = 0;
    for (let i = 0; i < px.length; i += 4) {
      const l = 0.2126 * lin(0.0078 + px[i] / 1020) + 0.7152 * lin(0.0039 + px[i + 1] / 1020) + 0.0722 * lin(0.0235 + px[i + 2] / 1020);
      if (l > most) most = l;
    }
    return most;
  }
  return { draw, peak, count: () => count };
}

const OPTIONS = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' };
const HANDOVER = 'zc-sky', FRESH = 5000;   // where one page leaves the sky for the next, and for how long (ms) it is worth taking
const REST = 30;                           // milliseconds between frames when nothing is asking for more
const OFF = [0, 0, 1, 0];
const RING = 2.3;                           // seconds a ring of light takes to roll out of sight
const PACE = { slow: 230, fast: 470 }, TAIL = { short: 90, long: 210 };   // a shooting star: pixels a second, and the length of its tail
const STROKES = 40;                        // shooting stars and sparks drawn at once, at most
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Starts the sky on `canvas`. Returns its handles (see the top of this file): { stop, well, zoom } as ever, and
 * { pulse, shoot, meteors, take, skip, peek } with the living sky.
 * Falls back to the still picture (body class "no-webgl") when WebGL is missing or reduced motion is on; every
 * handle is still there and simply does nothing.
 * canvas.dataset.running is "1" while it is drawing and "0" while it rests.
 */
export function mountSpace(canvas) {
  const started = Date.now();   // before the shaders are built, which can take a while on a cold start
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const off = [];
  const listen = (target, type, fn, options) => { target.addEventListener(type, fn, options); off.push(() => target.removeEventListener(type, fn, options)); };
  let frame = 0, stopped = false, paint = null, gl = null, covered = false;
  let width = 0, height = 0, scale = 1, clock = 0, last = 0, drawn = -1e9, lastY = -1, onScreen = true;
  let carry = 0;   // how far the stars had already drifted (in the shader's "lift") on the page this one was reached from
  const fx = { well: [0, 0, 1, 0], zoom: [0, 0, 1, 1] };
  let moved = false, busy = false;   // a handle changed since the last frame / something is still moving: draw every frame
  let warp = 0;
  const touch = { x: 0, y: 0, tx: 0, ty: 0, s: 0, ts: 0, r: 130, at: 0, down: false };
  const rings = [{ x: 0, y: 0, t: -1, s: 0 }, { x: 0, y: 0, t: -1, s: 0 }];
  let nextRing = 0;
  const flying = [];   // shooting stars and sparks: { id, x, y, vx, vy, len, wide, age, life, gold, spark }
  let ids = 0, nextStar = 0;
  const strokes = new Float32Array(STROKES * 42);

  const well = (x, y, radius, strength) => { fx.well = [x, y, Math.max(1, radius), strength]; moved = true; };
  const zoom = (x, y, sx = 1, sy = 1) => { fx.zoom = [x, y, sx, sy]; moved = true; };
  const pulse = (x, y, strength = 1) => {
    const ring = rings[nextRing]; nextRing = 1 - nextRing;
    ring.x = x; ring.y = y; ring.t = 0; ring.s = strength; moved = true;
  };
  /** A shooting star. Without a place it comes in over the top half of the window and falls gently across it. */
  function shoot({ x, y, angle, speed, life, gold = false } = {}) {
    if (!paint || meteors().length >= 8) return 0;
    room(1);
    const reach = Math.hypot(width, height), fall = 0.2 + Math.random() * 0.36;   // a shallow fall, to the right or to the left
    const turn = angle ?? (Math.random() < 0.5 ? fall : Math.PI - fall);
    const v = speed ?? clamp(reach * 0.27, PACE.slow, PACE.fast) * (0.85 + Math.random() * 0.3);
    const going = Math.cos(turn) >= 0 ? 1 : -1;
    const star = {
      id: ++ids, gold: !!gold, spark: false, age: 0, life: life ?? 2.0 + Math.random() * 0.7,
      x: x ?? (going > 0 ? -0.05 + Math.random() * 0.5 : 0.55 + Math.random() * 0.5) * width,
      y: y ?? (0.05 + Math.random() * 0.4) * height,
      vx: Math.cos(turn) * v, vy: Math.sin(turn) * v, len: clamp(v * 0.44, TAIL.short, TAIL.long), wide: 6,
    };
    flying.push(star); moved = true;
    return star.id;
  }
  /** Makes room for `n` more strokes: the oldest sparks go first (a shooting star is never dropped for a spark). */
  const room = (n) => { while (flying.length + n > STROKES) { const old = flying.findIndex((m) => m.spark); if (old < 0) break; flying.splice(old, 1); } };
  const meteors = () => flying.filter((m) => !m.spark && m.age < m.life).map((m) => ({ id: m.id, x: m.x, y: m.y, vx: m.vx, vy: m.vy, gold: m.gold }));
  /** Catches a shooting star: it stops where it is and breaks into sparks. */
  function take(id) {
    const i = flying.findIndex((m) => m.id === id && !m.spark && m.age < m.life);
    if (i < 0) return null;
    const [star] = flying.splice(i, 1);
    room(12);
    for (let n = 0; n < 12; n++) {
      const turn = (n / 12) * 6.283 + Math.random() * 0.5, v = 110 + Math.random() * 190;
      flying.push({ id: ++ids, gold: star.gold, spark: true, age: 0, life: 0.45 + Math.random() * 0.4, x: star.x, y: star.y, vx: Math.cos(turn) * v + star.vx * 0.18, vy: Math.sin(turn) * v + star.vy * 0.18, len: 12 + Math.random() * 14, wide: 3.2 });
    }
    pulse(star.x, star.y, star.gold ? 0.75 : 0.5);
    return { x: star.x, y: star.y, gold: star.gold };
  }
  /** Moves the sky on as if `seconds` had passed: its clock, and whatever is flying or rolling out. No shooting star is sent meanwhile. */
  const skip = (seconds) => { nextStar += seconds; for (let left = seconds; left > 0; left -= 0.05) advance(Math.min(0.05, left)); drawn = -1e9; moved = true; };
  const peek = () => ({ clock, running: frame !== 0, stars: paint?.count() ?? 0, meteors: meteors().length, well: fx.well[3], lens: touch.s, warp, nebula: paint?.peak() ?? 0 });
  const api = { stop, well, zoom, pulse, shoot, meteors, take, skip, peek };
  canvas.sky = api;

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
  if (calm.matches) { fallback(); return api; }
  try { gl = canvas.getContext('webgl', OPTIONS) || canvas.getContext('experimental-webgl', OPTIONS); } catch { gl = null; }
  paint = gl && painter(gl);
  if (!paint) { fallback(); return api; }

  function size() {
    const box = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(box.width)), h = Math.max(1, Math.round(box.height));
    if (w === width && h === height) return;
    width = w; height = h;
    scale = Math.max(0.75, Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2.4e6 / (w * h))));
    canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
    drawn = -1e9;
  }
  /** Everything the painter needs for this moment. */
  function scene(lift, noise) {
    const reach = Math.hypot(width, height);
    const ringOf = (ring) => (ring.t < 0 ? OFF : [ring.x, ring.y, (1 - (1 - ring.t / RING) ** 1.5) * reach, ring.s * (1 - ring.t / RING) ** 1.5]);
    // The pointer's own well steps back while a page is holding one of its own.
    const mine = fx.well[3] !== 0 ? 0 : touch.s;
    let n = 0;
    for (const m of flying) {
      if (n >= STROKES) break;
      const v = Math.hypot(m.vx, m.vy) || 1, dx = m.vx / v, dy = m.vy / v, p = m.age / m.life;
      const alpha = m.spark ? (1 - p) ** 1.5 : Math.min(1, p / 0.12) * Math.min(1, (1 - p) / 0.25);
      const len = m.spark ? m.len * (0.4 + 0.6 * (1 - p)) : m.len * Math.min(1, p / 0.2 + 0.15), w = m.wide, ratio = len / w;
      const tx = m.x - dx * len, ty = m.y - dy * len, hx = m.x + dx * w, hy = m.y + dy * w, nx = -dy * w, ny = dx * w, far = 1 + 1 / ratio;
      const corners = [[tx + nx, ty + ny, 0, 1], [tx - nx, ty - ny, 0, -1], [hx + nx, hy + ny, far, 1], [hx + nx, hy + ny, far, 1], [tx - nx, ty - ny, 0, -1], [hx - nx, hy - ny, far, -1]];
      corners.forEach(([cx, cy, u, side], c) => { strokes.set([cx, cy, u, side, m.gold ? 1 : 0, alpha, ratio], n * 42 + c * 7); });
      n++;
    }
    return {
      width, height, scale, time: clock, lift, noise, warp,
      well: fx.well, zoom: fx.zoom, touch: mine > 0.001 ? [touch.x, touch.y, touch.r, mine] : OFF,
      pulseA: ringOf(rings[0]), pulseB: ringOf(rings[1]), strokes, strokeCount: n,
    };
  }
  /** Moves everything in the sky on by `dt` seconds. `speed` is how fast the page is scrolling, in pixels a second. */
  function advance(dt, speed = 0, now = performance.now()) {
    clock += dt;
    // A fast scroll stretches the stars along the way it is going, and lets go when it stops.
    warp += (clamp(speed * 0.008, -9, 9) - warp) * (1 - Math.exp(-dt * 9));
    if (Math.abs(warp) < 0.04) warp = 0;
    // The pointer's well follows the pointer, and fades a moment after it stops.
    if (touch.ts > 0 && !touch.down && now - touch.at > 1100) touch.ts = 0;
    touch.x += (touch.tx - touch.x) * (1 - Math.exp(-dt * 14)); touch.y += (touch.ty - touch.y) * (1 - Math.exp(-dt * 14));
    touch.s += (touch.ts - touch.s) * (1 - Math.exp(-dt * (touch.ts > touch.s ? 7 : 3)));
    if (Math.abs(touch.ts - touch.s) < 0.002) touch.s = touch.ts;
    for (const ring of rings) if (ring.t >= 0) { ring.t += dt; if (ring.t >= RING) ring.t = -1; }
    // Shooting stars: one now and then, by the sky's own clock (so none are saved up while the tab is hidden).
    if (clock >= nextStar) { if (nextStar > 0) shoot({ gold: Math.random() < 0.08 }); nextStar = clock + (nextStar > 0 ? 14 + Math.random() * 16 : 5 + Math.random() * 4); }
    for (let i = flying.length - 1; i >= 0; i--) {
      const m = flying[i];
      m.age += dt; m.x += m.vx * dt; m.y += m.vy * dt;
      if (m.spark) { m.vx *= Math.exp(-dt * 2.4); m.vy = m.vy * Math.exp(-dt * 2.4) + 160 * dt; }
      if (m.age >= m.life || m.x < -260 || m.x > width + 260 || m.y > height + 260) flying.splice(i, 1);
    }
    busy = flying.length > 0 || rings.some((ring) => ring.t >= 0) || warp !== 0 || touch.s !== touch.ts || (touch.s > 0 && (Math.abs(touch.tx - touch.x) > 0.3 || Math.abs(touch.ty - touch.y) > 0.3));
  }
  function tick(now) {
    frame = requestAnimationFrame(tick);
    const y = window.scrollY;
    if (y === lastY && !moved && !busy && now - drawn < REST) return;   // at rest, every other frame is plenty
    const dt = Math.min(100, now - (last || now)) / 1000;
    last = now;
    advance(dt, lastY < 0 || dt <= 0 ? 0 : (y - lastY) / dt, now);
    drawn = now; lastY = y; moved = false;
    paint.draw(scene(carry + y * 0.06, 1.6));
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
      nextStar = clock + 5 + Math.random() * 6;
      last = 0; drawn = -1e9;
      return true;
    } catch { return false; }
  }
  function run() {
    const should = !stopped && paint && !document.hidden && onScreen && !covered;
    if (should && !frame) { last = 0; lastY = -1; frame = requestAnimationFrame(tick); }
    if (!should && frame) { cancelAnimationFrame(frame); frame = 0; }
    canvas.dataset.running = frame ? '1' : '0';
  }

  size();
  if (adopt(true)) {
    // Arriving from another page of the site: the sky is there in the first frame, where it was, instead of fading up from black.
    canvas.style.transition = 'none';
    paint.draw(scene(carry + window.scrollY * 0.06, 1.6));
    canvas.dataset.ready = '1'; canvas.dataset.adopted = '1';
  }
  listen(window, 'pagehide', hand);
  listen(window, 'pageshow', (e) => { if (e.persisted) adopt(); });   // back to a page the browser kept whole
  listen(window, 'resize', size);
  listen(document, 'visibilitychange', run);
  listen(calm, 'change', () => { if (calm.matches) fallback(); });
  // The graphics chip took the drawing context away (it does, on a phone with many tabs): the still picture stands
  // in, and the sky is built again when the context comes back.
  listen(canvas, 'webglcontextlost', (e) => { e.preventDefault(); paint = null; flying.length = 0; document.body.classList.add('no-webgl'); run(); });
  listen(canvas, 'webglcontextrestored', () => {
    paint = painter(gl);
    if (!paint) { fallback(); return; }
    document.body.classList.remove('no-webgl');
    drawn = -1e9; run();
  });
  // The pointer, or a finger, is something heavy. (Touch events, not pointer events: they keep coming while the page scrolls.)
  const lean = (x, y, strength, radius) => {
    if (touch.s === 0 && touch.ts === 0) { touch.x = x; touch.y = y; }
    touch.tx = x; touch.ty = y; touch.ts = strength; touch.r = radius; touch.at = performance.now(); moved = true;
  };
  listen(window, 'pointermove', (e) => { if (e.pointerType !== 'touch') lean(e.clientX, e.clientY, 0.13, 130); }, { passive: true });
  listen(document.documentElement, 'pointerleave', () => { touch.ts = 0; moved = true; }, { passive: true });
  const finger = (e) => { const t = e.touches[0]; if (t) { touch.down = true; lean(t.clientX, t.clientY, 0.2, 150); } };
  listen(window, 'touchstart', finger, { passive: true });
  listen(window, 'touchmove', finger, { passive: true });
  for (const type of ['touchend', 'touchcancel']) listen(window, type, (e) => { if (!e.touches.length) { touch.down = false; touch.ts = 0; moved = true; } }, { passive: true });
  if ('IntersectionObserver' in window) {
    const watch = new IntersectionObserver((entries) => { onScreen = entries.at(-1).isIntersecting; run(); });
    watch.observe(canvas); off.push(() => watch.disconnect());
  }
  // The phone menu is a sheet over the whole page: nothing of the sky shows, so nothing is drawn.
  const root = document.documentElement;
  const veil = new MutationObserver(() => { const now = root.classList.contains('menu-open'); if (now !== covered) { covered = now; run(); } });
  veil.observe(root, { attributes: true, attributeFilter: ['class'] }); off.push(() => veil.disconnect());
  run();
  return api;
}

/**
 * One frame of the sky on a canvas of its own, for tools/sky.mjs to save as the still picture. Null without WebGL.
 * `time` and `lift` choose the moment (the still picture is the sky at the start of its clock).
 */
export function renderStill(width, height, { time = 0, lift = 0, scale = 1 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
  const gl = canvas.getContext('webgl', { ...OPTIONS, preserveDrawingBuffer: true });
  const paint = gl && painter(gl);
  if (!paint) return null;
  // A little noise, or the dark fades band once it is a JPEG.
  paint.draw({ width, height, scale, time, lift, noise: 2.2, warp: 0, well: OFF, touch: OFF, zoom: [0, 0, 1, 1], pulseA: OFF, pulseB: OFF, strokes: null, strokeCount: 0 });
  return canvas;
}
