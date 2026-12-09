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
// What a visitor can do. It is meant to feel like a thing in the hand:
//   - drag (or swipe sideways) to turn it; flick it and it spins on, slows, and settles back upright by itself;
//   - pinch with two fingers to bring it closer or push it away (on a trackpad the same pinch; with a mouse, the wheel
//     once you have taken hold of it: until then the wheel scrolls the page, as it should);
//   - tap or click for a quick flourish; twice quickly puts it back the way it arrived;
//   - move the pointer, or a finger, across it and a light follows; with tiltModels() (asked for by a tap, as phones
//     require) that light follows the way the phone is held instead;
//   - with the keyboard: Tab to it, arrow keys turn it, + and - zoom, 0 puts it back, Enter or Space is the flourish.
// Left alone it turns slowly and floats a little.
//
// Attributes on the element (all optional but the first):
//   data-model="<id>"           which model. Change it and the same box (and the same WebGL context) shows the new one;
//                               remove it and the box goes back to being its picture.
//   data-model-size="1"         how much of the box the model fills: 1 fits it with a little air, 0.8 is smaller, 1.2 crops.
//   data-model-spin="off"       no slow turn when left alone (it can still be dragged).
//   data-model-drag="off"       for show only: no dragging, tapping, focus or keys. Use it for a model inside a link.
//   data-model-ground="off"     no pool of light under the model.
//   data-model-tint="#rrggbb"   the colour of that pool of light (the Codex uses it for an entry's tier).
//   data-model-zoom="off"       no zooming.   data-model-light="off"  no light under the pointer.
//   data-model-float="off"      no floating (a model with spin off does not float either, unless this says "on").
// What it sets, for styles and scripts to read:
//   data-model-state            "loading", "live" (drawing), "still" (a picture of its last frame: see below), or
//                               "off" (no WebGL or no such model: the fallback picture is showing).
//   data-model-zoomed           there while it is closer or further than it arrived (for a page's "put it back" button).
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
//   - with reduced motion on, nothing moves by itself: no slow turn, no floating, no flourish, no drift after a drag,
//     no animated textures. Dragging still turns it, a pinch still zooms it, and the light still follows the pointer.
// A model id may name a folder first: "boss/krampus" is img/boss/krampus.json (see BASES).

const MODELS = new URL('../art/models/', import.meta.url);
// Where a model with a folder in its id lives. Bosses are not relics or crystals, so they are kept apart from art/models.
const BASES = { boss: new URL('../img/boss/', import.meta.url) };
const MAX_LIVE = 4;
const IDLE_SPEED = 0.3;                      // radians a second, left alone
const ZOOM_MIN = 0.7, ZOOM_MAX = 2.4;
const TAU = Math.PI * 2;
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
uniform vec2 uShift;   // how far it has floated from the middle
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vAt;
varying float vGlow;
void main() {
  vec3 p = uRot * aPos * uCam.x;
  p.xy += uShift;
  vAt = p;
  p.z -= uCam.y;
  gl_Position = vec4(p.x * uCam.z, p.y * uCam.w, uDepth.x * p.z + uDepth.y, -p.z);
  vUv = aUv; vNormal = uRot * aNormal; vGlow = aGlow;
}`;
const MODEL_FRAG = `
precision mediump float;
uniform sampler2D uTex;
uniform vec3 uAnim;    // frames in the texture, the frame now (with its fraction), whether frames blend
uniform float uFlare;
uniform vec4 uLight;   // the light under the pointer: where it is (just in front of the model), and how strong
uniform vec3 uEdge;    // the canvas in pixels, and how wide its soft edge is
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vAt;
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
  if (uLight.w > 0.002) {
    // A small lamp held where the pointer is: near faces catch it, and a face square to it glints.
    vec3 toLight = uLight.xyz - vAt;
    float d2 = dot(toLight, toLight);
    vec3 l = toLight * inversesqrt(d2);
    float lit = max(dot(n, l), 0.0) / (1.0 + 0.3 * d2);
    float glint = pow(max(dot(n, normalize(l + vec3(0.0, 0.0, 1.0))), 0.0), 26.0);
    col += (c.rgb * lit * 0.95 + vec3(1.0, 0.93, 0.98) * glint * 0.16) * uLight.w * (1.0 - 0.6 * vGlow);
  }
  // Brought close, the model runs off the canvas: its last few pixels fade out instead of ending in a straight line.
  vec2 e = min(gl_FragCoord.xy, uEdge.xy - gl_FragCoord.xy) / uEdge.z;
  float edge = clamp(min(e.x, e.y), 0.0, 1.0);
  gl_FragColor = vec4(min(col, 1.0) * edge, edge);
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
uniform vec3 uTintA;
uniform vec3 uTintB;
varying vec2 vAt;
void main() {
  float r2 = dot(vAt, vAt);
  float a = max(0.0, 1.0 - r2);
  a = a * a * a * uStrength;
  vec3 col = mix(uTintA, uTintB, clamp(0.5 + vAt.x * 0.7, 0.0, 1.0));
  gl_FragColor = vec4(col * a, a);
}`;

const POOL = [[0.62, 0.26, 1.0], [1.0, 0.42, 0.84]];   // the pool of light under a model: violet to pink, unless tinted
/** "#rrggbb" as the pool's two colours (the second a little paler, so the pool still has a lit side), or the usual two. */
function tintOf(text) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(text ?? '');
  if (!m) return POOL;
  const c = m.slice(1).map((h) => parseInt(h, 16) / 255);
  return [c, c.map((v) => v + (1 - v) * 0.3)];
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const viewers = new Map();     // element → viewer
const live = new Set();        // viewers holding a WebGL context
const waiting = [];            // viewers that want one, started one a frame
let noWebGL = false, frame = 0, lastTick = 0, clock = 0, odd = false, styled = false;
const tilt = { on: false, x: 0, y: 0, from: null, at: -1e9 };   // the way the phone is held, once tiltModels() has been allowed

// ---- the model files -------------------------------------------------------------------------------------------

const files = new Map();       // id → Promise of a built model, or of null
function loadModel(id) {
  const named = /^(?:([a-z]+)\/)?([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(id);
  const base = named && (named[1] ? BASES[named[1]] : MODELS);
  if (!base) return Promise.resolve(null);
  if (!files.has(id)) {
    files.set(id, (async () => {
      try {
        const response = await fetch(new URL(`${named[2]}.json`, base));
        if (!response.ok) return null;
        const file = await response.json();
        if (file.format !== 1) return null;
        const images = await Promise.all(file.textures.map((t) => new Promise((done, fail) => {
          const img = new Image();
          img.onload = () => done(img); img.onerror = () => fail(new Error(`no ${t.file}`));
          img.src = new URL(t.file, base).href;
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
  const m = at(model, ['aPos', 'aNormal', 'aUv', 'aGlow', 'uRot', 'uCam', 'uDepth', 'uShift', 'uTex', 'uAnim', 'uFlare', 'uLight', 'uEdge']);
  const g = at(ground, ['aCorner', 'uRot', 'uCam', 'uDepth', 'uGround', 'uStrength', 'uTintA', 'uTintB']);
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
    /** One frame. `view`: { yaw, pitch, scale, lift, flare, ground (0 for none), tint, light [x, y, z, strength], time, still }. */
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
        gl.uniform3fv(g.uTintA, view.tint[0]); gl.uniform3fv(g.uTintB, view.tint[1]);
        gl.bindBuffer(gl.ARRAY_BUFFER, square);
        gl.enableVertexAttribArray(g.aCorner); gl.vertexAttribPointer(g.aCorner, 2, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.disableVertexAttribArray(g.aCorner);
      }
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND);
      gl.useProgram(model);
      gl.uniformMatrix3fv(m.uRot, false, rot); gl.uniform4fv(m.uCam, cam); gl.uniform2fv(m.uDepth, depth);
      gl.uniform1i(m.uTex, 0); gl.uniform1f(m.uFlare, view.flare);
      gl.uniform2f(m.uShift, 0, view.lift); gl.uniform4fv(m.uLight, view.light); gl.uniform3f(m.uEdge, w, h, Math.max(2, Math.min(w, h) * 0.06));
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
    this.drift = 0;             // what is left of a flick's speed round, radians a second
    this.lean = 0;              // and of its speed up or down
    this.zoom = 1; this.zoomGoal = 1;       // how close it is, and how close it is heading
    this.float = 0;             // how much it is floating, 0 to 1
    this.phase = Math.random() * TAU;       // where in its float it is: no two bob together
    this.lamp = { x: -0.4, y: -0.5, goalX: -0.4, goalY: -0.5, on: 0, goal: 0, until: -1e9 };   // the light under the pointer
    this.homing = null;         // { yaw }: on its way back to how it arrived
    this.flourish = -1; this.arrive = -1;   // seconds into each, or -1
    this.drag = null; this.pinch = null; this.pointers = new Map();
    this.held = false;          // taken hold of (pressed) since the pointer came over it: the wheel zooms
    this.lastTap = -1e9; this.tapAt = [0, 0];
    this.busy = false;          // something is easing that wants every frame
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
    this.attrs.observe(host, { attributes: true, attributeFilter: ['data-model', 'data-model-size', 'data-model-spin', 'data-model-ground', 'data-model-tint', 'data-model-float', 'data-model-light'] });

    if (this.interactive) {
      if (!host.hasAttribute('tabindex')) host.tabIndex = 0;
      if (!host.hasAttribute('role')) host.setAttribute('role', 'img');
      this.label();
      listen(host, 'pointerdown', (e) => this.down(e));
      listen(host, 'pointermove', (e) => this.move(e));
      listen(host, 'pointerup', (e) => this.up(e, true));
      listen(host, 'pointercancel', (e) => this.up(e, false));
      listen(host, 'pointerenter', () => { this.touched = performance.now(); this.want(); });
      listen(host, 'pointerleave', (e) => { if (e.pointerType === 'mouse') { this.held = false; this.dim(); } });
      listen(host, 'focus', () => { this.touched = performance.now(); this.want(); });
      listen(host, 'keydown', (e) => this.key(e));
      listen(host, 'dragstart', (e) => e.preventDefault());
      listen(host, 'wheel', (e) => this.wheel(e), { passive: false });
      // Safari's own pinch (a trackpad on a Mac, two fingers on a phone): it says how far the fingers have spread.
      listen(host, 'gesturestart', (e) => { if (!this.zoomable()) return; e.preventDefault(); this.drag = null; this.pinch = { gesture: true, from: this.zoomGoal }; this.handle(); });
      listen(host, 'gesturechange', (e) => { if (!this.pinch?.gesture) return; e.preventDefault(); this.zoomTo(this.pinch.from * (e.scale || 1), true); this.handle(); });
      listen(host, 'gestureend', () => { if (this.pinch?.gesture) { this.pinch = null; this.host.classList.remove('model-held'); this.handle(); } });
    }
    host.__model = this;        // for the page's own scripts and the tests: read yaw, pitch and state, nothing more
  }

  /** Says what it is and how to turn it, from the fallback picture's own description. */
  label() {
    if (this.host.hasAttribute('aria-label')) return;   // the page has said it its own way
    const alt = this.host.querySelector('img[alt]:not([alt=""])')?.alt;
    this.host.setAttribute('aria-label', `${alt ? `${alt.replace(/\.$/, '')}. ` : ''}A 3D model: drag it, or use the arrow keys, to turn it. Plus and minus bring it closer and further; zero puts it back.`);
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
    this.drift = 0; this.lean = 0; this.flourish = -1; this.homing = null;
    this.zoomTo(1, true);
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
    // Sized from the box's own layout size, not only its drawn size: a panel that grows in from scale(.3) would
    // otherwise fix the canvas at a third of its size, and a transform never wakes the ResizeObserver to put it right.
    const box = this.host.getBoundingClientRect(), k = Math.min(window.devicePixelRatio || 1, 2);
    const bw = Math.max(box.width, this.host.offsetWidth || 0), bh = Math.max(box.height, this.host.offsetHeight || 0);
    const w = Math.min(1600, Math.max(1, Math.round(bw * k))), h = Math.min(1600, Math.max(1, Math.round(bh * k)));
    if (w === this.width && h === this.height) return false;
    this.width = w; this.height = h; this.canvas.width = w; this.canvas.height = h;
    return true;
  }

  render() {
    if (!this.paint || !this.mesh) return;
    const host = this.host, size = clamp(Number(host.dataset.modelSize) || 1, 0.2, 3);
    const f = this.flourish >= 0 ? this.flourish / 0.9 : -1, a = this.arrive >= 0 ? this.arrive / 0.8 : -1;
    const lift = f >= 0 ? Math.sin(Math.PI * f) : 0;
    const bob = this.float > 0.001 ? Math.sin(clock * 1.15 + this.phase) * this.float : 0;
    const lamp = this.lamp, led = tilt.on && !this.drag ? 1 : 0;
    this.paint.draw(this.mesh, {
      yaw: this.yaw + (f >= 0 ? ease(f) * TAU : 0) + (a >= 0 ? (ease(a) - 1) * 1.1 : 0) + led * tilt.x * 0.3,
      pitch: this.pitch + led * tilt.y * 0.2,
      scale: size * this.zoom * (1 + 0.1 * lift) * (a >= 0 ? 0.86 + 0.14 * ease(a) : 1),
      lift: bob * 0.034 * size,
      flare: lift * 0.9,
      // As it floats up, the pool of light under it thins a little.
      ground: host.dataset.modelGround === 'off' ? 0 : (0.34 + 0.4 * lift) * (1 - 0.16 * bob),
      tint: tintOf(host.dataset.modelTint),
      light: [lamp.x * 1.3, -lamp.y * 1.3, 1.5, host.dataset.modelLight === 'off' ? 0 : lamp.on],
      time: clock, still: calm.matches,
    });
    this.dirty = false;
  }

  /** Moves it on by `dt` seconds. Returns true while it still needs frames by itself. */
  step(dt) {
    const lamp = this.lamp, host = this.host;
    // Where the light is wanted: under the pointer or the finger; failing that, wherever the phone is tipped.
    if (tilt.on && !this.drag && lamp.goal === 0 && clock > lamp.until) { lamp.goalX = tilt.x; lamp.goalY = tilt.y; }
    const lit = lamp.goal || clock < lamp.until || (tilt.on && clock - tilt.at < 4) ? 1 : 0;
    if (calm.matches) {
      // Nothing by itself; what the visitor did is simply done.
      this.spin = 0; this.drift = 0; this.lean = 0; this.float = 0; this.flourish = -1; this.arrive = -1; this.busy = false;
      this.zoom = this.zoomGoal; lamp.x = lamp.goalX; lamp.y = lamp.goalY; lamp.on = lit;
      if (this.homing) { this.yaw = this.homing.yaw; this.pitch = this.restPitch; this.homing = null; }
      return false;
    }
    let moving = false, busy = false;
    if (this.arrive >= 0) { this.arrive += dt; if (this.arrive >= 0.8) this.arrive = -1; moving = true; }
    if (this.flourish >= 0) { this.flourish += dt; if (this.flourish >= 0.9) { this.flourish = -1; } moving = true; }
    if (Math.abs(this.zoomGoal - this.zoom) > 0.0015) { this.zoom += (this.zoomGoal - this.zoom) * Math.min(1, dt * 11); busy = true; } else this.zoom = this.zoomGoal;
    if (Math.abs(lit - lamp.on) > 0.004 || Math.abs(lamp.goalX - lamp.x) + Math.abs(lamp.goalY - lamp.y) > 0.004) {
      lamp.on += (lit - lamp.on) * Math.min(1, dt * (lit ? 9 : 3.2));
      lamp.x += (lamp.goalX - lamp.x) * Math.min(1, dt * 12); lamp.y += (lamp.goalY - lamp.y) * Math.min(1, dt * 12);
      busy = true;
    } else lamp.on = lit;
    if (!this.drag && !this.pinch) {
      const since = clock - this.handled, idle = host.dataset.modelSpin !== 'off';
      if (this.homing) {
        // Back the way it arrived, by the shorter way round, easing in.
        const k = Math.min(1, dt * 7);
        this.yaw += (this.homing.yaw - this.yaw) * k; this.pitch += (this.restPitch - this.pitch) * k;
        if (Math.abs(this.homing.yaw - this.yaw) < 0.003 && Math.abs(this.restPitch - this.pitch) < 0.003) { this.yaw = this.homing.yaw; this.pitch = this.restPitch; this.homing = null; }
        busy = true;
      } else {
        // What is left of a flick: it spins on and slows.
        if (Math.abs(this.drift) > 0.02) { this.yaw += this.drift * dt; this.drift *= Math.exp(-2.4 * dt); moving = true; } else this.drift = 0;
        // Its tilt: carried on by the flick, then drawn back upright on a soft spring that passes the mark once, a little.
        const over = Math.abs(this.pitch) > 1.0, home = since > 1.6;
        if (home || over) this.lean += (((home ? this.restPitch : clamp(this.pitch, -1, 1)) - this.pitch) * 30 - this.lean * 8.5) * dt;
        else this.lean *= Math.exp(-3.2 * dt);
        if (Math.abs(this.lean) > 0.003 || (home && Math.abs(this.restPitch - this.pitch) > 0.002)) { this.pitch += this.lean * dt; moving = true; } else this.lean = 0;
      }
      const goal = idle && !this.homing && since > 1.4 ? 1 : 0;
      this.spin += (goal - this.spin) * Math.min(1, dt * 1.6);
      if (idle && (goal || this.spin > 0.01)) { this.yaw += IDLE_SPEED * this.spin * dt; moving = true; }
      const floats = host.dataset.modelFloat === 'on' || (idle && host.dataset.modelFloat !== 'off');
      const up = floats && since > 1.4 ? 1 : 0;
      this.float += (up - this.float) * Math.min(1, dt * 1.3);
      if (up || this.float > 0.004) moving = true; else this.float = 0;
    }
    if (tilt.on && clock - tilt.at < 0.5) moving = true;
    if (this.mesh?.moving) moving = true;
    this.busy = busy;
    return moving || busy;
  }

  // ---- hands on ----
  handle() { this.handled = clock; this.touched = performance.now(); this.spin = 0; this.want(); wake(); }
  zoomable() { return this.host.dataset.modelZoom !== 'off'; }

  /** Brings it to `zoom` times its size (1 is how it arrived), within limits. `direct`: now, not eased (a pinch is its own easing). */
  zoomTo(zoom, direct = false) {
    this.zoomGoal = clamp(zoom, ZOOM_MIN, ZOOM_MAX);
    if (direct || calm.matches) this.zoom = this.zoomGoal;
    this.host.toggleAttribute('data-model-zoomed', Math.abs(this.zoomGoal - 1) > 0.02);
    this.dirty = true;
  }

  /** Points the light at a place on the screen (the pointer, a finger). `hold` seconds: how long it stays after a touch lifts. */
  aim(x, y, hold = 0) {
    const box = this.host.getBoundingClientRect(), lamp = this.lamp;
    lamp.goalX = clamp(((x - box.left) / Math.max(1, box.width)) * 2 - 1, -1.5, 1.5);
    lamp.goalY = clamp(((y - box.top) / Math.max(1, box.height)) * 2 - 1, -1.5, 1.5);
    if (hold) lamp.until = clock + hold; else lamp.goal = 1;
    if (calm.matches) this.dirty = true;
    wake();
  }

  /** Takes that light away again. */
  dim() { this.lamp.goal = 0; this.dirty = true; wake(); }

  /** Puts it back the way it arrived: turned as it was, upright, at its own size. */
  reset() {
    if (!this.mesh) return;
    if (this.flourish >= 0) { this.yaw += ease(this.flourish / 0.9) * TAU; this.flourish = -1; }
    this.homing = { yaw: this.mesh.yaw + Math.round((this.yaw - this.mesh.yaw) / TAU) * TAU };
    this.drift = 0; this.lean = 0;
    this.zoomTo(1);
    this.dirty = true;
    this.handle();
  }

  spread() { const [a, b] = [...this.pointers.values()]; return Math.max(8, Math.hypot(a.x - b.x, a.y - b.y)); }

  down(e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { this.host.setPointerCapture(e.pointerId); } catch { /* the pointer is gone already */ }
    this.held = true;
    if (this.pointers.size === 2 && this.zoomable() && !this.pinch) {
      // A second finger: the two of them zoom, and the turn the first had started is over.
      this.drag = null;
      this.pinch = { from: this.zoomGoal, spread: this.spread() };
      this.handle();
      return;
    }
    if (this.pointers.size > 1) return;
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, at: performance.now(), began: performance.now(), speed: 0, tip: 0, moved: 0, mouse: e.pointerType !== 'touch' };
    this.host.classList.add('model-held');
    this.drift = 0; this.lean = 0; this.homing = null;
    this.aim(e.clientX, e.clientY);
    this.handle();
  }

  move(e) {
    const at = this.pointers.get(e.pointerId);
    if (at) { at.x = e.clientX; at.y = e.clientY; }
    if (this.pinch) {
      if (!this.pinch.gesture && this.pointers.size >= 2) this.zoomTo(this.pinch.from * (this.spread() / this.pinch.spread), true);
      this.handle();
      return;
    }
    const d = this.drag;
    if (!d || e.pointerId !== d.id) {
      // Not held: a mouse passing over it carries the light.
      if (!d && e.pointerType === 'mouse') this.aim(e.clientX, e.clientY);
      return;
    }
    const now = performance.now(), dx = e.clientX - d.x, dy = e.clientY - d.y, box = this.host.getBoundingClientRect();
    const turn = (dx / Math.max(120, Math.min(box.width, box.height))) * 3.4;
    const dt = Math.max(1, now - d.at) / 1000;
    this.yaw += turn;
    d.speed = d.speed * 0.6 + (turn / dt) * 0.4;
    d.moved = Math.max(d.moved, Math.hypot(e.clientX - d.startX, e.clientY - d.startY));
    // A mouse tips it as well as turning it. A finger does too, once the swipe is plainly sideways and so plainly
    // the model's: until then up and down belongs to the page, to scroll.
    if (d.mouse || d.moved > 16) {
      const tip = (dy / Math.max(120, box.height)) * 2.2;
      this.pitch = clamp(this.pitch + tip, -1.25, 1.25);
      d.tip = d.tip * 0.6 + (tip / dt) * 0.4;
    }
    d.x = e.clientX; d.y = e.clientY; d.at = now;
    this.aim(e.clientX, e.clientY);
    this.dirty = true;
    this.handle();
  }

  up(e, clean) {
    this.pointers.delete(e.pointerId);
    try { this.host.releasePointerCapture(e.pointerId); } catch { /* released already */ }
    if (this.pinch && !this.pinch.gesture) {
      if (this.pointers.size < 2) { this.pinch = null; this.lastTap = -1e9; if (!this.pointers.size) this.host.classList.remove('model-held'); }
      this.handle();
      return;
    }
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.drag = null;
    this.host.classList.remove('model-held');
    const now = performance.now();
    if (!d.mouse) { this.lamp.goal = 0; this.lamp.until = clock + 0.9; }   // a finger's light lingers a moment after it lifts
    if (clean && d.moved < 7 && now - d.began < 450) {
      // A tap is a closer look; a second one straight after puts it back.
      const again = now - this.lastTap < 340 && Math.hypot(e.clientX - this.tapAt[0], e.clientY - this.tapAt[1]) < 34;
      this.lastTap = again ? -1e9 : now; this.tapAt = [e.clientX, e.clientY];
      if (again) this.reset(); else this.inspect();
    } else if (clean && now - d.at < 90 && !calm.matches) {
      this.drift = clamp(d.speed, -16, 16);
      this.lean = clamp(d.tip, -5, 5);
    }
    this.handle();
  }

  /** The wheel zooms once the model has been taken hold of (or has the focus); a trackpad pinch always does. */
  wheel(e) {
    if (!this.zoomable() || !this.mesh) return;
    const pinch = e.ctrlKey || e.metaKey;
    if (!pinch && !this.held && document.activeElement !== this.host) return;
    const next = clamp(this.zoomGoal * Math.exp(-e.deltaY * (pinch ? 0.012 : 0.0024)), ZOOM_MIN, ZOOM_MAX);
    if (next === this.zoomGoal && !pinch) return;   // as far as it goes: the page scrolls on, so nobody is stuck here
    e.preventDefault();
    this.zoomTo(next, pinch);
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
    const turn = { ArrowLeft: -1, ArrowRight: 1 }[e.key], tilted = { ArrowUp: -1, ArrowDown: 1 }[e.key], closer = { '+': 1, '=': 1, '-': -1, _: -1 }[e.key];
    if (turn) { this.homing = null; if (calm.matches) this.yaw += turn * 0.3; else this.drift = clamp(this.drift + turn * 2.4, -16, 16); }
    else if (tilted) { this.homing = null; this.pitch = clamp(this.pitch + tilted * 0.14, -1.0, 1.0); }
    else if (closer && this.zoomable()) this.zoomTo(this.zoomGoal * (closer > 0 ? 1.18 : 1 / 1.18));
    else if (e.key === '0') this.reset();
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
    this.host.removeAttribute('data-model-zoomed');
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
    const busy = v.drag || v.pinch || v.busy || v.flourish >= 0 || v.arrive >= 0 || v.drift !== 0 || v.lean !== 0;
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

// ---- the way the phone is held ----------------------------------------------------------------------------------

function onTilt(e) {
  if (e.beta == null || e.gamma == null) return;
  // Measured from how the phone was being held when it began, so "level" is wherever the visitor is comfortable.
  tilt.from ??= { beta: e.beta, gamma: e.gamma };
  tilt.x = clamp((e.gamma - tilt.from.gamma) / 28, -1.3, 1.3);
  tilt.y = clamp((e.beta - tilt.from.beta) / 28, -1.3, 1.3);
  tilt.at = clock;
  // The comfortable way to hold it drifts: so does "level", slowly.
  tilt.from.beta += (e.beta - tilt.from.beta) * 0.004; tilt.from.gamma += (e.gamma - tilt.from.gamma) * 0.004;
  wake();
}

/** True where the way the device is held can be read at all (phones and tablets). */
export const canTilt = () => 'DeviceOrientationEvent' in window && matchMedia('(pointer: coarse)').matches;

/**
 * Lets every model's light (and a little of its lean) follow the way the phone is held. Phones only allow this from a
 * tap, so call it from one. Resolves to "on", "denied" (the visitor, or the browser, said no) or "none" (no such sensor).
 */
export async function tiltModels() {
  const Orientation = window.DeviceOrientationEvent;
  if (!Orientation) return 'none';
  try {
    if (typeof Orientation.requestPermission === 'function' && (await Orientation.requestPermission()) !== 'granted') return 'denied';
  } catch { return 'denied'; }
  if (!tilt.on) { tilt.on = true; tilt.from = null; addEventListener('deviceorientation', onTilt); }
  wake();
  return 'on';
}

/** Stops following the way the phone is held. */
export function untiltModels() {
  if (!tilt.on) return;
  tilt.on = false; tilt.x = 0; tilt.y = 0;
  removeEventListener('deviceorientation', onTilt);
  for (const v of viewers.values()) v.dirty = true;
  wake();
}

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
