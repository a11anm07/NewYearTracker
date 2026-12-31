import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import type { Point } from './geography'
import type { Camera } from './useMapMotion'

export const MAX_ZOOM = 12
type XY = { x: number; y: number }
type MapEvent = PointerEvent<HTMLDivElement>
export type SlideHandlers = {
  start: (e: MapEvent) => void
  move: (e: MapEvent) => void
  end: (e: MapEvent) => void
  wheel: (delta: number) => void
  key: (key: string) => boolean
}
const distance = ([a, b]: XY[]) => Math.hypot(a.x - b.x, a.y - b.y)
const clamp = (v: number, limit: number) => Math.min(limit, Math.max(-limit, v))

export function useMapNavigation(
  index: number,
  target: Point,
  scale: number,
  slide: SlideHandlers,
) {
  const element = useRef<HTMLDivElement>(null)
  const [detail, setDetail] = useState<Camera | null>(null)
  const touches = useRef(new Map<number, XY>())
  const pinching = useRef(false)
  const initialPinch = useRef({ distance: 0, zoom: 1 })
  const moving = useRef(false)
  useLayoutEffect(() => {
    setDetail(null)
  }, [index, target.lon, target.lat])

  function zoomBy(factor: number, from?: number) {
    setDetail((prev) => {
      const zoom = Math.min(MAX_ZOOM, (from ?? prev?.zoom ?? 1) * factor)
      if (zoom <= 1.01) return null
      return { lon: prev?.lon ?? target.lon, lat: prev?.lat ?? target.lat, zoom }
    })
  }
  function pan(dx: number, dy: number) {
    setDetail((prev) => {
      if (!prev) return null
      const px = scale * prev.zoom
      return {
        ...prev,
        lon: target.lon + clamp(prev.lon - target.lon - dx / px, 120),
        lat: clamp(prev.lat + dy / px, 90),
      }
    })
  }
  function reset() {
    setDetail(null)
  }

  // Capture wheel input only over the geographic area. Scrolling over the
  // countdown still moves the page. Trackpad pinches arrive as ctrl+wheel.
  const latest = useRef({ slide, detail, zoomBy, pan })
  latest.current = { slide, detail, zoomBy, pan }
  useLayoutEffect(() => {
    const el = element.current!
    function wheel(e: WheelEvent) {
      const { slide, detail, zoomBy, pan } = latest.current
      const horizontal = !e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)
      if (horizontal && !detail) {
        e.preventDefault()
        slide.wheel(e.deltaX)
        return
      }
      const box = el.getBoundingClientRect()
      const overMap =
        box.width <= 740 ? e.clientY - box.top > 164 : e.clientX - box.left > box.width * 0.44
      if (!overMap && !e.ctrlKey) return
      if (!detail && e.deltaY > 0 && !e.ctrlKey) return
      e.preventDefault()
      if (horizontal) pan(-e.deltaX, -e.deltaY)
      else {
        const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : 1)
        zoomBy(Math.exp(-clamp(pixels * (e.ctrlKey ? 0.012 : 0.004), 0.7)))
      }
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])

  function down(e: MapEvent) {
    if (e.button !== 0) return
    const points = touches.current
    points.set(e.pointerId, { x: e.clientX, y: e.clientY })
    e.currentTarget.setPointerCapture(e.pointerId)
    if (points.size === 2) {
      if (moving.current) slide.end(e)
      moving.current = false
      pinching.current = true
      initialPinch.current = {
        distance: Math.max(1, distance([...points.values()])),
        zoom: detail?.zoom ?? 1,
      }
    } else if (points.size === 1 && !detail) {
      moving.current = true
      slide.start(e)
    }
  }
  function move(e: MapEvent) {
    const points = touches.current
    const prev = points.get(e.pointerId)
    if (!prev) return
    points.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pinching.current) {
      if (points.size === 2)
        zoomBy(
          distance([...points.values()]) / initialPinch.current.distance,
          initialPinch.current.zoom,
        )
    } else if (moving.current) slide.move(e)
    else pan(e.clientX - prev.x, e.clientY - prev.y)
  }
  function up(e: MapEvent) {
    touches.current.delete(e.pointerId)
    if (moving.current) slide.end(e)
    if (!touches.current.size) {
      moving.current = false
      pinching.current = false
    }
  }

  function key(key: string) {
    if (key === '+' || key === '=') zoomBy(2)
    else if (key === '-') zoomBy(0.5)
    else if (key === 'Escape' || key === '0') reset()
    else return slide.key(key)
    return true
  }
  return { element, detail, zoomBy, reset, down, move, up, key }
}
