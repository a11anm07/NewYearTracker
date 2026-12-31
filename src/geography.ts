import coordinates from '../data/coordinates.json' with { type: 'json' }
import { cityName, featured, type Midnight, type Place } from './schedule.ts'

export type Point = { lon: number; lat: number }
export type Landmark = Point & { city: string; index: number }

// Keep neighbouring stops in the same copy of the world at the date line.
export function near(lon: number, centre: number) {
  return lon + 360 * Math.round((centre - lon) / 360)
}

export function pointFor(place: Place, city: string): Point {
  const zone = place.zones.find((zone) => cityName(zone) === city)!
  const [lon, lat] = coordinates[zone as keyof typeof coordinates]
  return { lon: near(lon, place.offset / 4), lat }
}

export function landmarksFor(events: Midnight[]): Landmark[] {
  return events.map((event, index) => {
    const { place, city } = featured(event)
    return { ...pointFor(place, city), city, index }
  })
}

// Real time zones zigzag. Aim along their reference meridians to keep the
// panorama sliding west, with the actual city pinned at its own coordinates.
export function cameraPath(events: Midnight[], points: Landmark[], height: number, scale: number) {
  const latitudeRoom = (height * 0.2) / scale
  return points.map(({ lon, lat, index }) => {
    const meridian = events[index].offset / 4
    const before = (events[index - 1] ?? events[index]).offset / 4
    const after = (events[index + 1] ?? events[index]).offset / 4
    const mean = (before + 2 * meridian + after) / 4
    const aim = mean * 0.9 + lon * 0.1
    // Anticipate the adjoining latitudes to avoid bouncing north and south.
    const average =
      ((points[index - 1] ?? points[index]).lat +
        2 * lat +
        (points[index + 1] ?? points[index]).lat) /
      4
    const latitude = Math.min(
      90 - (height * 0.54) / scale,
      Math.max(
        -90 + (height * 0.46) / scale,
        Math.max(lat - latitudeRoom, Math.min(lat + latitudeRoom, average * 0.55)),
      ),
    )
    return { lon: aim, lat: latitude }
  })
}

export function interpolate(path: Point[], position: number): Point {
  const i = Math.floor(position),
    fraction = position - i
  const start = path[i],
    end = path[i + 1] ?? start
  return {
    lon: start.lon + (end.lon - start.lon) * fraction,
    lat: start.lat + (end.lat - start.lat) * fraction,
  }
}
