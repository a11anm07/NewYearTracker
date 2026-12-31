import assert from 'node:assert/strict'
import test from 'node:test'
import {
  schedule,
  liveMidnight,
  eventYear,
  matches,
  remaining,
  minute,
  utcLabel,
} from '../src/schedule.ts'

const events = schedule(2027)
const places = events.flatMap((e) => e.places)

test('covers each geographic entry and groups simultaneous midnights by country', () => {
  assert.equal(new Set(places.map((p) => p.code)).size, 247)
  assert.equal(new Set(places.flatMap((p) => p.zones)).size, 419)
  assert.equal(events.length, 38)
  for (const event of events) {
    assert.equal(new Set(event.places.map((p) => p.code)).size, event.places.length)
    for (const place of event.places) {
      assert.equal(place.at + place.offset * minute, Date.UTC(2027, 0, 1))
    }
  }
})
test('first, fractional, summer time, and final arrivals', () => {
  assert.equal(events[0].at, Date.parse('2026-12-31T10:00Z'))
  assert.deepEqual(events[0].places[0].cities, ['Kiritimati'])
  assert.equal(events[1].at, Date.parse('2026-12-31T10:15Z'))
  assert.deepEqual(
    places.filter((p) => p.code === 'NZ').map((p) => p.offset),
    [825, 780],
  )
  assert.equal(places.find((p) => p.cities.includes('Sydney'))!.offset, 660)
  assert.equal(places.find((p) => p.code === 'NP')!.offset, 345)
  assert.equal(events.at(-1)!.at, Date.parse('2027-01-01T12:00Z'))
  assert.equal(utcLabel(-210), 'UTC−3:30')
})
test('shows the arriving zone for a minute then advances and rolls the year after the final arrival', () => {
  const first = events[0].at
  assert.equal(liveMidnight(events, first - 1), events[0])
  assert.equal(liveMidnight(events, first + minute - 1), events[0])
  assert.equal(liveMidnight(events, first + minute), events[1])
  const last = events.at(-1)!.at
  assert.equal(eventYear(first - 1), 2027)
  assert.equal(eventYear(last + minute - 1), 2027)
  assert.equal(eventYear(last + minute), 2028)
  assert.deepEqual(remaining(86_400_001), [1, 0, 0, 1])
  assert.deepEqual(remaining(-1), [0, 0, 0, 0])
})
test('country and zone search handles accents, common abbreviations and regions', () => {
  const results = (q: string) => places.filter((p) => matches(p, q)).map((p) => p.code)
  assert.ok(results('sao paulo').includes('BR'))
  assert.ok(results('UK').includes('GB'))
  assert.ok(results('USA').includes('US'))
  assert.ok(results('Australia').length > 4)
  assert.ok(results('New York').includes('US'))
  assert.deepEqual(results('no-such-place'), [])
})
import { featured, calendar } from '../src/schedule.ts'
test('the representative city belongs to the selected midnight', () => {
  for (const event of events) {
    const { place, city } = featured(event)
    assert.ok(place.cities.includes(city))
    assert.equal(event.at, place.at)
  }
})
test('the viewer clock respects local dates on both sides of the date line', () => {
  const kiritimati = calendar('Pacific/Kiritimati')
  const london = calendar('Europe/London')
  assert.equal(kiritimati.time(events[0].at), '00:00')
  assert.equal(kiritimati.date(events[0].at), '1 Jan')
  assert.equal(london.time(events[0].at), '10:00')
  assert.equal(london.date(events[0].at), '31 Dec')
  assert.equal(kiritimati.date(events.at(-1)!.at), '2 Jan')
})
