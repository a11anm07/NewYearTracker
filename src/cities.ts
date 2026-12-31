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
  const free = (box: Box) =>
    box.x - box.w > leftEdge &&
    box.x + box.w < width - 5 &&
    box.y - box.h > topEdge &&
    box.y + box.h < bottom &&
    !blocked.some((b) => Math.abs(b.x - box.x) < b.w + box.w && Math.abs(b.y - box.y) < b.h + box.h)
  for (const c of cities) {
    if (labels.length >= 45) break
    const top = y + (centre.lat - c.lat) * scale
    if (top < topEdge || top > bottom) continue
    const left = x + (near(c.lon, centre.lon) - centre.lon) * scale
    const dot = { x: left, y: top, w: 5, h: 5 }
    if (!free(dot)) continue
    const name = c.name
    if (name === pin.name && Math.hypot(left - pinX, top - pinY) < scale) continue
    const w = Math.max(name.length * (mobile ? 3.2 : 4.1) + (mobile ? 4 : 5), 16)
    const text = [
      { placement: 'bottom', x: left, y: top + 15, w, h: 10 },
      { placement: 'top', x: left, y: top - 15, w, h: 10 },
      { placement: 'right', x: left + w + 6, y: top, w, h: 10 },
      { placement: 'left', x: left - w - 6, y: top, w, h: 10 },
    ].find(free)
    if (!text) continue
    blocked.push(dot, text)
    labels.push({
      id: name + ':' + c.lon + ':' + c.lat,
      left,
      top,
      name,
      placement: text.placement,
    })
  }
  return labels
}
