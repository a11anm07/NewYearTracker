import worldUrl from './images/world.bin?url'
import nightUrl from './images/earth-at-night.webp'
import type { Camera } from './useMapMotion'
import {
  CELL_COUNT,
  decodeWorld,
  UNITS_PER_DEG,
  WORLD_H,
  WORLD_W,
  type SpatialCell,
  type WorldData,
} from './worldMesh'

// Exact screen(#0a1c42, color) equivalents so land/borders draw directly in
// source-over before screen-blending Black Marble on top (screen is commutative).
const OCEAN = '#0a1c42'
const LAND_FILL = '#2f4e91'
const COAST_STROKE = '#7896cf'
const BORDER_STROKE = '#6884bf'

const OCEAN_RGB: [number, number, number] = [10 / 255, 28 / 255, 66 / 255]
const LAND_RGB: [number, number, number] = [47 / 255, 78 / 255, 145 / 255]
const COAST_RGB: [number, number, number] = [120 / 255, 150 / 255, 207 / 255]
const BORDER_RGB: [number, number, number] = [104 / 255, 132 / 255, 191 / 255]

function traceRing(ctx: CanvasRenderingContext2D, pts: Int16Array, close: boolean) {
  ctx.moveTo(pts[0], pts[1])
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1])
  if (close) ctx.closePath()
}

let worldData: WorldData | null = null
let nightImage: HTMLImageElement | null = null
const listeners = new Set<() => void>()

function notify() {
  for (const fn of listeners) fn()
}

// Start fetching both lightweight map assets immediately when the module loads.
if (typeof window !== 'undefined') {
  fetch(worldUrl)
    .then((r) => r.arrayBuffer())
    .then((buf) => {
      worldData = decodeWorld(buf)
      notify()
    })
    .catch(() => {})

  const img = new Image()
  img.decoding = 'async'
  img.src = nightUrl
  img.onload = () => {
    nightImage = img
    notify()
  }
}

export function subscribeMapAssets(onReady: () => void) {
  listeners.add(onReady)
  return () => {
    listeners.delete(onReady)
  }
}

function nightOpacityFor(zoom: number) {
  if (zoom <= 1.01) return 1
  if (zoom < 2) return 1 - (zoom - 1) * 0.55
  if (zoom <= 4) return 0.45
  if (zoom < 8) return 0.45 - ((zoom - 4) / 4) * 0.25
  return 0.2
}

// --- WebGL2 shaders ---

const LAND_VS = `#version 300 es
layout(location = 0) in vec2 a_pos;
uniform vec2 u_origin;
uniform float u_pxPerUnit;
uniform vec2 u_effSize;
void main() {
  vec2 css = u_origin + a_pos * u_pxPerUnit;
  vec2 ndc = vec2((css.x / u_effSize.x) * 2.0 - 1.0, 1.0 - (css.y / u_effSize.y) * 2.0);
  gl_Position = vec4(ndc, 0.0, 1.0);
}`

const LAND_FS = `#version 300 es
precision highp float;
uniform vec3 u_color;
out vec4 fragColor;
void main() {
  fragColor = vec4(u_color, 1.0);
}`

const LINE_VS = `#version 300 es
layout(location = 0) in vec2 a_quad;
layout(location = 1) in vec4 a_seg;
uniform vec2 u_origin;
uniform float u_pxPerUnit;
uniform float u_dpr;
uniform float u_halfWidth;
uniform vec2 u_backing;
out vec2 v_local;
out float v_len;
void main() {
  vec2 s0 = (u_origin + a_seg.xy * u_pxPerUnit) * u_dpr;
  vec2 s1 = (u_origin + a_seg.zw * u_pxPerUnit) * u_dpr;
  vec2 d = s1 - s0;
  float len = length(d);
  vec2 dir = len > 1e-4 ? d / len : vec2(1.0, 0.0);
  vec2 nrm = vec2(-dir.y, dir.x);
  float effHalfW = max(u_halfWidth, 0.5);
  float r = effHalfW + 0.75;
  float along = mix(-r, len + r, a_quad.x);
  float across = a_quad.y * r;
  vec2 pos = s0 + dir * along + nrm * across;
  v_local = vec2(along, across);
  v_len = len;
  gl_Position = vec4((pos.x / u_backing.x) * 2.0 - 1.0, 1.0 - (pos.y / u_backing.y) * 2.0, 0.0, 1.0);
}`

const LINE_FS = `#version 300 es
precision highp float;
in vec2 v_local;
in float v_len;
uniform vec3 u_color;
uniform float u_halfWidth;
out vec4 fragColor;
void main() {
  float cx = clamp(v_local.x, 0.0, v_len);
  float dist = length(vec2(v_local.x - cx, v_local.y));
  float effHalfW = max(u_halfWidth, 0.5);
  float cov = clamp(effHalfW + 0.5 - dist, 0.0, 1.0);
  float alpha = cov * min(1.0, u_halfWidth / effHalfW);
  if (alpha <= 0.002) discard;
  fragColor = vec4(u_color, alpha);
}`

const FULLSCREEN_VS = `#version 300 es
void main() {
  vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  gl_Position = vec4(pos, 0.0, 1.0);
}`

const NIGHT_FS = `#version 300 es
precision highp float;
uniform sampler2D u_night;
uniform vec2 u_backing;
uniform float u_dpr;
uniform float u_originX0;
uniform float u_originY;
uniform float u_worldPx;
uniform float u_worldH;
uniform float u_opacity;
out vec4 fragColor;
void main() {
  float cx = gl_FragCoord.x / u_dpr;
  float cy = (u_backing.y - gl_FragCoord.y) / u_dpr;
  float v = (cy - u_originY) / u_worldH;
  if (v < 0.0 || v > 1.0) discard;
  float u = (cx - u_originX0) / u_worldPx;
  vec3 rgb = texture(u_night, vec2(u, v)).rgb * u_opacity;
  fragColor = vec4(rgb, 1.0);
}`

const GRATICULE_FS = `#version 300 es
precision highp float;
uniform vec2 u_backing;
uniform float u_dpr;
uniform float u_originX0;
uniform float u_originY;
uniform float u_step;
uniform float u_top;
uniform float u_bottom;
out vec4 fragColor;
void main() {
  float cx = gl_FragCoord.x / u_dpr;
  float cy = (u_backing.y - gl_FragCoord.y) / u_dpr;
  if (cy < u_top || cy > u_bottom) discard;
  float col = floor((cx - 0.5 - u_originX0) / u_step + 0.5);
  float lx = floor(u_originX0 + col * u_step + 0.5) + 0.5;
  float vHit = step(abs(cx - lx), 0.5);
  float row = clamp(floor((cy - 0.5 - u_originY) / u_step + 0.5), 0.0, 12.0);
  float ly = floor(u_originY + row * u_step + 0.5) + 0.5;
  float hHit = step(abs(cy - ly), 0.5);
  float aV = vHit * 0.071;
  float aH = hHit * 0.055;
  float a = aV + aH * (1.0 - aV);
  if (a <= 0.0) discard;
  fragColor = vec4(185.0 / 255.0, 206.0 / 255.0, 1.0, a);
}`

const OVERVIEW_FS = `#version 300 es
precision highp float;
uniform sampler2D u_baseTex;
uniform vec2 u_backing;
uniform float u_dpr;
uniform float u_originX0;
uniform float u_originY;
uniform float u_worldPx;
uniform float u_worldH;
uniform float u_step;
uniform float u_top;
uniform float u_bottom;
uniform vec3 u_ocean;
out vec4 fragColor;
void main() {
  float cx = gl_FragCoord.x / u_dpr;
  float cy = (u_backing.y - gl_FragCoord.y) / u_dpr;
  vec3 color = u_ocean;
  float v = (cy - u_originY) / u_worldH;
  if (v >= 0.0 && v <= 1.0) {
    float u = (cx - u_originX0) / u_worldPx;
    color = texture(u_baseTex, vec2(u, 1.0 - v)).rgb;
  }
  if (cy >= u_top && cy <= u_bottom) {
    float col = floor((cx - 0.5 - u_originX0) / u_step + 0.5);
    float lx = floor(u_originX0 + col * u_step + 0.5) + 0.5;
    float vHit = step(abs(cx - lx), 0.5);
    float row = clamp(floor((cy - 0.5 - u_originY) / u_step + 0.5), 0.0, 12.0);
    float ly = floor(u_originY + row * u_step + 0.5) + 0.5;
    float hHit = step(abs(cy - ly), 0.5);
    float aV = vHit * 0.071;
    float aH = hHit * 0.055;
    float a = aV + aH * (1.0 - aV);
    color = mix(color, vec3(185.0 / 255.0, 206.0 / 255.0, 1.0), a);
  }
  fragColor = vec4(color, 1.0);
}`

function compileShader(gl: WebGL2RenderingContext, type: number, src: string) {
  const s = gl.createShader(type)
  if (!s) return null
  gl.shaderSource(s, src)
  gl.compileShader(s)
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    gl.deleteShader(s)
    return null
  }
  return s
}

function createProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc)
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc)
  if (!vs || !fs) return null
  const prog = gl.createProgram()
  if (!prog) return null
  gl.attachShader(prog, vs)
  gl.attachShader(prog, fs)
  gl.linkProgram(prog)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog)
    return null
  }
  return prog
}

type LandProg = {
  prog: WebGLProgram
  uOrigin: WebGLUniformLocation | null
  uPxPerUnit: WebGLUniformLocation | null
  uEffSize: WebGLUniformLocation | null
  uColor: WebGLUniformLocation | null
}

type LineProg = {
  prog: WebGLProgram
  uOrigin: WebGLUniformLocation | null
  uPxPerUnit: WebGLUniformLocation | null
  uDpr: WebGLUniformLocation | null
  uHalfWidth: WebGLUniformLocation | null
  uBacking: WebGLUniformLocation | null
  uColor: WebGLUniformLocation | null
}

type NightProg = {
  prog: WebGLProgram
  uNight: WebGLUniformLocation | null
  uBacking: WebGLUniformLocation | null
  uDpr: WebGLUniformLocation | null
  uOriginX0: WebGLUniformLocation | null
  uOriginY: WebGLUniformLocation | null
  uWorldPx: WebGLUniformLocation | null
  uWorldH: WebGLUniformLocation | null
  uOpacity: WebGLUniformLocation | null
}

type GraticuleProg = {
  prog: WebGLProgram
  uBacking: WebGLUniformLocation | null
  uDpr: WebGLUniformLocation | null
  uOriginX0: WebGLUniformLocation | null
  uOriginY: WebGLUniformLocation | null
  uStep: WebGLUniformLocation | null
  uTop: WebGLUniformLocation | null
  uBottom: WebGLUniformLocation | null
}

type OverviewProg = {
  prog: WebGLProgram
  uBaseTex: WebGLUniformLocation | null
  uBacking: WebGLUniformLocation | null
  uDpr: WebGLUniformLocation | null
  uOriginX0: WebGLUniformLocation | null
  uOriginY: WebGLUniformLocation | null
  uWorldPx: WebGLUniformLocation | null
  uWorldH: WebGLUniformLocation | null
  uStep: WebGLUniformLocation | null
  uTop: WebGLUniformLocation | null
  uBottom: WebGLUniformLocation | null
  uOcean: WebGLUniformLocation | null
}

let hwWebGL2Supported: boolean | null = null

function hasHardwareWebGL2(): boolean {
  if (hwWebGL2Supported !== null) return hwWebGL2Supported
  try {
    const probe = document.createElement('canvas')
    probe.width = 1
    probe.height = 1
    const gl = probe.getContext('webgl2', {
      alpha: false,
      antialias: false,
      failIfMajorPerformanceCaveat: true,
    })
    if (!gl) {
      hwWebGL2Supported = false
      return false
    }
    const dbg = gl.getExtension('WEBGL_debug_renderer_info')
    const renderer = String(
      dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    )
    const isSoftware =
      /swiftshader|llvmpipe|softpipe|software|basic render driver|mesa offscreen/i.test(renderer)
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    hwWebGL2Supported = !isSoftware
  } catch {
    hwWebGL2Supported = false
  }
  return hwWebGL2Supported
}

class WebGLGlobe {
  readonly gl: WebGL2RenderingContext
  private landProg: LandProg
  private lineProg: LineProg
  private nightProg: NightProg
  private graticuleProg: GraticuleProg
  private overviewProg: OverviewProg

  private landVao: WebGLVertexArrayObject
  private landVbo: WebGLBuffer
  private landIbo: WebGLBuffer
  private quadVbo: WebGLBuffer
  private coastVao: WebGLVertexArrayObject
  private coastVbo: WebGLBuffer
  private borderVao: WebGLVertexArrayObject
  private borderVbo: WebGLBuffer
  private emptyVao: WebGLVertexArrayObject

  private uploadedWorld: WorldData | null = null
  private uploadedNight: HTMLImageElement | null = null
  private nightTex: WebGLTexture | null = null

  private baseTex: WebGLTexture | null = null
  private baseFbo: WebGLFramebuffer | null = null
  private msaaFbo: WebGLFramebuffer | null = null
  private msaaRb: WebGLRenderbuffer | null = null
  private baseKey = ''
  private maxTexSize: number
  private maxSamples: number

  private constructor(
    gl: WebGL2RenderingContext,
    landProg: LandProg,
    lineProg: LineProg,
    nightProg: NightProg,
    graticuleProg: GraticuleProg,
    overviewProg: OverviewProg,
  ) {
    this.gl = gl
    this.landProg = landProg
    this.lineProg = lineProg
    this.nightProg = nightProg
    this.graticuleProg = graticuleProg
    this.overviewProg = overviewProg
    this.maxTexSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096
    this.maxSamples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0)

    this.landVao = gl.createVertexArray()!
    this.landVbo = gl.createBuffer()!
    this.landIbo = gl.createBuffer()!

    this.quadVbo = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([0, -1, 1, -1, 0, 1, 0, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    )

    this.coastVao = gl.createVertexArray()!
    this.coastVbo = gl.createBuffer()!
    this.initLineVao(this.coastVao, this.coastVbo)

    this.borderVao = gl.createVertexArray()!
    this.borderVbo = gl.createBuffer()!
    this.initLineVao(this.borderVao, this.borderVbo)

    this.emptyVao = gl.createVertexArray()!
    gl.bindVertexArray(null)
  }

  private initLineVao(vao: WebGLVertexArrayObject, segVbo: WebGLBuffer) {
    const gl = this.gl
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.vertexAttribDivisor(0, 0)
    gl.bindBuffer(gl.ARRAY_BUFFER, segVbo)
    gl.enableVertexAttribArray(1)
    gl.vertexAttribPointer(1, 4, gl.SHORT, false, 8, 0)
    gl.vertexAttribDivisor(1, 1)
  }

  static create(canvas: HTMLCanvasElement): WebGLGlobe | null {
    if (!hasHardwareWebGL2()) return null
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
      failIfMajorPerformanceCaveat: true,
    })
    if (!gl) return null

    const lp = createProgram(gl, LAND_VS, LAND_FS)
    const ln = createProgram(gl, LINE_VS, LINE_FS)
    const np = createProgram(gl, FULLSCREEN_VS, NIGHT_FS)
    const gp = createProgram(gl, FULLSCREEN_VS, GRATICULE_FS)
    const op = createProgram(gl, FULLSCREEN_VS, OVERVIEW_FS)
    if (!lp || !ln || !np || !gp || !op) return null

    return new WebGLGlobe(
      gl,
      {
        prog: lp,
        uOrigin: gl.getUniformLocation(lp, 'u_origin'),
        uPxPerUnit: gl.getUniformLocation(lp, 'u_pxPerUnit'),
        uEffSize: gl.getUniformLocation(lp, 'u_effSize'),
        uColor: gl.getUniformLocation(lp, 'u_color'),
      },
      {
        prog: ln,
        uOrigin: gl.getUniformLocation(ln, 'u_origin'),
        uPxPerUnit: gl.getUniformLocation(ln, 'u_pxPerUnit'),
        uDpr: gl.getUniformLocation(ln, 'u_dpr'),
        uHalfWidth: gl.getUniformLocation(ln, 'u_halfWidth'),
        uBacking: gl.getUniformLocation(ln, 'u_backing'),
        uColor: gl.getUniformLocation(ln, 'u_color'),
      },
      {
        prog: np,
        uNight: gl.getUniformLocation(np, 'u_night'),
        uBacking: gl.getUniformLocation(np, 'u_backing'),
        uDpr: gl.getUniformLocation(np, 'u_dpr'),
        uOriginX0: gl.getUniformLocation(np, 'u_originX0'),
        uOriginY: gl.getUniformLocation(np, 'u_originY'),
        uWorldPx: gl.getUniformLocation(np, 'u_worldPx'),
        uWorldH: gl.getUniformLocation(np, 'u_worldH'),
        uOpacity: gl.getUniformLocation(np, 'u_opacity'),
      },
      {
        prog: gp,
        uBacking: gl.getUniformLocation(gp, 'u_backing'),
        uDpr: gl.getUniformLocation(gp, 'u_dpr'),
        uOriginX0: gl.getUniformLocation(gp, 'u_originX0'),
        uOriginY: gl.getUniformLocation(gp, 'u_originY'),
        uStep: gl.getUniformLocation(gp, 'u_step'),
        uTop: gl.getUniformLocation(gp, 'u_top'),
        uBottom: gl.getUniformLocation(gp, 'u_bottom'),
      },
      {
        prog: op,
        uBaseTex: gl.getUniformLocation(op, 'u_baseTex'),
        uBacking: gl.getUniformLocation(op, 'u_backing'),
        uDpr: gl.getUniformLocation(op, 'u_dpr'),
        uOriginX0: gl.getUniformLocation(op, 'u_originX0'),
        uOriginY: gl.getUniformLocation(op, 'u_originY'),
        uWorldPx: gl.getUniformLocation(op, 'u_worldPx'),
        uWorldH: gl.getUniformLocation(op, 'u_worldH'),
        uStep: gl.getUniformLocation(op, 'u_step'),
        uTop: gl.getUniformLocation(op, 'u_top'),
        uBottom: gl.getUniformLocation(op, 'u_bottom'),
        uOcean: gl.getUniformLocation(op, 'u_ocean'),
      },
    )
  }

  private landIndexType: number = 0
  private landIndexBytes: number = 2

  private syncAssets() {
    const gl = this.gl
    if (worldData && this.uploadedWorld !== worldData) {
      const { landVerts, landIndices, coastSegs, borderSegs } = worldData.mesh
      const isU32 = landIndices instanceof Uint32Array
      this.landIndexType = isU32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT
      this.landIndexBytes = isU32 ? 4 : 2
      gl.bindVertexArray(this.landVao)
      gl.bindBuffer(gl.ARRAY_BUFFER, this.landVbo)
      gl.bufferData(gl.ARRAY_BUFFER, landVerts, gl.STATIC_DRAW)
      gl.enableVertexAttribArray(0)
      gl.vertexAttribPointer(0, 2, gl.SHORT, false, 0, 0)
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.landIbo)
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, landIndices, gl.STATIC_DRAW)

      gl.bindBuffer(gl.ARRAY_BUFFER, this.coastVbo)
      gl.bufferData(gl.ARRAY_BUFFER, coastSegs, gl.STATIC_DRAW)

      gl.bindBuffer(gl.ARRAY_BUFFER, this.borderVbo)
      gl.bufferData(gl.ARRAY_BUFFER, borderSegs, gl.STATIC_DRAW)

      gl.bindVertexArray(null)
      this.uploadedWorld = worldData
    }

    if (nightImage && this.uploadedNight !== nightImage) {
      if (!this.nightTex) this.nightTex = gl.createTexture()
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, this.nightTex)
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, nightImage)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.generateMipmap(gl.TEXTURE_2D)
      this.uploadedNight = nightImage
    }
  }

  private drawLandCells(
    cells: SpatialCell[],
    visMinX: number,
    visMaxX: number,
    visMinY: number,
    visMaxY: number,
  ) {
    const gl = this.gl
    let runStart = -1
    let runCount = 0
    for (let i = 0; i < CELL_COUNT; i++) {
      const c = cells[i]
      const visible =
        c.count > 0 &&
        c.maxX >= visMinX &&
        c.minX <= visMaxX &&
        c.maxY >= visMinY &&
        c.minY <= visMaxY
      if (visible) {
        if (runStart < 0) runStart = c.offset
        runCount += c.count
      } else if (runCount > 0) {
        gl.drawElements(gl.TRIANGLES, runCount, this.landIndexType, runStart * this.landIndexBytes)
        runStart = -1
        runCount = 0
      }
    }
    if (runCount > 0) {
      gl.drawElements(gl.TRIANGLES, runCount, this.landIndexType, runStart * this.landIndexBytes)
    }
  }

  private drawLineCells(
    vao: WebGLVertexArrayObject,
    segVbo: WebGLBuffer,
    cells: SpatialCell[],
    visMinX: number,
    visMaxX: number,
    visMinY: number,
    visMaxY: number,
  ) {
    const gl = this.gl
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, segVbo)
    let runStart = -1
    let runCount = 0
    for (let i = 0; i < CELL_COUNT; i++) {
      const c = cells[i]
      const visible =
        c.count > 0 &&
        c.maxX >= visMinX &&
        c.minX <= visMaxX &&
        c.maxY >= visMinY &&
        c.minY <= visMaxY
      if (visible) {
        if (runStart < 0) runStart = c.offset
        runCount += c.count
      } else if (runCount > 0) {
        gl.vertexAttribPointer(1, 4, gl.SHORT, false, 8, runStart * 8)
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, runCount)
        runStart = -1
        runCount = 0
      }
    }
    if (runCount > 0) {
      gl.vertexAttribPointer(1, 4, gl.SHORT, false, 8, runStart * 8)
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, runCount)
    }
  }

  private drawWorldVectors(
    backingW: number,
    backingH: number,
    dpr: number,
    originX0: number,
    originY: number,
    scale: number,
    kMin: number,
    kMax: number,
    nightOpacity: number,
    cullAll: boolean,
  ) {
    const gl = this.gl
    const effW = backingW / dpr
    const effH = backingH / dpr
    const worldPx = 360 * scale
    const worldH = 180 * scale

    gl.viewport(0, 0, backingW, backingH)
    gl.disable(gl.BLEND)
    gl.clearColor(OCEAN_RGB[0], OCEAN_RGB[1], OCEAN_RGB[2], 1)
    gl.clear(gl.COLOR_BUFFER_BIT)

    if (this.uploadedWorld) {
      const { landCells, coastCells, borderCells } = this.uploadedWorld.mesh
      const pxPerUnit = scale / UNITS_PER_DEG
      const pad = 2 / pxPerUnit
      const visMinY = cullAll ? 0 : -originY / pxPerUnit - pad
      const visMaxY = cullAll ? WORLD_H : (effH - originY) / pxPerUnit + pad

      if (visMaxY >= 0 && visMinY <= WORLD_H) {
        // 1. Land polygons (opaque fill, hardware MSAA).
        const lp = this.landProg
        gl.useProgram(lp.prog)
        gl.uniform1f(lp.uPxPerUnit, pxPerUnit)
        gl.uniform2f(lp.uEffSize, effW, effH)
        gl.uniform3f(lp.uColor, LAND_RGB[0], LAND_RGB[1], LAND_RGB[2])
        gl.bindVertexArray(this.landVao)

        for (let k = kMin; k <= kMax; k++) {
          const ox = originX0 + k * worldPx
          const visMinX = cullAll ? 0 : -ox / pxPerUnit - pad
          const visMaxX = cullAll ? WORLD_W : (effW - ox) / pxPerUnit + pad
          if (visMaxX < 0 || visMinX > WORLD_W) continue
          gl.uniform2f(lp.uOrigin, ox, originY)
          if (cullAll) {
            gl.drawElements(
              gl.TRIANGLES,
              this.uploadedWorld.mesh.landIndices.length,
              this.landIndexType,
              0,
            )
          } else {
            this.drawLandCells(landCells, visMinX, visMaxX, visMinY, visMaxY)
          }
        }

        // 2. Coastlines and borders (analytic AA rounded-cap capsules).
        const ln = this.lineProg
        gl.enable(gl.BLEND)
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
        gl.useProgram(ln.prog)
        gl.uniform1f(ln.uPxPerUnit, pxPerUnit)
        gl.uniform1f(ln.uDpr, dpr)
        gl.uniform2f(ln.uBacking, backingW, backingH)

        for (let k = kMin; k <= kMax; k++) {
          const ox = originX0 + k * worldPx
          const visMinX = cullAll ? 0 : -ox / pxPerUnit - pad
          const visMaxX = cullAll ? WORLD_W : (effW - ox) / pxPerUnit + pad
          if (visMaxX < 0 || visMinX > WORLD_W) continue
          gl.uniform2f(ln.uOrigin, ox, originY)

          gl.uniform3f(ln.uColor, COAST_RGB[0], COAST_RGB[1], COAST_RGB[2])
          gl.uniform1f(ln.uHalfWidth, 0.325 * dpr)
          if (cullAll) {
            gl.bindVertexArray(this.coastVao)
            gl.bindBuffer(gl.ARRAY_BUFFER, this.coastVbo)
            gl.vertexAttribPointer(1, 4, gl.SHORT, false, 8, 0)
            gl.drawArraysInstanced(
              gl.TRIANGLES,
              0,
              6,
              this.uploadedWorld.mesh.coastSegs.length >>> 2,
            )
          } else {
            this.drawLineCells(
              this.coastVao,
              this.coastVbo,
              coastCells,
              visMinX,
              visMaxX,
              visMinY,
              visMaxY,
            )
          }

          gl.uniform3f(ln.uColor, BORDER_RGB[0], BORDER_RGB[1], BORDER_RGB[2])
          gl.uniform1f(ln.uHalfWidth, 0.275 * dpr)
          if (cullAll) {
            gl.bindVertexArray(this.borderVao)
            gl.bindBuffer(gl.ARRAY_BUFFER, this.borderVbo)
            gl.vertexAttribPointer(1, 4, gl.SHORT, false, 8, 0)
            gl.drawArraysInstanced(
              gl.TRIANGLES,
              0,
              6,
              this.uploadedWorld.mesh.borderSegs.length >>> 2,
            )
          } else {
            this.drawLineCells(
              this.borderVao,
              this.borderVbo,
              borderCells,
              visMinX,
              visMaxX,
              visMinY,
              visMaxY,
            )
          }
        }
      }
    }

    // 3. Black Marble city lights via exact GPU screen blend: src * (1 - dst) + dst.
    if (this.nightTex && nightOpacity > 0) {
      const np = this.nightProg
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE_MINUS_DST_COLOR, gl.ONE)
      gl.useProgram(np.prog)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, this.nightTex)
      gl.uniform1i(np.uNight, 0)
      gl.uniform2f(np.uBacking, backingW, backingH)
      gl.uniform1f(np.uDpr, dpr)
      gl.uniform1f(np.uOriginX0, originX0)
      gl.uniform1f(np.uOriginY, originY)
      gl.uniform1f(np.uWorldPx, worldPx)
      gl.uniform1f(np.uWorldH, worldH)
      gl.uniform1f(np.uOpacity, nightOpacity)
      gl.bindVertexArray(this.emptyVao)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
  }

  private ensureBaseTexture(baseScale: number, dpr: number): WebGLTexture | null {
    const w = Math.max(1, Math.round(360 * baseScale * dpr))
    const h = Math.max(1, Math.round(180 * baseScale * dpr))
    if (w > this.maxTexSize || h > this.maxTexSize) return null
    const key = `${w}x${h}:${this.uploadedWorld ? 1 : 0}:${this.uploadedNight ? 1 : 0}`
    if (this.baseTex && this.baseKey === key) return this.baseTex

    const gl = this.gl
    if (!this.baseTex) this.baseTex = gl.createTexture()
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, this.baseTex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)

    if (!this.baseFbo) this.baseFbo = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.baseFbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.baseTex, 0)

    const useMsaa = this.maxSamples >= 2
    if (useMsaa) {
      if (!this.msaaFbo) this.msaaFbo = gl.createFramebuffer()
      if (!this.msaaRb) this.msaaRb = gl.createRenderbuffer()
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.msaaRb)
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.maxSamples, gl.RGBA8, w, h)
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.msaaFbo)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.msaaRb)
    }

    const effScale = w / (360 * dpr)
    this.drawWorldVectors(w, h, dpr, 0, 0, effScale, 0, 0, 1, true)

    if (useMsaa) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msaaFbo)
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.baseFbo)
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST)
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    this.baseKey = key
    return this.baseTex
  }

  draw(
    backingW: number,
    backingH: number,
    dpr: number,
    baseScale: number,
    anchorX: number,
    anchorY: number,
    centre: Camera,
  ) {
    this.syncAssets()
    const gl = this.gl
    const effW = backingW / dpr
    const effH = backingH / dpr
    const scale = baseScale * centre.zoom
    const worldPx = 360 * scale
    const worldH = 180 * scale
    const originX0 = anchorX - (centre.lon + 180) * scale
    const originY = anchorY + (centre.lat - 90) * scale
    const step = 15 * scale
    const top = Math.max(0, originY)
    const bottom = Math.min(effH, originY + worldH)

    // At overview zoom (1x), blit the MSAA-cached world texture + graticule in 1 draw call.
    if (centre.zoom <= 1.001) {
      const tex = this.ensureBaseTexture(baseScale, dpr)
      if (tex) {
        const op = this.overviewProg
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        gl.viewport(0, 0, backingW, backingH)
        gl.disable(gl.BLEND)
        gl.useProgram(op.prog)
        gl.activeTexture(gl.TEXTURE1)
        gl.bindTexture(gl.TEXTURE_2D, tex)
        gl.uniform1i(op.uBaseTex, 1)
        gl.uniform2f(op.uBacking, backingW, backingH)
        gl.uniform1f(op.uDpr, dpr)
        gl.uniform1f(op.uOriginX0, originX0)
        gl.uniform1f(op.uOriginY, originY)
        gl.uniform1f(op.uWorldPx, worldPx)
        gl.uniform1f(op.uWorldH, worldH)
        gl.uniform1f(op.uStep, step)
        gl.uniform1f(op.uTop, top)
        gl.uniform1f(op.uBottom, bottom)
        gl.uniform3f(op.uOcean, OCEAN_RGB[0], OCEAN_RGB[1], OCEAN_RGB[2])
        gl.bindVertexArray(this.emptyVao)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        gl.bindVertexArray(null)
        return
      }
    }

    // Zoomed view: render spatially-culled GPU vectors + Black Marble + procedural graticule.
    const kMin = Math.floor(-originX0 / worldPx)
    const kMax = Math.floor((effW - originX0) / worldPx)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    this.drawWorldVectors(
      backingW,
      backingH,
      dpr,
      originX0,
      originY,
      scale,
      kMin,
      kMax,
      nightOpacityFor(centre.zoom),
      false,
    )

    if (bottom > top) {
      const gp = this.graticuleProg
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
      gl.useProgram(gp.prog)
      gl.uniform2f(gp.uBacking, backingW, backingH)
      gl.uniform1f(gp.uDpr, dpr)
      gl.uniform1f(gp.uOriginX0, originX0)
      gl.uniform1f(gp.uOriginY, originY)
      gl.uniform1f(gp.uStep, step)
      gl.uniform1f(gp.uTop, top)
      gl.uniform1f(gp.uBottom, bottom)
      gl.bindVertexArray(this.emptyVao)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }

    gl.bindVertexArray(null)
  }

  dispose() {
    const gl = this.gl
    gl.deleteProgram(this.landProg.prog)
    gl.deleteProgram(this.lineProg.prog)
    gl.deleteProgram(this.nightProg.prog)
    gl.deleteProgram(this.graticuleProg.prog)
    gl.deleteProgram(this.overviewProg.prog)
    gl.deleteVertexArray(this.landVao)
    gl.deleteVertexArray(this.coastVao)
    gl.deleteVertexArray(this.borderVao)
    gl.deleteVertexArray(this.emptyVao)
    gl.deleteBuffer(this.landVbo)
    gl.deleteBuffer(this.landIbo)
    gl.deleteBuffer(this.quadVbo)
    gl.deleteBuffer(this.coastVbo)
    gl.deleteBuffer(this.borderVbo)
    if (this.nightTex) gl.deleteTexture(this.nightTex)
    if (this.baseTex) gl.deleteTexture(this.baseTex)
    if (this.baseFbo) gl.deleteFramebuffer(this.baseFbo)
    if (this.msaaFbo) gl.deleteFramebuffer(this.msaaFbo)
    if (this.msaaRb) gl.deleteRenderbuffer(this.msaaRb)
  }
}

const TILE_SIZE = 512
const MAX_CACHED_TILES = 64

function tileTierFor(zoom: number) {
  if (zoom < 1.5) return 1
  if (zoom < 3) return 2
  if (zoom < 6) return 4
  if (zoom < 10) return 8
  return 12
}

export class GlobeRenderer {
  private webgl: WebGLGlobe | null = null
  private webglChecked = false
  private boundCanvas: HTMLCanvasElement | null = null
  private baseCanvas: HTMLCanvasElement | null = null
  private baseKey = ''
  private baseVecCanvas: HTMLCanvasElement | null = null
  private baseVecKey = ''
  private tileCache = new Map<string, HTMLCanvasElement>()
  private tileCacheKey = ''

  private onContextLost = (e: Event) => {
    e.preventDefault()
    this.webgl = null
    this.webglChecked = false
  }

  private onContextRestored = () => {
    this.webgl = null
    this.webglChecked = false
    notify()
  }

  private attachCanvas(canvas: HTMLCanvasElement) {
    if (this.boundCanvas === canvas) return
    if (this.boundCanvas) {
      this.boundCanvas.removeEventListener('webglcontextlost', this.onContextLost)
      this.boundCanvas.removeEventListener('webglcontextrestored', this.onContextRestored)
    }
    this.webgl?.dispose()
    this.webgl = null
    this.webglChecked = false
    this.boundCanvas = canvas
    canvas.addEventListener('webglcontextlost', this.onContextLost)
    canvas.addEventListener('webglcontextrestored', this.onContextRestored)
  }

  dispose() {
    if (this.boundCanvas) {
      this.boundCanvas.removeEventListener('webglcontextlost', this.onContextLost)
      this.boundCanvas.removeEventListener('webglcontextrestored', this.onContextRestored)
      this.boundCanvas = null
    }
    this.webgl?.dispose()
    this.webgl = null
    this.webglChecked = false
    this.tileCache.clear()
  }

  private renderVectors2d(
    ctx: CanvasRenderingContext2D,
    pxPerUnit: number,
    oxPx: number,
    oyPx: number,
    clipW: number,
    clipH: number,
    dpr: number,
  ) {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalCompositeOperation = 'source-over'
    ctx.fillStyle = OCEAN
    ctx.fillRect(0, 0, clipW, clipH)
    if (!worldData) return

    const pad = 2 / pxPerUnit
    const visMinX = -oxPx / pxPerUnit - pad
    const visMaxX = (clipW - oxPx) / pxPerUnit + pad
    const visMinY = -oyPx / pxPerUnit - pad
    const visMaxY = (clipH - oyPx) / pxPerUnit + pad
    if (visMaxX < 0 || visMinX > WORLD_W || visMaxY < 0 || visMinY > WORLD_H) return

    ctx.setTransform(pxPerUnit, 0, 0, pxPerUnit, oxPx, oyPx)
    ctx.beginPath()
    for (let i = 0; i < worldData.land.length; i++) {
      const poly = worldData.land[i]
      if (poly.maxX < visMinX || poly.minX > visMaxX || poly.maxY < visMinY || poly.minY > visMaxY)
        continue
      for (let r = 0; r < poly.rings.length; r++) traceRing(ctx, poly.rings[r], true)
    }
    ctx.fillStyle = LAND_FILL
    ctx.fill()
    ctx.strokeStyle = COAST_STROKE
    ctx.lineWidth = (0.65 * dpr) / pxPerUnit
    ctx.lineJoin = 'round'
    ctx.stroke()

    ctx.beginPath()
    for (let i = 0; i < worldData.borders.length; i++) {
      const line = worldData.borders[i]
      if (line.maxX < visMinX || line.minX > visMaxX || line.maxY < visMinY || line.minY > visMaxY)
        continue
      traceRing(ctx, line.pts, false)
    }
    ctx.strokeStyle = BORDER_STROKE
    ctx.lineWidth = (0.55 * dpr) / pxPerUnit
    ctx.stroke()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
  }

  private ensureBaseVec2d(baseScale: number, dpr: number) {
    const w = Math.max(1, Math.round(360 * baseScale * dpr))
    const h = Math.max(1, Math.round(180 * baseScale * dpr))
    const key = `${w}x${h}:${worldData ? 1 : 0}`
    if (this.baseVecCanvas && this.baseVecKey === key) return this.baseVecCanvas

    const canvas = this.baseVecCanvas ?? document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { alpha: false })!
    this.renderVectors2d(ctx, w / WORLD_W, 0, 0, w, h, dpr)
    this.baseVecCanvas = canvas
    this.baseVecKey = key
    return canvas
  }

  private ensureBase2d(baseScale: number, dpr: number) {
    const w = Math.max(1, Math.round(360 * baseScale * dpr))
    const h = Math.max(1, Math.round(180 * baseScale * dpr))
    const key = `${w}x${h}:${worldData ? 1 : 0}:${nightImage ? 1 : 0}`
    if (this.baseCanvas && this.baseKey === key) return this.baseCanvas

    const vec = this.ensureBaseVec2d(baseScale, dpr)
    const canvas = this.baseCanvas ?? document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { alpha: false })!
    ctx.globalCompositeOperation = 'source-over'
    ctx.drawImage(vec, 0, 0, w, h)
    if (nightImage) {
      ctx.globalCompositeOperation = 'screen'
      ctx.drawImage(nightImage, 0, 0, w, h)
    }

    this.baseCanvas = canvas
    this.baseKey = key
    return canvas
  }

  private getTile2d(tier: number, tx: number, ty: number, baseScale: number, dpr: number) {
    const cacheKey = `${Math.round(baseScale * 100)}:${dpr}:${worldData ? 1 : 0}`
    if (this.tileCacheKey !== cacheKey) {
      this.tileCache.clear()
      this.tileCacheKey = cacheKey
    }
    const key = `${tier}:${tx}:${ty}`
    const hit = this.tileCache.get(key)
    if (hit) {
      this.tileCache.delete(key)
      this.tileCache.set(key, hit)
      return hit
    }

    let tile: HTMLCanvasElement
    if (this.tileCache.size >= MAX_CACHED_TILES) {
      const oldestKey = this.tileCache.keys().next().value!
      tile = this.tileCache.get(oldestKey)!
      this.tileCache.delete(oldestKey)
    } else {
      tile = document.createElement('canvas')
      tile.width = TILE_SIZE
      tile.height = TILE_SIZE
    }

    const tierWorldW = 360 * baseScale * tier * dpr
    const pxPerUnit = tierWorldW / WORLD_W
    const ctx = tile.getContext('2d', { alpha: false })!
    this.renderVectors2d(
      ctx,
      pxPerUnit,
      -tx * TILE_SIZE,
      -ty * TILE_SIZE,
      TILE_SIZE,
      TILE_SIZE,
      dpr,
    )
    this.tileCache.set(key, tile)
    return tile
  }

  private drawGraticule2d(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    originX0: number,
    originY: number,
    scale: number,
    dpr: number,
  ) {
    const step = 15 * scale
    const worldH = 180 * scale
    const top = Math.max(0, originY)
    const bottom = Math.min(height, originY + worldH)
    if (bottom <= top) return

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.globalCompositeOperation = 'source-over'
    ctx.lineWidth = 1

    const firstCol = Math.ceil(-originX0 / step)
    const lastCol = Math.floor((width - originX0) / step)
    ctx.beginPath()
    for (let c = firstCol; c <= lastCol; c++) {
      const lx = Math.round(originX0 + c * step) + 0.5
      ctx.moveTo(lx, top)
      ctx.lineTo(lx, bottom)
    }
    ctx.strokeStyle = 'rgba(185, 206, 255, 0.071)'
    ctx.stroke()

    const firstRow = Math.max(0, Math.ceil(-originY / step))
    const lastRow = Math.min(12, Math.floor((height - originY) / step))
    ctx.beginPath()
    for (let r = firstRow; r <= lastRow; r++) {
      const ly = Math.round(originY + r * step) + 0.5
      ctx.moveTo(0, ly)
      ctx.lineTo(width, ly)
    }
    ctx.strokeStyle = 'rgba(185, 206, 255, 0.055)'
    ctx.stroke()
  }

  draw(
    canvas: HTMLCanvasElement,
    width: number,
    height: number,
    baseScale: number,
    anchorX: number,
    anchorY: number,
    centre: Camera,
  ) {
    this.attachCanvas(canvas)
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const backingW = Math.max(1, Math.round(width * dpr))
    const backingH = Math.max(1, Math.round(height * dpr))
    if (canvas.width !== backingW || canvas.height !== backingH) {
      canvas.width = backingW
      canvas.height = backingH
    }

    if (!this.webglChecked) {
      this.webglChecked = true
      this.webgl = WebGLGlobe.create(canvas)
    }
    if (this.webgl) {
      this.webgl.draw(backingW, backingH, dpr, baseScale, anchorX, anchorY, centre)
      return
    }

    // Canvas 2D tile-pyramid fallback when hardware WebGL2 is unavailable.
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) return
    const scale = baseScale * centre.zoom
    const worldPx = 360 * scale
    const worldH = 180 * scale
    const originX0 = anchorX - (centre.lon + 180) * scale
    const originY = anchorY + (centre.lat - 90) * scale
    const kMin = Math.floor(-originX0 / worldPx)
    const kMax = Math.floor((width - originX0) / worldPx)

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
    ctx.fillStyle = OCEAN
    ctx.fillRect(0, 0, width, height)

    if (centre.zoom <= 1.001) {
      const base = this.ensureBase2d(baseScale, dpr)
      for (let k = kMin; k <= kMax; k++) {
        ctx.drawImage(base, originX0 + k * worldPx, originY, worldPx, worldH)
      }
      this.drawGraticule2d(ctx, width, height, originX0, originY, scale, dpr)
      return
    }

    const tier = tileTierFor(centre.zoom)
    if (tier === 1) {
      const baseVec = this.ensureBaseVec2d(baseScale, dpr)
      for (let k = kMin; k <= kMax; k++) {
        ctx.drawImage(baseVec, originX0 + k * worldPx, originY, worldPx, worldH)
      }
    } else {
      const tierWorldW = 360 * baseScale * tier * dpr
      const tierWorldH = 180 * baseScale * tier * dpr
      const ratio = centre.zoom / tier
      const tileCss = (TILE_SIZE / dpr) * ratio
      const maxTx = Math.ceil(tierWorldW / TILE_SIZE) - 1
      const maxTy = Math.ceil(tierWorldH / TILE_SIZE) - 1
      const tyMin = Math.max(0, Math.floor(-originY / tileCss))
      const tyMax = Math.min(maxTy, Math.floor((height - originY) / tileCss))

      for (let k = kMin; k <= kMax; k++) {
        const ox = originX0 + k * worldPx
        const txMin = Math.max(0, Math.floor(-ox / tileCss))
        const txMax = Math.min(maxTx, Math.floor((width - ox) / tileCss))
        for (let ty = tyMin; ty <= tyMax; ty++) {
          const dy = originY + ty * tileCss
          const srcH = Math.min(TILE_SIZE, tierWorldH - ty * TILE_SIZE)
          if (srcH <= 0) continue
          const dstH = (srcH / dpr) * ratio
          for (let tx = txMin; tx <= txMax; tx++) {
            const dx = ox + tx * tileCss
            const srcW = Math.min(TILE_SIZE, tierWorldW - tx * TILE_SIZE)
            if (srcW <= 0) continue
            const dstW = (srcW / dpr) * ratio
            const tile = this.getTile2d(tier, tx, ty, baseScale, dpr)
            ctx.drawImage(tile, 0, 0, srcW, srcH, dx, dy, dstW, dstH)
          }
        }
      }
    }

    if (nightImage) {
      const opacity = nightOpacityFor(centre.zoom)
      const imgW = nightImage.naturalWidth
      const imgH = nightImage.naturalHeight
      const sy0 = Math.max(0, -originY / worldH) * imgH
      const sy1 = Math.min(1, (height - originY) / worldH) * imgH
      const sh = sy1 - sy0
      if (sh > 0) {
        const dy = Math.max(0, originY)
        const dh = Math.min(height, originY + worldH) - dy
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.globalCompositeOperation = 'screen'
        ctx.globalAlpha = opacity
        for (let k = kMin; k <= kMax; k++) {
          const ox = originX0 + k * worldPx
          const dx0 = Math.max(0, ox)
          const dx1 = Math.min(width, ox + worldPx)
          const dw = dx1 - dx0
          if (dw <= 0) continue
          const sx = ((dx0 - ox) / worldPx) * imgW
          const sw = (dw / worldPx) * imgW
          ctx.drawImage(nightImage, sx, sy0, sw, sh, dx0, dy, dw, dh)
        }
        ctx.globalAlpha = 1
      }
    }

    this.drawGraticule2d(ctx, width, height, originX0, originY, scale, dpr)
  }
}
