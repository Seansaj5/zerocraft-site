// The wordmark at the top of the home page, and the light around it.
//
// At rest it is the page's own <h1>: real text, as sharp as text gets, and nothing is being drawn for it.
// Around three moments one small WebGL canvas, laid exactly over the letters, takes over and then hands back:
//
//   arriving   there is a singularity where the wordmark will be: a dark point with a ring of stars turning round
//              it, and the sky's own stars drawn in. Then it lets go: the ring bursts outward, past the shapes of
//              the letters and back into them, a ring of light rolls out across the sky, and the tagline resolves;
//   near it    the pointer (or a finger, or the phone's tilt if you turn that on) is something heavy: the letters'
//              edges and the stars behind them bend round it, with a fringe of the brand's light where they bend
//              most, and a glint follows it along the planet's rim. Pressing makes it heavier;
//   a tap      "decides": a ring of light rolls out through the letters, two glints run away along the rim, and
//              the tagline resolves again;
//   a hold     press and hold on the wordmark and it collapses into a singularity under your finger (the letters
//              wind in and come apart into stars, and the sky is drawn in after them). Let go, and it bursts back.
//
// A press that something else on the page has taken (a caught shooting star, the planet) carries `zcTaken`, and is
// left alone here.
//
// The canvas draws the letters from the same font at the places the browser put them (it measures the <h1>), so
// the hand-over cannot be seen. If it cannot match them (no WebGL, the font did not load, the measurements
// disagree) the <h1> simply stays: the rim glint and the tagline still answer. With reduced motion nothing moves:
// the still, finished wordmark.
//
// Cheap on a phone: one canvas only as tall as the wordmark, at most 3x and 2.6 million pixels, drawn only while
// something is changing, never while the arrival is off screen.

const VERT = `
attribute vec2 aPos;
uniform vec2 uRes;
varying vec2 vAt;
void main() {
  vAt = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5) * uRes;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;
// What the well and the rings do to a point. `from` is for the picture (where the light at p comes from),
// `to` is for a speck of dust (where it is pushed to).
const BEND = `
uniform vec4 uWell;
uniform vec4 uRingA;
uniform vec4 uRingB;
uniform vec4 uHole;    // the singularity: x, y, how collapsed (1 is all the way; below 0 it is bursting out past its place), its turn
uniform vec2 uCore;    // the radius of the ring of stars round it, and how much of it shows (0 to 1)
float wave(vec2 p, vec4 ring) {
  float wide = 22.0 + ring.z * 0.07;
  float b = (length(p - ring.xy) - ring.z) / wide;
  return exp(-b * b) * ring.w;
}
vec2 push(vec2 p, float k) {
  vec2 d = p - uWell.xy;
  vec2 by = d * (uWell.w * k) * exp(-dot(d, d) / (2.0 * uWell.z * uWell.z));   // strongest one radius out, gone by three
  vec2 a = p - uRingA.xy, b = p - uRingB.xy;
  by += a / (length(a) + 0.001) * wave(p, uRingA) * 22.0 * k;
  by += b / (length(b) + 0.001) * wave(p, uRingB) * 22.0 * k;
  return by;
}`;
const INK_FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vAt;
uniform sampler2D uInk;
uniform vec2 uRes;
uniform vec2 uGrad;
${BEND}
float ink(vec2 q) { return texture2D(uInk, q / uRes).a; }
void main() {
  // The singularity: the letters are drawn in towards it, wound round it as they go, and come apart.
  vec2 at = vAt;
  float c = uHole.z, far = length(vAt - uHole.xy);
  if (c != 0.0) {
    vec2 hv = vAt - uHole.xy;
    float turn = c * abs(c) * 2.4 * exp(-far / (uRes.y * 0.9)), cs = cos(turn), sn = sin(turn);
    at = uHole.xy + vec2(hv.x * cs - hv.y * sn, hv.x * sn + hv.y * cs) * (1.0 + 5.0 * c * abs(c));
  }
  vec2 by = push(at, 1.0);
  vec2 q = at - by;
  float a0 = ink(q), a1 = ink(at - by * 1.2), a2 = ink(at - by * 0.8);
  // The fill of the <h1>: white, down to lilac, down to a dusk violet at the feet of the letters.
  float g = clamp((q.y - uGrad.x) / (uGrad.y - uGrad.x), 0.0, 1.0);
  vec3 mid = vec3(0.851, 0.804, 0.953);
  vec3 fill = g < 0.3 ? vec3(1.0) : (g < 0.78 ? mix(vec3(1.0), mid, (g - 0.3) / 0.48) : mix(mid, vec3(0.561, 0.482, 0.741), (g - 0.78) / 0.22));
  // Collapsed, the letters are gone (they are the ring of stars now); coming back they are white-hot for a moment.
  float lit = 1.0 - smoothstep(0.2, 0.78, c);
  float hot = min(1.0, lit * (1.0 - lit) * 4.0 + max(0.0, -c) * 3.0);
  vec3 col = mix(fill, vec3(1.0, 0.93, 0.98), hot) * a0 * lit;
  float alpha = a0 * lit;
  // Where the bend is strong the edges split into the two colours of the brand's light.
  float pink = max(a1 - a0, 0.0) * lit, violet = max(a2 - a0, 0.0) * lit;
  col += vec3(1.0, 0.45, 0.85) * pink * 0.75 + vec3(0.62, 0.3, 1.0) * violet * 0.75;
  alpha += (pink + violet) * 0.5;
  // The rings themselves: a thin breath of light.
  // (Faded out towards the top and bottom of the canvas, so its edges never show.)
  float glow = (wave(vAt, uRingA) + wave(vAt, uRingB)) * smoothstep(0.0, 0.3, vAt.y / uRes.y) * smoothstep(0.0, 0.3, 1.0 - vAt.y / uRes.y);
  col += vec3(1.0, 0.72, 0.93) * glow * 0.15;
  alpha += glow * 0.15;
  if (c > 0.0) {
    // The point itself: nothing, not even the sky behind it, and a thin ring of light where the last of it bends round.
    float show = smoothstep(0.12, 0.7, c) * uCore.y;
    float dark = (1.0 - smoothstep(uCore.x * 0.26, uCore.x * 0.40, far)) * show;
    float rim = (far - uCore.x * 0.43) / (uCore.x * 0.075);
    float halo = exp(-rim * rim) * show;
    col = col * (1.0 - dark) + vec3(1.0, 0.82, 0.96) * halo * 0.6;
    alpha = max(alpha * (1.0 - dark), dark) + halo * 0.45;
  }
  gl_FragColor = vec4(col, min(alpha, 1.0));
}`;
const DUST_VERT = `
attribute vec4 aSpot;
attribute vec3 aSeed;
uniform vec2 uRes;
uniform float uPx;
uniform float uTime;
uniform float uStir;
${BEND}
varying vec4 vColor;
void main() {
  // Each speck belongs somewhere inside a letter. The singularity winds it in to a ring (seen at a slant, so an
  // ellipse) and turns it there; let go, it is thrown out past its place and falls back to it.
  vec2 p = aSpot.xy;
  float c = uHole.z, held = 0.0;
  if (c != 0.0) {
    vec2 hv = p - uHole.xy;
    float hd = length(hv), part = clamp(abs(c) * 1.3 - aSeed.x * 0.3, 0.0, 1.0);
    float e = sign(c) * part * part * (3.0 - 2.0 * part), in_ = max(e, 0.0);
    float r = hd + (uCore.x * (0.62 + 0.8 * aSeed.y) - hd) * e;
    float ang = atan(hv.y, hv.x) + e * (2.2 + 2.6 * aSeed.x) + uHole.w * (0.7 + 1.2 * aSeed.y) * in_;
    p = uHole.xy + vec2(cos(ang), sin(ang) * mix(1.0, 0.36, in_)) * r;
    held = smoothstep(0.0, 0.3, abs(c)) * (0.4 + 0.6 * aSeed.x) * uCore.y;
  }
  vec2 by = push(p, 1.0);
  p += by * (1.1 + aSeed.x * 1.9);
  gl_Position = vec4(p.x / uRes.x * 2.0 - 1.0, 1.0 - p.y / uRes.y * 2.0, 0.0, 1.0);
  // (Faded out towards the top and bottom of the canvas, so its edges never show.)
  float falling = held * smoothstep(0.0, 0.1, p.y / uRes.y) * smoothstep(0.0, 0.1, 1.0 - p.y / uRes.y);
  // Stirred: only some of the dust comes loose, and only where the bend is.
  float stirred = clamp(length(by) / 12.0, 0.0, 1.0) * uStir * step(0.5, fract(aSeed.x * 7.0)) * (0.5 + 0.5 * sin(aSeed.z + uTime * (2.0 + aSeed.x * 4.0)));
  float a = max(falling, stirred * 0.8);
  gl_PointSize = (1.3 + aSeed.x * 1.9) * uPx * (1.0 + 0.4 * held);
  vec3 tint = aSeed.z < 0.8 ? vec3(1.0, 0.79, 0.94) : (aSeed.z < 2.0 ? vec3(0.8, 0.74, 1.0) : vec3(1.0));
  tint = mix(tint, vec3(1.0, 0.9, 0.97), held * 0.5);
  vColor = vec4(tint * a, a);
}`;
const DUST_FRAG = `
precision mediump float;
varying vec4 vColor;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vColor * clamp(1.25 - r * 1.25, 0.0, 1.0);
}`;

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const WAIT = 560;        // milliseconds the singularity turns before it lets go, when the page arrives
const BURST = 0.95;      // seconds for a burst to settle back into the letters
const HOLD = 220;        // milliseconds a press must rest on the wordmark before it starts to collapse
const HELD = 'zerocraft.held';   // localStorage: the player has collapsed the wordmark once, so the hint is not shown again
const DRAWN_AT = 192;    // the letters are drawn at this size and scaled: big enough that the font's display cut is used

/**
 * Starts the arrival's wordmark. `sky` is what js/space.js's mountSpace returned (its well bends the stars).
 * Sets data-hero on the section: "ink" while the canvas can draw the letters, otherwise "plain" and why.
 */
export function mountHero(section, { sky } = {}) {
  const h1 = section?.querySelector('[data-wordmark]');
  if (!section || !h1) return;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const copy = h1.parentElement, horizon = section.querySelector('.horizon'), planet = section.querySelector('.planet');
  const glint = section.querySelector('[data-glint]'), said = section.querySelector('[data-tagline]'), tiltButton = section.querySelector('[data-tilt]'), hint = section.querySelector('[data-hint]');
  const plain = (why) => { section.dataset.hero = `plain: ${why}`; section.classList.remove('intro', 'inked', 'speak'); section.classList.add('settled'); };
  if (calm.matches) { plain('reduced motion'); return; }

  // ---- state ----
  let canvas = null, gl = null, ink = null, dust = null, quad = null, points = null, texture = null, count = 0;
  let box = { w: 0, h: 0, px: 1, grad: [0, 1], size: 100, top: 0 };
  let frame = 0, last = 0, clock = 0, seen = true, built = false, introAt = -1, introDone = false, rebuild = 0;
  const well = { x: 0, y: 0, tx: 0, ty: 0, s: 0, ts: 0, cx: 0, cy: 0, on: false };   // x, y in the canvas; cx, cy in the window
  const rings = [{ x: 0, y: 0, t: -1 }, { x: 0, y: 0, t: -1 }];
  let nextRing = 0, press = null, tilting = false;
  // The singularity. x, y in the canvas; cx, cy in the window. c is how collapsed it is; mode is 'in' while it is held, 'out' while it bursts.
  const hole = { x: 0, y: 0, cx: 0, cy: 0, c: 0, mode: '', t: 0, from: 0, spin: 0, show: 1 };

  // ---- the tagline, a letter at a time ----
  // Its letters are wrapped once, here, and stay wrapped: resolving is only an animation started again.
  if (said) {
    const walker = document.createTreeWalker(said, NodeFilter.SHOW_TEXT), texts = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) texts.push(node);
    let i = 0;
    for (const node of texts) {
      node.replaceWith(...[...node.textContent].map((ch) => {
        if (/\s/.test(ch)) return document.createTextNode(ch);
        const span = document.createElement('span');
        span.className = 'l'; span.style.setProperty('--i', String(i++)); span.textContent = ch;
        return span;
      }));
    }
  }
  function resolve() {
    if (!said) return;
    said.classList.remove('resolving'); void said.offsetWidth; said.classList.add('resolving');
  }

  // ---- the rim ----
  const rimAngle = (clientX) => {
    const r = (planet?.offsetWidth ?? 0) / 2, mid = section.getBoundingClientRect().left + section.clientWidth / 2;
    return r > 0 ? Math.asin(clamp((clientX - mid) / r, -0.7, 0.7)) * 180 / Math.PI : 0;
  };
  function runners(clientX) {
    if (!horizon || !glint) return;
    const from = rimAngle(clientX);
    for (const dir of [-1, 1]) {
      const run = document.createElement('div');
      run.className = 'glint run';
      run.style.setProperty('--from', `${from.toFixed(2)}deg`);
      run.style.setProperty('--to', `${(from + dir * 34).toFixed(2)}deg`);
      run.addEventListener('animationend', () => run.remove());
      horizon.append(run);
      setTimeout(() => run.remove(), 2000);
    }
  }

  // ---- the canvas ----
  function shader(type, source) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source); gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  }
  function program(vert, frag, uniforms, attributes) {
    const v = shader(gl.VERTEX_SHADER, vert), f = shader(gl.FRAGMENT_SHADER, frag);
    if (!v || !f) return null;
    const p = gl.createProgram();
    gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
    return { p, u: Object.fromEntries(uniforms.map((n) => [n, gl.getUniformLocation(p, n)])), a: Object.fromEntries(attributes.map((n) => [n, gl.getAttribLocation(p, n)])) };
  }
  function start() {
    canvas = document.createElement('canvas');
    canvas.className = 'ink'; canvas.setAttribute('aria-hidden', 'true');
    // Sized before the context is made: resizing a live drawing buffer is a round trip to the graphics process,
    // and where that process is slow (software drawing) the page would wait on it.
    const fit = measure();
    if (fit) { canvas.width = fit.cw; canvas.height = fit.ch; }
    try { gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' }); } catch { gl = null; }
    if (!gl) return 'no WebGL';
    ink = program(VERT, INK_FRAG, ['uRes', 'uInk', 'uGrad', 'uWell', 'uRingA', 'uRingB', 'uHole', 'uCore'], ['aPos']);
    dust = program(DUST_VERT, DUST_FRAG, ['uRes', 'uPx', 'uTime', 'uStir', 'uWell', 'uRingA', 'uRingB', 'uHole', 'uCore'], ['aSpot', 'aSeed']);
    if (!ink || !dust) return 'the shaders did not compile';
    quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    points = gl.createBuffer();
    texture = gl.createTexture();
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); sleep(); canvas.remove(); built = false; gl = null; plain('the drawing context was lost'); });
    copy.insertBefore(canvas, h1);
    return '';
  }

  /** Where the canvas goes and how big it is: the width of the copy, the height of the <h1> and room around it. */
  function measure() {
    const style = getComputedStyle(h1), size = parseFloat(style.fontSize);
    const pad = Math.round(Math.min(150, Math.max(40, size * 0.62)));
    const copyBox = copy.getBoundingClientRect(), hBox = h1.getBoundingClientRect();
    const w = Math.round(copyBox.width), h = Math.round(hBox.height + pad * 2), top = hBox.top - copyBox.top - pad;
    if (w < 50 || hBox.height < 10) return null;
    const px = Math.max(1, Math.min(window.devicePixelRatio || 1, 3, Math.sqrt(2.6e6 / (w * h)), 4096 / w));
    return { style, size, copyBox, hBox, w, h, top, px, cw: Math.round(w * px), ch: Math.round(h * px) };
  }

  /** Measures the <h1> and draws its letters, where the browser put them, into the texture; picks the dust's places. */
  function build() {
    if (!gl) return 'no WebGL';
    const fit = measure();
    if (!fit) return 'nothing to measure';
    const { style, size, copyBox, hBox, w, h, top, px } = fit;
    canvas.style.top = `${top.toFixed(2)}px`; canvas.style.height = `${h}px`;
    if (canvas.width !== fit.cw) canvas.width = fit.cw;
    if (canvas.height !== fit.ch) canvas.height = fit.ch;

    // Every letter, and the baseline of the word it is in.
    const words = h1.children.length ? [...h1.children] : [h1], letters = [];
    for (const wordEl of words) {
      const probe = document.createElement('span');
      probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
      wordEl.append(probe);
      const base = probe.getBoundingClientRect().bottom - copyBox.top - top;
      probe.remove();
      const walker = document.createTreeWalker(wordEl, NodeFilter.SHOW_TEXT), range = document.createRange();
      let first = null, lastBox = null, text = '';
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (let i = 0; i < node.length; i++) {
          range.setStart(node, i); range.setEnd(node, i + 1);
          const r = range.getBoundingClientRect();
          if (!r.width) continue;
          letters.push({ ch: node.data[i], x: r.left - copyBox.left, y: base });
          first ??= r; lastBox = r; text += node.data[i];
        }
      }
      wordEl.normalize();
      if (first) words[words.indexOf(wordEl)] = { text, width: lastBox.right - first.left };
    }
    if (!letters.length) return 'no letters';

    const k = size / DRAWN_AT, art = document.createElement('canvas');
    art.width = canvas.width; art.height = canvas.height;
    const ctx = art.getContext('2d', { willReadFrequently: true });
    ctx.font = `${style.fontStyle} ${style.fontWeight} ${DRAWN_AT}px ${style.fontFamily}`;
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.fillStyle = '#fff';
    // The same letters at the same widths, or the hand-over would show: check against what the page measured.
    const spacing = parseFloat(style.letterSpacing) || 0;
    for (const wordInfo of words) {
      if (!wordInfo.text) continue;
      const mine = ctx.measureText(wordInfo.text).width * k + spacing * wordInfo.text.length;
      if (Math.abs(mine - wordInfo.width) > Math.max(2, wordInfo.width * 0.02)) return `the canvas sets "${wordInfo.text}" ${Math.round(mine)} px wide, the page ${Math.round(wordInfo.width)}`;
    }
    ctx.setTransform(px * k, 0, 0, px * k, 0, 0);
    for (const l of letters) ctx.fillText(l.ch, l.x / k, l.y / k);

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, art);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    // Dust: places inside the letters, read from the picture just drawn.
    const data = ctx.getImageData(0, 0, art.width, art.height).data, inside = [];
    const stride = Math.max(1, Math.round(px * Math.max(1, size / 90)));
    for (let y = 0; y < art.height; y += stride) for (let x = 0; x < art.width; x += stride) if (data[(y * art.width + x) * 4 + 3] > 140) inside.push(x / px, y / px);
    let seed = 11;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    count = Math.round(clamp(inside.length / 2, 300, w < 700 ? 1500 : 2600));
    const spots = new Float32Array(count * 7), have = inside.length / 2;
    for (let i = 0; i < count; i++) {
      const pick = Math.floor(rand() * have) * 2, o = i * 7;
      const hx = inside[pick] + (rand() - 0.5) * stride / px, hy = inside[pick + 1] + (rand() - 0.5) * stride / px;
      spots[o] = hx; spots[o + 1] = hy; spots[o + 2] = 0; spots[o + 3] = 0;
      spots[o + 4] = rand(); spots[o + 5] = rand(); spots[o + 6] = rand() * 6.2832;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, points); gl.bufferData(gl.ARRAY_BUFFER, spots, gl.STATIC_DRAW);

    // The gradient of the fill runs over the <h1>'s own box.
    box = { w, h, px, size, top, grad: [hBox.top - copyBox.top - top, hBox.bottom - copyBox.top - top] };
    built = true;
    return '';
  }

  const coreSize = () => Math.min(64, Math.max(24, box.size * 0.36));   // the radius of the ring of stars, in CSS pixels
  function paint(stir) {
    const ringOf = (ring) => {
      if (ring.t < 0) return [0, 0, 0, 0];
      const p = ring.t / 1.25, reach = Math.hypot(box.w, box.h);
      return [ring.x, ring.y, (1 - (1 - p) ** 2.2) * reach, (1 - p) ** 1.6];
    };
    const a = ringOf(rings[0]), b = ringOf(rings[1]);
    const wellNow = [well.x, well.y, Math.min(150, Math.max(62, box.size * 0.66)), well.s * 0.24];
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    const holeNow = [hole.x, hole.y, hole.c, hole.spin], core = [coreSize(), hole.show];
    {
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(ink.p);
      gl.uniform2f(ink.u.uRes, box.w, box.h); gl.uniform2f(ink.u.uGrad, box.grad[0], box.grad[1]);
      gl.uniform4fv(ink.u.uWell, wellNow); gl.uniform4fv(ink.u.uRingA, a); gl.uniform4fv(ink.u.uRingB, b); gl.uniform4fv(ink.u.uHole, holeNow); gl.uniform2fv(ink.u.uCore, core);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texture); gl.uniform1i(ink.u.uInk, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.enableVertexAttribArray(ink.a.aPos); gl.vertexAttribPointer(ink.a.aPos, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    if (hole.c !== 0 || stir > 0.01) {
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(dust.p);
      gl.uniform2f(dust.u.uRes, box.w, box.h); gl.uniform1f(dust.u.uPx, box.px); gl.uniform1f(dust.u.uTime, clock); gl.uniform1f(dust.u.uStir, stir);
      gl.uniform4fv(dust.u.uWell, wellNow); gl.uniform4fv(dust.u.uRingA, a); gl.uniform4fv(dust.u.uRingB, b); gl.uniform4fv(dust.u.uHole, holeNow); gl.uniform2fv(dust.u.uCore, core);
      gl.bindBuffer(gl.ARRAY_BUFFER, points);
      gl.enableVertexAttribArray(dust.a.aSpot); gl.vertexAttribPointer(dust.a.aSpot, 4, gl.FLOAT, false, 28, 0);
      gl.enableVertexAttribArray(dust.a.aSeed); gl.vertexAttribPointer(dust.a.aSeed, 3, gl.FLOAT, false, 28, 16);
      gl.drawArrays(gl.POINTS, 0, count);
    }
  }

  // ---- the loop: runs only while something is changing ----
  function tick(now) {
    frame = 0;
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now; clock += dt;
    let busy = false;

    // Arriving: the singularity turns for a moment, then lets go.
    if (!introDone && introAt >= 0) {
      const since = now - introAt;
      hole.show = clamp(since / 300);
      if (hole.mode === 'in' && since >= WAIT) burst(true);
      if (hole.mode === '' && since >= WAIT) { introDone = true; hole.show = 1; section.classList.remove('intro'); section.classList.add('settled'); showHint(); } else busy = true;
    }
    // The singularity: held, it deepens; let go, it swings out past nothing and settles.
    if (hole.mode === 'in') { hole.c += (1 - hole.c) * (1 - Math.exp(-dt * 3.2)); busy = true; }
    if (hole.mode === 'out') {
      hole.t += dt / BURST;
      hole.c = hole.from * Math.exp(-3.5 * hole.t) * Math.cos(5.2 * hole.t);
      if (hole.t > 0.3 && !section.classList.contains('speak')) { section.classList.add('speak'); resolve(); }
      if (hole.t >= 1) { hole.c = 0; hole.mode = ''; }
      busy = true;
    }
    if (hole.c !== 0) hole.spin += dt * (2.2 + 3 * Math.max(0, hole.c));

    // The well follows its target; pressing makes it heavier.
    const follow = 1 - Math.exp(-dt * 16), grow = 1 - Math.exp(-dt * (well.ts > well.s ? 9 : 4.5));
    well.x += (well.tx - well.x) * follow; well.y += (well.ty - well.y) * follow;
    well.s += (well.ts - well.s) * grow;
    if (Math.abs(well.ts - well.s) < 0.003) well.s = well.ts;
    if (well.s > 0 || well.ts > 0) busy = true;
    for (const ring of rings) if (ring.t >= 0) { ring.t += dt; if (ring.t > 1.25) ring.t = -1; else busy = true; }

    const active = well.s > 0 || rings.some((r) => r.t >= 0) || !introDone || hole.c !== 0;
    if (built) {
      if (active) {
        if (!section.classList.contains('inked')) section.classList.add('inked');
        paint(clamp(well.s * 1.4 + (rings.some((r) => r.t >= 0) ? 0.8 : 0)));
      } else {
        // Hand back to the <h1>.
        section.classList.remove('inked');
        gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      }
    }
    // The stars behind bend round the same point. (Sizes are in CSS pixels of the window.)
    // The singularity draws the stars in (and throws them back as it bursts).
    if (sky?.well) {
      if (hole.c !== 0) sky.well(hole.cx, hole.cy, Math.min(300, Math.max(150, box.size * 1.7)), hole.c > 0 ? -0.19 * hole.c * hole.show : -0.5 * hole.c);
      else sky.well(well.cx, well.cy, Math.min(260, Math.max(110, box.size * 1.25)), well.s * 0.3);
    }
    if (busy && seen && !document.hidden) frame = requestAnimationFrame(tick); else last = 0;
  }
  const wake = () => { if (!frame && seen) frame = requestAnimationFrame(tick); };
  function sleep() {
    cancelAnimationFrame(frame); frame = 0; last = 0;
    well.s = well.ts = 0; clearTimeout(press?.timer); press = null;
    hole.c = 0; hole.mode = ''; hole.show = 1; section.classList.remove('holding'); delete section.dataset.holding;
    for (const ring of rings) ring.t = -1;
    if (!introDone && introAt >= 0) { introDone = true; section.classList.remove('intro'); section.classList.add('settled', 'speak'); }
    section.classList.remove('inked');
    if (gl && canvas) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    sky?.well?.(0, 0, 1, 0);
    glint?.classList.remove('on');
  }

  // ---- the pointer ----
  function aim(clientX, clientY, strength) {
    const at = band();
    well.tx = clientX - at.left; well.ty = clientY - at.top; well.cx = clientX; well.cy = clientY;
    if (well.s === 0 && !well.on) { well.x = well.tx; well.y = well.ty; }
    well.on = true; well.ts = strength;
    if (glint) { glint.style.setProperty('--a', `${rimAngle(clientX).toFixed(2)}deg`); glint.classList.add('on'); }
    wake();
  }
  function release() {
    if (press?.holding) burst();
    clearTimeout(press?.timer);
    well.ts = 0; well.on = false; press = null; glint?.classList.remove('on'); wake();
  }
  /** Where the canvas is in the window (or the <h1>, if there is no canvas). */
  const band = () => (canvas?.isConnected ? canvas.getBoundingClientRect() : h1.getBoundingClientRect());
  /** The wordmark starts to fall in on a point of the window. */
  function collapse(clientX, clientY) {
    if (!built || !introDone) return false;
    const at = band(), hBox = h1.getBoundingClientRect(), keep = coreSize() * 0.5;
    hole.cx = clientX; hole.cy = clamp(clientY, hBox.top + keep, hBox.bottom - keep);   // kept inside the letters' own height, so the ring is never cut off
    hole.x = hole.cx - at.left; hole.y = hole.cy - at.top;
    if (hole.mode !== 'out') hole.c = Math.max(hole.c, 0);
    hole.mode = 'in'; hole.show = 1;
    section.classList.add('holding'); section.dataset.holding = '1';
    hint?.classList.remove('show');
    try { localStorage.setItem(HELD, '1'); } catch { /* private mode: the hint simply comes back next time */ }
    wake();
    return true;
  }
  /** It lets go: out past the letters and back into them, with a ring of light through the page and the sky. */
  function burst(arriving = false) {
    if (hole.mode !== 'in') return;
    hole.mode = 'out'; hole.from = Math.max(hole.c, 0.25); hole.t = 0;
    section.classList.remove('holding'); delete section.dataset.holding;
    const ring = rings[nextRing]; nextRing = 1 - nextRing;
    ring.x = hole.x; ring.y = hole.y; ring.t = 0;
    sky?.pulse?.(hole.cx, hole.cy, 0.55 + 0.45 * hole.from);
    runners(hole.cx);
    if (!arriving) { resolve(); section.dataset.burst = String(Number(section.dataset.burst ?? 0) + 1); }
    wake();
  }
  /** A quiet word about the hold, for a player who has never done it. */
  function showHint() {
    if (!hint || !built) return;
    let done = false;
    try { done = localStorage.getItem(HELD) === '1'; } catch { /* no storage: show it */ }
    if (!done) setTimeout(() => { if (built && hole.mode === '' && !press) hint.classList.add('show'); }, 2600);
  }
  /** The tap: a ring from that point, two runners along the rim, and the tagline again. */
  function decide(clientX, clientY) {
    const at = band();
    const ring = rings[nextRing]; nextRing = 1 - nextRing;
    ring.x = clientX - at.left; ring.y = clientY - at.top; ring.t = 0;
    runners(clientX);
    resolve();
    section.dataset.decided = String(Number(section.dataset.decided ?? 0) + 1);
    wake();
  }
  const free = (e) => !e.zcTaken && !e.target.closest('a, button');
  section.addEventListener('pointerdown', (e) => {
    if (!free(e) || (e.pointerType === 'mouse' && e.button !== 0)) return;
    clearTimeout(press?.timer);
    const mine = press = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, far: 0, holding: false, timer: 0 };
    aim(e.clientX, e.clientY, 1);
    // A press that rests on the wordmark starts the collapse.
    const hBox = h1.getBoundingClientRect(), reach = Math.min(60, hBox.height * 0.3);
    if (e.clientY > hBox.top - reach && e.clientY < hBox.bottom + reach) mine.timer = setTimeout(() => { if (press === mine && mine.far < 12) mine.holding = collapse(mine.x, mine.y); }, HOLD);
  });
  section.addEventListener('pointermove', (e) => {
    if (press && e.pointerId === press.id) {
      press.far = Math.max(press.far, Math.hypot(e.clientX - press.x, e.clientY - press.y));
      if (press.far >= 12 && !press.holding) clearTimeout(press.timer);
      if (!press.holding) aim(e.clientX, e.clientY, 1);
    } else if (e.pointerType === 'mouse' && !tilting && !e.zcTaken) aim(e.clientX, e.clientY, 0.55);
  });
  section.addEventListener('pointerup', (e) => {
    if (!press || e.pointerId !== press.id) return;
    const tap = !press.holding && press.far < 12 && performance.now() - press.t < 600;
    if (press.holding) burst();
    clearTimeout(press.timer); press = null;
    if (tap) decide(e.clientX, e.clientY);
    if (e.pointerType === 'mouse') aim(e.clientX, e.clientY, 0.55); else release();
  });
  section.addEventListener('pointercancel', release);
  section.addEventListener('pointerleave', release);
  // A finger resting on the wordmark is holding it, not asking for the browser's menu.
  section.addEventListener('contextmenu', (e) => { if (press?.holding) e.preventDefault(); });

  // ---- tilt, only if asked for ----
  // iOS will only show its motion prompt from a tap, so nothing is asked until this button is pressed, and the
  // page is whole without it.
  if (tiltButton && 'DeviceOrientationEvent' in window && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window)) {
    tiltButton.hidden = false;
    const onTilt = (e) => {
      if (!tilting || e.gamma == null || press) return;
      const side = clamp(e.gamma / 28, -1, 1), nod = clamp(((e.beta ?? 45) - 45) / 28, -1, 1);
      const sBox = section.getBoundingClientRect(), hBox = h1.getBoundingClientRect();
      aim(sBox.left + sBox.width * (0.5 + side * 0.42), hBox.top + hBox.height * (0.5 + nod * 0.9), 0.7);
    };
    tiltButton.addEventListener('click', async () => {
      if (tilting) { tilting = false; removeEventListener('deviceorientation', onTilt); tiltButton.setAttribute('aria-pressed', 'false'); release(); return; }
      let answer = 'granted';
      try { if (typeof DeviceOrientationEvent.requestPermission === 'function') answer = await DeviceOrientationEvent.requestPermission(); } catch { answer = 'denied'; }
      if (answer !== 'granted') { tiltButton.textContent = 'Tilt is off in Settings'; tiltButton.disabled = true; return; }
      tilting = true; tiltButton.setAttribute('aria-pressed', 'true');
      addEventListener('deviceorientation', onTilt);
    });
  }

  // ---- starting, and starting again when the letters move ----
  if ('IntersectionObserver' in window) new IntersectionObserver((entries) => { seen = entries.at(-1).isIntersecting; if (!seen) sleep(); }).observe(section);
  document.addEventListener('visibilitychange', () => { if (document.hidden) sleep(); });
  calm.addEventListener?.('change', () => { if (calm.matches) { sleep(); canvas?.remove(); built = false; plain('reduced motion'); } });

  function remake() {
    if (!gl) return;
    const was = introDone;
    sleep();
    introDone = was || introAt >= 0;
    const wrong = build();
    section.dataset.hero = wrong ? `plain: ${wrong}` : 'ink';
    if (wrong) { built = false; canvas.remove(); } else if (!canvas.isConnected) copy.insertBefore(canvas, h1);
  }
  let wide = innerWidth;
  const later = () => { clearTimeout(rebuild); rebuild = setTimeout(remake, 140); };
  addEventListener('resize', () => { if (innerWidth !== wide) { wide = innerWidth; later(); } });
  addEventListener('zc:duo', later);

  // Coming back from another page of the site, the wordmark is simply there: it arrives once per visit.
  const nav = performance.getEntriesByType?.('navigation')[0];
  const back = nav?.type === 'back_forward' || (nav?.type === 'navigate' && document.referrer && new URL(document.referrer).origin === location.origin);
  if (!back) section.classList.add('intro');
  const fonts = document.fonts?.load ? Promise.race([document.fonts.load(`400 ${DRAWN_AT}px "Bodoni Moda"`).then(() => document.fonts.ready), new Promise((r) => setTimeout(r, 1800))]) : Promise.resolve();
  // The drawing context is made after the page's first paint, not before it: making one takes the main thread.
  const painted = new Promise((done) => { requestAnimationFrame(() => setTimeout(done, 0)); setTimeout(done, 400); });
  Promise.all([fonts, painted]).then(() => {
    const wrong = start();
    if (wrong) { plain(wrong); return; }
    const failed = build();
    if (failed) { canvas.remove(); plain(failed); return; }
    section.dataset.hero = 'ink';
    if (back || window.scrollY > section.offsetHeight * 0.5) { introDone = true; section.classList.remove('intro'); section.classList.add('settled', 'speak'); showHint(); return; }
    // The page arrives on a singularity where the wordmark will be. (On an open folding phone the middle of the
    // wordmark is the hinge, so it sits in the middle of the first word instead.)
    const at = band(), word = (document.documentElement.dataset.duo === 'inner' && h1.firstElementChild) || h1, wBox = word.getBoundingClientRect(), hBox = h1.getBoundingClientRect();
    hole.cx = wBox.left + wBox.width / 2; hole.cy = hBox.top + hBox.height / 2;
    hole.x = hole.cx - at.left; hole.y = hole.cy - at.top;
    hole.c = 1; hole.mode = 'in'; hole.show = 0;
    introAt = performance.now();
    section.classList.add('inked');
    wake();
  });
}
