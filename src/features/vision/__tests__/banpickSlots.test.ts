import { describe, expect, it } from 'vitest'
import { BANPICK_SLOT_SEQUENCE, banpickSlotId, parseBanpickSlotId } from '../banpickSlots'

describe('banpickSlotId / parseBanpickSlotId', () => {
  it('side-index 형태로 합치고 다시 쪼갤 수 있다', () => {
    const id = banpickSlotId('left', 3)
    expect(id).toBe('left-3')
    expect(parseBanpickSlotId(id)).toEqual({ side: 'left', index: 3 })
  })

  it('알 수 없는 side/범위 밖 index면 null', () => {
    expect(parseBanpickSlotId('center-0')).toBeNull()
    expect(parseBanpickSlotId('left-9')).toBeNull() // SIDE_SLOT_COUNT(5) 밖
    expect(parseBanpickSlotId('left--1')).toBeNull()
    expect(parseBanpickSlotId('no-dash-here-but-invalid')).toBeNull()
  })
})

describe('BANPICK_SLOT_SEQUENCE', () => {
  it('좌우 5칸씩 10개, 왼쪽 먼저', () => {
    expect(BANPICK_SLOT_SEQUENCE).toHaveLength(10)
    expect(BANPICK_SLOT_SEQUENCE.slice(0, 5).every((s) => s.side === 'left')).toBe(true)
    expect(BANPICK_SLOT_SEQUENCE.slice(5).every((s) => s.side === 'right')).toBe(true)
  })

  it('각 사이드 안에서는 0부터 순서대로', () => {
    const leftIndexes = BANPICK_SLOT_SEQUENCE.filter((s) => s.side === 'left').map((s) => s.index)
    expect(leftIndexes).toEqual([0, 1, 2, 3, 4])
  })

  it('id가 전부 고유하다', () => {
    const ids = BANPICK_SLOT_SEQUENCE.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})
