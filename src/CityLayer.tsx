import { useMemo } from 'react'
import { citiesAt, cityLabels, type CityPoint } from './cities'
import type { Point } from './geography'
import type { Midnight } from './schedule'

type Props = {
  event: Midnight
  centre: Point
  scale: number
  width: number
  height: number
  pin: CityPoint
}

export default function CityLayer({ event, centre, scale, width, height, pin }: Props) {
  const points = useMemo(() => citiesAt(event), [event])
  const visible = cityLabels(points, centre, scale, width, height, pin)
  return (
    <>
      {visible.map(({ id, left, top, name, placement }) => (
        <span key={id} className="detail-city" style={{ left, top }} data-placement={placement}>
          <span>{name}</span>
        </span>
      ))}
    </>
  )
}
