// Natural Earth 1:50m geography in the same plate carrée projection as Black Marble.
// Generate a compact binary vector + pre-triangulated atlas outside the app bundle;
// D3 clips at the antimeridian.
import atlas from 'world-atlas/countries-50m.json' with { type: 'json' }
import { feature, mesh } from 'topojson-client'
import { geoEquirectangular, geoPath } from 'd3-geo'
import { writeFileSync } from 'node:fs'

const projection = geoEquirectangular()
  .translate([3600, 1800])
  .scale(3600 / Math.PI)

function collect(geom, closed) {
  const rings = []
  let cur = null
  const ctx = {
    beginPath() {},
    moveTo(x, y) {
      if (cur && cur.length >= (closed ? 6 : 4)) rings.push(cur)
      cur = [Math.round(x), Math.round(y)]
    },
    lineTo(x, y) {
      const rx = Math.round(x)
      const ry = Math.round(y)
      const n = cur.length
      if (rx === cur[n - 2] && ry === cur[n - 1]) return
      if (n >= 4) {
        const dx1 = cur[n - 2] - cur[n - 4]
        const dy1 = cur[n - 1] - cur[n - 3]
        const dx2 = rx - cur[n - 2]
        const dy2 = ry - cur[n - 1]
        if (dx1 * dy2 === dy1 * dx2 && dx1 * dx2 + dy1 * dy2 >= 0) {
          cur[n - 2] = rx
          cur[n - 1] = ry
          return
        }
      }
      cur.push(rx, ry)
    },
    closePath() {
      if (
        cur &&
        cur.length >= 4 &&
        cur[0] === cur[cur.length - 2] &&
        cur[1] === cur[cur.length - 1]
      ) {
        cur.length -= 2
      }
      if (cur && cur.length >= (closed ? 6 : 4)) rings.push(cur)
      cur = null
    },
  }
  geoPath(projection, ctx)(geom)
  if (cur && cur.length >= (closed ? 6 : 4)) rings.push(cur)
  return rings
}

// --- Robust ear-clipping triangulator (handles holes & integer-snapped GIS rings) ---

function signedArea2(coords) {
  let sum = 0
  for (let i = 0, j = coords.length - 2; i < coords.length; j = i, i += 2) {
    sum += (coords[j] - coords[i]) * (coords[j + 1] + coords[i + 1])
  }
  return sum
}

function createNode(i, x, y) {
  return { i, x, y, prev: null, next: null, z: 0, prevZ: null, nextZ: null, steiner: false }
}

function insertNode(i, x, y, last) {
  const p = createNode(i, x, y)
  if (!last) {
    p.prev = p
    p.next = p
  } else {
    p.next = last.next
    p.prev = last
    last.next.prev = p
    last.next = p
  }
  return p
}

function removeNode(p) {
  p.next.prev = p.prev
  p.prev.next = p.next
  if (p.prevZ) p.prevZ.nextZ = p.nextZ
  if (p.nextZ) p.nextZ.prevZ = p.prevZ
}

function linkedList(coords, indexOffset, clockwise) {
  let last = null
  const ccw = signedArea2(coords) > 0
  if (clockwise === ccw) {
    for (let i = 0; i < coords.length; i += 2) {
      last = insertNode(indexOffset + i / 2, coords[i], coords[i + 1], last)
    }
  } else {
    for (let i = coords.length - 2; i >= 0; i -= 2) {
      last = insertNode(indexOffset + i / 2, coords[i], coords[i + 1], last)
    }
  }
  if (last && equals(last, last.next)) {
    removeNode(last)
    last = last.next
  }
  return last
}

function equals(p1, p2) {
  return p1.x === p2.x && p1.y === p2.y
}

function area(p, q, r) {
  return (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y)
}

function pointInTriangle(ax, ay, bx, by, cx, cy, px, py) {
  return (
    (cx - px) * (ay - py) >= (ax - px) * (cy - py) &&
    (ax - px) * (by - py) >= (bx - px) * (ay - py) &&
    (bx - px) * (cy - py) >= (cx - px) * (by - py)
  )
}

function pointInTriangleExceptFirst(ax, ay, bx, by, cx, cy, px, py) {
  return !(ax === px && ay === py) && pointInTriangle(ax, ay, bx, by, cx, cy, px, py)
}

function sign(num) {
  return num > 0 ? 1 : num < 0 ? -1 : 0
}

function onSegment(p, q, r) {
  return (
    q.x <= Math.max(p.x, r.x) &&
    q.x >= Math.min(p.x, r.x) &&
    q.y <= Math.max(p.y, r.y) &&
    q.y >= Math.min(p.y, r.y)
  )
}

function intersects(p1, q1, p2, q2) {
  const o1 = sign(area(p1, q1, p2))
  const o2 = sign(area(p1, q1, q2))
  const o3 = sign(area(p2, q2, p1))
  const o4 = sign(area(p2, q2, q1))
  if (o1 !== o2 && o3 !== o4) return true
  if (o1 === 0 && onSegment(p1, p2, q1)) return true
  if (o2 === 0 && onSegment(p1, q2, q1)) return true
  if (o3 === 0 && onSegment(p2, p1, q2)) return true
  if (o4 === 0 && onSegment(p2, q1, q2)) return true
  return false
}

function intersectsPolygon(a, b) {
  let p = a
  do {
    if (
      p.i !== a.i &&
      p.next.i !== a.i &&
      p.i !== b.i &&
      p.next.i !== b.i &&
      intersects(p, p.next, a, b)
    )
      return true
    p = p.next
  } while (p !== a)
  return false
}

function locallyInside(a, b) {
  return area(a.prev, a, a.next) < 0
    ? area(a, b, a.next) >= 0 && area(a, a.prev, b) >= 0
    : area(a, b, a.prev) < 0 || area(a, a.next, b) < 0
}

function middleInside(a, b) {
  let p = a
  let inside = false
  const px = (a.x + b.x) / 2
  const py = (a.y + b.y) / 2
  do {
    if (
      p.y > py !== p.next.y > py &&
      p.next.y !== p.y &&
      px < ((p.next.x - p.x) * (py - p.y)) / (p.next.y - p.y) + p.x
    ) {
      inside = !inside
    }
    p = p.next
  } while (p !== a)
  return inside
}

function isValidDiagonal(a, b) {
  return (
    a.next.i !== b.i &&
    a.prev.i !== b.i &&
    !intersectsPolygon(a, b) &&
    ((locallyInside(a, b) &&
      locallyInside(b, a) &&
      middleInside(a, b) &&
      (area(a.prev, a, b.prev) !== 0 || area(a, b.prev, b) !== 0)) ||
      (equals(a, b) && area(a.prev, a, a.next) > 0 && area(b.prev, b, b.next) > 0))
  )
}

function splitPolygon(a, b) {
  const a2 = createNode(a.i, a.x, a.y)
  const b2 = createNode(b.i, b.x, b.y)
  const an = a.next
  const bp = b.prev
  a.next = b
  b.prev = a
  a2.next = an
  an.prev = a2
  b2.next = a2
  a2.prev = b2
  bp.next = b2
  b2.prev = bp
  return b2
}

function filterPoints(start, end) {
  if (!start) return start
  if (!end) end = start
  let p = start
  let again
  do {
    again = false
    if (!p.steiner && (equals(p, p.next) || area(p.prev, p, p.next) === 0)) {
      removeNode(p)
      p = end = p.prev
      if (p === p.next) break
      again = true
    } else {
      p = p.next
    }
  } while (again || p !== end)
  return end
}

function zOrder(x, y, minX, minY, invSize) {
  x = ((x - minX) * invSize) | 0
  y = ((y - minY) * invSize) | 0
  x = (x | (x << 8)) & 0x00ff00ff
  x = (x | (x << 4)) & 0x0f0f0f0f
  x = (x | (x << 2)) & 0x33333333
  x = (x | (x << 1)) & 0x55555555
  y = (y | (y << 8)) & 0x00ff00ff
  y = (y | (y << 4)) & 0x0f0f0f0f
  y = (y | (y << 2)) & 0x33333333
  y = (y | (y << 1)) & 0x55555555
  return x | (y << 1)
}

function sortLinked(list) {
  let inSize = 1
  for (;;) {
    let p = list
    list = null
    let tail = null
    let numMerges = 0
    while (p) {
      numMerges++
      let q = p
      let pSize = 0
      for (let i = 0; i < inSize; i++) {
        pSize++
        q = q.nextZ
        if (!q) break
      }
      let qSize = inSize
      while (pSize > 0 || (qSize > 0 && q)) {
        let e
        if (pSize !== 0 && (qSize === 0 || !q || p.z <= q.z)) {
          e = p
          p = p.nextZ
          pSize--
        } else {
          e = q
          q = q.nextZ
          qSize--
        }
        if (tail) tail.nextZ = e
        else list = e
        e.prevZ = tail
        tail = e
      }
      p = q
    }
    tail.nextZ = null
    inSize *= 2
    if (numMerges <= 1) return list
  }
}

function indexCurve(start, minX, minY, invSize) {
  let p = start
  do {
    if (p.z === 0) p.z = zOrder(p.x, p.y, minX, minY, invSize)
    p.prevZ = p.prev
    p.nextZ = p.next
    p = p.next
  } while (p !== start)
  p.prevZ.nextZ = null
  p.prevZ = null
  sortLinked(p)
}

function isEar(ear) {
  const a = ear.prev
  const b = ear
  const c = ear.next
  if (area(a, b, c) >= 0) return false
  const ax = a.x,
    ay = a.y,
    bx = b.x,
    by = b.y,
    cx = c.x,
    cy = c.y
  const x0 = Math.min(ax, bx, cx)
  const y0 = Math.min(ay, by, cy)
  const x1 = Math.max(ax, bx, cx)
  const y1 = Math.max(ay, by, cy)
  let p = c.next
  while (p !== a) {
    if (
      p.x >= x0 &&
      p.x <= x1 &&
      p.y >= y0 &&
      p.y <= y1 &&
      pointInTriangleExceptFirst(ax, ay, bx, by, cx, cy, p.x, p.y) &&
      area(p.prev, p, p.next) >= 0
    )
      return false
    p = p.next
  }
  return true
}

function isEarHashed(ear, minX, minY, invSize) {
  const a = ear.prev
  const b = ear
  const c = ear.next
  if (area(a, b, c) >= 0) return false
  const ax = a.x,
    ay = a.y,
    bx = b.x,
    by = b.y,
    cx = c.x,
    cy = c.y
  const x0 = Math.min(ax, bx, cx)
  const y0 = Math.min(ay, by, cy)
  const x1 = Math.max(ax, bx, cx)
  const y1 = Math.max(ay, by, cy)
  const minZ = zOrder(x0, y0, minX, minY, invSize)
  const maxZ = zOrder(x1, y1, minX, minY, invSize)
  let p = ear.prevZ
  let n = ear.nextZ
  while (p && p.z >= minZ && n && n.z <= maxZ) {
    if (
      p.x >= x0 &&
      p.x <= x1 &&
      p.y >= y0 &&
      p.y <= y1 &&
      p !== a &&
      p !== c &&
      pointInTriangleExceptFirst(ax, ay, bx, by, cx, cy, p.x, p.y) &&
      area(p.prev, p, p.next) >= 0
    )
      return false
    p = p.prevZ
    if (
      n.x >= x0 &&
      n.x <= x1 &&
      n.y >= y0 &&
      n.y <= y1 &&
      n !== a &&
      n !== c &&
      pointInTriangleExceptFirst(ax, ay, bx, by, cx, cy, n.x, n.y) &&
      area(n.prev, n, n.next) >= 0
    )
      return false
    n = n.nextZ
  }
  while (p && p.z >= minZ) {
    if (
      p.x >= x0 &&
      p.x <= x1 &&
      p.y >= y0 &&
      p.y <= y1 &&
      p !== a &&
      p !== c &&
      pointInTriangleExceptFirst(ax, ay, bx, by, cx, cy, p.x, p.y) &&
      area(p.prev, p, p.next) >= 0
    )
      return false
    p = p.prevZ
  }
  while (n && n.z <= maxZ) {
    if (
      n.x >= x0 &&
      n.x <= x1 &&
      n.y >= y0 &&
      n.y <= y1 &&
      n !== a &&
      n !== c &&
      pointInTriangleExceptFirst(ax, ay, bx, by, cx, cy, n.x, n.y) &&
      area(n.prev, n, n.next) >= 0
    )
      return false
    n = n.nextZ
  }
  return true
}

function cureLocalIntersections(start, triangles) {
  let p = start
  do {
    const a = p.prev
    const b = p.next.next
    if (
      !equals(a, b) &&
      intersects(a, p, p.next, b) &&
      locallyInside(a, b) &&
      locallyInside(b, a)
    ) {
      triangles.push(a.i, p.i, b.i)
      removeNode(p)
      removeNode(p.next)
      p = start = b
    }
    p = p.next
  } while (p !== start)
  return filterPoints(p)
}

function splitEarcut(start, triangles, minX, minY, invSize) {
  let a = start
  do {
    let b = a.next.next
    while (b !== a.prev) {
      if (a.i !== b.i && isValidDiagonal(a, b)) {
        let c = splitPolygon(a, b)
        a = filterPoints(a, a.next)
        c = filterPoints(c, c.next)
        earcutLinked(a, triangles, minX, minY, invSize, 0)
        earcutLinked(c, triangles, minX, minY, invSize, 0)
        return
      }
      b = b.next
    }
    a = a.next
  } while (a !== start)
}

function earcutLinked(ear, triangles, minX, minY, invSize, pass) {
  if (!ear) return
  if (!pass && invSize) indexCurve(ear, minX, minY, invSize)
  let stop = ear
  while (ear.prev !== ear.next) {
    const prev = ear.prev
    const next = ear.next
    if (invSize ? isEarHashed(ear, minX, minY, invSize) : isEar(ear)) {
      triangles.push(prev.i, ear.i, next.i)
      removeNode(ear)
      ear = next.next
      stop = next.next
      continue
    }
    ear = next
    if (ear === stop) {
      if (!pass) {
        earcutLinked(filterPoints(ear), triangles, minX, minY, invSize, 1)
      } else if (pass === 1) {
        ear = cureLocalIntersections(filterPoints(ear), triangles)
        earcutLinked(ear, triangles, minX, minY, invSize, 2)
      } else if (pass === 2) {
        splitEarcut(ear, triangles, minX, minY, invSize)
      }
      break
    }
  }
}

function getLeftmost(start) {
  let p = start
  let leftmost = start
  do {
    if (p.x < leftmost.x || (p.x === leftmost.x && p.y < leftmost.y)) leftmost = p
    p = p.next
  } while (p !== start)
  return leftmost
}

function sectorContainsSector(m, p) {
  return area(m.prev, m, p.prev) < 0 && area(p.next, m, m.next) < 0
}

function findHoleBridge(hole, outerNode) {
  let p = outerNode
  const hx = hole.x
  const hy = hole.y
  let qx = -Infinity
  let m = null
  if (equals(hole, p)) return p
  do {
    if (equals(hole, p.next)) return p.next
    if (hy <= p.y && hy >= p.next.y && p.next.y !== p.y) {
      const x = p.x + ((hy - p.y) * (p.next.x - p.x)) / (p.next.y - p.y)
      if (x <= hx && x > qx) {
        qx = x
        m = p.x < p.next.x ? p : p.next
        if (x === hx) return m
      }
    }
    p = p.next
  } while (p !== outerNode)
  if (!m) return null
  const stop = m
  const mx = m.x
  const my = m.y
  let tanMin = Infinity
  p = m
  do {
    if (
      hx >= p.x &&
      p.x >= mx &&
      hx !== p.x &&
      pointInTriangle(hy < my ? hx : qx, hy, mx, my, hy < my ? qx : hx, hy, p.x, p.y)
    ) {
      const tan = Math.abs(hy - p.y) / (hx - p.x)
      if (
        locallyInside(p, hole) &&
        (tan < tanMin ||
          (tan === tanMin && (p.x > m.x || (p.x === m.x && sectorContainsSector(m, p)))))
      ) {
        m = p
        tanMin = tan
      }
    }
    p = p.next
  } while (p !== stop)
  return m
}

function eliminateHoles(rings, outerNode) {
  const queue = []
  let offset = rings[0].length / 2
  for (let i = 1; i < rings.length; i++) {
    const list = linkedList(rings[i], offset, false)
    offset += rings[i].length / 2
    if (!list) continue
    if (list === list.next) list.steiner = true
    queue.push(getLeftmost(list))
  }
  queue.sort(
    (a, b) =>
      a.x - b.x ||
      a.y - b.y ||
      (a.next.y - a.y) / (a.next.x - a.x) - (b.next.y - b.y) / (b.next.x - b.x),
  )
  for (const hole of queue) {
    const bridge = findHoleBridge(hole, outerNode)
    if (!bridge) continue
    const b = splitPolygon(bridge, hole)
    filterPoints(bridge, bridge.next)
    filterPoints(b, b.next)
  }
  return outerNode
}

function triangulatePolygon(rings) {
  let outerNode = linkedList(rings[0], 0, true)
  const triangles = []
  if (!outerNode || outerNode.next === outerNode.prev) return triangles
  if (rings.length > 1) outerNode = eliminateHoles(rings, outerNode)

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  let invSize = 0
  let totalPts = 0
  for (const r of rings) totalPts += r.length / 2
  if (totalPts > 80) {
    for (const r of rings) {
      for (let i = 0; i < r.length; i += 2) {
        if (r[i] < minX) minX = r[i]
        if (r[i] > maxX) maxX = r[i]
        if (r[i + 1] < minY) minY = r[i + 1]
        if (r[i + 1] > maxY) maxY = r[i + 1]
      }
    }
    invSize = Math.max(maxX - minX, maxY - minY)
    invSize = invSize !== 0 ? 32767 / invSize : 0
  }

  earcutLinked(outerNode, triangles, minX, minY, invSize, 0)
  return triangles
}

function pointInRing(x, y, ring) {
  let inside = false
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const xi = ring[i],
      yi = ring[i + 1]
    const xj = ring[j],
      yj = ring[j + 1]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside
    }
  }
  return inside
}

// --- Build and mathematically verify the atlas ---

const land = feature(atlas, atlas.objects.land)
const borders = mesh(atlas, atlas.objects.countries, (a, b) => a !== b)

// D3 antimeridian clipping can split one GeoJSON polygon into multiple outer rings
// and emit hole rings in any order (e.g. Caspian Sea before Eurasia). Group each
// outer ring (positive signed area in y-down projection) with the holes it encloses.
const landPolys = []
for (const coordinates of land.features[0].geometry.coordinates) {
  const rings = collect({ type: 'Polygon', coordinates }, true)
  if (!rings.length) continue
  if (rings.length === 1) {
    if (signedArea2(rings[0]) !== 0) landPolys.push(rings)
    continue
  }
  const outers = []
  const holes = []
  for (const r of rings) {
    const sa = signedArea2(r)
    if (sa > 0) outers.push([r])
    else if (sa < 0) holes.push(r)
  }
  for (const hole of holes) {
    const hx = hole[0],
      hy = hole[1]
    const owner = outers.find((group) => pointInRing(hx, hy, group[0])) ?? outers[0]
    if (owner) owner.push(hole)
  }
  for (const group of outers) landPolys.push(group)
}
const borderLines = collect(borders, false)

const polyTriangles = []
let totalTris = 0
let totalExpectedArea = 0
let totalTriArea = 0
let failedPolys = 0

for (let p = 0; p < landPolys.length; p++) {
  const rings = landPolys[p]
  const tris = triangulatePolygon(rings)
  polyTriangles.push(tris)
  totalTris += tris.length / 3

  // Verify area conservation (outer - holes == sum of triangle areas).
  const vertsX = []
  const vertsY = []
  for (const r of rings) {
    for (let i = 0; i < r.length; i += 2) {
      vertsX.push(r[i])
      vertsY.push(r[i + 1])
    }
  }
  let expectedArea2 = Math.abs(signedArea2(rings[0]))
  for (let h = 1; h < rings.length; h++) expectedArea2 -= Math.abs(signedArea2(rings[h]))
  let triArea2 = 0
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i],
      b = tris[i + 1],
      c = tris[i + 2]
    if (a < 0 || b < 0 || c < 0 || a >= vertsX.length || b >= vertsX.length || c >= vertsX.length) {
      throw new Error(`Polygon ${p}: out-of-range triangle index`)
    }
    const ta =
      (vertsX[b] - vertsX[a]) * (vertsY[c] - vertsY[a]) -
      (vertsY[b] - vertsY[a]) * (vertsX[c] - vertsX[a])
    triArea2 += Math.abs(ta)
  }
  totalExpectedArea += expectedArea2 / 2
  totalTriArea += triArea2 / 2
  const diff = Math.abs(triArea2 - expectedArea2) / 2
  const rel = expectedArea2 > 0 ? (diff * 2) / expectedArea2 : diff
  // Allow tiny sub-grid rounding bowties (< 35 sq units on integer grid), fail on any real loss.
  if (diff > 35 && rel > 0.005) {
    failedPolys++
    console.error(
      `Polygon ${p} area mismatch: expected=${expectedArea2 / 2}, got=${triArea2 / 2} (rel=${rel})`,
    )
  }
}

if (failedPolys > 0) {
  throw new Error(`Triangulation area verification failed on ${failedPolys} polygons`)
}
const globalRelErr = Math.abs(totalTriArea - totalExpectedArea) / totalExpectedArea
if (globalRelErr > 1e-4) {
  throw new Error(`Global triangulation area mismatch: ${globalRelErr}`)
}

const bytes = []
function writeUint(v) {
  while (v >= 0x80) {
    bytes.push((v & 0x7f) | 0x80)
    v >>>= 7
  }
  bytes.push(v)
}
function writeDelta(v) {
  writeUint((v << 1) ^ (v >> 31))
}
function writeRing(coords) {
  writeUint(coords.length / 2)
  let px = 0
  let py = 0
  for (let i = 0; i < coords.length; i += 2) {
    writeDelta(coords[i] - px)
    writeDelta(coords[i + 1] - py)
    px = coords[i]
    py = coords[i + 1]
  }
}

// Header magic + version for forward compatibility (version 2 adds pre-triangulated land indices).
bytes.push(0x57, 0x4d, 0x41, 0x50, 2) // "WMAP" v2

writeUint(landPolys.length)
for (let p = 0; p < landPolys.length; p++) {
  const rings = landPolys[p]
  writeUint(rings.length)
  for (const ring of rings) writeRing(ring)
  const tris = polyTriangles[p]
  writeUint(tris.length / 3)
  let prev = 0
  for (let i = 0; i < tris.length; i++) {
    writeDelta(tris[i] - prev)
    prev = tris[i]
  }
}
writeUint(borderLines.length)
for (const line of borderLines) writeRing(line)

const out = new URL('../src/images/world.bin', import.meta.url)
writeFileSync(out, Buffer.from(bytes))
console.log(
  `Wrote world.bin (${(bytes.length / 1024).toFixed(1)} KB): ${landPolys.length} land polygons (${totalTris} triangles, globalRelAreaErr=${globalRelErr.toExponential(2)}), ${borderLines.length} border lines`,
)
