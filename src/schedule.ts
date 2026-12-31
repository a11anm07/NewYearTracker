import snapshot from '../data/zones.json' with { type: 'json' }

export type Place = {
  code: string
  country: string
  cities: string[]
  zones: string[]
  offset: number
  at: number
}

export type Midnight = {
  at: number
  offset: number
  places: Place[]
}

const names = new Intl.DisplayNames('en-GB', { type: 'region' })
const collator = new Intl.Collator('en-GB')
const cityNames: Record<string, string> = {
  'Etc/GMT+12': 'Baker and Howland Islands',
  'Pacific/Chatham': 'Chatham Islands',
  'America/St_Johns': 'St. John’s',
  'Atlantic/Canary': 'Canary Islands',
  'Asia/Macau': 'Macao',
  'Asia/Ho_Chi_Minh': 'Ho Chi Minh City',
  'America/Noronha': 'Fernando de Noronha',
  'Pacific/Easter': 'Easter Island',
  'Antarctica/DumontDUrville': 'Dumont d’Urville',
  'Australia/Lord_Howe': 'Lord Howe Island',
  'Indian/Christmas': 'Christmas Island',
  'Indian/Cocos': 'Cocos Islands',
  'Pacific/Marquesas': 'Marquesas Islands',
}

export function cityName(zone: string) {
  return cityNames[zone] ?? zone.split('/').at(-1)!.replaceAll('_', ' ')
}

export const minute = 60_000

// Keep the same event active across Jan 1 UTC until the final islands arrive.
export function eventYear(now: number) {
  const year = new Date(now).getUTCFullYear()
  return now < Date.UTC(year, 0, 1, 12) + minute ? year : year + 1
}

function offsetForYear(year: number, zone: string, changes: Record<string, number>) {
  if (year >= snapshot.start && year <= snapshot.end) {
    return Object.entries(changes)
      .filter(([from]) => Number(from) <= year)
      .at(-1)![1]
  }
  // Outside the bundled range use the device's time zone rules.
  try {
    const fmt = new Intl.DateTimeFormat('en', { timeZone: zone, timeZoneName: 'longOffset' })
    const utc = Date.UTC(year, 0, 1)
    let offset = 0
    for (let i = 0; i < 2; i++) {
      const label = fmt
        .formatToParts(utc - offset * minute)
        .find((p) => p.type === 'timeZoneName')!.value
      const [, sign, h, m] = label.match(/^GMT([+-])(\d\d):(\d\d)$/) ?? []
      offset = sign ? (sign === '-' ? -1 : 1) * (Number(h) * 60 + Number(m)) : 0
    }
    return offset
  } catch {
    return Object.values(changes).at(-1)!
  }
}

export function schedule(year: number): Midnight[] {
  const groups = new Map<number, Map<string, Place>>()
  for (const [code, zone, changes] of snapshot.zones as [
    string,
    string,
    Record<string, number>,
  ][]) {
    const offset = offsetForYear(year, zone, changes)
    const at = Date.UTC(year, 0, 1) - offset * minute
    if (!groups.has(offset)) groups.set(offset, new Map())
    const group = groups.get(offset)!
    if (!group.has(code))
      group.set(code, {
        code,
        country: names.of(code) ?? code,
        cities: [],
        zones: [],
        offset,
        at,
      })
    const entry = group.get(code)!
    entry.zones.push(zone)
    entry.cities.push(cityName(zone))
  }
  // Put recognisable reference cities first in each regional list.
  for (const group of groups.values())
    for (const entry of group.values()) {
      const city = landmarks.find((name) => entry.cities.includes(name))
      if (city) entry.cities.unshift(...entry.cities.splice(entry.cities.indexOf(city), 1))
    }
  return Array.from(groups, ([offset, group]) => ({
    offset,
    at: Date.UTC(year, 0, 1) - offset * minute,
    places: [...group.values()].sort(byCountry),
  })).sort((a, b) => a.at - b.at)
}

export function byCountry(a: Place, b: Place) {
  return collator.compare(a.country, b.country) || a.at - b.at
}

export function liveMidnight(events: Midnight[], now: number) {
  return events.find((event) => event.at + minute > now) ?? events.at(-1)!
}

export function utcLabel(minutes: number) {
  if (!minutes) return 'UTC'
  const abs = Math.abs(minutes)
  return (
    'UTC' + (minutes > 0 ? '+' : '−') + Math.floor(abs / 60) + (abs % 60 ? ':' + (abs % 60) : '')
  )
}

export function remaining(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  return [
    Math.floor(seconds / 86400),
    Math.floor(seconds / 3600) % 24,
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
}

const aliases: Record<string, string> = {
  GB: 'UK Great Britain England Scotland Wales Northern Ireland',
  US: 'USA United States of America',
  KR: 'Republic of Korea',
  AE: 'UAE',
  CZ: 'Czech Republic',
  TR: 'Turkey',
  CI: 'Ivory Coast',
  CD: 'DRC',
  VA: 'Vatican City',
  NZ: 'Aotearoa',
  MM: 'Burma',
  TL: 'East Timor',
  SZ: 'Swaziland',
  VN: 'Vietnam',
  HK: 'Hong Kong',
  MO: 'Macau',
  TW: 'Taiwan',
}

const searchTerms = new WeakMap<Place, string[]>()

function normalize(text: string) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9+]+/g, '')
}
function termsFor(place: Place) {
  let terms = searchTerms.get(place)
  if (!terms) {
    terms = [place.country, ...place.cities, aliases[place.code] ?? ''].map(normalize)
    searchTerms.set(place, terms)
  }
  return terms
}
export function matches(place: Place, query: string) {
  if (!query.trim()) return true
  const term = normalize(query)
  if (!term) return false
  if (term.length === 2) {
    const exact = placesByShortName[term]
    if (exact) return place.code === exact
  }
  return place.code.toLowerCase() === term || termsFor(place).some((name) => name.includes(term))
}

const placesByShortName: Record<string, string> = {
  us: 'US',
  uk: 'GB',
  gb: 'GB',
  nz: 'NZ',
  ua: 'UA',
  au: 'AU',
}

export function matchingCity(place: Place, query: string) {
  const term = normalize(query)
  return (
    place.cities.find((city) => normalize(city) === term) ??
    place.cities.find((city) => normalize(city).includes(term)) ??
    place.cities[0]
  )
}

// A recognisable city for each stop. Fall back to the first matching IANA
// entry if future legislation moves the usual city to another group.
const landmarks = [
  'Kiritimati',
  'Chatham Islands',
  'Auckland',
  'Fiji',
  'Sydney',
  'Adelaide',
  'Brisbane',
  'Darwin',
  'Tokyo',
  'Eucla',
  'Perth',
  'Bangkok',
  'Yangon',
  'Dhaka',
  'Kathmandu',
  'Kolkata',
  'Karachi',
  'Kabul',
  'Dubai',
  'Tehran',
  'Moscow',
  'Athens',
  'Paris',
  'London',
  'Azores',
  'Nuuk',
  'Buenos Aires',
  'St. John’s',
  'Santo Domingo',
  'New York',
  'Chicago',
  'Denver',
  'Los Angeles',
  'Anchorage',
  'Marquesas Islands',
  'Honolulu',
  'Pago Pago',
  'Baker and Howland Islands',
]

const featuredCache = new WeakMap<Midnight, { place: Place; city: string }>()

export function featured(event: Midnight) {
  const cached = featuredCache.get(event)
  if (cached) return cached
  let result: { place: Place; city: string } | undefined
  for (const city of landmarks) {
    const place = event.places.find((p) => p.cities.includes(city))
    if (place) {
      result = { place, city }
      break
    }
  }
  if (!result) {
    const place = event.places[0]
    result = { place, city: place.cities[0] }
  }
  featuredCache.set(event, result)
  return result
}

export function calendar(timeZone: string) {
  const time = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' })
  const date = new Intl.DateTimeFormat('en-GB', { timeZone, day: 'numeric', month: 'short' })
  return { time: time.format, date: date.format }
}
