import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useImperativeHandle,
  type Ref,
  lazy,
  Suspense,
} from 'react'
import { cameraPath, interpolate, landmarksFor, near, pointFor, type Point } from './geography'
import { cityName, utcLabel, type Midnight, type Place } from './schedule'
import { Plus, Minus, RotateCcw, MoveHorizontal, Move } from 'lucide-react'
import { useMapMotion } from './useMapMotion'
import { useMapNavigation, MAX_ZOOM, type SlideHandlers } from './useMapNavigation'
import { GlobeRenderer, subscribeMapAssets } from './mapRenderer'
const CityLayer = lazy(() => import('./CityLayer'))
export type MapHandle = { slideTo: (value: number) => void }

const oceans = [
  { name: 'North Pacific', lon: -153, lat: 31 },
  { name: 'South Pacific', lon: -133, lat: -24 },
  { name: 'North Atlantic', lon: -39, lat: 29 },
  { name: 'South Atlantic', lon: -16, lat: -27 },
  { name: 'Indian Ocean', lon: 75, lat: -18 },
]

const posStyle = (p: { left: number; top: number }) => ({
  transform: `translate3d(${p.left}px,${p.top}px,0) translate(-50%,-50%)`,
})

type Props = {
  events: Midnight[]
  index: number
  ref: Ref<MapHandle>
  time: string
  slide: SlideHandlers
  highlight?: Place
  city?: string
}

export const WorldMap = memo(function WorldMap({
  events,
  index,
  ref,
  time,
  slide,
  highlight,
  city,
}: Props) {
  const [position, setPosition] = useState(index)
  useImperativeHandle(ref, () => ({ slideTo: setPosition }), [])
  const viewport = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const renderer = useRef<GlobeRenderer | null>(null)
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
  const anchors = useMemo(() => landmarksFor(events), [events])
  const path = useMemo(() => cameraPath(events, anchors), [events, anchors])
  const current = anchors[index]
  const target = highlight && city ? { ...pointFor(highlight, city), city } : current
  // Keep one frame across all stops, including a search result on entry.
  // Leave 13% above and below the extreme pins for their radius and the 10% edge fades.
  const [frame] = useState(() => {
    const north = Math.max(target.lat, ...anchors.map((p) => p.lat))
    const south = Math.min(target.lat, ...anchors.map((p) => p.lat))
    const span = Math.min(180, (north - south) / 0.74)
    const top = Math.min(90, Math.max(span - 90, north + span * 0.13))
    return { top, span }
  })
  const baseScale = height / frame.span
  const y = height * 0.54

  // A search result can be a long way from the usual landmark (e.g. Antarctica).
  // Use it as the starting keyframe until the drag reaches the adjacent stop.
  const [origin, setOrigin] = useState(() => (highlight ? { index, lon: target.lon } : null))
  useLayoutEffect(() => {
    if (origin && !highlight && (index === origin.index || Math.abs(position - origin.index) >= 1))
      setOrigin(null)
  }, [highlight, index, position, origin])
  const frames = path.slice()
  if (origin && (highlight || index !== origin.index)) frames[origin.index] = origin.lon
  const nav = useMapNavigation(index, target, baseScale, slide)
  const centre = useMapMotion(
    nav.detail ?? { lon: interpolate(frames, position), lat: frame.top - y / baseScale, zoom: 1 },
    baseScale,
  )
  const scale = baseScale * centre.zoom
  const expanded = !!nav.detail
  const zoom = nav.detail?.zoom ?? 1
  const showCities = expanded && centre.zoom > 1.01
  const x = width * (mobile ? 0.5 : 0.71)

  // Paint the viewport-sized map canvas synchronously with layout and whenever map assets load.
  const drawState = useRef({ width, height, baseScale, x, y, centre })
  drawState.current = { width, height, baseScale, x, y, centre }
  useLayoutEffect(() => {
    const el = canvas.current
    if (!el) return
    const r = renderer.current ?? (renderer.current = new GlobeRenderer())
    r.draw(el, width, height, baseScale, x, y, centre)
  }, [width, height, baseScale, x, y, centre])
  useEffect(
    () =>
      subscribeMapAssets(() => {
        const el = canvas.current
        const r = renderer.current
        if (!el || !r) return
        const s = drawState.current
        r.draw(el, s.width, s.height, s.baseScale, s.x, s.y, s.centre)
      }),
    [],
  )

  const pointPos = ({ lon, lat }: Point) => ({
    left: x + (near(lon, centre.lon) - centre.lon) * scale,
    top: y + (centre.lat - lat) * scale,
  })
  const pin = pointPos(target)
  const labelBelow = !expanded && pin.top < height * 0.1 + 60
  const showPinName =
    !expanded ||
    (pin.left > width * (mobile ? 0.15 : 0.5) &&
      pin.left < width - 70 &&
      pin.top > height * 0.15 + 55 &&
      pin.top < height * 0.86)
  // Give the active label priority and omit colliding names at smaller sizes.
  const together = useMemo(
    () => events[index].places.flatMap((p) => p.zones.map((z) => pointFor(p, cityName(z)))),
    [events, index],
  )
  const occupied = [
    {
      ...pin,
      top: pin.top + (labelBelow ? 38 : -38),
      span: Math.min(120, target.city.length * 4.7 + 26),
    },
    ...together.map((p) => ({ ...pointPos(p), span: 9 })),
  ]
  const labels = showCities
    ? []
    : anchors.filter((p) => {
        if (p.index === index) return false
        const mark = pointPos(p)
        const span = p.city.length * 3.5 + 9
        if (
          mark.left < span + (mobile ? 0 : width * 0.46) ||
          mark.left > width - span - (Math.abs(mark.top - height / 2) < 90 ? 78 : 0) ||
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
    <>
      <div className="atlas" ref={viewport} aria-hidden="true" data-zoom={zoom.toFixed(2)}>
        <canvas className="globe-canvas" ref={canvas} />
        <div
          className="globe"
          style={{
            width: 360 * baseScale,
            height: 180 * baseScale,
            transform:
              'translate3d(' +
              (x - (centre.lon + 180) * scale) +
              'px,' +
              (y + (centre.lat - 90) * scale) +
              'px,0) scale(' +
              centre.zoom +
              ')',
          }}
        />
        {!showCities &&
          oceans.map((o) => {
            const mark = pointPos(o)
            if (
              mark.left < (mobile ? 60 : width * 0.46 + 60) ||
              mark.left > width - 60 ||
              mark.top < 40 ||
              mark.top > height - 40 ||
              occupied.some(
                (q) =>
                  Math.abs(q.top - mark.top) < 40 && Math.abs(q.left - mark.left) < q.span + 63,
              )
            )
              return null
            return (
              <span className="map-ocean" style={posStyle(mark)} key={o.name}>
                {o.name}
              </span>
            )
          })}
        {labels.map((p) => (
          <span
            className="map-city"
            key={p.index}
            style={posStyle(pointPos(p))}
            data-name={p.city === 'Baker and Howland Islands' ? 'Baker Island' : p.city}
          />
        ))}
        {showCities ? (
          <Suspense fallback={null}>
            <CityLayer
              event={events[index]}
              centre={centre}
              scale={scale}
              width={width}
              height={height}
              pin={{ ...target, name: target.city }}
            />
          </Suspense>
        ) : (
          together.map((p, i) => (
            <i key={i} className="map-neighbour" style={posStyle(pointPos(p))} />
          ))
        )}
        <div className="map-marker" data-below={labelBelow} style={posStyle(pin)}>
          {showPinName && <span>{target.city}</span>}
        </div>
      </div>
      <div className="map-hint">
        {expanded ? (
          <>
            <Move size={18} />
            Drag to pan · {utcLabel(events[index].offset)} cities
          </>
        ) : (
          <>
            <MoveHorizontal size={19} />
            {index === events.length - 1
              ? 'Drag left for earlier midnights'
              : 'Drag right for later midnights'}
          </>
        )}
      </div>
      <div
        className="map-gesture"
        data-expanded={expanded}
        ref={nav.element}
        role="slider"
        aria-label="World map, midnight timeline"
        aria-valuemin={1}
        aria-valuemax={events.length}
        aria-valuenow={index + 1}
        aria-valuetext={target.city + ', ' + time}
        tabIndex={0}
        onPointerDown={nav.down}
        onPointerMove={nav.move}
        onPointerUp={nav.up}
        onPointerCancel={nav.up}
        onDoubleClick={() => nav.zoomBy(2)}
        onKeyDown={(e) => {
          if (nav.key(e.key)) e.preventDefault()
        }}
      />
      <div role="group" aria-label="Map controls" className="map-controls">
        <button
          aria-label="Zoom in"
          title="Zoom in (+)"
          disabled={zoom >= MAX_ZOOM}
          onClick={() => nav.zoomBy(2)}
        >
          <Plus size={20} />
        </button>
        <button
          aria-label="Zoom out"
          title="Zoom out (−)"
          disabled={!expanded}
          onClick={() => nav.zoomBy(0.5)}
        >
          <Minus size={20} />
        </button>
        <button
          aria-label="Reset map"
          title="Reset map (0)"
          disabled={!expanded}
          onClick={nav.reset}
        >
          <RotateCcw size={17} />
        </button>
      </div>
    </>
  )
})
