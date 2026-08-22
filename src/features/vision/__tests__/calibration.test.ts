import { beforeEach, describe, expect, it } from 'vitest'
import {
  clearCalibration,
  fromPixelRect,
  listCalibrations,
  loadCalibration,
  resolutionKeyOf,
  saveCalibration,
  toPixelRect,
} from '../calibration'

beforeEach(() => {
  localStorage.clear()
})

describe('resolutionKeyOf', () => {
  it('너비x높이 문자열로 반올림해서 만든다', () => {
    expect(resolutionKeyOf(1920, 1080)).toBe('1920x1080')
    expect(resolutionKeyOf(1919.6, 1080.4)).toBe('1920x1080')
  })
})

describe('픽셀 <-> 상대좌표 왕복', () => {
  it('fromPixelRect로 만든 상대좌표를 toPixelRect에 넣으면 원래 픽셀 사각형으로 돌아온다', () => {
    const frameW = 1920
    const frameH = 1080
    const px = { x: 100, y: 200, w: 80, h: 80 }
    const region = fromPixelRect(frameW, frameH, px)
    const back = toPixelRect(frameW, frameH, region)
    expect(back).toEqual(px)
  })

  it('프레임을 벗어나는 region은 경계 안으로 clamp된다', () => {
    const rect = toPixelRect(1000, 1000, { x: 0.9, y: 0.9, w: 0.5, h: 0.5 })
    expect(rect.x).toBeLessThanOrEqual(1000)
    expect(rect.x + rect.w).toBeLessThanOrEqual(1000)
    expect(rect.y + rect.h).toBeLessThanOrEqual(1000)
  })

  it('음수/1 초과 좌표도 0~1 범위로 clamp된다', () => {
    const rect = toPixelRect(1000, 1000, { x: -0.5, y: 2, w: 0.3, h: 0.3 })
    expect(rect.x).toBe(0)
    expect(rect.y).toBe(1000)
  })

  it('frameW/frameH가 0이면 fromPixelRect는 0짜리 region을 준다(0으로 나누기 방지)', () => {
    expect(fromPixelRect(0, 0, { x: 10, y: 10, w: 10, h: 10 })).toEqual({ x: 0, y: 0, w: 0, h: 0 })
  })
})

describe('캘리브레이션 저장/로드', () => {
  it('저장한 걸 같은 kind+resolutionKey로 다시 불러올 수 있다', () => {
    const regions = { 'ally-0': { x: 0.1, y: 0.1, w: 0.05, h: 0.05 } }
    saveCalibration('banpick', '1920x1080', regions)
    const loaded = loadCalibration('banpick', '1920x1080')
    expect(loaded?.regions).toEqual(regions)
    expect(loaded?.kind).toBe('banpick')
  })

  it('해상도가 다르면 재사용되지 않는다', () => {
    saveCalibration('banpick', '1920x1080', { a: { x: 0, y: 0, w: 1, h: 1 } })
    expect(loadCalibration('banpick', '2560x1440')).toBeNull()
  })

  it('kind가 다르면 서로 안 섞인다', () => {
    saveCalibration('banpick', '1920x1080', { a: { x: 0, y: 0, w: 1, h: 1 } })
    saveCalibration('kda', '1920x1080', { b: { x: 0, y: 0, w: 1, h: 1 } })
    expect(loadCalibration('banpick', '1920x1080')?.regions).toHaveProperty('a')
    expect(loadCalibration('kda', '1920x1080')?.regions).toHaveProperty('b')
  })

  it('clearCalibration으로 지우면 다시 null', () => {
    saveCalibration('banpick', '1920x1080', { a: { x: 0, y: 0, w: 1, h: 1 } })
    clearCalibration('banpick', '1920x1080')
    expect(loadCalibration('banpick', '1920x1080')).toBeNull()
  })

  it('저장된 게 없으면 null', () => {
    expect(loadCalibration('banpick', '9999x9999')).toBeNull()
  })
})

describe('listCalibrations — 해상도 무관하게 이 kind로 저장된 것 전부', () => {
  it('같은 kind로 저장된 여러 해상도를 다 가져온다', () => {
    saveCalibration('banpick', '1920x1080', { a: { x: 0, y: 0, w: 1, h: 1 } })
    saveCalibration('banpick', '2560x1440', { b: { x: 0, y: 0, w: 1, h: 1 } })
    const all = listCalibrations('banpick')
    expect(all.map((c) => c.resolutionKey).sort()).toEqual(['1920x1080', '2560x1440'])
  })

  it('다른 kind는 안 섞인다', () => {
    saveCalibration('banpick', '1920x1080', { a: { x: 0, y: 0, w: 1, h: 1 } })
    saveCalibration('loading', '1920x1080', { b: { x: 0, y: 0, w: 1, h: 1 } })
    expect(listCalibrations('banpick')).toHaveLength(1)
    expect(listCalibrations('loading')).toHaveLength(1)
  })

  it('저장된 게 없으면 빈 배열', () => {
    expect(listCalibrations('banpick')).toEqual([])
  })
})
