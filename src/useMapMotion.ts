import { useLayoutEffect, useMemo, useRef } from 'react'
import type { Point } from './geography'

export type Camera = Point & { zoom: number }

export type MapMotion = {
  current: { current: Camera }
  setGoal: (goal: Camera, scale: number) => boolean
}

// Drive camera smoothing imperatively in requestAnimationFrame so scrolling,
// panning, and zooming never trigger React reconciliation on every frame.
// Filtering in elapsed time keeps glide speeds identical on 60 Hz and 120 Hz screens.
export function useMapMotion(initial: Camera, onFrame: (camera: Camera) => void): MapMotion {
  const current = useRef<Camera>(initial)
  const target = useRef<Camera>(initial)
  const scaleRef = useRef(1)
  const frame = useRef(0)
  const callbackRef = useRef(onFrame)
  callbackRef.current = onFrame

  useLayoutEffect(
    () => () => {
      cancelAnimationFrame(frame.current)
      frame.current = 0
    },
    [],
  )

  return useMemo<MapMotion>(
    () => ({
      current,
      setGoal(goal: Camera, scale: number) {
        target.current = goal
        scaleRef.current = scale
        const distance = Math.abs(current.current.lon - goal.lon)
        if (matchMedia('(prefers-reduced-motion: reduce)').matches || distance > 95) {
          cancelAnimationFrame(frame.current)
          frame.current = 0
          current.current = goal
          callbackRef.current(goal)
          return true
        }
        const from = current.current
        const diff =
          Math.max(Math.abs(goal.lat - from.lat), Math.abs(goal.lon - from.lon)) * scale * goal.zoom
        if (diff < 0.16 && Math.abs(goal.zoom - from.zoom) < 0.0008) {
          cancelAnimationFrame(frame.current)
          frame.current = 0
          current.current = goal
          callbackRef.current(goal)
          return true
        }
        if (frame.current) return false
        let last = performance.now()
        function tick(time: number) {
          const dt = Math.min(64, Math.max(1, time - last))
          last = time
          const to = target.current
          const cur = current.current
          const zooming = Math.abs(to.zoom - cur.zoom) > 0.001
          const amount = 1 - Math.exp(-dt / (zooming ? 70 : 42))
          const delta =
            Math.max(Math.abs(to.lat - cur.lat), Math.abs(to.lon - cur.lon)) *
            scaleRef.current *
            to.zoom
          const settled = delta < 0.16 && Math.abs(to.zoom - cur.zoom) < 0.0008
          const next = settled
            ? to
            : {
                lat: cur.lat + (to.lat - cur.lat) * amount,
                lon: cur.lon + (to.lon - cur.lon) * amount,
                zoom: cur.zoom + (to.zoom - cur.zoom) * amount,
              }
          current.current = next
          callbackRef.current(next)
          frame.current = settled ? 0 : requestAnimationFrame(tick)
        }
        frame.current = requestAnimationFrame(tick)
        return false
      },
    }),
    [],
  )
}
