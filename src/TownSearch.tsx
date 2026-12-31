import { useMemo, useState } from 'react'

import catalogue from '../data/cities.json'
import { byCountry, cityName, utcLabel, type calendar } from './schedule'
import { FavoriteRows } from './Favorites'

import { same, type FavoritesState } from './useFavorites'
const fold = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[’']/g, '')
export default function TownSearch({
  state,
  clock,
  passedAt,
  query,
  clear,
  hasRows,
}: {
  state: FavoritesState
  clock: ReturnType<typeof calendar>
  passedAt: number
  query: string
  clear: () => void
  hasRows: boolean
}) {
  const [manual, setManual] = useState(false)
  const [selected, setSelected] = useState('')
  const { saved, places } = state
  const zones = useMemo(
    () => [...places].sort((a, b) => byCountry(a[1], b[1]) || a[0].localeCompare(b[0])),
    [places],
  )
  const index = useMemo(
    () =>
      zones.flatMap(([zone, place]) => {
        const names = new Set([
          cityName(zone),
          ...(catalogue[zone as keyof typeof catalogue] ?? []).map((row) => String(row[0])),
        ])
        return [...names].map((city) => ({
          city,
          zone,
          place,
          term: fold(city),
          country: fold(place.country),
        }))
      }),
    [zones],
  )
  const city = query.trim()
  const term = fold(city).replace(/,? +/g, ' ')

  const results = term
    ? index
        .filter((row) => !hasRows || !row.place.cities.includes(row.city))
        .filter(
          (row) =>
            row.term.includes(term) ||
            (row.term + ' ' + row.country).includes(term) ||
            (row.country + ' ' + row.term).includes(term),
        )
        .filter((row) => !row.country.includes(term) || row.term.includes(term))
        .sort(
          (a, b) =>
            Number(b.term === term) - Number(a.term === term) ||
            Number(b.term.startsWith(term)) - Number(a.term.startsWith(term)),
        )
        .slice(0, 30)
    : []
  return (
    <>
      {!hasRows && !results.length && (
        <div className="empty">
          <h2>No matches</h2>
          <p>Try a different country or city.</p>
          <button onClick={clear}>Clear search</button>
        </div>
      )}
      <FavoriteRows rows={results} state={state} clock={clock} passedAt={passedAt} />
      {city && (
        <div className="manual">
          {!manual ? (
            <button onClick={() => setManual(true)}>Can’t find your town? Add it manually</button>
          ) : (
            <>
              <label>
                Time zone for {city}
                <select
                  aria-label="Town time zone"
                  value={selected}
                  onChange={(e) => setSelected(e.target.value)}
                >
                  <option value="">Choose a country and time zone</option>
                  {zones.map(([zone, p]) => (
                    <option key={zone} value={zone}>
                      {p.country} · {zone.replaceAll('_', ' ')} ({utcLabel(p.offset)})
                    </option>
                  ))}
                </select>
              </label>
              <button
                disabled={!selected || saved.some((s) => same(s, { city, zone: selected }))}
                onClick={() => {
                  state.toggle({ city, zone: selected })
                  clear()
                  setManual(false)
                }}
              >
                Save town
              </button>
            </>
          )}
        </div>
      )}
    </>
  )
}
