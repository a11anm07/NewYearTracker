import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { cameraPath, interpolate, landmarksFor, near, pointFor, type Point } from './geography'
import { cityName, type Midnight, type Place } from './schedule'

const oceans = [
  { name: 'North Pacific', lon: -153, lat: 31 },
  { name: 'South Pacific', lon: -133, lat: -24 },
  { name: 'North Atlantic', lon: -39, lat: 29 },
  { name: 'South Atlantic', lon: -16, lat: -27 },
  { name: 'Indian Ocean', lon: 75, lat: -18 },
]

type Props = {
  events: Midnight[]
  index: number
  position: number
  highlight?: Place
  city?: string
}

export const WorldMap = memo(function WorldMap({
  events,
  index,
  position,
  highlight,
  city,
}: Props) {
  const viewport = useRef<HTMLDivElement>(null)
  const [{ width, height }, resize] = useState({ width: 1200, height: 420 })
  useLayoutEffect(() => {
    const el = viewport.current!
    function measure() {
      const { width, height } = el.getBoundingClientRect()
      if (width < 2 || height < 2) return
      resize((previous) =>
        previous.width === width && previous.height === height ? previous : { width, height },
      )
    }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    // A hidden or newly opened window may initially report a 1px layout.
    window.addEventListener('resize', measure)
    measure()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])

  const mobile = width <= 740
  const scale = Math.max(width / 232, height / 78, 3.25)
  const worldWidth = 360 * scale
  const anchors = useMemo(() => landmarksFor(events), [events])
  const path = useMemo(
    () => cameraPath(events, anchors, height, scale),
    [events, anchors, height, scale],
  )
  const current = anchors[index]
  const target = highlight && city ? { ...pointFor(highlight, city), city } : current
  // A search result can be a long way from the usual landmark (e.g. Antarctica).
  // Use it as the starting keyframe until the drag reaches the adjacent stop.
  const [origin, setOrigin] = useState(() => (highlight ? { index, point: target } : null))
  useLayoutEffect(() => {
    if (origin && !highlight && (index === origin.index || Math.abs(position - origin.index) >= 1))
      setOrigin(null)
  }, [highlight, index, position, origin])
  const frames = path.slice()
  if (origin && (highlight || index !== origin.index)) frames[origin.index] = origin.point
  const centre = interpolate(frames, position)
  const x = width * (mobile ? 0.5 : 0.71)
  const y = height * 0.54
  const pointStyle = ({ lon, lat }: Point) => ({
    left: x + (near(lon, centre.lon) - centre.lon) * scale,
    top: y + (centre.lat - lat) * scale,
  })
  const pin = pointStyle(target)
  // Give the active label priority and omit colliding names at smaller sizes.
  const together = useMemo(
    () => events[index].places.flatMap((p) => p.zones.map((z) => pointFor(p, cityName(z)))),
    [events, index],
  )
  const occupied = [
    { ...pin, top: pin.top - 30, span: Math.min(120, target.city.length * 4.7 + 26) },
    ...together.map((p) => ({ ...pointStyle(p), span: 9 })),
  ]
  const labels = anchors.filter((p) => {
    if (p.index === index) return false
    const mark = pointStyle(p)
    const span = p.city.length * 3.5 + 9
    if (
      mark.left < span + (mobile ? 0 : width * 0.46) ||
      mark.left > width - span ||
      mark.top < height * 0.12 ||
      mark.top > height * 0.81
    )
      return false
    if (
      occupied.some(
        (q) => Math.abs(q.top - mark.top) < 44 && Math.abs(q.left - mark.left) < span + q.span,
      )
    )
      return false
    occupied.push({ ...mark, span })
    return true
  })
  return (
    <div className="atlas" ref={viewport} aria-hidden="true">
      <div
        className="globe"
        style={{
          width: worldWidth,
          height: worldWidth / 2,
          transform:
            'translate3d(' +
            (x - (centre.lon + 180) * scale) +
            'px,' +
            (y + (centre.lat - 90) * scale) +
            'px,0)',
        }}
      />
      {oceans.map((o) => {
        const mark = pointStyle(o)
        if (
          mark.left < (mobile ? 60 : width * 0.46 + 60) ||
          mark.left > width - 60 ||
          mark.top < 40 ||
          mark.top > height - 40 ||
          occupied.some(
            (q) => Math.abs(q.top - mark.top) < 40 && Math.abs(q.left - mark.left) < q.span + 63,
          )
        )
          return null
        return (
          <span className="map-ocean" style={mark} key={o.name}>
            {o.name}
          </span>
        )
      })}
      {labels.map((p) => (
        <span
          className="map-city"
          key={p.index}
          style={pointStyle(p)}
          data-name={p.city === 'Baker and Howland Islands' ? 'Baker Island' : p.city}
        />
      ))}
      {together.map((p, i) => (
        <i key={i} className="map-neighbour" style={pointStyle(p)} />
      ))}
      <div className="map-marker" style={pin}>
        <span>{target.city}</span>
      </div>
    </div>
  )
})
