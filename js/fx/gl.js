// The small WebGL2 kit that js/fx/stardust-cursor.js and js/fx/vapor-type.js share: a context, a program with uniforms set by
// name, a render target, and reading a CSS colour as numbers. Plain WebGL2, nothing else.

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

/** A WebGL2 context on `canvas`, or null. With `software` false (the default) a software renderer counts as none. */
export function webgl2(canvas, { software = false, alpha = true } = {}) {
  let gl = null;
  try { gl = canvas.getContext('webgl2', { alpha, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: !software }); } catch { return null; }
  if (!gl) return null;
  if (!software) {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    if (SOFTWARE.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)))) { gl.getExtension('WEBGL_lose_context')?.loseContext(); return null; }
  }
  return gl;
}

/** Compiles a program. Returns { p, set(name, value) } (a sampler takes the unit it is on), or null. */
export function program(gl, vertex, fragment) {
  const p = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { if (!gl.isContextLost()) console.warn(gl.getShaderInfoLog(shader)); return null; }
    gl.attachShader(p, shader);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { if (!gl.isContextLost()) console.warn(gl.getProgramInfoLog(p)); return null; }
  const info = new Map();
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const { name, type } = gl.getActiveUniform(p, i);
    info.set(name.replace(/\[0\]$/, ''), { type, at: gl.getUniformLocation(p, name) });
  }
  const set = (name, value) => {
    const u = info.get(name);
    if (!u) return;
    if (u.type === gl.FLOAT) gl.uniform1f(u.at, value);
    else if (u.type === gl.INT || u.type === gl.SAMPLER_2D) gl.uniform1i(u.at, value);
    else if (u.type === gl.FLOAT_VEC2) gl.uniform2fv(u.at, value);
    else if (u.type === gl.FLOAT_VEC3) gl.uniform3fv(u.at, value);
    else if (u.type === gl.FLOAT_VEC4) gl.uniform4fv(u.at, value);
    else if (u.type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(u.at, false, value);
  };
  return { p, set };
}

/** A texture of `w` x `h` that can be drawn into: { tex, fbo, w, h }. `half` is 16-bit floats, otherwise 32-bit. Null if the card refuses. */
export function target(gl, w, h, { half = true, filter = gl.NEAREST } = {}) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, half ? gl.RGBA16F : gl.RGBA32F, w, h, 0, gl.RGBA, half ? gl.HALF_FLOAT : gl.FLOAT, null);
  for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (!ok) { gl.deleteTexture(tex); gl.deleteFramebuffer(fbo); return null; }
  return { tex, fbo, w, h, half, filter };
}

/** Gives a target a new size (what was in it is gone). */
export function resize(gl, t, w, h) {
  t.w = w; t.h = h;
  gl.bindTexture(gl.TEXTURE_2D, t.tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, t.half ? gl.RGBA16F : gl.RGBA32F, w, h, 0, gl.RGBA, t.half ? gl.HALF_FLOAT : gl.FLOAT, null);
}

export const free = (gl, t) => { if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); } };

export const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

export function toOklab([r, g, b]) {
  const lr = toLinear(r), lg = toLinear(g), lb = toLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

let ink = null;
/** Any CSS colour as [r, g, b] in 0 to 1 (sRGB). `fallback` if it cannot be read. */
export function rgbOf(value, fallback = [1, 1, 1]) {
  ink ||= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!ink || !value) return fallback;
  ink.clearRect(0, 0, 1, 1);
  ink.fillStyle = '#010203';
  ink.fillStyle = value;
  ink.fillRect(0, 0, 1, 1);
  const d = ink.getImageData(0, 0, 1, 1).data;
  return [d[0] / 255, d[1] / 255, d[2] / 255];
}
