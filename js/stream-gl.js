// The few pieces of Three.js that js/stream.js uses, written straight onto WebGL2, so the front page does not have to
// download the whole library for one full-screen effect. Same names, same behaviour, for that use only: full-screen
// shader passes, half-float render targets, a letter atlas and a one-row data texture. Nothing else is here.

export const RedFormat = 'red', RGBAFormat = 'rgba';
export const UnsignedByteType = 'ubyte', HalfFloatType = 'half';
export const NearestFilter = 'nearest', LinearFilter = 'linear', LinearMipmapLinearFilter = 'mipmap';
export const NoColorSpace = '', NoBlending = 0, GLSL3 = '300 es';

export class Vector2 {
  constructor(x = 0, y = 0) { this.x = x; this.y = y; }
  set(x, y) { this.x = x; this.y = y; return this; }
}
export class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
export class Vector4 {
  constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; }
  set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; return this; }
}

// ---- textures ----------------------------------------------------------------------------------------------------------

class Texture {
  constructor() {
    this.minFilter = LinearFilter; this.magFilter = LinearFilter; this.generateMipmaps = false;
    this.flipY = false; this.unpackAlignment = 4; this.anisotropy = 1; this.colorSpace = NoColorSpace;
    this.version = 1; this.gl = null;   // gl: { handle, owner, generation, version } once a renderer has it
  }
  set needsUpdate(yes) { if (yes) this.version++; }
  dispose() { this.gl?.owner.dropTexture(this); }
}
export class DataTexture extends Texture {
  constructor(data, width, height, format, type) {
    super();
    Object.assign(this, { data, width, height, format, type, minFilter: NearestFilter, magFilter: NearestFilter, unpackAlignment: 1 });
  }
}
export class CanvasTexture extends Texture {
  constructor(image) {
    super();
    Object.assign(this, { image, flipY: true, minFilter: LinearMipmapLinearFilter, generateMipmaps: true });
  }
}

export class WebGLRenderTarget {
  constructor(width, height, { type = UnsignedByteType } = {}) {
    this.width = width; this.height = height; this.type = type;
    this.texture = { target: this };
    this.gl = null;   // { texture, frame, owner, generation }
  }
  dispose() { this.gl?.owner.dropTarget(this); }
}

// ---- the scene: one full-screen quad -----------------------------------------------------------------------------------

export class ShaderMaterial {
  constructor({ uniforms, vertexShader, fragmentShader }) { Object.assign(this, { uniforms, vertexShader, fragmentShader }); this.owners = new Set(); }
  dispose() { for (const owner of this.owners) owner.dropProgram(this); this.owners.clear(); }
}
export class PlaneGeometry { dispose() {} }
export class Mesh { constructor(geometry, material) { this.geometry = geometry; this.material = material; this.frustumCulled = true; } }
export class Scene { constructor() { this.mesh = null; } add(mesh) { this.mesh = mesh; } }
export class OrthographicCamera {}

// ---- the renderer ------------------------------------------------------------------------------------------------------

const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n';

export class WebGLRenderer {
  constructor({ canvas, alpha = false, antialias = false, powerPreference } = {}) {
    // (A machine that could only draw this in software says so here, and gets the planet instead of a slideshow.)
    const gl = canvas.getContext('webgl2', { alpha, antialias, powerPreference, premultipliedAlpha: true, depth: false, stencil: false, failIfMajorPerformanceCaveat: true });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl; this.canvas = canvas; this.ratio = 1; this.target = null; this.autoClear = true; this.generation = 0;
    this.capabilities = {
      isWebGL2: true,
      getMaxAnisotropy: () => { const ext = gl.getExtension('EXT_texture_filter_anisotropic'); return ext ? gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 1; },
    };
    this.extensions = { has: (name) => !!gl.getExtension(name) };   // (asking for one also turns it on)
    this.programs = new Map(); this.textures = new Set(); this.targets = new Set(); this.quad = null;
    // A lost and restored context has none of the old objects: forget them all, and they are made again when next used.
    this.onRestored = () => {
      this.generation++; this.programs.clear(); this.textures.clear(); this.targets.clear(); this.quad = null;
      for (const name of ['EXT_color_buffer_float', 'EXT_color_buffer_half_float']) gl.getExtension(name);
    };
    canvas.addEventListener('webglcontextrestored', this.onRestored);
  }

  setPixelRatio(ratio) { this.ratio = ratio; }
  setSize(width, height) { this.canvas.width = Math.floor(width * this.ratio); this.canvas.height = Math.floor(height * this.ratio); }
  setRenderTarget(target) { this.target = target; }

  compile(material) {
    let made = this.programs.get(material);
    if (made) return made;
    const gl = this.gl, program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, `${HEAD}in vec3 position;\nin vec2 uv;\n${material.vertexShader}`], [gl.FRAGMENT_SHADER, HEAD + material.fragmentShader]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.bindAttribLocation(program, 0, 'position');
    gl.bindAttribLocation(program, 1, 'uv');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) console.error(gl.getProgramInfoLog(program));
    const uniforms = [];
    for (let i = 0, n = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) || 0; i < n; i++) {
      const info = gl.getActiveUniform(program, i), name = info.name.replace(/\[0\]$/, '');
      uniforms.push({ name, type: info.type, size: info.size, array: info.name.endsWith('[0]'), at: gl.getUniformLocation(program, info.name) });
    }
    made = { program, uniforms };
    this.programs.set(material, made);
    material.owners.add(this);
    return made;
  }

  /** The GL texture for a texture of ours, made and filled when first used or changed. Bound to the active unit. */
  bind(texture) {
    const gl = this.gl;
    if (texture.target) { gl.bindTexture(gl.TEXTURE_2D, this.frame(texture.target).texture); return; }
    let own = texture.gl;
    if (!own || own.owner !== this || own.generation !== this.generation) {
      own = texture.gl = { handle: gl.createTexture(), owner: this, generation: this.generation, version: 0 };
      this.textures.add(texture);
    }
    gl.bindTexture(gl.TEXTURE_2D, own.handle);
    if (own.version === texture.version) return;
    own.version = texture.version;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, texture.flipY);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, texture.unpackAlignment);
    if (texture.data) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, texture.width, texture.height, 0, gl.RED, gl.UNSIGNED_BYTE, texture.data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, texture.image);
    const filter = { [NearestFilter]: gl.NEAREST, [LinearFilter]: gl.LINEAR, [LinearMipmapLinearFilter]: gl.LINEAR_MIPMAP_LINEAR };
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter[texture.minFilter]);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter[texture.magFilter]);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
    if (sharp && texture.anisotropy > 1) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, texture.anisotropy);
    if (texture.generateMipmaps) gl.generateMipmap(gl.TEXTURE_2D);
  }

  /** The framebuffer and texture of a render target, made when first used. */
  frame(target) {
    const gl = this.gl;
    let own = target.gl;
    if (own && own.owner === this && own.generation === this.generation) return own;
    const texture = gl.createTexture(), frame = gl.createFramebuffer(), half = target.type === HalfFloatType;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, half ? gl.RGBA16F : gl.RGBA8, target.width, target.height, 0, gl.RGBA, half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    own = target.gl = { texture, frame, owner: this, generation: this.generation };
    this.targets.add(target);
    return own;
  }

  render(scene) {
    const gl = this.gl, material = scene.mesh.material;
    if (gl.isContextLost()) return;
    const { program, uniforms } = this.compile(material);
    gl.useProgram(program);
    let unit = 0;
    for (const u of uniforms) {
      const value = material.uniforms[u.name]?.value;
      if (value === undefined || value === null) continue;
      if (u.type === gl.SAMPLER_2D) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        this.bind(value);
        gl.uniform1i(u.at, unit++);
      } else if (u.type === gl.INT || u.type === gl.BOOL) gl.uniform1i(u.at, value);
      else if (u.type === gl.FLOAT) gl.uniform1f(u.at, value);
      else {
        const width = u.type === gl.FLOAT_VEC2 ? 2 : u.type === gl.FLOAT_VEC3 ? 3 : 4;
        const list = u.array ? value : [value], flat = new Float32Array(u.size * width);
        for (let i = 0; i < u.size && i < list.length; i++) {
          const v = list[i];
          flat[i * width] = v.x; flat[i * width + 1] = v.y;
          if (width > 2) flat[i * width + 2] = v.z;
          if (width > 3) flat[i * width + 3] = v.w;
        }
        gl[`uniform${width}fv`](u.at, flat);
      }
    }
    // (A new target is made while nothing else is bound: making it binds a texture.)
    const into = this.target ? (gl.activeTexture(gl.TEXTURE0 + unit), this.frame(this.target)) : null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, into ? into.frame : null);
    gl.viewport(0, 0, into ? this.target.width : this.canvas.width, into ? this.target.height : this.canvas.height);
    if (!this.quad) {
      // two triangles over the whole view: x, y, u, v
      this.quad = { array: gl.createVertexArray(), buffer: gl.createBuffer() };
      gl.bindVertexArray(this.quad.array);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quad.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 0, 0, 1, -1, 1, 0, -1, 1, 0, 1, -1, 1, 0, 1, 1, -1, 1, 0, 1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
    }
    gl.bindVertexArray(this.quad.array);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  dropTexture(texture) { if (texture.gl?.generation === this.generation) this.gl.deleteTexture(texture.gl.handle); texture.gl = null; this.textures.delete(texture); }
  dropTarget(target) {
    if (target.gl?.generation === this.generation) { this.gl.deleteTexture(target.gl.texture); this.gl.deleteFramebuffer(target.gl.frame); }
    target.gl = null; this.targets.delete(target);
  }
  dropProgram(material) { const made = this.programs.get(material); if (made) this.gl.deleteProgram(made.program); this.programs.delete(material); }

  dispose() {
    for (const texture of [...this.textures]) this.dropTexture(texture);
    for (const target of [...this.targets]) this.dropTarget(target);
    for (const material of [...this.programs.keys()]) this.dropProgram(material);
    if (this.quad) { this.gl.deleteVertexArray(this.quad.array); this.gl.deleteBuffer(this.quad.buffer); this.quad = null; }
    this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
  }
  forceContextLoss() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}
