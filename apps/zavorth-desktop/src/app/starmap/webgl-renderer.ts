import { getCategoryStyle } from './color';
import { clamp, nodeRadius } from './geometry';
import type { Palette, Rgb, SimLink, SimNode, Viewport } from './types';

export interface WebGlSceneInput {
  readonly adjacency: Map<string, Set<string>>;
  readonly byId: Map<string, SimNode>;
  readonly dpr: number;
  readonly focusId: null | string;
  readonly hoverLink: null | string;
  readonly links: SimLink[];
  readonly nodes: SimNode[];
  readonly palette: Palette;
  readonly reveal: number;
  readonly size: { h: number; w: number };
  readonly visibleIds?: ReadonlySet<string> | null;
  readonly vp: Viewport;
}

const VERT_SRC = `#version 300 es
precision highp float;
in vec2 a_pos;
in vec4 a_color;
in float a_size;
in float a_shape;
uniform vec2 u_resolution;
out vec4 v_color;
out float v_shape;
void main() {
  vec2 clip = (a_pos / u_resolution) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  gl_PointSize = a_size;
  v_color = a_color;
  v_shape = a_shape;
}
`;

const FRAG_NODE_SRC = `#version 300 es
precision highp float;
in vec4 v_color;
in float v_shape;
out vec4 outColor;
void main() {
  vec2 uv = gl_PointCoord * 2.0 - 1.0;
  float dist = v_shape > 0.5 ? (abs(uv.x) + abs(uv.y)) : length(uv);
  float alpha = 1.0 - smoothstep(0.82, 1.0, dist);
  if (alpha <= 0.01) discard;
  outColor = vec4(v_color.rgb, v_color.a * alpha);
}
`;

const FRAG_LINE_SRC = `#version 300 es
precision highp float;
in vec4 v_color;
out vec4 outColor;
void main() {
  outColor = v_color;
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createProgram(
  gl: WebGL2RenderingContext,
  vertSrc: string,
  fragSrc: string,
): WebGLProgram | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

/**
 * Zero-dependency WebGL2 GPU renderer for high-scale StarMap graphs (1,000+ nodes at 60 FPS).
 */
export class WebGlStarMapRenderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly nodeProg: WebGLProgram;
  private readonly lineProg: WebGLProgram;
  private readonly nodeBuf: WebGLBuffer;
  private readonly lineBuf: WebGLBuffer;

  private constructor(
    gl: WebGL2RenderingContext,
    nodeProg: WebGLProgram,
    lineProg: WebGLProgram,
    nodeBuf: WebGLBuffer,
    lineBuf: WebGLBuffer,
  ) {
    this.gl = gl;
    this.nodeProg = nodeProg;
    this.lineProg = lineProg;
    this.nodeBuf = nodeBuf;
    this.lineBuf = lineBuf;
  }

  public static create(canvas: HTMLCanvasElement): WebGlStarMapRenderer | null {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
    if (!gl) return null;

    const nodeProg = createProgram(gl, VERT_SRC, FRAG_NODE_SRC);
    const lineProg = createProgram(gl, VERT_SRC, FRAG_LINE_SRC);
    const nodeBuf = gl.createBuffer();
    const lineBuf = gl.createBuffer();
    if (!nodeProg || !lineProg || !nodeBuf || !lineBuf) return null;

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    return new WebGlStarMapRenderer(gl, nodeProg, lineProg, nodeBuf, lineBuf);
  }

  public draw(scene: WebGlSceneInput): void {
    const { adjacency, byId, dpr, focusId, hoverLink, links, nodes, palette, reveal, size, visibleIds, vp } = scene;
    const { w, h } = size;
    if (w <= 0 || h <= 0) return;

    const gl = this.gl;
    gl.viewport(0, 0, Math.round(w * dpr), Math.round(h * dpr));
    if (palette.darkTheme) {
      gl.clearColor(24 / 255, 24 / 255, 27 / 255, 1);
    } else {
      gl.clearColor(250 / 255, 250 / 255, 250 / 255, 1);
    }
    gl.clear(gl.COLOR_BUFFER_BIT);

    const isNodeActive = (n: SimNode): boolean => {
      if (visibleIds && !visibleIds.has(n.id)) return false;
      if (reveal < 0.999 && n.rec > reveal) return false;
      return true;
    };

    const projX = (wx: number) => wx * vp.k + vp.x;
    const projY = (wy: number) => wy * vp.k + vp.y;
    const focusSet = focusId ? (adjacency.get(focusId) ?? new Set<string>()) : null;

    // 1. Batch all edges into one GPU buffer (8 floats per vertex: x, y, r, g, b, a, size, shape)
    const lineFloats: number[] = [];
    for (const link of links) {
      const s = typeof link.source === 'object' ? link.source : byId.get(String(link.source));
      const t = typeof link.target === 'object' ? link.target : byId.get(String(link.target));
      if (!s || !t || !isNodeActive(s) || !isNodeActive(t)) continue;

      const key = `${s.id}->${t.id}`;
      const isDirect = !!focusId && (s.id === focusId || t.id === focusId);
      const isCluster = !!focusId && !isDirect && !!focusSet && focusSet.has(s.id) && focusSet.has(t.id);
      const isHovered = key === hoverLink;

      const alpha = isDirect
        ? palette.darkTheme ? 0.55 : 0.44
        : isCluster
          ? 0.14
          : isHovered
            ? 0.55
            : focusId
              ? 0.03
              : palette.darkTheme ? 0.18 : 0.14;

      const [r, g, b] = isDirect
        ? palette.darkTheme ? [228 / 255, 228 / 255, 231 / 255] : [82 / 255, 82 / 255, 91 / 255]
        : palette.darkTheme ? [161 / 255, 161 / 255, 170 / 255] : [113 / 255, 113 / 255, 122 / 255];

      lineFloats.push(projX(s.x), projY(s.y), r, g, b, alpha, 1, 0);
      lineFloats.push(projX(t.x), projY(t.y), r, g, b, alpha, 1, 0);
    }

    if (lineFloats.length > 0) {
      this.drawArrays(this.lineProg, this.lineBuf, new Float32Array(lineFloats), gl.LINES, w, h);
    }

    // 2. Batch all nodes into one GPU buffer
    const monoAccent: Rgb = palette.darkTheme ? { r: 244, g: 244, b: 245 } : { r: 63, g: 63, b: 70 };
    const neighborInk: Rgb = palette.darkTheme ? { r: 212, g: 212, b: 216 } : { r: 113, g: 113, b: 122 };
    const lightRestInk: Rgb = { r: 148, g: 163, b: 184 };

    const nodeFloats: number[] = [];
    for (const n of nodes) {
      if (!isNodeActive(n)) continue;
      const isFocus = n.id === focusId;
      const isNeighbor = !!focusSet && focusSet.has(n.id);
      const alpha = focusId ? (isFocus || isNeighbor ? 1 : 0.14) : 1;

      const catStyle = getCategoryStyle(n.category, n.kind);
      const dotColor = isFocus
        ? monoAccent
        : isNeighbor
          ? neighborInk
          : palette.darkTheme
            ? catStyle.color
            : lightRestInk;

      const isDiamond = n.kind === 'memory';
      const baseR = nodeRadius(n) * clamp(vp.k * 0.95, 0.75, 1.4);
      const r = (isFocus ? baseR * 1.25 : isNeighbor ? baseR * 1.06 : baseR) * (isDiamond ? 1.18 : 1);
      const pointSize = Math.max(4, r * 2 * dpr);

      nodeFloats.push(
        projX(n.x),
        projY(n.y),
        dotColor.r / 255,
        dotColor.g / 255,
        dotColor.b / 255,
        alpha,
        pointSize,
        isDiamond ? 1 : 0,
      );
    }

    if (nodeFloats.length > 0) {
      this.drawArrays(this.nodeProg, this.nodeBuf, new Float32Array(nodeFloats), gl.POINTS, w, h);
    }
  }

  private drawArrays(
    prog: WebGLProgram,
    buf: WebGLBuffer,
    data: Float32Array,
    mode: number,
    w: number,
    h: number,
  ): void {
    const gl = this.gl;
    const stride = 8 * 4;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);

    const uRes = gl.getUniformLocation(prog, 'u_resolution');
    if (uRes) gl.uniform2f(uRes, w, h);

    const bindAttr = (name: string, size: number, offsetFloats: number) => {
      const loc = gl.getAttribLocation(prog, name);
      if (loc === -1) return;
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offsetFloats * 4);
    };

    bindAttr('a_pos', 2, 0);
    bindAttr('a_color', 4, 2);
    bindAttr('a_size', 1, 6);
    bindAttr('a_shape', 1, 7);

    gl.drawArrays(mode, 0, data.length / 8);
  }

  public dispose(): void {
    this.gl.deleteBuffer(this.nodeBuf);
    this.gl.deleteBuffer(this.lineBuf);
    this.gl.deleteProgram(this.nodeProg);
    this.gl.deleteProgram(this.lineProg);
  }
}
