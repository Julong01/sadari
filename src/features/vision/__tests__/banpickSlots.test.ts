import { describe, expect, it } from 'vitest'
import { BANPICK_SLOT_SEQUENCE, banpickSlotId, parseBanpickSlotId } from '../banpickSlots'

describe('banpickSlotId / parseBanpickSlotId', () => {
  it('side-lane 형태로 합치고 다시 쪼갤 수 있다', () => {
    const id = banpickSlotId('left', 'ADC')
    expect(id).toBe('left-ADC')
    expect(parseBanpickSlotId(id)).toEqual({ side: 'left', lane: 'ADC' })
  })

  it('알 수 없는 side/lane이면 null', () => {
    expect(parseBanpickSlotId('center-TOP')).toBeNull()
    expect(parseBanpickSlotId('left-WHATEVER')).toBeNull()
    expect(parseBanpickSlotId('no-dash-here-but-invalid')).toBeNull()
  })
})

describe('BANPICK_SLOT_SEQUENCE', () => {
  it('좌우 5라인씩 10개, 좌측 먼저', () => {
    expect(BANPICK_SLOT_SEQUENCE).toHaveLength(10)
    expect(BANPICK_SLOT_SEQUENCE.slice(0, 5).every((s) => s.side === 'left')).toBe(true)
    expect(BANPICK_SLOT_SEQUENCE.slice(5).every((s) => s.side === 'right')).toBe(true)
  })

  it('각 사이드 안에서는 TOP·JUG·MID·ADC·SUP 순서', () => {
    const leftLanes = BANPICK_SLOT_SEQUENCE.filter((s) => s.side === 'left').map((s) => s.lane)
    expect(leftLanes).toEqual(['TOP', 'JUG', 'MID', 'ADC', 'SUP'])
  })

  it('id가 전부 고유하다', () => {
    const ids = BANPICK_SLOT_SEQUENCE.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})
