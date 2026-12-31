import { memo, useEffect, useMemo, useRef, useState } from 'react'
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
  ChartNoAxesColumn,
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
import { Flag, Timeline } from './Timeline'
import '@fontsource-variable/manrope'
import './style.css'

const local = Intl.DateTimeFormat().resolvedOptions().timeZone
const zones = [...new Set([local, 'UTC', ...Intl.supportedValuesOf('timeZone')])]
const digits = (n: number) => String(n).padStart(2, '0')
type Clock = ReturnType<typeof calendar>

function ZoneMenu({
  zone,
  choose,
  now,
}: {
  zone: string
  choose: (value: string) => void
  now: number
}) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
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
  const results = zones.filter((z) =>
    (z + ' ' + cityName(z)).toLowerCase().includes(q.trim().toLowerCase()),
  )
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
        <b>{calendar(zone).time(now)}</b>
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
                key={z}
                onClick={() => {
                  choose(z)
                  setOpen(false)
                  button.current?.focus()
                }}
              >
                <span>{z === local ? 'Local time · ' + cityName(z) : z.replaceAll('_', ' ')}</span>
                {z === zone && <Check size={16} />}
              </button>
            ))}
            {!results.length && <p>No time zones found</p>}
          </div>
        </div>
      )}
    </div>
  )
}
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
function Scene({
  event,
  now,
  year,
  clock,
  highlight,
  highlightCity,
}: {
  event: Midnight
  now: number
  year: number
  clock: Clock
  highlight?: Place
  highlightCity?: string
}) {
  const focus = featured(event)
  const place = highlight ?? focus.place
  const city = highlightCity ?? focus.city
  const ms = event.at - now
  const title =
    city === place.country || city === 'Baker and Howland Islands'
      ? city
      : city + ', ' + place.country
  return (
    <div className="scene">
      <div className="focus">
        <h1 key={event.at} className={title.length > 23 ? 'wide' : ''}>
          <Flag code={place.code} />
          <span>{title}</span>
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
    </div>
  )
}

function PlaceRow({
  place,
  clock,
  open,
  now,
}: {
  place: Place
  clock: Clock
  open: () => void
  now: number
}) {
  return (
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
      {place.at <= now ? (
        <Check className="done" aria-label="Celebrated" size={18} />
      ) : (
        <ChevronRight size={18} />
      )}
    </button>
  )
}

const Countries = memo(function Countries({
  events,
  clock,
  now,
  open,
  zone,
  year,
}: {
  events: Midnight[]
  clock: Clock
  now: number
  open: (place: Place, city: string) => void
  zone: string
  year: number
}) {
  const [q, setQ] = useState('')
  const [byTime, setByTime] = useState(false)
  const results = useMemo(() => {
    const rows = events.flatMap((e) => e.places).filter((p) => matches(p, q))
    return byTime ? rows : rows.sort(byCountry)
  }, [events, q, byTime])
  return (
    <section className="countries narrow">
      <h1>Countries</h1>
      <p>
        New Year {year} in {cityName(zone)} time
      </p>
      <div className="filters">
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
        <label className="order">
          {byTime ? <Clock3 size={18} /> : <ArrowDownAZ size={18} />}
          <select
            aria-label="Sort countries"
            value={byTime ? 'time' : 'name'}
            onChange={(e) => setByTime(e.target.value === 'time')}
          >
            <option value="name">A–Z</option>
            <option value="time">Time</option>
          </select>
          <ChevronDown size={15} />
        </label>
      </div>
      {!results.length && (
        <div className="empty">
          <h2>No matches</h2>
          <p>Try a different country or city.</p>
          <button onClick={() => setQ('')}>Clear search</button>
        </div>
      )}
      {results.map((p) => (
        <PlaceRow
          key={p.code + p.at}
          place={p}
          clock={clock}
          now={now}
          open={() => open(p, matchingCity(p, q))}
        />
      ))}
    </section>
  )
})

function App() {
  const [now, setNow] = useState(Date.now)
  const [zone, setZone] = useState(local)
  const [list, setList] = useState(false)
  const [selection, setSelection] = useState<{ at: number; place?: Place; city?: string } | null>(
    null,
  )
  useEffect(() => {
    const tick = () => setNow(Date.now())
    const timer = setInterval(tick, 1000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  const year = eventYear(now)
  const events = useMemo(() => schedule(year), [year])
  const clock = useMemo(() => calendar(zone), [zone])
  const live = liveMidnight(events, now)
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
  const choose = (i: number) => setSelection(events[i] === live ? null : { at: events[i].at })
  function jump(place: Place, city: string) {
    setSelection({ at: place.at, place, city })
    setList(false)
    window.scrollTo(0, 0)
  }
  const places = event.places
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
              aria-pressed={!list}
              onClick={() => {
                if (!list) setSelection(null)
                setList(false)
              }}
            >
              <ChartNoAxesColumn size={18} />
              Timeline
            </button>
            <button aria-pressed={list} onClick={() => setList(true)}>
              <List size={18} />
              Countries
            </button>
          </nav>
          <ZoneMenu zone={zone} choose={setZone} now={now} />
        </div>
      </header>
      <main>
        {list ? (
          <Countries events={events} clock={clock} open={jump} now={now} zone={zone} year={year} />
        ) : (
          <>
            <Scene
              event={event}
              year={year}
              clock={clock}
              now={now}
              highlight={selection?.at === event.at ? selection.place : undefined}
              highlightCity={selection?.at === event.at ? selection.city : undefined}
            />
            <Timeline
              events={events}
              index={index}
              live={events.indexOf(live)}
              override={selection?.at === event.at && !!selection.place}
              currentCity={selection?.at === event.at ? selection.city : undefined}
              currentCode={selection?.at === event.at ? selection.place?.code : undefined}
              select={choose}
              clock={clock}
              zone={zone}
            />
            <section className="together wrap">
              <div className="section-title">
                <h2>
                  {event.at > now ? 'Celebrating at ' : 'Celebrated at '}
                  {clock.time(event.at)}
                </h2>
                <span>{utcLabel(event.offset)}</span>
              </div>
              <div className="group">
                {places.map((p) => (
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
          </>
        )}
      </main>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
