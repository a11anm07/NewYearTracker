import { readFileSync } from 'node:fs'
import { citiesAt, cityLabels } from '../src/cities.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { cameraPath, interpolate, landmarksFor, near, pointFor } from '../src/geography.ts'
import { schedule } from '../src/schedule.ts'
import { CELL_COUNT, decodeWorld, WORLD_H, WORLD_W } from '../src/worldMesh.ts'

const events = schedule(2027)
const anchors = landmarksFor(events)

test('the map has coordinates for every searchable city and region', () => {
  for (const event of events)
    for (const place of event.places)
      for (const city of place.cities) {
        const { lon, lat } = pointFor(place, city)
        assert.ok(Number.isFinite(lon) && Math.abs(lat) <= 90, city)
      }
  const us = events.flatMap((e) => e.places).find((p) => p.cities.includes('Detroit'))!
  assert.ok(Math.abs(pointFor(us, 'Detroit').lon + 83) < 1)
  assert.ok(Math.abs(pointFor(us, 'New York').lon + 74) < 1)
})

test('Pacific stops use adjacent copies of the world', () => {
  assert.equal(near(-179, 179), 181)
  assert.equal(near(179, -179), -181)
  const [first, second, third] = anchors
  assert.equal(first.city, 'Kiritimati')
  assert.equal(second.city, 'Chatham Islands')
  assert.equal(third.city, 'Auckland')
  assert.ok(Math.abs(third.lon - second.lon) < 15)
  assert.ok(Math.abs(anchors.at(-1)!.lon + 176) < 1)
})

test('the camera travels continuously west, including fractional time zones', () => {
  const path = cameraPath(events, anchors)
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1],
      to = path[i]
    const mid = interpolate(path, i - 0.5)
    assert.ok(from > mid && mid > to, anchors[i].city)
    assert.ok(from - to < 25)
    assert.ok(Math.abs((from + to) / 2 - mid) < 1e-8)
  }
  assert.deepEqual(interpolate(path, path.length - 1), path.at(-1))
})

test('extra city names follow the New Year offset of their IANA zones', () => {
  const inOffset = (offset: number) =>
    citiesAt(events.find((e) => e.offset === offset)!).map((p) => p.name)
  assert.ok(inOffset(0).includes('Manchester'))
  assert.ok(!inOffset(0).includes('Paris'))
  assert.ok(inOffset(420).includes('Chiang Mai'))
  assert.ok(inOffset(480).includes('Bunbury'))
  assert.ok(!inOffset(480).includes('Sydney'))
  assert.ok(inOffset(660).includes('Sydney'))
})
test('displayed city names are unique near the pin and clear of the zoom buttons', () => {
  const event = events.find((e) => e.offset === 420)!
  const pin = {
    ...pointFor(
      event.places.find((p) => p.code === 'TH')!,
      'Bangkok',
    ),
    name: 'Bangkok',
  }
  const names = cityLabels(citiesAt(event), pin, 18, 375, 272, pin)
  assert.ok(names.length > 2)
  assert.ok(!names.some((l) => l.name === pin.name))
  for (const label of names) assert.ok(label.left < 315 || Math.abs(label.top - 136) > 76)
})

test('world.bin decodes pre-triangulated land, interior holes, and valid spatial index cells', () => {
  const buf = readFileSync(new URL('../src/images/world.bin', import.meta.url))
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  const world = decodeWorld(ab)
  const { mesh } = world

  assert.ok(world.land.length > 1000)
  assert.ok(world.borders.length > 100)
  // Eurasia+Africa retains the Caspian Sea hole and no longer spans x=0..7200 after antimeridian split.
  const withHoles = world.land.filter((p) => p.rings.length > 1)
  assert.equal(withHoles.length, 1)
  assert.ok(withHoles[0].minX > 3000, 'Eurasia+Africa bbox excludes Chukotka on the opposite edge')

  const vertCount = mesh.landVerts.length / 2
  assert.ok(mesh.landIndices.length > 100_000)
  assert.equal(mesh.landIndices.length % 3, 0)
  for (let i = 0; i < mesh.landIndices.length; i++) {
    assert.ok(mesh.landIndices[i] < vertCount)
  }

  // Every spatial grid partitions 100% of its primitives with tight, containing bounding boxes.
  assert.equal(mesh.landCells.length, CELL_COUNT)
  let landTotal = 0
  for (const cell of mesh.landCells) {
    assert.equal(cell.offset, landTotal)
    landTotal += cell.count
    for (let i = cell.offset; i < cell.offset + cell.count; i++) {
      const vi = mesh.landIndices[i]
      const x = mesh.landVerts[vi * 2]
      const y = mesh.landVerts[vi * 2 + 1]
      assert.ok(x >= cell.minX && x <= cell.maxX && x >= 0 && x <= WORLD_W)
      assert.ok(y >= cell.minY && y <= cell.maxY && y >= 0 && y <= WORLD_H)
    }
  }
  assert.equal(landTotal, mesh.landIndices.length)

  let coastTotal = 0
  for (const cell of mesh.coastCells) {
    assert.equal(cell.offset, coastTotal)
    coastTotal += cell.count
    for (let s = cell.offset; s < cell.offset + cell.count; s++) {
      const x0 = mesh.coastSegs[s * 4],
        y0 = mesh.coastSegs[s * 4 + 1],
        x1 = mesh.coastSegs[s * 4 + 2],
        y1 = mesh.coastSegs[s * 4 + 3]
      assert.ok(x0 >= cell.minX && x0 <= cell.maxX && x1 >= cell.minX && x1 <= cell.maxX)
      assert.ok(y0 >= cell.minY && y0 <= cell.maxY && y1 >= cell.minY && y1 <= cell.maxY)
    }
  }
  assert.equal(coastTotal, mesh.coastSegs.length / 4)

  let borderTotal = 0
  for (const cell of mesh.borderCells) {
    assert.equal(cell.offset, borderTotal)
    borderTotal += cell.count
  }
  assert.equal(borderTotal, mesh.borderSegs.length / 4)
})
