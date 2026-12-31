import { WorldMap, type MapHandle } from './WorldMap'
import { memo, useLayoutEffect, useMemo, useRef, type ReactNode, type PointerEvent } from 'react'
import { ChevronLeft, ChevronRight, Radio } from 'lucide-react'
import { cityName, featured, type Midnight, type Place, type calendar } from './schedule'

const flags = import.meta.glob<string>('../node_modules/flag-icons/flags/4x3/??.svg', {
  query: '?url&no-inline',
  import: 'default',
  eager: true,
})
export function Flag({ code, eager }: { code: string; eager?: boolean }) {
  return (
    <img
      className="flag"
      width={32}
      height={23}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      draggable={false}
      alt=""
      src={flags['../node_modules/flag-icons/flags/4x3/' + code.toLowerCase() + '.svg']}
    />
  )
}

type Props = {
  events: Midnight[]
  index: number
  live: number
  select: (index: number) => void
  clock: ReturnType<typeof calendar>
  zone: string
  currentCity?: string
  highlight?: Place
  children: ReactNode
}

export const Timeline = memo(function Timeline({
  events,
  index,
  live,
  select,
  clock,
  zone,
  currentCity,
  highlight,
  children,
}: Props) {
  const map = useRef<MapHandle>(null)
  const rail = useRef<HTMLDivElement>(null)
  const wheelTimer = useRef(0)
  const position = useRef(index)
  const strideWidth = useRef(0)
  function setPosition(value: number) {
    position.current = value
    map.current?.slideTo(value)
  }
  const drag = useRef<{
    x: number
    left: number
    direction: number
    moved: boolean
    id: number
  } | null>(null)
  const requested = useRef<number | null>(null)
  const selected = useRef(index)
  const stride = () => {
    if (strideWidth.current > 0) return strideWidth.current
    const w = rail.current!.children[0].getBoundingClientRect().width
    strideWidth.current = w
    return w
  }
  const progress = () =>
    Math.max(0, Math.min(events.length - 1, rail.current!.scrollLeft / stride()))
  const nearest = () => Math.round(progress())
  function centre(i: number, smooth: boolean) {
    // A pending trackpad snap must not override a new keyboard or button selection.
    clearTimeout(wheelTimer.current)
    rail.current!.classList.remove('dragging')
    requested.current = i
    if (!smooth) setPosition(i)
    rail.current!.scrollTo({
      left: stride() * i,
      behavior:
        smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant',
    })
  }
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => {
      strideWidth.current = rail.current!.children[0].getBoundingClientRect().width
      centre(selected.current, false)
    })
    observer.observe(rail.current!)
    strideWidth.current = rail.current!.children[0].getBoundingClientRect().width
    centre(index, false)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (index !== selected.current) {
      selected.current = index
      centre(index, Math.abs(index - position.current) <= 4)
    }
  }, [index])
  function onScroll() {
    const value = progress()
    const i = Math.round(value)
    setPosition(Math.abs(value - i) < 0.01 ? i : value)
    if (requested.current !== null) {
      if (Math.abs(rail.current!.scrollLeft - requested.current * stride()) < 1)
        requested.current = null
      return
    }
    if (i !== selected.current) {
      selected.current = i
      select(i)
    }
  }
  // Preserve trackpad deltas smaller than one snap interval. Vertical wheel
  // input continues to scroll the page.
  useLayoutEffect(() => () => clearTimeout(wheelTimer.current), [])
  function wheel(delta: number) {
    requested.current = null
    const strip = rail.current!
    strip.classList.add('dragging')
    strip.scrollLeft += delta
    clearTimeout(wheelTimer.current)
    wheelTimer.current = window.setTimeout(() => {
      if (!drag.current?.moved) settle()
    }, 110)
  }
  function settle() {
    const i = nearest()
    selected.current = i
    select(i)
    centre(i, true)
  }
  // The map follows the hand westwards. The strip scrolls normally, so its
  // time labels move the other way. Both gestures drive the same scrollLeft.
  function pointerDown(e: PointerEvent<HTMLDivElement>, direction: number) {
    if (!e.isPrimary || e.button !== 0) return
    requested.current = null
    if (direction < 0 && e.pointerType !== 'mouse') return // native touch scrolling on strip
    drag.current = {
      x: e.clientX,
      left: rail.current!.scrollLeft,
      direction,
      moved: false,
      id: e.pointerId,
    }
  }
  function pointerMove(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d || e.pointerId !== d.id || !e.buttons) return
    const dx = e.clientX - d.x
    if (!d.moved && Math.abs(dx) < 4) return
    if (!d.moved) {
      e.currentTarget.setPointerCapture(e.pointerId)
      rail.current!.classList.add('dragging')
      d.moved = true
    }
    rail.current!.scrollLeft = d.left + dx * d.direction
  }
  function pointerUp() {
    if (drag.current?.moved) settle()
    drag.current = null
  }
  function keyTarget(key: string) {
    return (
      {
        ArrowLeft: index - 1,
        ArrowRight: index + 1,
        ArrowUp: index + 1,
        ArrowDown: index - 1,
        Home: 0,
        End: events.length - 1,
      } as Record<string, number>
    )[key]
  }
  const latest = useRef({ pointerDown, pointerMove, pointerUp, wheel, keyTarget, events, select })
  latest.current = { pointerDown, pointerMove, pointerUp, wheel, keyTarget, events, select }
  const slide = useMemo(
    () => ({
      start: (e: PointerEvent<HTMLDivElement>) => latest.current.pointerDown(e, 1),
      move: (e: PointerEvent<HTMLDivElement>) => latest.current.pointerMove(e),
      end: () => latest.current.pointerUp(),
      wheel: (delta: number) => latest.current.wheel(delta),
      key: (key: string) => {
        const i = latest.current.keyTarget(key)
        if (i === undefined) return false
        if (latest.current.events[i]) latest.current.select(i)
        return true
      },
    }),
    [],
  )
  const mapTime = clock.date(events[index].at) + ' at ' + clock.time(events[index].at)
  return (
    <>
      <div className="scene">
        <WorldMap
          ref={map}
          events={events}
          index={index}
          highlight={highlight}
          city={currentCity}
          time={mapTime}
          slide={slide}
        />
        {children}
      </div>
      <section className="timeline wrap" aria-label="Midnight timeline">
        <div className="timeline-top">
          <div>
            <strong>{clock.date(events[index].at)}</strong>
            <span className="separator">·</span>
            {cityName(zone)} time
          </div>
          <button
            className="live"
            disabled={index === live && !highlight}
            onClick={() => select(live)}
          >
            {index === live && !highlight ? (
              <>
                <span className="live-dot" /> Live
              </>
            ) : (
              <>
                <Radio size={16} /> Back to live
              </>
            )}
          </button>
        </div>
        <div className="slider">
          <button
            className="arrow"
            disabled={index === 0}
            aria-label="Previous midnight"
            onClick={() => select(index - 1)}
          >
            <ChevronLeft />
          </button>
          <div
            className="rail"
            ref={rail}
            onScroll={onScroll}
            onPointerDown={(e) => pointerDown(e, -1)}
            onPointerMove={pointerMove}
            onPointerCancel={pointerUp}
            onPointerUp={pointerUp}
            onWheel={() => {
              requested.current = null
            }}
            onKeyDown={(e) => {
              const i = keyTarget(e.key)
              if (i === undefined) return
              e.preventDefault()
              if (events[i]) {
                select(i)
                ;(rail.current!.children[i] as HTMLElement).focus({ preventScroll: true })
              }
            }}
          >
            {events.map((event, i) => {
              const { place, city: defaultCity } = featured(event)
              const city = (i === index && currentCity) || defaultCity
              return (
                <button
                  key={event.at}
                  className={'stop' + (i < live ? ' past' : '')}
                  aria-current={index === i ? 'time' : undefined}
                  aria-label={city + ', ' + clock.date(event.at) + ' at ' + clock.time(event.at)}
                  tabIndex={i === index ? 0 : -1}
                  onClick={() => {
                    if (index === i && !highlight)
                      document.querySelector('.together')?.scrollIntoView({
                        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
                          ? 'instant'
                          : 'smooth',
                      })
                    else select(i)
                  }}
                >
                  <span className="stop-inner">
                    <b>{clock.time(event.at)}</b>
                    <span className="track">
                      <i />
                    </span>
                    <Flag code={(i === index && highlight?.code) || place.code} />
                    <span className="stop-city">
                      {city === 'Baker and Howland Islands'
                        ? 'Baker Island'
                        : city === 'Chatham Islands'
                          ? 'Chatham'
                          : city}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
          <button
            className="arrow"
            disabled={index === events.length - 1}
            aria-label="Next midnight"
            onClick={() => select(index + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      </section>
    </>
  )
})
