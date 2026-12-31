import catalogue from '../data/cities.json' with { type: 'json' }
import { near, pointFor, type Point } from './geography.ts'
import { cityName, type Midnight } from './schedule.ts'

export type CityPoint = Point & { name: string }
type RecordRow = [string, number, number, number]
const byZone = catalogue as unknown as Record<string, RecordRow[]>

export function referencePoints(event: Midnight): CityPoint[] {
  return event.places.flatMap((place) =>
    place.zones.map((zone) => {
      const name = cityName(zone)
      return { name, ...pointFor(place, name) }
    }),
  )
}

// The zone IDs come from the selected New Year's schedule, so the same local
// midnight is used even if summer time or government rules change.
export function citiesAt(event: Midnight): CityPoint[] {
  const references = referencePoints(event)
  const cities = event.places.flatMap((place) => place.zones.flatMap((zone) => byZone[zone] ?? []))
  return [
    ...references,
    ...cities.sort((a, b) => b[3] - a[3]).map(([name, lon, lat]) => ({ name, lon, lat })),
  ]
}

export type Label = { id: string; left: number; top: number; name: string; placement: string }
type Box = { x: number; y: number; w: number; h: number }

export function cityLabels(
  cities: CityPoint[],
  centre: Point,
  scale: number,
  width: number,
  height: number,
  pin: CityPoint,
) {
  const mobile = width <= 740
  const x = width * (mobile ? 0.5 : 0.71),
    y = height * 0.54
  const leftEdge = mobile ? 6 : width * 0.465
  const topEdge = height * 0.12
  const bottom = height * 0.87
  const pinX = x + (near(pin.lon, centre.lon) - centre.lon) * scale
  const pinY = y + (centre.lat - pin.lat) * scale
  const blocked: Box[] = [
    {
      x: pinX,
      y: pinY - (mobile ? 34 : 40),
      w: pin.name.length * (mobile ? 3.8 : 4.6) + (mobile ? 17 : 22),
      h: mobile ? 19 : 24,
    },
    { x: pinX, y: pinY, w: 14, h: 14 },
    { x: width - (mobile ? 28 : Math.max(width * 0.024, 16) + 21), y: height / 2, w: 30, h: 76 },
  ]
  const labels: Label[] = []
  const maxRight = width - 5
  const free = (bx: number, by: number, bw: number, bh: number) => {
    if (bx - bw <= leftEdge || bx + bw >= maxRight || by - bh <= topEdge || by + bh >= bottom)
      return false
    for (let i = 0; i < blocked.length; i++) {
      const b = blocked[i]
      if (Math.abs(b.x - bx) < b.w + bw && Math.abs(b.y - by) < b.h + bh) return false
    }
    return true
  }
  const charW = mobile ? 3.2 : 4.1
  const padW = mobile ? 4 : 5
  for (const c of cities) {
    if (labels.length >= 45) break
    const top = y + (centre.lat - c.lat) * scale
    if (top <= topEdge + 5 || top >= bottom - 5) continue
    const left = x + (near(c.lon, centre.lon) - centre.lon) * scale
    if (left <= leftEdge + 5 || left >= maxRight - 5) continue
    if (!free(left, top, 5, 5)) continue
    const name = c.name
    if (name === pin.name && Math.hypot(left - pinX, top - pinY) < scale) continue
    const w = Math.max(name.length * charW + padW, 16)
    let placement = ''
    let tx = left
    let ty = top
    if (free(left, top + 15, w, 10)) {
      placement = 'bottom'
      ty = top + 15
    } else if (free(left, top - 15, w, 10)) {
      placement = 'top'
      ty = top - 15
    } else if (free(left + w + 6, top, w, 10)) {
      placement = 'right'
      tx = left + w + 6
    } else if (free(left - w - 6, top, w, 10)) {
      placement = 'left'
      tx = left - w - 6
    } else {
      continue
    }
    blocked.push({ x: left, y: top, w: 5, h: 5 }, { x: tx, y: ty, w, h: 10 })
    labels.push({
      id: name + ':' + c.lon + ':' + c.lat,
      left,
      top,
      name,
      placement,
    })
  }
  return labels
}
