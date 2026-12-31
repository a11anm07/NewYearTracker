import worldUrl from './images/world.bin?url'
import nightUrl from './images/earth-at-night.webp'
import type { Camera } from './useMapMotion'

const WORLD_W = 7200
const WORLD_H = 3600
const UNITS_PER_DEG = 20

// Exact screen(#0a1c42, color) equivalents so land/borders draw directly in
// source-over before screen-blending Black Marble on top (screen is commutative).
const OCEAN = '#0a1c42'
const LAND_FILL = '#2f4e91'
const COAST_STROKE = '#7896cf'
const BORDER_STROKE = '#6884bf'

type Poly = {
  rings: Int16Array[]
  minX: number
  minY: number
  maxX: number
  maxY: number
  path: Path2D | null
}

type Line = {
  pts: Int16Array
  minX: number
  minY: number
  maxX: number
  maxY: number
  path: Path2D | null
}

type WorldData = {
  land: Poly[]
  borders: Line[]
}

function decodeWorld(buffer: ArrayBuffer): WorldData {
  const bytes = new Uint8Array(buffer)
  let pos = 0

  function readUint() {
    let v = 0
    let shift = 0
    for (;;) {
      const b = bytes[pos++]
      v |= (b & 0x7f) << shift
      if (b < 0x80) return v
      shift += 7
    }
  }

  function readRing() {
    const count = readUint()
    const pts = new Int16Array(count * 2)
    let x = 0
    let y = 0
    let minX = WORLD_W
    let minY = WORLD_H
    let maxX = 0
    let maxY = 0
    for (let i = 0; i < count * 2; i += 2) {
      const dx = readUint()
      const dy = readUint()
      x += (dx >>> 1) ^ -(dx & 1)
      y += (dy >>> 1) ^ -(dy & 1)
      pts[i] = x
      pts[i + 1] = y
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
    return { pts, minX, minY, maxX, maxY }
  }

  const landCount = readUint()
  const land: Poly[] = new Array(landCount)
  for (let i = 0; i < landCount; i++) {
    const ringCount = readUint()
    const rings: Int16Array[] = new Array(ringCount)
    let minX = WORLD_W
    let minY = WORLD_H
    let maxX = 0
    let maxY = 0
    for (let r = 0; r < ringCount; r++) {
      const ring = readRing()
      rings[r] = ring.pts
      if (ring.minX < minX) minX = ring.minX
      if (ring.maxX > maxX) maxX = ring.maxX
      if (ring.minY < minY) minY = ring.minY
      if (ring.maxY > maxY) maxY = ring.maxY
    }
    land[i] = { rings, minX, minY, maxX, maxY, path: null }
  }

  const borderCount = readUint()
  const borders: Line[] = new Array(borderCount)
  for (let i = 0; i < borderCount; i++) {
    const line = readRing()
    borders[i] = { ...line, path: null }
  }

  return { land, borders }
}

function polyPath(poly: Poly) {
  if (poly.path) return poly.path
  const path = new Path2D()
  for (const pts of poly.rings) {
    path.moveTo(pts[0], pts[1])
    for (let i = 2; i < pts.length; i += 2) path.lineTo(pts[i], pts[i + 1])
    path.closePath()
  }
  poly.path = path
  return path
}

function linePath(line: Line) {
  if (line.path) return line.path
  const path = new Path2D()
  const pts = line.pts
  path.moveTo(pts[0], pts[1])
  for (let i = 2; i < pts.length; i += 2) path.lineTo(pts[i], pts[i + 1])
  line.path = path
  return path
}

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

export class GlobeRenderer {
  private baseCanvas: HTMLCanvasElement | null = null
  private baseKey = ''

  private ensureBase(baseScale: number, dpr: number) {
    const w = Math.max(1, Math.round(360 * baseScale * dpr))
    const h = Math.max(1, Math.round(180 * baseScale * dpr))
    const key = `${w}x${h}:${worldData ? 1 : 0}:${nightImage ? 1 : 0}`
    if (this.baseCanvas && this.baseKey === key) return this.baseCanvas

    const canvas = this.baseCanvas ?? document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    ctx.globalCompositeOperation = 'source-over'
    ctx.fillStyle = OCEAN
    ctx.fillRect(0, 0, w, h)

    if (worldData) {
      const pxPerUnit = w / WORLD_W
      ctx.setTransform(pxPerUnit, 0, 0, pxPerUnit, 0, 0)

      ctx.beginPath()
      for (const poly of worldData.land) {
        for (const ring of poly.rings) traceRing(ctx, ring, true)
      }
      ctx.fillStyle = LAND_FILL
      ctx.fill()
      ctx.strokeStyle = COAST_STROKE
      ctx.lineWidth = (0.65 * dpr) / pxPerUnit
      ctx.lineJoin = 'round'
      ctx.stroke()

      ctx.beginPath()
      for (const line of worldData.borders) traceRing(ctx, line.pts, false)
      ctx.strokeStyle = BORDER_STROKE
      ctx.lineWidth = (0.55 * dpr) / pxPerUnit
      ctx.stroke()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
    }

    if (nightImage) {
      ctx.globalCompositeOperation = 'screen'
      ctx.drawImage(nightImage, 0, 0, w, h)
    }

    this.baseCanvas = canvas
    this.baseKey = key
    return canvas
  }

  private drawGraticule(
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
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const backingW = Math.max(1, Math.round(width * dpr))
    const backingH = Math.max(1, Math.round(height * dpr))
    if (canvas.width !== backingW || canvas.height !== backingH) {
      canvas.width = backingW
      canvas.height = backingH
    }

    const ctx = canvas.getContext('2d', { alpha: false })!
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

    // At overview zoom (1x), blit the pre-rendered world texture in 1-3 draws.
    if (centre.zoom <= 1.001) {
      const base = this.ensureBase(baseScale, dpr)
      for (let k = kMin; k <= kMax; k++) {
        ctx.drawImage(base, originX0 + k * worldPx, originY, worldPx, worldH)
      }
      this.drawGraticule(ctx, width, height, originX0, originY, scale, dpr)
      return
    }

    // Zoomed view: draw bbox-culled vectors directly in source-over, then screen Black Marble.
    if (worldData) {
      const pxPerUnit = scale / UNITS_PER_DEG
      const pad = 2 / pxPerUnit
      const visMinY = -originY / pxPerUnit - pad
      const visMaxY = (height - originY) / pxPerUnit + pad

      for (let k = kMin; k <= kMax; k++) {
        const ox = originX0 + k * worldPx
        const visMinX = -ox / pxPerUnit - pad
        const visMaxX = (width - ox) / pxPerUnit + pad
        if (visMaxX < 0 || visMinX > WORLD_W || visMaxY < 0 || visMinY > WORLD_H) continue

        ctx.setTransform(dpr * pxPerUnit, 0, 0, dpr * pxPerUnit, dpr * ox, dpr * originY)
        ctx.fillStyle = LAND_FILL
        ctx.strokeStyle = COAST_STROKE
        ctx.lineWidth = 0.65 / pxPerUnit
        ctx.lineJoin = 'round'

        for (const poly of worldData.land) {
          if (
            poly.maxX < visMinX ||
            poly.minX > visMaxX ||
            poly.maxY < visMinY ||
            poly.minY > visMaxY
          )
            continue
          const path = polyPath(poly)
          ctx.fill(path)
          ctx.stroke(path)
        }

        ctx.strokeStyle = BORDER_STROKE
        ctx.lineWidth = 0.55 / pxPerUnit
        for (const line of worldData.borders) {
          if (
            line.maxX < visMinX ||
            line.minX > visMaxX ||
            line.maxY < visMinY ||
            line.minY > visMaxY
          )
            continue
          ctx.stroke(linePath(line))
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

    this.drawGraticule(ctx, width, height, originX0, originY, scale, dpr)
  }
}
