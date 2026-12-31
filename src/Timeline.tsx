import { useLayoutEffect, useRef, type PointerEvent } from 'react'
import { ChevronLeft, ChevronRight, Radio } from 'lucide-react'
import { cityName, featured, type Midnight, type calendar } from './schedule'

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
  override: boolean
  currentCity?: string
  currentCode?: string
}

export function Timeline({
  events,
  index,
  live,
  select,
  clock,
  zone,
  override,
  currentCity,
  currentCode,
}: Props) {
  const rail = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null)
  const requested = useRef<number | null>(null)
  const selected = useRef(index)
  const stride = () => rail.current!.children[0].getBoundingClientRect().width
  const nearest = () =>
    Math.max(0, Math.min(events.length - 1, Math.round(rail.current!.scrollLeft / stride())))
  function centre(i: number, smooth: boolean) {
    requested.current = i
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
      centre(index, true)
    }
  }, [index])
  function onScroll() {
    const i = nearest()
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
  function pointerDown(e: PointerEvent<HTMLDivElement>) {
    requested.current = null
    if (e.pointerType === 'mouse' && e.button === 0) {
      drag.current = { x: e.clientX, left: e.currentTarget.scrollLeft, moved: false }
    }
  }
  function pointerMove(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d || !e.buttons) return
    const dx = d.x - e.clientX
    if (!d.moved && Math.abs(dx) < 5) return
    if (!d.moved) {
      e.currentTarget.setPointerCapture(e.pointerId)
      e.currentTarget.classList.add('dragging')
      d.moved = true
    }
    e.currentTarget.scrollLeft = d.left + dx
  }
  function pointerUp() {
    if (drag.current?.moved) {
      const i = nearest()
      rail.current!.classList.remove('dragging')
      select(i)
      centre(i, true)
    }
    drag.current = null
  }
  return (
    <section className="timeline wrap" aria-label="Midnight timeline">
      <div className="timeline-top">
        <div>
          <strong>{clock.date(events[index].at)}</strong>
          <span className="separator">·</span>
          {cityName(zone)} time
        </div>
        <button
          className="live"
          disabled={index === live && !override}
          onClick={() => select(live)}
        >
          {index === live && !override ? (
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
          onPointerDown={pointerDown}
          onPointerMove={pointerMove}
          onPointerCancel={pointerUp}
          onPointerUp={pointerUp}
          onWheel={() => {
            requested.current = null
          }}
          onKeyDown={(e) => {
            const i = (
              {
                ArrowLeft: index - 1,
                ArrowRight: index + 1,
                Home: 0,
                End: events.length - 1,
              } as Record<string, number>
            )[e.key]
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
                  if (index === i && !override)
                    document
                      .querySelector('.together')
                      ?.scrollIntoView({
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
                  <Flag code={(i === index && currentCode) || place.code} />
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
  )
}
