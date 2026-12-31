import { WorldMap } from './WorldMap'
import { useLayoutEffect, useRef, useState, type ReactNode, type PointerEvent } from 'react'
import { ChevronLeft, ChevronRight, Radio, MoveHorizontal } from 'lucide-react'
import { cityName, featured, type Midnight, type Place, type calendar } from './schedule'

const flags = import.meta.glob<string>('../node_modules/flag-icons/flags/4x3/*.svg', {
  query: '?url&no-inline',
  import: 'default',
  eager: true,
})
export function Flag({ code }: { code: string }) {
  return (
    <img
      className="flag"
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

export function Timeline({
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
  const map = useRef<HTMLDivElement>(null)
  const rail = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState(index)
  const drag = useRef<{
    x: number
    left: number
    direction: number
    moved: boolean
    id: number
  } | null>(null)
  const requested = useRef<number | null>(null)
  const selected = useRef(index)
  const stride = () => rail.current!.children[0].getBoundingClientRect().width
  const progress = () =>
    Math.max(0, Math.min(events.length - 1, rail.current!.scrollLeft / stride()))
  const nearest = () => Math.round(progress())
  function centre(i: number, smooth: boolean) {
    requested.current = i
    if (!smooth) setPosition(i)
    rail.current!.scrollTo({
      left: stride() * i,
      behavior:
        smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant',
    })
  }
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => centre(selected.current, false))
    observer.observe(rail.current!)
    centre(index, false)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (index !== selected.current) {
      selected.current = index
      centre(index, Math.abs(index - position) <= 4)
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
  useLayoutEffect(() => {
    const target = map.current!
    const strip = rail.current!
    let timeout: number
    function wheel(e: WheelEvent) {
      if (e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
      e.preventDefault()
      requested.current = null
      strip.classList.add('dragging')
      strip.scrollLeft += e.deltaX
      clearTimeout(timeout)
      timeout = window.setTimeout(() => {
        if (drag.current?.moved) return
        const i = nearest()
        strip.classList.remove('dragging')
        centre(i, true)
        selected.current = i
        select(i)
      }, 100)
    }
    target.addEventListener('wheel', wheel, { passive: false })
    return () => {
      clearTimeout(timeout)
      target.removeEventListener('wheel', wheel)
    }
  }, [events, live])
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
    if (direction > 0) e.currentTarget.setPointerCapture(e.pointerId)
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
  function pointerUp(e: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== e.pointerId) return
    if (drag.current.moved) {
      const i = nearest()
      rail.current!.classList.remove('dragging')
      selected.current = i
      select(i)
      centre(i, true)
    }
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
  return (
    <>
      <div className="scene">
        <WorldMap
          events={events}
          index={index}
          position={position}
          highlight={highlight}
          city={currentCity}
        />
        {children}
        <div className="map-hint">
          <MoveHorizontal size={19} />{' '}
          {index === events.length - 1
            ? 'Drag left for earlier midnights'
            : 'Drag right for later midnights'}
        </div>
        <div
          className="map-gesture"
          ref={map}
          role="slider"
          aria-label="World map, midnight timeline"
          aria-valuemin={1}
          aria-valuemax={events.length}
          aria-valuenow={index + 1}
          aria-valuetext={
            (currentCity ?? featured(events[index]).city) +
            ', ' +
            clock.date(events[index].at) +
            ' at ' +
            clock.time(events[index].at)
          }
          tabIndex={0}
          onPointerDown={(e) => pointerDown(e, 1)}
          onPointerMove={pointerMove}
          onPointerUp={pointerUp}
          onPointerCancel={pointerUp}
          onKeyDown={(e) => {
            const i = keyTarget(e.key)
            if (i !== undefined) {
              e.preventDefault()
              if (events[i]) select(i)
            }
          }}
        />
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
}
