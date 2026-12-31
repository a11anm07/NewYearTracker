export const WORLD_W = 7200
export const WORLD_H = 3600
export const UNITS_PER_DEG = 20

export const GRID_X = 16
export const GRID_Y = 8
export const CELL_COUNT = GRID_X * GRID_Y
const CELL_W = WORLD_W / GRID_X
const CELL_H = WORLD_H / GRID_Y

export type Poly = {
  rings: Int16Array[]
  tris: Uint32Array
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export type Line = {
  pts: Int16Array
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export type SpatialCell = {
  offset: number
  count: number
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export type WorldMesh = {
  landVerts: Int16Array
  landIndices: Uint16Array | Uint32Array
  landCells: SpatialCell[]
  coastSegs: Int16Array
  coastCells: SpatialCell[]
  borderSegs: Int16Array
  borderCells: SpatialCell[]
}

export type WorldData = {
  land: Poly[]
  borders: Line[]
  mesh: WorldMesh
}

function emptyCells(): SpatialCell[] {
  const cells: SpatialCell[] = new Array(CELL_COUNT)
  for (let i = 0; i < CELL_COUNT; i++) {
    cells[i] = { offset: 0, count: 0, minX: WORLD_W, minY: WORLD_H, maxX: 0, maxY: 0 }
  }
  return cells
}

function cellIndex(x: number, y: number) {
  const cx = Math.min(GRID_X - 1, Math.max(0, (x / CELL_W) | 0))
  const cy = Math.min(GRID_Y - 1, Math.max(0, (y / CELL_H) | 0))
  return cy * GRID_X + cx
}

export function buildWorldMesh(land: Poly[], borders: Line[]): WorldMesh {
  let totalVerts = 0
  let totalTriIndices = 0
  let totalCoastSegs = 0
  for (let p = 0; p < land.length; p++) {
    const poly = land[p]
    for (let r = 0; r < poly.rings.length; r++) {
      const n = poly.rings[r].length >>> 1
      totalVerts += n
      totalCoastSegs += n
    }
    totalTriIndices += poly.tris.length
  }

  let totalBorderSegs = 0
  for (let i = 0; i < borders.length; i++) {
    totalBorderSegs += (borders[i].pts.length >>> 1) - 1
  }

  const landVerts = new Int16Array(totalVerts * 2)
  const useUint16 = totalVerts <= 0xffff
  const rawTriIndices = useUint16
    ? new Uint16Array(totalTriIndices)
    : new Uint32Array(totalTriIndices)
  const rawTriCell = new Uint8Array(totalTriIndices / 3)
  const landCells = emptyCells()

  const rawCoastSegs = new Int16Array(totalCoastSegs * 4)
  const rawCoastCell = new Uint8Array(totalCoastSegs)
  const coastCells = emptyCells()

  let vCursor = 0
  let tCursor = 0
  let cCursor = 0

  for (let p = 0; p < land.length; p++) {
    const poly = land[p]
    const baseVert = vCursor
    for (let r = 0; r < poly.rings.length; r++) {
      const ring = poly.rings[r]
      const count = ring.length >>> 1
      landVerts.set(ring, vCursor * 2)
      vCursor += count

      for (let i = 0; i < count; i++) {
        const i0 = i * 2
        const i1 = ((i + 1) % count) * 2
        const x0 = ring[i0]
        const y0 = ring[i0 + 1]
        const x1 = ring[i1]
        const y1 = ring[i1 + 1]
        const ci = cellIndex((x0 + x1) * 0.5, (y0 + y1) * 0.5)
        rawCoastCell[cCursor] = ci
        const dst = cCursor * 4
        rawCoastSegs[dst] = x0
        rawCoastSegs[dst + 1] = y0
        rawCoastSegs[dst + 2] = x1
        rawCoastSegs[dst + 3] = y1
        const cell = coastCells[ci]
        cell.count++
        if (x0 < cell.minX) cell.minX = x0
        if (x1 < cell.minX) cell.minX = x1
        if (x0 > cell.maxX) cell.maxX = x0
        if (x1 > cell.maxX) cell.maxX = x1
        if (y0 < cell.minY) cell.minY = y0
        if (y1 < cell.minY) cell.minY = y1
        if (y0 > cell.maxY) cell.maxY = y0
        if (y1 > cell.maxY) cell.maxY = y1
        cCursor++
      }
    }

    const tris = poly.tris
    for (let i = 0; i < tris.length; i += 3) {
      const a = baseVert + tris[i]
      const b = baseVert + tris[i + 1]
      const c = baseVert + tris[i + 2]
      const ax = landVerts[a * 2]
      const ay = landVerts[a * 2 + 1]
      const bx = landVerts[b * 2]
      const by = landVerts[b * 2 + 1]
      const cx = landVerts[c * 2]
      const cy = landVerts[c * 2 + 1]
      const ci = cellIndex((ax + bx + cx) / 3, (ay + by + cy) / 3)
      const triIdx = tCursor / 3
      rawTriCell[triIdx] = ci
      rawTriIndices[tCursor] = a
      rawTriIndices[tCursor + 1] = b
      rawTriIndices[tCursor + 2] = c
      const cell = landCells[ci]
      cell.count += 3
      const minX = ax < bx ? (ax < cx ? ax : cx) : bx < cx ? bx : cx
      const maxX = ax > bx ? (ax > cx ? ax : cx) : bx > cx ? bx : cx
      const minY = ay < by ? (ay < cy ? ay : cy) : by < cy ? by : cy
      const maxY = ay > by ? (ay > cy ? ay : cy) : by > cy ? by : cy
      if (minX < cell.minX) cell.minX = minX
      if (maxX > cell.maxX) cell.maxX = maxX
      if (minY < cell.minY) cell.minY = minY
      if (maxY > cell.maxY) cell.maxY = maxY
      tCursor += 3
    }
  }

  // Bucket-sort land triangle indices by spatial cell into one contiguous IBO.
  const landWrite = new Int32Array(CELL_COUNT)
  let acc = 0
  for (let i = 0; i < CELL_COUNT; i++) {
    landCells[i].offset = acc
    landWrite[i] = acc
    acc += landCells[i].count
  }
  const landIndices = useUint16
    ? new Uint16Array(totalTriIndices)
    : new Uint32Array(totalTriIndices)
  const triCount = totalTriIndices / 3
  for (let t = 0; t < triCount; t++) {
    const ci = rawTriCell[t]
    const dst = landWrite[ci]
    const src = t * 3
    landIndices[dst] = rawTriIndices[src]
    landIndices[dst + 1] = rawTriIndices[src + 1]
    landIndices[dst + 2] = rawTriIndices[src + 2]
    landWrite[ci] = dst + 3
  }

  // Bucket-sort coastline segments by spatial cell.
  const coastWrite = new Int32Array(CELL_COUNT)
  acc = 0
  for (let i = 0; i < CELL_COUNT; i++) {
    coastCells[i].offset = acc
    coastWrite[i] = acc
    acc += coastCells[i].count
  }
  const coastSegs = new Int16Array(totalCoastSegs * 4)
  for (let s = 0; s < totalCoastSegs; s++) {
    const ci = rawCoastCell[s]
    const dst = coastWrite[ci] * 4
    const src = s * 4
    coastSegs[dst] = rawCoastSegs[src]
    coastSegs[dst + 1] = rawCoastSegs[src + 1]
    coastSegs[dst + 2] = rawCoastSegs[src + 2]
    coastSegs[dst + 3] = rawCoastSegs[src + 3]
    coastWrite[ci]++
  }

  // Bucket-sort border segments by spatial cell.
  const rawBorderSegs = new Int16Array(totalBorderSegs * 4)
  const rawBorderCell = new Uint8Array(totalBorderSegs)
  const borderCells = emptyCells()
  let bCursor = 0
  for (let i = 0; i < borders.length; i++) {
    const pts = borders[i].pts
    for (let j = 0; j < pts.length - 2; j += 2) {
      const x0 = pts[j]
      const y0 = pts[j + 1]
      const x1 = pts[j + 2]
      const y1 = pts[j + 3]
      const ci = cellIndex((x0 + x1) * 0.5, (y0 + y1) * 0.5)
      rawBorderCell[bCursor] = ci
      const dst = bCursor * 4
      rawBorderSegs[dst] = x0
      rawBorderSegs[dst + 1] = y0
      rawBorderSegs[dst + 2] = x1
      rawBorderSegs[dst + 3] = y1
      const cell = borderCells[ci]
      cell.count++
      if (x0 < cell.minX) cell.minX = x0
      if (x1 < cell.minX) cell.minX = x1
      if (x0 > cell.maxX) cell.maxX = x0
      if (x1 > cell.maxX) cell.maxX = x1
      if (y0 < cell.minY) cell.minY = y0
      if (y1 < cell.minY) cell.minY = y1
      if (y0 > cell.maxY) cell.maxY = y0
      if (y1 > cell.maxY) cell.maxY = y1
      bCursor++
    }
  }
  const borderWrite = new Int32Array(CELL_COUNT)
  acc = 0
  for (let i = 0; i < CELL_COUNT; i++) {
    borderCells[i].offset = acc
    borderWrite[i] = acc
    acc += borderCells[i].count
  }
  const borderSegs = new Int16Array(totalBorderSegs * 4)
  for (let s = 0; s < totalBorderSegs; s++) {
    const ci = rawBorderCell[s]
    const dst = borderWrite[ci] * 4
    const src = s * 4
    borderSegs[dst] = rawBorderSegs[src]
    borderSegs[dst + 1] = rawBorderSegs[src + 1]
    borderSegs[dst + 2] = rawBorderSegs[src + 2]
    borderSegs[dst + 3] = rawBorderSegs[src + 3]
    borderWrite[ci]++
  }

  return { landVerts, landIndices, landCells, coastSegs, coastCells, borderSegs, borderCells }
}

export function decodeWorld(buffer: ArrayBuffer): WorldData {
  const bytes = new Uint8Array(buffer)
  let pos = 0

  // Check "WMAP" v2 header (with pre-triangulated land indices).
  const hasTriHeader =
    bytes.length >= 5 &&
    bytes[0] === 0x57 &&
    bytes[1] === 0x4d &&
    bytes[2] === 0x41 &&
    bytes[3] === 0x50 &&
    bytes[4] === 2
  if (hasTriHeader) pos = 5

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
    let tris: Uint32Array
    if (hasTriHeader) {
      const triCount = readUint()
      tris = new Uint32Array(triCount * 3)
      let idx = 0
      for (let t = 0; t < tris.length; t++) {
        const d = readUint()
        idx += (d >>> 1) ^ -(d & 1)
        tris[t] = idx
      }
    } else {
      tris = new Uint32Array(0)
    }
    land[i] = { rings, tris, minX, minY, maxX, maxY }
  }

  const borderCount = readUint()
  const borders: Line[] = new Array(borderCount)
  for (let i = 0; i < borderCount; i++) {
    borders[i] = readRing()
  }

  const mesh = buildWorldMesh(land, borders)
  return { land, borders, mesh }
}
