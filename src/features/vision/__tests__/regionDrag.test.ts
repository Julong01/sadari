import { describe, expect, it } from 'vitest'
import { pointsToPixelRect } from '../regionDrag'

describe('pointsToPixelRect', () => {
  it('시작점이 끝점보다 좌상단이면 그대로', () => {
    expect(pointsToPixelRect({ x: 10, y: 20 }, { x: 50, y: 80 })).toEqual({ x: 10, y: 20, w: 40, h: 60 })
  })

  it('어느 방향으로 드래그해도(끝점이 시작점보다 좌상단이어도) 같은 사각형이 나온다', () => {
    expect(pointsToPixelRect({ x: 50, y: 80 }, { x: 10, y: 20 })).toEqual({ x: 10, y: 20, w: 40, h: 60 })
  })

  it('같은 점이면 크기 0', () => {
    expect(pointsToPixelRect({ x: 5, y: 5 }, { x: 5, y: 5 })).toEqual({ x: 5, y: 5, w: 0, h: 0 })
  })
})
