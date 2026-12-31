import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import type { Point } from './geography'
import type { Camera } from './useMapMotion'

export const MAX_ZOOM = 12
const WHEEL_SENSITIVITY = 0.5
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
  onDetailChange: (detail: Camera | null) => void,
) {
  const element = useRef<HTMLDivElement>(null)
  const detailRef = useRef<Camera | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [atMaxZoom, setAtMaxZoom] = useState(false)
  const touches = useRef(new Map<number, XY>())
  const pinching = useRef(false)
  const initialPinch = useRef({ distance: 0, zoom: 1 })
  const moving = useRef(false)

  const latest = useRef({ slide, target, scale, onDetailChange })
  latest.current = { slide, target, scale, onDetailChange }

  function applyDetail(next: Camera | null) {
    const prev = detailRef.current
    if (
      prev === next ||
      (prev && next && prev.lon === next.lon && prev.lat === next.lat && prev.zoom === next.zoom)
    ) {
      return
    }
    detailRef.current = next
    const nextExpanded = next !== null
    const nextMax = next !== null && next.zoom >= MAX_ZOOM
    setExpanded((e) => (e === nextExpanded ? e : nextExpanded))
    setAtMaxZoom((m) => (m === nextMax ? m : nextMax))
    latest.current.onDetailChange(next)
  }

  useLayoutEffect(() => {
    if (detailRef.current !== null) {
      applyDetail(null)
    }
  }, [index, target.lon, target.lat])

  function zoomBy(factor: number, from?: number) {
    const prev = detailRef.current
    const zoom = Math.min(MAX_ZOOM, (from ?? prev?.zoom ?? 1) * factor)
    if (zoom <= 1.01) {
      applyDetail(null)
      return
    }
    const t = latest.current.target
    applyDetail({ lon: prev?.lon ?? t.lon, lat: prev?.lat ?? t.lat, zoom })
  }

  function pan(dx: number, dy: number) {
    const prev = detailRef.current
    if (!prev) return
    const { scale: s, target: t } = latest.current
    const px = s * prev.zoom
    applyDetail({
      ...prev,
      lon: t.lon + clamp(prev.lon - t.lon - dx / px, 120),
      lat: clamp(prev.lat + dy / px, 90),
    })
  }

  function reset() {
    applyDetail(null)
  }

  // Leave plain vertical wheel input to page scrolling. Trackpad pinches
  // arrive as ctrl+wheel, and Ctrl/Cmd+scroll explicitly zooms the map.
  const handlers = useRef({ zoomBy, pan })
  handlers.current = { zoomBy, pan }
  useLayoutEffect(() => {
    const el = element.current!
    function wheel(e: WheelEvent) {
      const { slide } = latest.current
      const detail = detailRef.current
      const { zoomBy, pan } = handlers.current
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : 1)
        const zoomStep = clamp(pixels * (e.ctrlKey ? 0.012 : 0.004), 0.7)
        zoomBy(Math.exp(-zoomStep * WHEEL_SENSITIVITY))
        return
      }
      const horizontal = Math.abs(e.deltaX) > Math.abs(e.deltaY)
      if (!horizontal) return
      if (!detail) {
        e.preventDefault()
        slide.wheel(e.deltaX)
        return
      }
      const box = el.getBoundingClientRect()
      const overMap =
        box.width <= 740 ? e.clientY - box.top > 164 : e.clientX - box.left > box.width * 0.44
      if (!overMap) return
      e.preventDefault()
      pan(-e.deltaX * WHEEL_SENSITIVITY, -e.deltaY * WHEEL_SENSITIVITY)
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
      if (moving.current) latest.current.slide.end(e)
      moving.current = false
      pinching.current = true
      initialPinch.current = {
        distance: Math.max(1, distance([...points.values()])),
        zoom: detailRef.current?.zoom ?? 1,
      }
    } else if (points.size === 1 && !detailRef.current) {
      moving.current = true
      latest.current.slide.start(e)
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
    } else if (moving.current) latest.current.slide.move(e)
    else pan(e.clientX - prev.x, e.clientY - prev.y)
  }
  function up(e: MapEvent) {
    touches.current.delete(e.pointerId)
    if (moving.current) latest.current.slide.end(e)
    if (!touches.current.size) {
      moving.current = false
      pinching.current = false
    }
  }

  function key(key: string) {
    if (key === '+' || key === '=') zoomBy(2)
    else if (key === '-') zoomBy(0.5)
    else if (key === 'Escape' || key === '0') reset()
    else return latest.current.slide.key(key)
    return true
  }
  return { element, detailRef, expanded, atMaxZoom, zoomBy, reset, down, move, up, key }
}
