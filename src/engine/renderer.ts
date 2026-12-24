import vertSource from './quad.vert?raw';
import driftSource from './drift.frag?raw';
import overlaySource from './overlay.frag?raw';
import { MAX_LAYERS, type Motion } from './effects';
import type { Size } from './mask';

/** Where the picture sits on the canvas, in canvas pixels. */
export interface View {
  x: number;
  y: number;
  width: number;
  height: number;
}

type Uniforms = Record<string, WebGLUniformLocation | null>;

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  private drift!: { program: WebGLProgram; at: Uniforms };
  private overlay!: { program: WebGLProgram; at: Uniforms };
  private picture!: WebGLTexture;
  private masks!: [WebGLTexture, WebGLTexture];
  private pictureSize: Size = { width: 1, height: 1 };
  private target: { fbo: WebGLFramebuffer; texture: WebGLTexture; size: Size } | null = null;

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true });
    if (!gl) throw new Error('This device does not support WebGL 2, which Driftpaper needs to draw motion.');
    this.gl = gl;
    this.setup();
  }

  /** Creates all GPU objects. Call again after the context was lost and restored. */
  setup() {
    this.target = null;
    this.drift = this.build(driftSource, [
      'u_view', 'u_image', 'u_masksA', 'u_masksB', 'u_aspect', 'u_lod', 'u_phase', 'u_count',
      'u_kind', 'u_dir', 'u_motion', 'u_extra', 'u_span',
    ]);
    this.overlay = this.build(overlaySource, ['u_view', 'u_masksA', 'u_masksB', 'u_layer', 'u_ink', 'u_alpha', 'u_hatch']);
    this.picture = this.texture(this.gl.LINEAR_MIPMAP_LINEAR, this.gl.MIRRORED_REPEAT);
    this.masks = [this.texture(this.gl.LINEAR, this.gl.CLAMP_TO_EDGE), this.texture(this.gl.LINEAR, this.gl.CLAMP_TO_EDGE)];
    this.setMasks([], { width: 1, height: 1 });
  }

  setPicture(source: HTMLCanvasElement) {
    const { gl } = this;
    this.pictureSize = { width: source.width, height: source.height };
    gl.bindTexture(gl.TEXTURE_2D, this.picture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  /** Packs up to eight masks into the channels of two textures. */
  setMasks(masks: readonly Uint8Array[], size: Size) {
    const { gl } = this;
    for (let t = 0; t < 2; t++) {
      const group = masks.slice(t * 4, t * 4 + 4);
      const { width, height } = group.length ? size : { width: 1, height: 1 };
      const data = new Uint8Array(width * height * 4);
      group.forEach((mask, c) => {
        for (let i = 0, o = c; i < mask.length; i++, o += 4) data[o] = mask[i];
      });
      gl.bindTexture(gl.TEXTURE_2D, this.masks[t]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    }
  }

  draw(view: View, motions: readonly Motion[], phase: number) {
    const { gl } = this;
    const { width, height } = gl.canvas;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const clip = [
      (2 * view.width) / width, (-2 * view.height) / height,
      (2 * view.x) / width - 1, 1 - (2 * view.y) / height,
    ];
    this.paint(clip, view.width, motions, phase);
  }

  drawOverlay(view: View, layer: number, ink: [number, number, number], alpha: number, hatch: number) {
    const { gl } = this;
    const { width, height } = gl.canvas;
    const { program, at } = this.overlay;
    gl.useProgram(program);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.bind(at);
    gl.uniform4f(at.u_view, (2 * view.width) / width, (-2 * view.height) / height, (2 * view.x) / width - 1, 1 - (2 * view.y) / height);
    gl.uniform1i(at.u_layer, layer);
    gl.uniform3f(at.u_ink, ...ink);
    gl.uniform1f(at.u_alpha, alpha);
    gl.uniform1f(at.u_hatch, hatch);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** Renders one frame at `size` and reads it back as RGBA, top row first. */
  readFrame(size: Size, motions: readonly Motion[], phase: number, into: Uint8Array) {
    const { gl } = this;
    if (!this.target || this.target.size.width !== size.width || this.target.size.height !== size.height) {
      this.releaseTarget();
      const texture = this.texture(gl.NEAREST, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size.width, size.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const fbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        throw new Error(`The graphics card cannot render at ${size.width} x ${size.height}.`);
      }
      this.target = { fbo, texture, size: { ...size } };
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target.fbo);
    gl.viewport(0, 0, size.width, size.height);
    gl.disable(gl.BLEND);
    // readPixels starts at the bottom, so draw upside down.
    this.paint([2, 2, -1, -1], size.width, motions, phase);
    gl.readPixels(0, 0, size.width, size.height, gl.RGBA, gl.UNSIGNED_BYTE, into);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  releaseTarget() {
    if (!this.target) return;
    this.gl.deleteFramebuffer(this.target.fbo);
    this.gl.deleteTexture(this.target.texture);
    this.target = null;
  }

  private paint(view: number[], widthOnScreen: number, motions: readonly Motion[], phase: number) {
    const { gl } = this;
    const { program, at } = this.drift;
    const list = motions.slice(0, MAX_LAYERS);
    gl.useProgram(program);
    this.bind(at);
    gl.uniform1i(at.u_image, 0);
    gl.uniform4fv(at.u_view, view);
    gl.uniform1f(at.u_aspect, this.pictureSize.width / this.pictureSize.height);
    gl.uniform1f(at.u_lod, Math.max(0, Math.log2(this.pictureSize.width / widthOnScreen)));
    gl.uniform1f(at.u_phase, phase);
    gl.uniform1i(at.u_count, list.length);
    if (list.length) {
      gl.uniform1iv(at.u_kind, list.map((m) => m.kind));
      gl.uniform2fv(at.u_dir, list.flatMap((m) => m.dir));
      gl.uniform4fv(at.u_motion, list.flatMap((m) => m.motion));
      gl.uniform4fv(at.u_extra, list.flatMap((m) => m.extra));
      gl.uniform2fv(at.u_span, list.flatMap((m) => m.span));
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private bind(at: Uniforms) {
    const { gl } = this;
    [this.picture, ...this.masks].forEach((texture, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
    });
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(at.u_masksA, 1);
    gl.uniform1i(at.u_masksB, 2);
  }

  private texture(min: number, wrap: number): WebGLTexture {
    const { gl } = this;
    const texture = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, min === gl.NEAREST ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return texture;
  }

  private build(fragment: string, names: string[]): { program: WebGLProgram; at: Uniforms } {
    const { gl } = this;
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, vertSource], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        throw new Error(`Shader failed to compile: ${gl.getShaderInfoLog(shader)}`);
      }
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(`Shader failed to link: ${gl.getProgramInfoLog(program)}`);
    }
    return { program, at: Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(program, n)])) };
  }
}
