import { useEffect, useMemo, useState } from 'react'
import { Star } from 'lucide-react'
import { minute, type Midnight } from './schedule'

type Favorite = { city: string; zone: string }
type Settings = { saved: Favorite[]; alerts: boolean }
const key = 'new-year.favorites'
export const same = (a: Favorite, b: Favorite) =>
  a.zone === b.zone && a.city.toLowerCase() === b.city.toLowerCase()

function read(): Settings {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (Array.isArray(data?.saved))
      return {
        saved: data.saved.filter(
          (f: Favorite) => typeof f?.city === 'string' && typeof f.zone === 'string',
        ),
        alerts: data.alerts === true,
      }
  } catch {
    /* Storage may be disabled. */
  }
  return { saved: [], alerts: false }
}

function permission() {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
}

export function useFavorites(
  events: Midnight[],
  year: number,
  subscribe: (listener: () => void) => () => void,
) {
  const [settings, setSettings] = useState(read)
  const [temporary, setTemporary] = useState(false)
  const [access, setAccess] = useState(permission)
  const [error, setError] = useState('')
  const places = useMemo(
    () =>
      new Map(events.flatMap((e) => e.places.flatMap((p) => p.zones.map((z) => [z, p] as const)))),
    [events],
  )
  const saved = useMemo(
    () =>
      settings.saved
        .flatMap((f) => {
          const place = places.get(f.zone)
          return place ? [{ ...f, place }] : []
        })
        .sort((a, b) => a.place.at - b.place.at || a.city.localeCompare(b.city)),
    [settings, places],
  )

  function update(next: Settings) {
    setSettings(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
      setTemporary(false)
    } catch {
      setTemporary(true)
    }
  }
  function toggle(f: Favorite) {
    const { city, zone } = f
    const rest = settings.saved.filter((s) => !same(s, f))
    update({
      ...settings,
      saved: rest.length === settings.saved.length ? [...rest, { city, zone }] : rest,
    })
  }
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === key || e.key === null) setSettings(read())
    }
    const refresh = () => setAccess(permission())
    window.addEventListener('storage', sync)
    window.addEventListener('focus', refresh)
    return () => {
      window.removeEventListener('storage', sync)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  const enabled = settings.alerts && access === 'granted'
  async function toggleAlerts() {
    setError('')
    if (enabled) {
      update({ ...settings, alerts: false })
      return
    }
    try {
      const result = await Notification.requestPermission()
      setAccess(result)
      if (result === 'granted') update({ ...settings, alerts: true })
      else if (result === 'default')
        setError('Allow notifications when prompted to turn on alerts.')
    } catch {
      setError('This browser could not enable desktop alerts.')
    }
  }
  useEffect(() => {
    if (!enabled || !saved.length) return
    let last = Date.now()
    return subscribe(() => {
      const now = Date.now()
      const previous = last
      last = now
      for (const { city, zone, place } of saved) {
        if (place.at <= previous || place.at > now || now - place.at >= 5 * minute) continue
        const tag = JSON.stringify([year, zone, city])
        try {
          if (permission() !== 'granted') {
            setAccess(permission())
            return
          }
          new Notification('Happy New Year, ' + city + '!', {
            body: 'It’s midnight in ' + city + ', ' + place.country + '. Welcome to ' + year + '!',
            tag,
            icon: '/mark.svg',
          })
        } catch {
          setError('Desktop alert delivery failed. Check your browser and system settings.')
        }
      }
    })
  }, [enabled, saved, year, subscribe])
  return { saved, toggle, places, access, enabled, toggleAlerts, error, temporary }
}
export type FavoritesState = ReturnType<typeof useFavorites>

export function FavoriteStar({
  favorite,
  state,
  labelName = favorite.city,
}: {
  favorite: Favorite
  state: FavoritesState
  labelName?: string
}) {
  const active = state.saved.some((s) => same(s, favorite))
  const label = (name: string) =>
    active ? 'Remove ' + name + ' from favorites' : 'Add ' + name + ' to favorites'
  return (
    <button
      className="favorite-star"
      title={label(favorite.city)}
      aria-label={label(labelName)}
      aria-pressed={active}
      onClick={() => state.toggle(favorite)}
    >
      <Star size={19} fill={active ? 'currentColor' : 'none'} />
    </button>
  )
}
