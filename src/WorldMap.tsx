import {
  memo,
  useCallback,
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
import { cameraPath, interpolate, landmarksFor, near, pointFor } from './geography'
import { cityName, utcLabel, type Midnight, type Place } from './schedule'
import { Plus, Minus, RotateCcw, MoveHorizontal, Move } from 'lucide-react'
import { useMapMotion, type Camera } from './useMapMotion'
import { useMapNavigation, type SlideHandlers } from './useMapNavigation'
import { GlobeRenderer, subscribeMapAssets } from './mapRenderer'
import type { CityUpdater } from './CityLayer'

const CityLayer = lazy(() => import('./CityLayer'))
export type MapHandle = { slideTo: (value: number) => void }

const oceans = [
  { name: 'North Pacific', lon: -153, lat: 31 },
  { name: 'South Pacific', lon: -133, lat: -24 },
  { name: 'North Atlantic', lon: -39, lat: 29 },
  { name: 'South Atlantic', lon: -16, lat: -27 },
  { name: 'Indian Ocean', lon: 75, lat: -18 },
]

function setPos(el: HTMLElement, left: number, top: number) {
  el.style.transform = `translate(${left}px,${top}px) translate(-50%,-50%)`
}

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
  const viewport = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const globeRef = useRef<HTMLDivElement>(null)
  const markerRef = useRef<HTMLDivElement>(null)
  const markerLabelRef = useRef<HTMLSpanElement>(null)
  const oceanRefs = useRef<(HTMLSpanElement | null)[]>([])
  const cityRefs = useRef<(HTMLSpanElement | null)[]>([])
  const neighbourRefs = useRef<(HTMLElement | null)[]>([])
  const cityUpdaterRef = useRef<CityUpdater | null>(null)
  const renderer = useRef<GlobeRenderer | null>(null)
  const positionRef = useRef(index)
  const [zoomedIn, setZoomedIn] = useState(false)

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
  const pinData = useMemo(
    () => ({ ...target, name: target.city }),
    [target.lon, target.lat, target.city],
  )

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
  const x = width * (mobile ? 0.5 : 0.71)

  // A search result can be a long way from the usual landmark (e.g. Antarctica).
  // Use it as the starting keyframe until the drag reaches the adjacent stop.
  const originRef = useRef<{ index: number; lon: number } | null>(
    highlight ? { index, lon: target.lon } : null,
  )
  if (
    originRef.current &&
    !highlight &&
    (index === originRef.current.index ||
      Math.abs(positionRef.current - originRef.current.index) >= 1)
  ) {
    originRef.current = null
  }

  const together = useMemo(
    () => events[index].places.flatMap((p) => p.zones.map((z) => pointFor(p, cityName(z)))),
    [events, index],
  )

  const computeOverviewGoal = useCallback(
    (pos: number): Camera => {
      const origin = originRef.current
      let frames = path
      if (origin && (highlight || index !== origin.index)) {
        frames = path.slice()
        frames[origin.index] = origin.lon
      }
      return { lon: interpolate(frames, pos), lat: frame.top - y / baseScale, zoom: 1 }
    },
    [path, highlight, index, frame.top, y, baseScale],
  )

  const sceneRef = useRef({
    width,
    height,
    mobile,
    baseScale,
    x,
    y,
    index,
    target,
    anchors,
    together,
    expanded: false,
  })

  const applyFrameRef = useRef<(camera: Camera) => void>(() => {})

  const motion = useMapMotion(computeOverviewGoal(index), (camera) => {
    applyFrameRef.current(camera)
  })

  const handleDetailChange = useCallback(
    (detail: Camera | null) => {
      const vp = viewport.current
      if (vp) vp.dataset.zoom = (detail?.zoom ?? 1).toFixed(2)
      sceneRef.current.expanded = detail !== null
      const goal = detail ?? computeOverviewGoal(positionRef.current)
      motion.setGoal(goal, sceneRef.current.baseScale)
    },
    [computeOverviewGoal, motion],
  )

  const nav = useMapNavigation(index, target, baseScale, slide, handleDetailChange)
  const expanded = nav.expanded
  const showCities = expanded && zoomedIn

  sceneRef.current = {
    width,
    height,
    mobile,
    baseScale,
    x,
    y,
    index,
    target,
    anchors,
    together,
    expanded: nav.detailRef.current !== null,
  }

  const applyFrame = useCallback((centre: Camera) => {
    const s = sceneRef.current
    const scale = s.baseScale * centre.zoom

    // 1. Draw the WebGL2 globe canvas.
    const el = canvas.current
    if (el) {
      const r = renderer.current ?? (renderer.current = new GlobeRenderer())
      r.draw(el, s.width, s.height, s.baseScale, s.x, s.y, centre)
    }

    // 2. Sync the invisible .globe geometry reference box (measured by e2e tests).
    const globe = globeRef.current
    if (globe) {
      globe.style.transform =
        'translate(' +
        (s.x - (centre.lon + 180) * scale) +
        'px,' +
        (s.y + (centre.lat - 90) * scale) +
        'px) scale(' +
        centre.zoom +
        ')'
    }

    // 3. Flip CityLayer visibility only when crossing the 1.01 zoom threshold.
    const isZoomed = centre.zoom > 1.01
    setZoomedIn((prev) => (prev === isZoomed ? prev : isZoomed))

    const pointLeft = (lon: number) => s.x + (near(lon, centre.lon) - centre.lon) * scale
    const pointTop = (lat: number) => s.y + (centre.lat - lat) * scale

    // 4. Position active pin marker and label.
    const pinLeft = pointLeft(s.target.lon)
    const pinTop = pointTop(s.target.lat)
    const labelBelow = !s.expanded && pinTop < s.height * 0.1 + 60
    const showPinName =
      !s.expanded ||
      (pinLeft > s.width * (s.mobile ? 0.15 : 0.5) &&
        pinLeft < s.width - 70 &&
        pinTop > s.height * 0.15 + 55 &&
        pinTop < s.height * 0.86)

    const marker = markerRef.current
    if (marker) {
      setPos(marker, pinLeft, pinTop)
      const belowStr = labelBelow ? 'true' : 'false'
      if (marker.dataset.below !== belowStr) marker.dataset.below = belowStr
    }
    const markerLabel = markerLabelRef.current
    if (markerLabel) {
      const nextDisplay = showPinName ? '' : 'none'
      if (markerLabel.style.display !== nextDisplay) markerLabel.style.display = nextDisplay
    }

    const showingCities = s.expanded && isZoomed
    if (showingCities) {
      cityUpdaterRef.current?.(centre, scale, s.width, s.height)
      return
    }

    // 5. Update overview overlays (neighbours, landmark labels, oceans) without React renders.
    const occupied: { left: number; top: number; span: number }[] = [
      {
        left: pinLeft,
        top: pinTop + (labelBelow ? 38 : -38),
        span: Math.min(120, s.target.city.length * 4.7 + 26),
      },
    ]

    for (let i = 0; i < s.together.length; i++) {
      const p = s.together[i]
      const left = pointLeft(p.lon)
      const top = pointTop(p.lat)
      occupied.push({ left, top, span: 9 })
      const dot = neighbourRefs.current[i]
      if (dot) setPos(dot, left, top)
    }

    const minCityLeft = s.mobile ? 0 : s.width * 0.46
    const minCityTop = s.height * 0.12
    const maxCityTop = s.height * 0.81
    const halfH = s.height / 2

    for (let i = 0; i < s.anchors.length; i++) {
      const p = s.anchors[i]
      const node = cityRefs.current[i]
      if (!node) continue
      if (p.index === s.index) {
        if (node.style.display !== 'none') node.style.display = 'none'
        continue
      }
      const left = pointLeft(p.lon)
      const top = pointTop(p.lat)
      const span = p.city.length * 3.5 + 9
      let visible =
        left >= span + minCityLeft &&
        left <= s.width - span - (Math.abs(top - halfH) < 90 ? 78 : 0) &&
        top >= minCityTop &&
        top <= maxCityTop
      if (visible) {
        for (let j = 0; j < occupied.length; j++) {
          const q = occupied[j]
          if (Math.abs(q.top - top) < 44 && Math.abs(q.left - left) < span + q.span) {
            visible = false
            break
          }
        }
      }
      if (visible) {
        occupied.push({ left, top, span })
        if (node.style.display !== '') node.style.display = ''
        setPos(node, left, top)
      } else if (node.style.display !== 'none') {
        node.style.display = 'none'
      }
    }

    const minOceanLeft = s.mobile ? 60 : s.width * 0.46 + 60
    const maxOceanLeft = s.width - 60
    const maxOceanTop = s.height - 40
    for (let i = 0; i < oceans.length; i++) {
      const o = oceans[i]
      const node = oceanRefs.current[i]
      if (!node) continue
      const left = pointLeft(o.lon)
      const top = pointTop(o.lat)
      let visible = left >= minOceanLeft && left <= maxOceanLeft && top >= 40 && top <= maxOceanTop
      if (visible) {
        for (let j = 0; j < occupied.length; j++) {
          const q = occupied[j]
          if (Math.abs(q.top - top) < 40 && Math.abs(q.left - left) < q.span + 63) {
            visible = false
            break
          }
        }
      }
      if (visible) {
        if (node.style.display !== '') node.style.display = ''
        setPos(node, left, top)
      } else if (node.style.display !== 'none') {
        node.style.display = 'none'
      }
    }
  }, [])

  applyFrameRef.current = applyFrame

  const registerCityUpdater = useCallback(
    (updater: CityUpdater | null) => {
      cityUpdaterRef.current = updater
      if (updater) {
        const s = sceneRef.current
        const c = motion.current.current
        updater(c, s.baseScale * c.zoom, s.width, s.height)
      }
    },
    [motion],
  )

  useImperativeHandle(
    ref,
    () => ({
      slideTo(value: number) {
        positionRef.current = value
        if (originRef.current && !highlight && Math.abs(value - originRef.current.index) >= 1) {
          originRef.current = null
        }
        if (!nav.detailRef.current) {
          motion.setGoal(computeOverviewGoal(value), sceneRef.current.baseScale)
        }
      },
    }),
    [highlight, nav.detailRef, motion, computeOverviewGoal],
  )

  // Synchronously paint and position overlays on layout, resize, or stop change.
  useLayoutEffect(() => {
    const goal = nav.detailRef.current ?? computeOverviewGoal(positionRef.current)
    const vp = viewport.current
    if (vp) vp.dataset.zoom = (nav.detailRef.current?.zoom ?? 1).toFixed(2)
    if (!motion.setGoal(goal, baseScale)) {
      applyFrame(motion.current.current)
    }
  }, [
    width,
    height,
    baseScale,
    x,
    y,
    index,
    target.lon,
    target.lat,
    target.city,
    showCities,
    computeOverviewGoal,
    applyFrame,
    motion,
    nav.detailRef,
  ])

  useEffect(() => {
    const unsub = subscribeMapAssets(() => {
      applyFrameRef.current(motion.current.current)
    })
    return () => {
      unsub()
      renderer.current?.dispose()
      renderer.current = null
    }
  }, [motion])

  return (
    <>
      <div className="atlas" ref={viewport} aria-hidden="true" data-zoom="1.00">
        <canvas className="globe-canvas" ref={canvas} />
        <div
          className="globe"
          ref={globeRef}
          style={{
            width: 360 * baseScale,
            height: 180 * baseScale,
          }}
        />
        <div className="map-overlays">
          {!showCities &&
            oceans.map((o, i) => (
              <span
                className="map-ocean"
                key={o.name}
                ref={(el) => {
                  oceanRefs.current[i] = el
                }}
              >
                {o.name}
              </span>
            ))}
          {!showCities &&
            anchors.map((p, i) => (
              <span
                className="map-city"
                key={p.index}
                ref={(el) => {
                  cityRefs.current[i] = el
                }}
                data-name={p.city === 'Baker and Howland Islands' ? 'Baker Island' : p.city}
              />
            ))}
          {showCities ? (
            <Suspense fallback={null}>
              <CityLayer event={events[index]} pin={pinData} register={registerCityUpdater} />
            </Suspense>
          ) : (
            together.map((_, i) => (
              <i
                key={i}
                className="map-neighbour"
                ref={(el) => {
                  neighbourRefs.current[i] = el
                }}
              />
            ))
          )}
          <div className="map-marker" ref={markerRef} data-below="false">
            <span ref={markerLabelRef}>{target.city}</span>
          </div>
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
          disabled={nav.atMaxZoom}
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
