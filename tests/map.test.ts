import { citiesAt, cityLabels } from '../src/cities.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { cameraPath, interpolate, landmarksFor, near, pointFor } from '../src/geography.ts'
import { schedule } from '../src/schedule.ts'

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
  const path = cameraPath(events, anchors, 410, 5.5)
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1],
      to = path[i]
    const mid = interpolate(path, i - 0.5)
    assert.ok(from.lon > mid.lon && mid.lon > to.lon, anchors[i].city)
    assert.ok(from.lon - to.lon < 25)
    assert.ok(Math.abs((from.lat + to.lat) / 2 - mid.lat) < 1e-8)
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
