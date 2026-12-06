// Live 3D models: the server's own item models (art/models/<id>.json, written by tools/export-models.mjs), drawn with
// WebGL by hand. No library: the whole thing is this file.
//
//   import { mountModels } from './model-viewer.js';
//   mountModels();            // or mountModels(someElement)
//
// It upgrades every element marked data-model="<id>" under `root`. The element is a box of any size that already holds
// its fallback picture (an <img>); the model is drawn over the picture, fitted to the box, once the box scrolls near
// the screen. Without WebGL, or if the model file is missing, the picture simply stays.
//
// What a visitor can do: drag (or swipe sideways) to turn it, let go and it keeps turning for a moment; tap or click
// for a quick flourish; with the keyboard, Tab to it, arrow keys turn it, Enter or Space is the flourish. Left alone
// it turns slowly.
//
// Attributes on the element (all optional but the first):
//   data-model="<id>"           which model. Change it and the same box (and the same WebGL context) shows the new one;
//                               remove it and the box goes back to being its picture.
//   data-model-size="1"         how much of the box the model fills: 1 fits it with a little air, 0.8 is smaller, 1.2 crops.
//   data-model-spin="off"       no slow turn when left alone (it can still be dragged).
//   data-model-drag="off"       for show only: no dragging, tapping, focus or keys. Use it for a model inside a link.
//   data-model-ground="off"     no pool of light under the model.
// What it sets, for styles and scripts to read:
//   data-model-state            "loading", "live" (drawing), "still" (a picture of its last frame: see below), or
//                               "off" (no WebGL or no such model: the fallback picture is showing).
//   a "modelstate" event        on the element, bubbling, whenever that changes (event.detail.state).
//
// Kept cheap on purpose:
//   - nothing is fetched or started until the box is near the screen;
//   - it draws only when something moves, half as often while it is only idling, and not at all off screen or in a
//     hidden tab;
//   - at most four WebGL contexts are alive at once (phones cap them). A fifth model takes the context of the one
//     looked at longest ago, which keeps a still picture of its last frame until it is wanted again;
//   - a lost context (the browser took it back) is treated the same way, and asked for again a moment later;
//   - the canvas is at most two device pixels to a CSS pixel;
//   - with reduced motion on, nothing moves by itself: no slow turn, no flourish, no drift after a drag, no animated
//     textures. Dragging still turns it.

const MODELS = new URL('../art/models/', import.meta.url);
const MAX_LIVE = 4;
const IDLE_SPEED = 0.3;                      // radians a second, left alone
const FOV = (24 * Math.PI) / 180;
const SIDES = ['north', 'south', 'east', 'west', 'up', 'down'];
// Each face: its four corners as seen from outside (top left, top right, bottom right, bottom left), as picks from
// [x0 x1], [y0 y1], [z0 z1], and the way it faces. The game's own layout, so its UVs land the way the game's do.
const FACES = {
  north: { corners: [[1, 1, 0], [0, 1, 0], [0, 0, 0], [1, 0, 0]], normal: [0, 0, -1] },
  south: { corners: [[0, 1, 1], [1, 1, 1], [1, 0, 1], [0, 0, 1]], normal: [0, 0, 1] },
  west: { corners: [[0, 1, 0], [0, 1, 1], [0, 0, 1], [0, 0, 0]], normal: [-1, 0, 0] },
  east: { corners: [[1, 1, 1], [1, 1, 0], [1, 0, 0], [1, 0, 1]], normal: [1, 0, 0] },
  up: { corners: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]], normal: [0, 1, 0] },
  down: { corners: [[0, 0, 1], [1, 0, 1], [1, 0, 0], [0, 0, 0]], normal: [0, -1, 0] },
};

// The light is the site's: one soft white key from the upper left, and from behind a violet rim on the left and a
// pink one on the right. Colour only as light, as everywhere else.
const MODEL_VERT = `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec2 aUv;
attribute float aGlow;
uniform mat3 uRot;
uniform vec4 uCam;     // scale, distance, x and y focal lengths
uniform vec2 uDepth;
varying vec2 vUv;
varying vec3 vNormal;
varying float vGlow;
void main() {
  vec3 p = uRot * aPos * uCam.x;
  p.z -= uCam.y;
  gl_Position = vec4(p.x * uCam.z, p.y * uCam.w, uDepth.x * p.z + uDepth.y, -p.z);
  vUv = aUv; vNormal = uRot * aNormal; vGlow = aGlow;
}`;
const MODEL_FRAG = `
precision mediump float;
uniform sampler2D uTex;
uniform vec3 uAnim;    // frames in the texture, the frame now (with its fraction), whether frames blend
uniform float uFlare;
varying vec2 vUv;
varying vec3 vNormal;
varying float vGlow;
const vec3 KEY = vec3(-0.42, 0.68, 0.60);
const vec3 RIM_VIOLET = vec3(-0.74, 0.36, -0.57);
const vec3 RIM_PINK = vec3(0.78, -0.28, -0.56);
void main() {
  float frame = floor(uAnim.y);
  vec4 c = texture2D(uTex, vec2(vUv.x, (vUv.y + frame) / uAnim.x));
  if (uAnim.z > 0.5) c = mix(c, texture2D(uTex, vec2(vUv.x, (vUv.y + mod(frame + 1.0, uAnim.x)) / uAnim.x)), uAnim.y - frame);
  if (c.a < 0.5) discard;
  vec3 n = normalize(vNormal);
  float wrap = dot(n, KEY) * 0.5 + 0.5;
  float shade = mix(0.36, 1.1, wrap * wrap);
  vec3 col = c.rgb * mix(shade, 1.06, vGlow);
  float violet = clamp(dot(n, RIM_VIOLET) * 0.85 + 0.3, 0.0, 1.0);
  float pink = clamp(dot(n, RIM_PINK) * 0.85 + 0.3, 0.0, 1.0);
  vec3 rim = vec3(0.55, 0.22, 1.0) * violet * violet * 0.62 + vec3(1.0, 0.40, 0.84) * pink * pink * 0.4;
  col += rim * (0.22 + 0.78 * c.rgb) * (1.0 - 0.5 * vGlow) * (1.0 + uFlare);
  col += c.rgb * vGlow * uFlare * 0.5;
  gl_FragColor = vec4(min(col, 1.0), 1.0);
}`;
const GROUND_VERT = `
attribute vec2 aCorner;
uniform mat3 uRot;
uniform vec4 uCam;
uniform vec2 uDepth;
uniform vec2 uGround;  // how low, how wide
varying vec2 vAt;
void main() {
  vec3 p = uRot * vec3(aCorner.x * uGround.y, uGround.x, aCorner.y * uGround.y) * uCam.x;
  p.z -= uCam.y;
  gl_Position = vec4(p.x * uCam.z, p.y * uCam.w, uDepth.x * p.z + uDepth.y, -p.z);
  vAt = aCorner;
}`;
const GROUND_FRAG = `
precision mediump float;
uniform float uStrength;
varying vec2 vAt;
void main() {
  float r2 = dot(vAt, vAt);
  float a = max(0.0, 1.0 - r2);
  a = a * a * a * uStrength;
  vec3 col = mix(vec3(0.62, 0.26, 1.0), vec3(1.0, 0.42, 0.84), clamp(0.5 + vAt.x * 0.7, 0.0, 1.0));
  gl_FragColor = vec4(col * a, a);
}`;

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const viewers = new Map();     // element → viewer
const live = new Set();        // viewers holding a WebGL context
const waiting = [];            // viewers that want one, started one a frame
let noWebGL = false, frame = 0, lastTick = 0, clock = 0, odd = false, styled = false;

// ---- the model files -------------------------------------------------------------------------------------------

const files = new Map();       // id → Promise of a built model, or of null
function loadModel(id) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) return Promise.resolve(null);
  if (!files.has(id)) {
    files.set(id, (async () => {
      try {
        const response = await fetch(new URL(`${id}.json`, MODELS));
        if (!response.ok) return null;
        const file = await response.json();
        if (file.format !== 1) return null;
        const images = await Promise.all(file.textures.map((t) => new Promise((done, fail) => {
          const img = new Image();
          img.onload = () => done(img); img.onerror = () => fail(new Error(`no ${t.file}`));
          img.src = new URL(t.file, MODELS).href;
        })));
        return buildMesh(file, images);
      } catch { return null; }
    })());
  }
  return files.get(id);
}

const numbers = (text) => text.split(' ').map(Number);
const DEG = Math.PI / 180;

/** Turns `p` about `origin` round one axis, the way the game turns a box. */
function turnAbout(p, axis, angle, origin) {
  const c = Math.cos(angle * DEG), s = Math.sin(angle * DEG);
  const x = p[0] - origin[0], y = p[1] - origin[1], z = p[2] - origin[2];
  if (axis === 'x') return [p[0], origin[1] + y * c - z * s, origin[2] + y * s + z * c];
  if (axis === 'y') return [origin[0] + x * c + z * s, p[1], origin[2] - x * s + z * c];
  return [origin[0] + x * c - y * s, origin[1] + x * s + y * c, p[2]];
}

/** The file's boxes as triangles: positions fitted into a ball of radius 1 round the origin, grouped by texture. */
function buildMesh(file, images) {
  const [cx, cy, cz, radius] = numbers(file.fit), stand = file.stand ? numbers(file.stand) : null;
  const ZERO = [0, 0, 0], MID = [8, 8, 8];
  const place = (p, turn, origin) => {
    let q = turn ? turnAbout(p, turn.axis, turn.angle, origin ?? turn.origin) : p;
    if (stand) { const at = origin ? ZERO : MID; q = turnAbout(q, 'x', stand[0], at); q = turnAbout(q, 'y', stand[1], at); q = turnAbout(q, 'z', stand[2], at); }
    return q;
  };
  const groups = file.textures.map(() => []);     // per texture: a flat list of vertex numbers (9 a vertex)
  let lowest = Infinity, widest = 0;
  for (const box of file.boxes) {
    const from = numbers(box.from), to = numbers(box.to), ends = [from, to];
    let turn = null;
    if (box.turn) { const [axis, angle, ...origin] = box.turn.split(' '); turn = { axis, angle: Number(angle), origin: origin.map(Number) }; }
    const glow = box.glow ? 1 : 0;
    for (const side of SIDES) {
      const text = box[side] ?? box.all;
      if (!text) continue;
      const [u0, v0, u1, v1, t, quarter = 0] = numbers(text), face = FACES[side];
      const uvs = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
      const normal = place(face.normal, turn, ZERO);
      const corners = face.corners.map((pick, i) => {
        const p = place([ends[pick[0]][0], ends[pick[1]][1], ends[pick[2]][2]], turn);
        const at = [(p[0] - cx) / radius, (p[1] - cy) / radius, (p[2] - cz) / radius], uv = uvs[(i + quarter) % 4];
        lowest = Math.min(lowest, at[1]); widest = Math.max(widest, Math.hypot(at[0], at[2]));
        return [...at, ...normal, uv[0] / 16, uv[1] / 16, glow];
      });
      // Two triangles, counter-clockwise from outside: (top left, bottom left, bottom right) and (top left, bottom right, top right).
      for (const i of [0, 3, 2, 0, 2, 1]) groups[t].push(...corners[i]);
    }
  }
  const [yaw, pitch] = numbers(file.view);
  return {
    id: file.id,
    textures: file.textures.map((t, i) => ({ image: images[i], frames: t.frames, perFrame: t.frametime / 20, interpolate: t.interpolate, data: new Float32Array(groups[i]) })),
    moving: file.textures.some((t) => t.frames > 1),
    ground: Math.max(-1, lowest - 0.04), reach: Math.min(1.05, Math.max(0.5, widest * 1.25)),
    yaw: yaw * DEG, pitch: pitch * DEG,
  };
}

// ---- drawing ---------------------------------------------------------------------------------------------------

function program(gl, vert, frag) {
  const p = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source); gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null;
    gl.attachShader(p, shader);
  }
  gl.linkProgram(p);
  return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
}

/** Everything one context needs to draw models. Null if the shaders will not build. */
function painter(gl) {
  const model = program(gl, MODEL_VERT, MODEL_FRAG), ground = program(gl, GROUND_VERT, GROUND_FRAG);
  if (!model || !ground) return null;
  const at = (p, names) => Object.fromEntries(names.map((n) => [n, n[0] === 'a' ? gl.getAttribLocation(p, n) : gl.getUniformLocation(p, n)]));
  const m = at(model, ['aPos', 'aNormal', 'aUv', 'aGlow', 'uRot', 'uCam', 'uDepth', 'uTex', 'uAnim', 'uFlare']);
  const g = at(ground, ['aCorner', 'uRot', 'uCam', 'uDepth', 'uGround', 'uStrength']);
  const square = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, square);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.clearColor(0, 0, 0, 0);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.cullFace(gl.BACK);
  let parts = [];

  return {
    /** Loads a built model into this context, replacing the one before. */
    hold(mesh) {
      for (const part of parts) { gl.deleteBuffer(part.buffer); gl.deleteTexture(part.texture); }
      parts = mesh.textures.map((t) => {
        const buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, t.data, gl.STATIC_DRAW);
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, t.image);
        for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
        return { buffer, texture, count: t.data.length / 9, frames: t.frames, perFrame: t.perFrame, interpolate: t.interpolate };
      });
    },
    /** One frame. `view`: { yaw, pitch, scale, flare, ground (0 for none), time, still }. */
    draw(mesh, view) {
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      gl.viewport(0, 0, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (!mesh || !parts.length) return;
      // The camera: far enough back that a ball of radius 1 fits the shorter side of the box, with a little air.
      const aspect = w / h, half = Math.min(FOV / 2, Math.atan(Math.tan(FOV / 2) * aspect));
      const distance = 1 / Math.sin(half * 0.9), focal = 1 / Math.tan(FOV / 2);
      const near = Math.max(0.2, distance - 2.6), far = distance + 2.6;
      const cam = [view.scale, distance, focal / aspect, focal], depth = [(far + near) / (near - far), (2 * far * near) / (near - far)];
      const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
      // Tilt (about x) after turn (about y), column by column.
      const tilt = [1, 0, 0, 0, cp, sp, 0, -sp, cp];
      const rot = [cy, sp * sy, -cp * sy, 0, cp, sp, sy, -sp * cy, cp * cy];

      if (view.ground > 0) {
        gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND);
        gl.useProgram(ground);
        gl.uniformMatrix3fv(g.uRot, false, tilt); gl.uniform4fv(g.uCam, cam); gl.uniform2fv(g.uDepth, depth);
        gl.uniform2f(g.uGround, mesh.ground, mesh.reach); gl.uniform1f(g.uStrength, view.ground);
        gl.bindBuffer(gl.ARRAY_BUFFER, square);
        gl.enableVertexAttribArray(g.aCorner); gl.vertexAttribPointer(g.aCorner, 2, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.disableVertexAttribArray(g.aCorner);
      }
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND);
      gl.useProgram(model);
      gl.uniformMatrix3fv(m.uRot, false, rot); gl.uniform4fv(m.uCam, cam); gl.uniform2fv(m.uDepth, depth);
      gl.uniform1i(m.uTex, 0); gl.uniform1f(m.uFlare, view.flare);
      for (const a of [m.aPos, m.aNormal, m.aUv, m.aGlow]) gl.enableVertexAttribArray(a);
      for (const part of parts) {
        const at = view.still || part.frames < 2 ? 0 : (view.time / part.perFrame) % part.frames;
        gl.uniform3f(m.uAnim, part.frames, at, part.interpolate ? 1 : 0);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, part.texture);
        gl.bindBuffer(gl.ARRAY_BUFFER, part.buffer);
        gl.vertexAttribPointer(m.aPos, 3, gl.FLOAT, false, 36, 0);
        gl.vertexAttribPointer(m.aNormal, 3, gl.FLOAT, false, 36, 12);
        gl.vertexAttribPointer(m.aUv, 2, gl.FLOAT, false, 36, 24);
        gl.vertexAttribPointer(m.aGlow, 1, gl.FLOAT, false, 36, 32);
        gl.drawArrays(gl.TRIANGLES, 0, part.count);
      }
      for (const a of [m.aPos, m.aNormal, m.aUv, m.aGlow]) gl.disableVertexAttribArray(a);
    },
  };
}

// ---- one viewer ------------------------------------------------------------------------------------------------

const ease = (t) => 1 - (1 - t) ** 3;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const CONTEXT = { alpha: true, antialias: true, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'low-power' };

function styleOnce() {
  if (styled) return;
  styled = true;
  const style = document.createElement('style');
  // :where() keeps these at no weight, so a page's own styles always win.
  style.textContent = `
:where([data-model]) { position: relative; }
:where([data-model]:not([data-model-drag="off"])) { touch-action: pan-y; cursor: grab; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
:where([data-model].model-held) { cursor: grabbing; }
:where([data-model]) > :where(.model-gl, .model-still) { position: absolute; left: 0; top: 0; width: 100%; height: 100%; display: block; pointer-events: none; opacity: 0; transition: opacity .35s ease; }
:where([data-model][data-model-state="live"]) > :where(.model-gl), :where([data-model][data-model-state="still"]) > :where(.model-still) { opacity: 1; }
:where([data-model]) :where(img) { transition: opacity .35s ease; -webkit-user-drag: none; }
:where([data-model][data-model-state="live"], [data-model][data-model-state="still"]) :where(img) { opacity: 0; }
@media (prefers-reduced-motion: reduce) { :where([data-model]) :where(.model-gl, .model-still, img) { transition: none; } }`;
  document.head.append(style);
}

class Viewer {
  constructor(host) {
    this.host = host;
    this.id = '';
    this.mesh = null; this.canvas = null; this.gl = null; this.paint = null; this.still = null;
    this.state = '';
    this.near = false;          // near the screen: worth having a context
    this.seen = false;          // on the screen: worth drawing
    this.touched = 0;           // when it last came into view or was handled
    this.yaw = 0; this.pitch = 0; this.restPitch = 0;
    this.spin = 0;              // how fast it is turning by itself, 0 to 1
    this.drift = 0;             // what is left of a drag's speed, radians a second
    this.flourish = -1; this.arrive = -1;   // seconds into each, or -1
    this.drag = null;
    this.handled = -1e9;        // when it was last dragged or keyed (on the shared clock)
    this.dirty = true; this.gone = false; this.releasing = false; this.width = 0; this.height = 0;
    this.off = [];
    const listen = (target, type, fn, options) => { target.addEventListener(type, fn, options); this.off.push(() => target.removeEventListener(type, fn, options)); };
    this.interactive = host.dataset.modelDrag !== 'off';

    this.watch = new IntersectionObserver((entries) => {
      if (!host.isConnected) { queueMicrotask(() => { if (!host.isConnected) this.dispose(); }); return; }
      this.near = entries.at(-1).isIntersecting;
      // Its model is fetched the first time it comes near, and not before.
      if (this.near) { this.touched = performance.now(); if (this.id !== (host.dataset.model ?? '')) this.load(); else this.want(); } else refill();
      wake();
    }, { rootMargin: '240px' });
    this.watch.observe(host);
    this.sight = new IntersectionObserver((entries) => { this.seen = entries.at(-1).isIntersecting; this.dirty = true; wake(); });
    this.sight.observe(host);
    this.sized = new ResizeObserver(() => { if (this.resize()) { this.dirty = true; wake(); } });
    this.sized.observe(host);
    this.attrs = new MutationObserver(() => {
      if (!host.hasAttribute('data-model')) { this.dispose(); return; }
      if (host.dataset.model !== this.id && this.near) this.load();
      this.dirty = true; wake();
    });
    this.attrs.observe(host, { attributes: true, attributeFilter: ['data-model', 'data-model-size', 'data-model-spin', 'data-model-ground'] });

    if (this.interactive) {
      if (!host.hasAttribute('tabindex')) host.tabIndex = 0;
      if (!host.hasAttribute('role')) host.setAttribute('role', 'img');
      this.label();
      listen(host, 'pointerdown', (e) => this.down(e));
      listen(host, 'pointermove', (e) => this.move(e));
      listen(host, 'pointerup', (e) => this.up(e, true));
      listen(host, 'pointercancel', (e) => this.up(e, false));
      listen(host, 'pointerenter', () => { this.touched = performance.now(); this.want(); });
      listen(host, 'focus', () => { this.touched = performance.now(); this.want(); });
      listen(host, 'keydown', (e) => this.key(e));
      listen(host, 'dragstart', (e) => e.preventDefault());
    }
    host.__model = this;        // for the page's own scripts and the tests: read yaw, pitch and state, nothing more
  }

  /** Says what it is and how to turn it, from the fallback picture's own description. */
  label() {
    if (this.host.hasAttribute('aria-label')) return;   // the page has said it its own way
    const alt = this.host.querySelector('img[alt]:not([alt=""])')?.alt;
    this.host.setAttribute('aria-label', `${alt ? `${alt.replace(/\.$/, '')}. ` : ''}A 3D model: drag it, or use the arrow keys, to turn it.`);
    this.host.dataset.modelLabelled = '1';
  }

  set(state) {
    if (this.state === state) return;
    this.state = state;
    this.host.dataset.modelState = state;
    this.host.dispatchEvent(new CustomEvent('modelstate', { bubbles: true, detail: { state } }));
  }

  async load() {
    const id = this.host.dataset.model ?? '';
    this.id = id;
    if (noWebGL) { this.set('off'); return; }
    // While a different model is on its way the fallback picture shows, never the old model.
    if (!this.still) this.set('loading');
    const mesh = await loadModel(id);
    if (this.gone || this.id !== id) return;
    if (!mesh) { this.mesh = null; this.release(); this.set('off'); return; }
    const first = !this.mesh;
    this.mesh = mesh;
    this.yaw = mesh.yaw; this.pitch = this.restPitch = mesh.pitch;
    this.drift = 0; this.flourish = -1;
    this.arrive = calm.matches ? -1 : 0;
    if (!first) { this.still?.remove(); this.still = null; }
    if (this.paint) { this.paint.hold(mesh); this.render(); this.set('live'); }
    this.touched = performance.now();
    this.want();
    wake();
  }

  /** Asks for a place among the live ones. */
  want() {
    if (this.gone || noWebGL || !this.mesh || this.gl || !this.near || waiting.includes(this)) return;
    waiting.push(this);
    wake();
  }

  /** Makes the canvas and its context. False if there is no WebGL to be had. */
  start() {
    if (this.gone || this.gl || !this.mesh || !this.host.isConnected) return true;
    if (!claim(this)) return true;
    const canvas = document.createElement('canvas');
    canvas.className = 'model-gl';
    canvas.setAttribute('aria-hidden', 'true');
    let gl = null;
    try { gl = canvas.getContext('webgl', CONTEXT) || canvas.getContext('experimental-webgl', CONTEXT); } catch { gl = null; }
    const paint = gl && painter(gl);
    if (!paint) { live.delete(this); gl?.getExtension('WEBGL_lose_context')?.loseContext(); return false; }
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      if (this.releasing || this.canvas !== canvas) return;
      // The browser took the context back. Fall back to the last still (or the picture), and ask again in a moment.
      this.release(false);
      setTimeout(() => { if (!this.gone && this.near) { this.touched = performance.now(); this.want(); } }, 600);
    });
    this.canvas = canvas; this.gl = gl; this.paint = paint;
    paint.hold(this.mesh);
    this.width = 0; this.resize();
    this.host.append(canvas);
    this.render();
    this.still?.remove(); this.still = null;
    this.set('live');
    return true;
  }

  resize() {
    if (!this.canvas) return false;
    const box = this.host.getBoundingClientRect(), k = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.min(1600, Math.max(1, Math.round(box.width * k))), h = Math.min(1600, Math.max(1, Math.round(box.height * k)));
    if (w === this.width && h === this.height) return false;
    this.width = w; this.height = h; this.canvas.width = w; this.canvas.height = h;
    return true;
  }

  render() {
    if (!this.paint || !this.mesh) return;
    const size = clamp(Number(this.host.dataset.modelSize) || 1, 0.2, 3);
    const f = this.flourish >= 0 ? this.flourish / 0.9 : -1, a = this.arrive >= 0 ? this.arrive / 0.8 : -1;
    const lift = f >= 0 ? Math.sin(Math.PI * f) : 0;
    this.paint.draw(this.mesh, {
      yaw: this.yaw + (f >= 0 ? ease(f) * Math.PI * 2 : 0) + (a >= 0 ? (ease(a) - 1) * 1.1 : 0),
      pitch: this.pitch,
      scale: size * (1 + 0.1 * lift) * (a >= 0 ? 0.86 + 0.14 * ease(a) : 1),
      flare: lift * 0.9,
      ground: this.host.dataset.modelGround === 'off' ? 0 : 0.34 + 0.4 * lift,
      time: clock, still: calm.matches,
    });
    this.dirty = false;
  }

  /** Moves it on by `dt` seconds. Returns true while it still needs frames by itself. */
  step(dt) {
    let moving = false;
    if (calm.matches) { this.spin = 0; this.drift = 0; this.flourish = -1; this.arrive = -1; return false; }
    if (this.arrive >= 0) { this.arrive += dt; if (this.arrive >= 0.8) this.arrive = -1; moving = true; }
    if (this.flourish >= 0) { this.flourish += dt; if (this.flourish >= 0.9) { this.flourish = -1; } moving = true; }
    if (!this.drag) {
      if (Math.abs(this.drift) > 0.02) { this.yaw += this.drift * dt; this.drift *= Math.exp(-2.6 * dt); moving = true; } else this.drift = 0;
      const idle = this.host.dataset.modelSpin !== 'off';
      const goal = idle && clock - this.handled > 1.4 ? 1 : 0;
      this.spin += (goal - this.spin) * Math.min(1, dt * 1.6);
      if (idle && (goal || this.spin > 0.01)) { this.yaw += IDLE_SPEED * this.spin * dt; moving = true; }
      // The tilt settles back to where the model likes to sit.
      if (clock - this.handled > 2.2 && Math.abs(this.pitch - this.restPitch) > 0.002) { this.pitch += (this.restPitch - this.pitch) * Math.min(1, dt * 1.8); moving = true; }
    }
    if (this.mesh?.moving) moving = true;
    return moving;
  }

  // ---- hands on ----
  handle() { this.handled = clock; this.touched = performance.now(); this.spin = 0; this.want(); wake(); }

  down(e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, at: performance.now(), began: performance.now(), speed: 0, moved: 0, mouse: e.pointerType !== 'touch' };
    try { this.host.setPointerCapture(e.pointerId); } catch { /* the pointer is gone already */ }
    this.host.classList.add('model-held');
    this.drift = 0;
    this.handle();
  }

  move(e) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    const now = performance.now(), dx = e.clientX - d.x, dy = e.clientY - d.y, box = this.host.getBoundingClientRect();
    const turn = (dx / Math.max(120, Math.min(box.width, box.height))) * 3.4;
    this.yaw += turn;
    if (d.mouse) this.pitch = clamp(this.pitch + (dy / Math.max(120, box.height)) * 2.2, -1.0, 1.0);
    const dt = Math.max(1, now - d.at) / 1000;
    d.speed = d.speed * 0.6 + (turn / dt) * 0.4;
    d.moved = Math.max(d.moved, Math.hypot(e.clientX - d.startX, e.clientY - d.startY));
    d.x = e.clientX; d.y = e.clientY; d.at = now;
    this.dirty = true;
    this.handle();
  }

  up(e, clean) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.drag = null;
    this.host.classList.remove('model-held');
    try { this.host.releasePointerCapture(e.pointerId); } catch { /* released already */ }
    const now = performance.now();
    if (clean && d.moved < 7 && now - d.began < 450) this.inspect();
    else if (clean && now - d.at < 90 && !calm.matches) this.drift = clamp(d.speed, -14, 14);
    this.handle();
  }

  /** The flourish: one quick turn, a little closer, the light flaring. */
  inspect() {
    if (calm.matches || this.flourish >= 0) return;
    this.flourish = 0;
    this.handle();
  }

  key(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const turn = { ArrowLeft: -1, ArrowRight: 1 }[e.key], tilt = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (turn) { if (calm.matches) this.yaw += turn * 0.3; else this.drift = clamp(this.drift + turn * 2.4, -14, 14); }
    else if (tilt) this.pitch = clamp(this.pitch + tilt * 0.14, -1.0, 1.0);
    else if (e.key === 'Enter' || e.key === ' ') this.inspect();
    else return;
    e.preventDefault(); e.stopPropagation();
    this.dirty = true;
    this.handle();
  }

  // ---- letting go ----
  /** Gives the context up. With `keep`, a picture of the last frame stays in its place. */
  release(keep = true) {
    live.delete(this);
    const i = waiting.indexOf(this);
    if (i >= 0) waiting.splice(i, 1);
    if (!this.canvas) return;
    const canvas = this.canvas, gl = this.gl;
    if (keep && this.mesh && this.host.isConnected && !gl.isContextLost()) {
      this.render();
      const still = document.createElement('canvas');
      still.className = 'model-still'; still.setAttribute('aria-hidden', 'true');
      still.width = canvas.width; still.height = canvas.height;
      try { still.getContext('2d').drawImage(canvas, 0, 0); this.still?.remove(); this.still = still; this.host.append(still); } catch { /* no picture: the fallback shows */ }
    }
    this.releasing = true;
    try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* lost already */ }
    this.releasing = false;
    canvas.remove();
    this.canvas = null; this.gl = null; this.paint = null;
    if (!this.gone) this.set(this.still ? 'still' : (this.mesh ? 'loading' : 'off'));
  }

  dispose() {
    if (this.gone) return;
    this.gone = true;
    this.release(false);
    this.still?.remove(); this.still = null;
    this.watch.disconnect(); this.sight.disconnect(); this.sized.disconnect(); this.attrs.disconnect();
    for (const undo of this.off.splice(0)) undo();
    this.host.classList.remove('model-held');
    delete this.host.dataset.modelState;
    if (this.host.dataset.modelLabelled) { this.host.removeAttribute('aria-label'); delete this.host.dataset.modelLabelled; }
    delete this.host.__model;
    viewers.delete(this.host);
    refill();
  }
}

// ---- sharing the contexts ----------------------------------------------------------------------------------------

/** How much a viewer deserves its context: on screen beats off, then whoever was looked at or handled last. */
const rank = (v) => (v.near ? 1e13 : 0) + v.touched;

/** Finds `v` a place among the live. When they are full, the one that deserves it least gives its place up. */
function claim(v) {
  if (live.has(v)) return true;
  if (live.size >= MAX_LIVE) {
    let least = null;
    for (const other of live) if (!least || rank(other) < rank(least)) least = other;
    if (rank(least) > rank(v)) return false;
    least.release(true);
  }
  live.add(v);
  return true;
}

/** A place came free, or something left the screen: offer it to whoever is in view without one. */
function refill() {
  const idle = [...viewers.values()].filter((v) => v.near && !v.gl && v.mesh && !v.gone).sort((a, b) => b.touched - a.touched);
  for (const v of idle) {
    const taken = [...live].filter((o) => o.near).length;
    if (taken >= MAX_LIVE) break;
    v.want();
  }
}

function tick(now) {
  frame = 0;
  const dt = Math.min(0.1, (now - (lastTick || now)) / 1000);
  lastTick = now; clock += dt; odd = !odd;
  if (document.hidden) return;
  let again = false;
  // One new context a frame: making one is the slow part.
  const next = waiting.shift();
  if (next && next.start() === false) {
    noWebGL = true;
    for (const v of viewers.values()) { v.release(false); v.set('off'); }
    waiting.length = 0;
    return;
  }
  if (waiting.length) again = true;
  for (const v of live) {
    if (!v.seen || !v.paint) continue;
    const busy = v.drag || v.flourish >= 0 || v.arrive >= 0 || v.drift !== 0;
    const moving = v.step(dt);
    if (moving) again = true;
    // Only idling: every other frame is plenty.
    if (v.dirty || (moving && (busy || odd))) v.render();
  }
  if (again) wake();
}

function wake() {
  if (!frame && !document.hidden) frame = requestAnimationFrame(tick);
}

document.addEventListener('visibilitychange', () => { lastTick = 0; wake(); });
calm.addEventListener?.('change', () => { for (const v of viewers.values()) v.dirty = true; wake(); });

/**
 * Turns every [data-model] element under `root` into a live model once it is near the screen.
 * Safe to call again after adding more: elements already upgraded are left alone.
 */
export function mountModels(root = document) {
  if (!('IntersectionObserver' in window) || !('ResizeObserver' in window) || !window.WebGLRenderingContext) return;
  styleOnce();
  const found = [...(root.matches?.('[data-model]') ? [root] : []), ...root.querySelectorAll('[data-model]')];
  for (const host of found) if (!viewers.has(host)) viewers.set(host, new Viewer(host));
}
