import { useLayoutEffect, useRef, useState } from 'react'
import type { Point } from './geography'

export type Camera = Point & { zoom: number }

// Keep the same running animation when a new pointer sample arrives. Filtering
// in elapsed time avoids different glide speeds on 60 Hz and 120 Hz screens.
export function useMapMotion(goal: Camera, scale: number) {
  const [camera, render] = useState(goal)
  const current = useRef(goal)
  const frame = useRef(0)
  const target = useRef(goal)
  useLayoutEffect(
    () => () => {
      cancelAnimationFrame(frame.current)
      frame.current = 0
    },
    [],
  )
  useLayoutEffect(() => {
    target.current = goal
    const distance = Math.abs(current.current.lon - goal.lon)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || distance > 95) {
      cancelAnimationFrame(frame.current)
      frame.current = 0
      current.current = goal
      render(goal)
      return
    }
    if (frame.current) return
    let last = performance.now()
    function tick(time: number) {
      const dt = Math.min(64, Math.max(1, time - last))
      last = time
      const to = target.current
      const from = current.current
      const zooming = Math.abs(to.zoom - from.zoom) > 0.001
      const amount = 1 - Math.exp(-dt / (zooming ? 70 : 42))
      const diff =
        Math.max(Math.abs(to.lat - from.lat), Math.abs(to.lon - from.lon)) * scale * to.zoom
      const settled = diff < 0.16 && Math.abs(to.zoom - from.zoom) < 0.0008
      current.current = settled
        ? to
        : {
            lat: from.lat + (to.lat - from.lat) * amount,
            lon: from.lon + (to.lon - from.lon) * amount,
            zoom: from.zoom + (to.zoom - from.zoom) * amount,
          }
      render(current.current)
      frame.current = settled ? 0 : requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
  }, [goal.lat, goal.lon, goal.zoom, scale])
  return camera
}
