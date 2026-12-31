import {
  memo,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowDownAZ,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Globe2,
  List,
  Search,
  Radio,
  Star,
  X,
} from 'lucide-react'
import {
  byCountry,
  calendar,
  cityName,
  eventYear,
  featured,
  liveMidnight,
  matchingCity,
  matches,
  minute,
  remaining,
  schedule,
  utcLabel,
  type Midnight,
  type Place,
} from './schedule'
import Favorites from './Favorites'
import { FavoriteStar, useFavorites, type FavoritesState } from './useFavorites'
import { Flag, Timeline } from './Timeline'
import '@fontsource-variable/space-grotesk'
import '@fontsource/barlow-condensed/600.css'
import './style.css'

const TownSearch = lazy(() => import('./TownSearch'))
const local = Intl.DateTimeFormat().resolvedOptions().timeZone
const zones = [...new Set([local, 'UTC', ...Intl.supportedValuesOf('timeZone')])].map((id) => ({
  id,
  label: id === local ? 'Local time · ' + cityName(id) : id.replaceAll('_', ' '),
  search: (id + ' ' + cityName(id)).toLowerCase(),
}))
const digits = (n: number) => String(n).padStart(2, '0')
type Clock = ReturnType<typeof calendar>

// Single shared 1-second clock store so only the countdown ticks every second.
let currentNow = Date.now()
const clockListeners = new Set<() => void>()
let clockTimer = 0

function tickClock() {
  currentNow = Date.now()
  for (const listener of clockListeners) listener()
}

function subscribeClock(listener: () => void) {
  if (!clockListeners.size) {
    currentNow = Date.now()
    clockTimer = window.setInterval(tickClock, 1000)
    document.addEventListener('visibilitychange', tickClock)
  }
  clockListeners.add(listener)
  return () => {
    clockListeners.delete(listener)
    if (!clockListeners.size) {
      clearInterval(clockTimer)
      clockTimer = 0
      document.removeEventListener('visibilitychange', tickClock)
    }
  }
}

function useClock<T>(select: (now: number) => T): T {
  return useSyncExternalStore(subscribeClock, () => select(currentNow))
}

const scheduleCache = new Map<number, Midnight[]>()
function eventsFor(year: number) {
  let list = scheduleCache.get(year)
  if (!list) {
    list = schedule(year)
    scheduleCache.set(year, list)
  }
  return list
}

function latestPassed(events: Midnight[], now: number) {
  let passed = -Infinity
  for (let i = 0; i < events.length; i++) {
    if (events[i].at <= now) passed = events[i].at
    else break
  }
  return passed
}

const ZoneMenu = memo(function ZoneMenu({
  zone,
  clock,
  choose,
}: {
  zone: string
  clock: Clock
  choose: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const minuteBucket = useClock((now) => Math.floor(now / minute))
  useEffect(() => {
    if (!open) return
    function dismiss(e: Event) {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [open])
  const results = useMemo(() => {
    if (!open) return []
    const term = q.trim().toLowerCase()
    return term ? zones.filter((z) => z.search.includes(term)) : zones
  }, [open, q])
  return (
    <div
      className="zone"
      ref={root}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setOpen(false)
          button.current?.focus()
        }
      }}
    >
      <button
        ref={button}
        className="zone-toggle"
        aria-expanded={open}
        onClick={() => {
          setQ('')
          setOpen(!open)
        }}
        aria-label={'Display time zone, ' + cityName(zone)}
      >
        <Globe2 size={18} />
        <span>{cityName(zone)}</span>
        <b>{clock.time(minuteBucket * minute)}</b>
        <ChevronDown size={15} />
      </button>
      {open && (
        <div className="popover">
          <label>
            Display times in
            <input
              placeholder="Search time zones"
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <div className="options">
            {results.map((z) => (
              <button
                key={z.id}
                onClick={() => {
                  choose(z.id)
                  setOpen(false)
                  button.current?.focus()
                }}
              >
                <span>{z.label}</span>
                {z.id === zone && <Check size={16} />}
              </button>
            ))}
            {!results.length && <p>No time zones found</p>}
          </div>
        </div>
      )}
    </div>
  )
})

function Countdown({ ms }: { ms: number }) {
  const parts = remaining(ms)
  const labels = ['Days', 'Hours', 'Minutes', 'Seconds']
  const start = parts[0] ? 0 : 1
  return (
    <div
      className={'timer' + (start === 0 ? ' long' : '') + (parts[0] >= 100 ? ' triple' : '')}
      role="timer"
      aria-label={parts.slice(start).map(digits).join(':')}
    >
      {parts.slice(start).map((value, i) => (
        <div key={i}>
          <b>{digits(value)}</b>
          <span>{labels[i + start]}</span>
        </div>
      ))}
    </div>
  )
}

const Readout = memo(function Readout({
  event,
  year,
  clock,
  highlight,
  highlightCity,
}: {
  event: Midnight
  year: number
  clock: Clock
  highlight?: Place
  highlightCity?: string
}) {
  const now = useClock((t) => t)
  const focus = featured(event)
  const place = highlight ?? focus.place
  const city = highlightCity ?? focus.city
  const ms = event.at - now
  const title =
    city === place.country || city === 'Baker and Howland Islands'
      ? city
      : city + ', ' + place.country
  return (
    <div className="focus">
      <h1 key={event.at} className={title.length > 23 ? 'wide' : ''}>
        <Flag code={place.code} eager />
        <span>
          {city}
          {title !== city && <small>, {place.country}</small>}
        </span>
      </h1>
      <p>
        {utcLabel(event.offset)} <span className="separator">·</span>{' '}
        {ms > 0 ? 'New Year ' + year : year + ' arrived'} at {clock.time(event.at)}
      </p>
      {ms > 0 ? (
        <Countdown ms={ms} />
      ) : (
        <div className="arrived">{ms > -minute ? 'Happy New Year!' : 'Already in ' + year}</div>
      )}
    </div>
  )
})

function PlaceRow({
  place,
  clock,
  open,
  done,
  city,
  favorites,
}: {
  city: string
  favorites: FavoritesState
  place: Place
  clock: Clock
  open: () => void
  done: boolean
}) {
  return (
    <div className="country-entry">
      <button className="place-row" onClick={open}>
        <Flag code={place.code} />
        <span className="place-desc">
          <strong>{place.country}</strong>
          <span>{place.cities.join(', ')}</span>
        </span>
        <span className="offset">{utcLabel(place.offset)}</span>
        <span className="place-time">
          <strong>{clock.time(place.at)}</strong>
          <span>{clock.date(place.at)}</span>
        </span>
        {done ? (
          <Check className="done" aria-label="Celebrated" size={18} />
        ) : (
          <ChevronRight size={18} />
        )}
      </button>
      <FavoriteStar
        state={favorites}
        favorite={{ city, zone: place.zones.find((z) => cityName(z) === city)! }}
        labelName={place.country + ' ' + utcLabel(place.offset)}
      />
    </div>
  )
}

function CountrySort({ byTime, setByTime }: { byTime: boolean; setByTime: (value: boolean) => void }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    root.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus()
    function dismiss(event: Event) {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [open])

  function close() {
    setOpen(false)
    trigger.current?.focus()
  }

  return (
    <div className="order" ref={root}>
      <button
        className="order-toggle"
        ref={trigger}
        aria-label={byTime ? 'Sort countries, Time' : 'Sort countries, A–Z'}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        tabIndex={open ? -1 : 0}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            setOpen(true)
          }
        }}
      >
        {byTime ? <Clock3 size={18} /> : <ArrowDownAZ size={18} />}
        <span>{byTime ? 'Time' : 'A–Z'}</span>
        <ChevronDown size={15} />
      </button>
      {open && (
        <div
          id={id}
          className="popover options order-menu"
          role="menu"
          aria-label="Sort countries"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              close()
            }
            if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
              event.preventDefault()
              const [first, last] = event.currentTarget.querySelectorAll('button')
              const next =
                event.key === 'Home' || (event.key !== 'End' && event.target === last)
                  ? first
                  : last
              next.focus()
            }
          }}
        >
          {[false, true].map((time) => (
            <button
              key={time ? 'time' : 'name'}
              role="menuitemradio"
              aria-checked={byTime === time}
              tabIndex={-1}
              onClick={() => {
                setByTime(time)
                close()
              }}
            >
              <span>{time ? 'Time' : 'A–Z'}</span>
              {byTime === time && <Check size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

const Countries = memo(function Countries({
  events,
  clock,
  passedAt,
  open,
  zone,
  year,
  favorites,
}: {
  favorites: FavoritesState
  events: Midnight[]
  clock: Clock
  passedAt: number
  open: (place: Place, city: string) => void
  zone: string
  year: number
}) {
  const [q, setQ] = useState('')
  const [byTime, setByTime] = useState(false)
  const [stuck, setStuck] = useState(false)
  const sentinel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = sentinel.current
    if (!el) return
    const observer = new IntersectionObserver(
      ([entry]) => setStuck(!entry.isIntersecting && entry.boundingClientRect.top <= 0),
      { threshold: 0 },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const results = useMemo(() => {
    const rows = events.flatMap((e) => e.places).filter((p) => matches(p, q))
    return byTime ? rows : rows.sort(byCountry)
  }, [events, q, byTime])
  return (
    <section className="countries">
      <div className="narrow">
        <h1>Countries</h1>
        <p>
          New Year {year} in {cityName(zone)} time
        </p>
      </div>
      <div className="filters-sentinel" ref={sentinel} aria-hidden="true" />
      <div className={stuck ? 'filters-bar stuck' : 'filters-bar'}>
        <div className="filters narrow">
          <div className="search">
            <Search size={20} />
            <input
              aria-label="Search countries and cities"
              type="search"
              placeholder="Search countries or cities"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {q && (
              <button aria-label="Clear search" onClick={() => setQ('')}>
                <X size={18} />
              </button>
            )}
          </div>
          <CountrySort byTime={byTime} setByTime={setByTime} />
        </div>
      </div>
      <div className="narrow">
        {results.map((p) => {
          const city = matchingCity(p, q)
          return (
            <PlaceRow
              key={p.code + p.at}
              place={p}
              city={city}
              favorites={favorites}
              clock={clock}
              done={p.at <= passedAt}
              open={() => open(p, city)}
            />
          )
        })}
        {q.trim() && (
          <Suspense fallback={<p role="status">Searching towns…</p>}>
            <TownSearch
              query={q}
              state={favorites}
              clock={clock}
              passedAt={passedAt}
              hasRows={!!results.length}
              clear={() => setQ('')}
            />
          </Suspense>
        )}
      </div>
    </section>
  )
})

const Together = memo(function Together({
  event,
  clock,
  arrived,
}: {
  event: Midnight
  clock: Clock
  arrived: boolean
}) {
  return (
    <section className="together wrap">
      <div className="section-title">
        <h2>
          {arrived ? 'Celebrated at ' : 'Celebrating at '}
          {clock.time(event.at)}
        </h2>
        <span>{utcLabel(event.offset)}</span>
      </div>
      <div className="group">
        {event.places.map((p) => (
          <div className="place" key={p.code}>
            <Flag code={p.code} />
            <div className="place-desc">
              <strong>{p.country}</strong>
              <span>{p.cities.join(', ')}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
})

function App() {
  // Only re-render App when the year, live midnight, or most-recent arrived midnight changes.
  const phase = useClock((now) => {
    const y = eventYear(now)
    const list = eventsFor(y)
    return `${y}:${liveMidnight(list, now).at}:${latestPassed(list, now)}`
  })
  const [yearStr, liveAtStr, passedAtStr] = phase.split(':')
  const year = Number(yearStr)
  const liveAt = Number(liveAtStr)
  const passedAt = Number(passedAtStr)
  const events = eventsFor(year)
  const live = events.find((e) => e.at === liveAt) ?? events[0]

  const [zone, setZone] = useState(local)
  const [view, setView] = useState<'timeline' | 'countries' | 'favorites'>('timeline')
  const favorites = useFavorites(events, year, subscribeClock)
  const [selection, setSelection] = useState<{ at: number; place?: Place; city?: string } | null>(
    null,
  )
  const clock = useMemo(() => calendar(zone), [zone])
  const lastLive = useRef(live.at)
  useEffect(() => {
    if (lastLive.current !== live.at) {
      const previous = lastLive.current
      setSelection((s) => (s?.at === previous ? null : s))
      lastLive.current = live.at
    }
  }, [live.at])
  const event = events.find((e) => e.at === selection?.at) ?? live
  const index = events.indexOf(event)
  const choose = useCallback(
    (i: number) => setSelection(events[i] === live ? null : { at: events[i].at }),
    [events, live],
  )
  const jump = useCallback((place: Place, city: string) => {
    setSelection({ at: place.at, place, city })
    setView('timeline')
    window.scrollTo(0, 0)
  }, [])
  const activeHighlight = selection?.at === event.at ? selection.place : undefined
  const activeCity = selection?.at === event.at ? selection.city : undefined
  const readout = useMemo(
    () => (
      <Readout
        event={event}
        year={year}
        clock={clock}
        highlight={activeHighlight}
        highlightCity={activeCity}
      />
    ),
    [event, year, clock, activeHighlight, activeCity],
  )
  return (
    <>
      <header>
        <div className="wrap bar">
          <div className="brand">
            <img src="/mark.svg" alt="" />
            New Year Tracker
          </div>
          <nav aria-label="Views">
            <button
              aria-pressed={view === 'timeline'}
              onClick={() => {
                if (view === 'timeline') setSelection(null)
                setView('timeline')
              }}
            >
              <Radio size={18} />
              Timeline
            </button>
            <button aria-pressed={view === 'countries'} onClick={() => setView('countries')}>
              <List size={18} />
              Countries
            </button>
            <button aria-pressed={view === 'favorites'} onClick={() => setView('favorites')}>
              <Star size={18} />
              Favorites
            </button>
          </nav>
          <ZoneMenu zone={zone} clock={clock} choose={setZone} />
        </div>
      </header>
      <main>
        {view === 'favorites' ? (
          <Favorites
            state={favorites}
            clock={clock}
            display={zone}
            passedAt={passedAt}
            year={year}
          />
        ) : view === 'countries' ? (
          <Countries
            favorites={favorites}
            events={events}
            clock={clock}
            open={jump}
            passedAt={passedAt}
            zone={zone}
            year={year}
          />
        ) : (
          <>
            <Timeline
              events={events}
              index={index}
              live={events.indexOf(live)}
              key={year}
              currentCity={activeCity}
              highlight={activeHighlight}
              select={choose}
              clock={clock}
              zone={zone}
            >
              {readout}
            </Timeline>
            <Together event={event} clock={clock} arrived={event.at <= passedAt} />
          </>
        )}
      </main>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
