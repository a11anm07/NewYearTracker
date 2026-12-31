import { Bell } from 'lucide-react'
import { cityName, utcLabel, type calendar } from './schedule'
import { Flag } from './Timeline'
import { FavoriteStar, type FavoritesState } from './useFavorites'
export default function Favorites({
  state,
  clock,
  display,
  passedAt,
  year,
}: {
  state: FavoritesState
  clock: ReturnType<typeof calendar>
  display: string
  passedAt: number
  year: number
}) {
  const { saved, enabled, access } = state
  const blocked = access === 'denied' || access === 'unsupported'
  return (
    <section className="countries narrow favorites">
      <div className="favorite-head">
        <h1>Favorites</h1>
        {!blocked && (
          <button className="alert-toggle" aria-pressed={enabled} onClick={state.toggleAlerts}>
            <Bell size={17} />
            {enabled ? 'Alerts on' : 'Enable alerts'}
          </button>
        )}
      </div>
      <p role="status">
        {access === 'unsupported'
          ? 'Desktop alerts require a supported browser on HTTPS or localhost.'
          : access === 'denied'
            ? 'Notifications are blocked. Allow them in your browser’s site settings.'
            : 'Keep this tab open for desktop alerts at New Year’s midnight in each favorite city.'}
      </p>
      {state.error && <p role="alert">{state.error}</p>}
      {state.temporary && (
        <p role="alert">Browser storage is unavailable. Changes will last until you reload.</p>
      )}
      <div className="section-title">
        <h2>{'New Year ' + year}</h2>
        <span>{cityName(display)} time</span>
      </div>
      <FavoriteRows rows={saved} state={state} clock={clock} passedAt={passedAt} />
      {!saved.length && (
        <p className="empty">Select a star in Countries to save a favorite here.</p>
      )}
    </section>
  )
}

export function FavoriteRows({
  rows,
  state,
  clock,
  passedAt,
}: {
  rows: FavoritesState['saved']
  state: FavoritesState
  clock: ReturnType<typeof calendar>
  passedAt: number
}) {
  return (
    <>
      {' '}
      {rows.map((f) => (
        <div className="place-row" key={JSON.stringify([f.zone, f.city])}>
          <Flag code={f.place.code} />
          <span className="place-desc">
            <strong>{f.city}</strong>
            <span>
              {f.place.country} · {utcLabel(f.place.offset)}
            </span>
          </span>
          <span className="place-time">
            <strong>{f.place.at <= passedAt ? 'Arrived' : clock.time(f.place.at)}</strong>
            <span>{clock.date(f.place.at)}</span>
          </span>
          <FavoriteStar favorite={f} state={state} />
        </div>
      ))}
    </>
  )
}
