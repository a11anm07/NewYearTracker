import { memo, useLayoutEffect, useMemo, useRef } from 'react'
import { citiesAt, cityLabels, type CityPoint } from './cities'
import type { Point } from './geography'
import type { Midnight } from './schedule'

export type CityUpdater = (centre: Point, scale: number, width: number, height: number) => void

type Props = {
  event: Midnight
  pin: CityPoint
  register: (updater: CityUpdater | null) => void
}

type NodeEntry = {
  el: HTMLSpanElement
  text: HTMLSpanElement
  name: string
  placement: string
}

export default memo(function CityLayer({ event, pin, register }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const points = useMemo(() => citiesAt(event), [event])
  const pinRef = useRef(pin)
  pinRef.current = pin

  useLayoutEffect(() => {
    const container = containerRef.current
    if (!container) return
    const active = new Map<string, NodeEntry>()
    const pool: NodeEntry[] = []

    const update: CityUpdater = (centre, scale, width, height) => {
      const visible = cityLabels(points, centre, scale, width, height, pinRef.current)
      const nextIds = new Set<string>()
      for (let i = 0; i < visible.length; i++) nextIds.add(visible[i].id)

      // Recycle nodes no longer visible without destroying/recreating DOM elements.
      for (const [id, entry] of active) {
        if (!nextIds.has(id)) {
          entry.el.remove()
          active.delete(id)
          pool.push(entry)
        }
      }

      for (let i = 0; i < visible.length; i++) {
        const item = visible[i]
        let entry = active.get(item.id)
        if (!entry) {
          entry = pool.pop()
          if (!entry) {
            const el = document.createElement('span')
            el.className = 'detail-city'
            const text = document.createElement('span')
            el.appendChild(text)
            entry = { el, text, name: '', placement: '' }
          }
          if (entry.name !== item.name) {
            entry.text.textContent = item.name
            entry.name = item.name
          }
          if (entry.placement !== item.placement) {
            entry.el.dataset.placement = item.placement
            entry.placement = item.placement
          }
          active.set(item.id, entry)
          container.appendChild(entry.el)
        } else if (entry.placement !== item.placement) {
          entry.el.dataset.placement = item.placement
          entry.placement = item.placement
        }
        entry.el.style.transform = `translate(${item.left}px,${item.top}px) translate(-50%,-50%)`
      }
    }

    register(update)
    return () => {
      register(null)
      container.textContent = ''
      active.clear()
      pool.length = 0
    }
  }, [points, register])

  return <div className="detail-cities" ref={containerRef} />
})
