// Natural Earth 1:50m geography in the same plate carrée projection as Black Marble.
// Generate a compact binary vector atlas outside the app bundle; D3 clips at the antimeridian.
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

const land = feature(atlas, atlas.objects.land)
const borders = mesh(atlas, atlas.objects.countries, (a, b) => a !== b)

// Keep each polygon's outer ring and holes grouped so interior lakes stay cut out.
const landPolys = []
for (const coordinates of land.features[0].geometry.coordinates) {
  const rings = collect({ type: 'Polygon', coordinates }, true)
  if (rings.length) landPolys.push(rings)
}
const borderLines = collect(borders, false)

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

writeUint(landPolys.length)
for (const rings of landPolys) {
  writeUint(rings.length)
  for (const ring of rings) writeRing(ring)
}
writeUint(borderLines.length)
for (const line of borderLines) writeRing(line)

const out = new URL('../src/images/world.bin', import.meta.url)
writeFileSync(out, Buffer.from(bytes))
console.log(
  `Wrote world.bin (${(bytes.length / 1024).toFixed(1)} KB): ${landPolys.length} land polygons, ${borderLines.length} border lines`,
)
