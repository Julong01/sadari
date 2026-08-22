import { describe, expect, it } from 'vitest'
import { scoreLoadingMatches, type LoadingScreenSlotMatch } from '../loadingScreenMatch'

const slot = (championConfidence: number, playerConfidence: number | null): LoadingScreenSlotMatch => ({
  slotId: 'x',
  championName: 'a',
  championConfidence,
  summonerNameRaw: 'raw',
  player: playerConfidence === null ? null : { id: 'p', name: 'p', confidence: playerConfidence },
})

describe('scoreLoadingMatches — 캘리브레이션 재사용 가능 여부 점수', () => {
  it('챔프·소환사명 둘 다 확실하면 1', () => {
    const matches = Array.from({ length: 10 }, () => slot(1, 1))
    expect(scoreLoadingMatches(matches)).toBe(1)
  })

  it('챔프는 맞아도 소환사명이 안 맞으면 그 슬롯은 안 친다', () => {
    const matches = [...Array.from({ length: 5 }, () => slot(1, 1)), ...Array.from({ length: 5 }, () => slot(1, 0.1))]
    expect(scoreLoadingMatches(matches)).toBe(0.5)
  })

  it('소환사명 매칭 자체가 없으면(player: null) 그 슬롯은 안 친다', () => {
    const matches = [slot(1, 1), slot(1, null)]
    expect(scoreLoadingMatches(matches)).toBe(0.5)
  })

  it('빈 배열이면 0', () => {
    expect(scoreLoadingMatches([])).toBe(0)
  })
})
