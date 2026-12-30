import { FILTERS_CATALOG } from "../zine/assetsCatalog";
import { resolvePublicAssetUrl } from "../zine/photoAssets";

export interface ParsedLut {
  id: string;
  size: number;
  domainMin: [number, number, number];
  domainMax: [number, number, number];
  /** Packed RGBA texture bytes of dimensions (size * size) x size */
  packedRgba: Uint8Array;
}

const lutCache = new Map<string, Promise<ParsedLut>>();

export function parseCubeText(id: string, text: string): ParsedLut {
  let size = 33;
  let domainMin: [number, number, number] = [0, 0, 0];
  let domainMax: [number, number, number] = [1, 1, 1];
  const values: number[] = [];

  const lines = text.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("TITLE") || line.startsWith("LUT_1D_SIZE")) continue;
    if (line.startsWith("LUT_3D_SIZE")) {
      size = parseInt(line.split(/\s+/)[1], 10);
      continue;
    }
    if (line.startsWith("DOMAIN_MIN")) {
      const parts = line.split(/\s+/).slice(1).map(Number);
      if (parts.length === 3) domainMin = [parts[0], parts[1], parts[2]];
      continue;
    }
    if (line.startsWith("DOMAIN_MAX")) {
      const parts = line.split(/\s+/).slice(1).map(Number);
      if (parts.length === 3) domainMax = [parts[0], parts[1], parts[2]];
      continue;
    }
    const parts = line.split(/\s+/);
    if (parts.length >= 3) {
      const r = Number(parts[0]);
      const g = Number(parts[1]);
      const b = Number(parts[2]);
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
        values.push(r, g, b);
      }
    }
  }

  const expected = size * size * size;
  if (values.length < expected * 3) {
    throw new Error(`LUT ${id} 数据不完整：期望 ${expected} 条目，实际 ${values.length / 3}`);
  }

  // .cube ordering: R fastest, then G, then B.
  // Pack into 2D texture: width = size * size (x = b * size + r), height = size (y = g)
  const texW = size * size;
  const texH = size;
  const packedRgba = new Uint8Array(texW * texH * 4);

  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const srcIdx = (b * size * size + g * size + r) * 3;
        const dstX = b * size + r;
        const dstY = g;
        const dstIdx = (dstY * texW + dstX) * 4;
        packedRgba[dstIdx] = Math.max(0, Math.min(255, Math.round(values[srcIdx] * 255)));
        packedRgba[dstIdx + 1] = Math.max(0, Math.min(255, Math.round(values[srcIdx + 1] * 255)));
        packedRgba[dstIdx + 2] = Math.max(0, Math.min(255, Math.round(values[srcIdx + 2] * 255)));
        packedRgba[dstIdx + 3] = 255;
      }
    }
  }

  return { id, size, domainMin, domainMax, packedRgba };
}

export async function loadLut(filterId: string): Promise<ParsedLut | null> {
  if (!filterId || filterId === "original") return null;
  const existing = lutCache.get(filterId);
  if (existing) return existing;

  const meta = FILTERS_CATALOG.find((f) => f.id === filterId);
  if (!meta?.file) return null;

  const p = fetch(resolvePublicAssetUrl(meta.file))
    .then((res) => {
      if (!res.ok) throw new Error(`加载 LUT 失败 (${res.status})`);
      return res.text();
    })
    .then((txt) => parseCubeText(filterId, txt));

  lutCache.set(filterId, p);
  try {
    return await p;
  } catch (err) {
    lutCache.delete(filterId);
    throw err;
  }
}

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
uniform float u_mirror;
uniform float u_flipY;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
  float ux = (a_pos.x + 1.0) * 0.5;
  if (u_mirror > 0.5) ux = 1.0 - ux;
  float uy = (a_pos.y + 1.0) * 0.5;
  if (u_flipY > 0.5) uy = 1.0 - uy;
  v_uv = vec2(ux, uy);
}
`;

const FRAG_SRC = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform sampler2D u_image;
uniform sampler2D u_lut;
uniform float u_hasLut;
uniform float u_lutSize;
uniform vec3 u_domainMin;
uniform vec3 u_domainMax;
uniform float u_intensity;

vec3 sampleLut(vec3 c) {
  float N = u_lutSize;
  vec3 norm = clamp((c - u_domainMin) / max(u_domainMax - u_domainMin, vec3(0.0001)), 0.0, 1.0);
  float rIdx = norm.r * (N - 1.0);
  float gIdx = norm.g * (N - 1.0);
  float bIdx = norm.b * (N - 1.0);

  float b0 = floor(bIdx);
  float b1 = min(N - 1.0, b0 + 1.0);
  float bFrac = bIdx - b0;

  float texW = N * N;
  float u0 = (b0 * N + rIdx + 0.5) / texW;
  float u1 = (b1 * N + rIdx + 0.5) / texW;
  float v = (gIdx + 0.5) / N;

  vec3 col0 = texture2D(u_lut, vec2(u0, v)).rgb;
  vec3 col1 = texture2D(u_lut, vec2(u1, v)).rgb;
  return mix(col0, col1, bFrac);
}

void main() {
  vec4 src = texture2D(u_image, v_uv);
  if (u_hasLut < 0.5) {
    gl_FragColor = src;
    return;
  }
  vec3 graded = sampleLut(src.rgb);
  vec3 outRgb = mix(src.rgb, graded, u_intensity);
  gl_FragColor = vec4(outRgb, src.a);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("无法创建 WebGL 着色器");
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`着色器编译失败: ${info}`);
  }
  return shader;
}

function createProgram(gl: WebGLRenderingContext): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  const prog = gl.createProgram();
  if (!prog) throw new Error("无法创建 WebGL 程序");
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(`WebGL 程序链接失败: ${gl.getProgramInfoLog(prog)}`);
  }
  return prog;
}

class SharedWebGlLutContext {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  srcTex: WebGLTexture;
  lutTextures = new Map<string, WebGLTexture>();
  posBuf: WebGLBuffer;

  constructor(targetCanvas?: HTMLCanvasElement) {
    this.canvas = targetCanvas ?? document.createElement("canvas");
    const gl = this.canvas.getContext("webgl", {
      preserveDrawingBuffer: true,
      premultipliedAlpha: false,
      alpha: true,
    });
    if (!gl) throw new Error("浏览器不支持 WebGL");
    this.gl = gl;
    this.program = createProgram(gl);
    gl.useProgram(this.program);

    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    const loc = gl.getAttribLocation(this.program, "a_pos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.posBuf = buf;

    this.srcTex = this.createLinearTexture();
  }

  private createLinearTexture(): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  private getOrUploadLutTexture(lut: ParsedLut): WebGLTexture {
    const existing = this.lutTextures.get(lut.id);
    if (existing) return existing;
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE1);
    const tex = this.createLinearTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      lut.size * lut.size,
      lut.size,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      lut.packedRgba
    );
    this.lutTextures.set(lut.id, tex);
    return tex;
  }

  render(
    source: TexImageSource,
    width: number,
    height: number,
    lut: ParsedLut | null,
    options: { mirror?: boolean; flipY?: boolean; intensity?: number } = {}
  ) {
    const gl = this.gl;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.uniform1f(gl.getUniformLocation(this.program, "u_mirror"), options.mirror ? 1.0 : 0.0);
    gl.uniform1f(gl.getUniformLocation(this.program, "u_flipY"), options.flipY ? 1.0 : 0.0);
    gl.uniform1f(gl.getUniformLocation(this.program, "u_intensity"), options.intensity ?? 1.0);

    if (lut) {
      const ltex = this.getOrUploadLutTexture(lut);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, ltex);
      gl.uniform1i(gl.getUniformLocation(this.program, "u_lut"), 1);
      gl.uniform1f(gl.getUniformLocation(this.program, "u_hasLut"), 1.0);
      gl.uniform1f(gl.getUniformLocation(this.program, "u_lutSize"), lut.size);
      gl.uniform3fv(gl.getUniformLocation(this.program, "u_domainMin"), lut.domainMin);
      gl.uniform3fv(gl.getUniformLocation(this.program, "u_domainMax"), lut.domainMax);
    } else {
      gl.uniform1f(gl.getUniformLocation(this.program, "u_hasLut"), 0.0);
    }

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.uniform1i(gl.getUniformLocation(this.program, "u_image"), 0);

    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  dispose() {
    const gl = this.gl;
    gl.deleteTexture(this.srcTex);
    for (const tex of this.lutTextures.values()) {
      gl.deleteTexture(tex);
    }
    this.lutTextures.clear();
    gl.deleteBuffer(this.posBuf);
    gl.deleteProgram(this.program);
  }
}

let sharedRenderer: SharedWebGlLutContext | null = null;

function getSharedRenderer(): SharedWebGlLutContext {
  if (sharedRenderer && sharedRenderer.gl.isContextLost()) {
    try {
      sharedRenderer.dispose();
    } catch {
      // Ignore errors while cleaning up a lost context
    }
    sharedRenderer = null;
  }
  if (!sharedRenderer) {
    sharedRenderer = new SharedWebGlLutContext();
  }
  return sharedRenderer;
}

function resetSharedRenderer() {
  if (!sharedRenderer) return;
  try {
    sharedRenderer.dispose();
  } catch {
    // Ignore dispose errors on invalid context
  }
  sharedRenderer = null;
}

/**
 * Software 3D LUT trilinear fallback matching FRAG_SRC when WebGL is unavailable,
 * loses context on mobile Safari, or exceeds GPU texture limits.
 */
function applyLutCpu2d(
  ctx2d: CanvasRenderingContext2D,
  width: number,
  height: number,
  lut: ParsedLut,
  intensity = 1.0
) {
  const imageData = ctx2d.getImageData(0, 0, width, height);
  const data = imageData.data;
  const N = lut.size;
  const texW = N * N;
  const table = lut.packedRgba;
  const minR = lut.domainMin[0];
  const minG = lut.domainMin[1];
  const minB = lut.domainMin[2];
  const rangeR = Math.max(lut.domainMax[0] - minR, 0.0001);
  const rangeG = Math.max(lut.domainMax[1] - minG, 0.0001);
  const rangeB = Math.max(lut.domainMax[2] - minB, 0.0001);
  const maxIdx = N - 1;
  const inv255 = 1 / 255;

  for (let i = 0; i < data.length; i += 4) {
    const sr = data[i];
    const sg = data[i + 1];
    const sb = data[i + 2];

    let nr = (sr * inv255 - minR) / rangeR;
    let ng = (sg * inv255 - minG) / rangeG;
    let nb = (sb * inv255 - minB) / rangeB;
    if (nr < 0) nr = 0;
    else if (nr > 1) nr = 1;
    if (ng < 0) ng = 0;
    else if (ng > 1) ng = 1;
    if (nb < 0) nb = 0;
    else if (nb > 1) nb = 1;

    const rIdx = nr * maxIdx;
    const gIdx = ng * maxIdx;
    const bIdx = nb * maxIdx;

    const r0 = Math.floor(rIdx);
    const g0 = Math.floor(gIdx);
    const b0 = Math.floor(bIdx);
    const r1 = r0 < maxIdx ? r0 + 1 : maxIdx;
    const g1 = g0 < maxIdx ? g0 + 1 : maxIdx;
    const b1 = b0 < maxIdx ? b0 + 1 : maxIdx;

    const rf = rIdx - r0;
    const gf = gIdx - g0;
    const bf = bIdx - b0;

    const row0 = g0 * texW;
    const row1 = g1 * texW;
    const slice0 = b0 * N;
    const slice1 = b1 * N;

    const i000 = (row0 + slice0 + r0) * 4;
    const i100 = (row0 + slice0 + r1) * 4;
    const i010 = (row1 + slice0 + r0) * 4;
    const i110 = (row1 + slice0 + r1) * 4;
    const i001 = (row0 + slice1 + r0) * 4;
    const i101 = (row0 + slice1 + r1) * 4;
    const i011 = (row1 + slice1 + r0) * 4;
    const i111 = (row1 + slice1 + r1) * 4;

    for (let c = 0; c < 3; c++) {
      const c00 = table[i000 + c] + (table[i100 + c] - table[i000 + c]) * rf;
      const c10 = table[i010 + c] + (table[i110 + c] - table[i010 + c]) * rf;
      const c01 = table[i001 + c] + (table[i101 + c] - table[i001 + c]) * rf;
      const c11 = table[i011 + c] + (table[i111 + c] - table[i011 + c]) * rf;
      const c0 = c00 + (c10 - c00) * gf;
      const c1 = c01 + (c11 - c01) * gf;
      const graded = c0 + (c1 - c0) * bf;
      const srcVal = data[i + c];
      data[i + c] = Math.max(0, Math.min(255, Math.round(srcVal + (graded - srcVal) * intensity)));
    }
  }

  ctx2d.putImageData(imageData, 0, 0);
}

/**
 * Applies a LUT filter to an image and returns an independent HTMLCanvasElement.
 * Downsamples if maxDim is set (for editor performance), or runs full-res for export.
 */
export async function applyLutToImage(
  sourceImg: HTMLImageElement | HTMLCanvasElement,
  filterId: string,
  maxDim?: number
): Promise<HTMLCanvasElement> {
  const naturalW =
    sourceImg instanceof HTMLImageElement ? sourceImg.naturalWidth : sourceImg.width;
  const naturalH =
    sourceImg instanceof HTMLImageElement ? sourceImg.naturalHeight : sourceImg.height;

  let targetW = naturalW;
  let targetH = naturalH;
  if (maxDim && Math.max(naturalW, naturalH) > maxDim) {
    const scale = maxDim / Math.max(naturalW, naturalH);
    targetW = Math.max(1, Math.round(naturalW * scale));
    targetH = Math.max(1, Math.round(naturalH * scale));
  }

  const out = document.createElement("canvas");
  out.width = targetW;
  out.height = targetH;
  const ctx2d = out.getContext("2d")!;
  // Always draw to 2D canvas first so EXIF orientation matches "original" consistently.
  ctx2d.drawImage(sourceImg, 0, 0, targetW, targetH);

  if (!filterId || filterId === "original") {
    return out;
  }

  const lut = await loadLut(filterId);
  if (!lut) {
    return out;
  }

  try {
    const renderer = getSharedRenderer();
    const gl = renderer.gl;
    const maxTexSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096;
    if (gl.isContextLost() || targetW > maxTexSize || targetH > maxTexSize) {
      applyLutCpu2d(ctx2d, targetW, targetH, lut, 1.0);
      return out;
    }
    renderer.render(out, targetW, targetH, lut, { flipY: true, intensity: 1.0 });
    if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) {
      resetSharedRenderer();
      applyLutCpu2d(ctx2d, targetW, targetH, lut, 1.0);
      return out;
    }
    ctx2d.clearRect(0, 0, targetW, targetH);
    ctx2d.drawImage(renderer.canvas, 0, 0, targetW, targetH);
    return out;
  } catch {
    resetSharedRenderer();
    try {
      applyLutCpu2d(ctx2d, targetW, targetH, lut, 1.0);
    } catch {
      // Keep original image already drawn on `out`
    }
    return out;
  }
}

/**
 * Dedicated live WebGL renderer for Camera Workbench (disposed on camera close).
 */
export function createLiveCameraLutRenderer(canvas: HTMLCanvasElement) {
  let ctx: SharedWebGlLutContext | null = null;
  let webglAvailable = true;

  try {
    ctx = new SharedWebGlLutContext(canvas);
  } catch {
    webglAvailable = false;
  }

  return {
    isWebGlSupported: () => webglAvailable,
    renderFrame: async (
      video: HTMLVideoElement,
      filterId: string,
      mirror: boolean
    ): Promise<boolean> => {
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (!vw || !vh) return false;

      if (!ctx) {
        if (canvas.width !== vw || canvas.height !== vh) {
          canvas.width = vw;
          canvas.height = vh;
        }
        const c2 = canvas.getContext("2d");
        if (!c2) return false;
        c2.save();
        if (mirror) {
          c2.translate(vw, 0);
          c2.scale(-1, 1);
        }
        c2.drawImage(video, 0, 0, vw, vh);
        c2.restore();
        return true;
      }

      const lut = filterId && filterId !== "original" ? await loadLut(filterId) : null;
      ctx.render(video, vw, vh, lut, { mirror, flipY: true, intensity: 1.0 });
      return true;
    },
    dispose: () => {
      ctx?.dispose();
      ctx = null;
    },
  };
}
