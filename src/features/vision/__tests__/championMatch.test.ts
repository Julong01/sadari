import { describe, expect, it } from 'vitest'
import { MATCH_CONFIDENCE_THRESHOLD, scoreMatches, type ChampionMatch } from '../championMatch'

const match = (confidence: number): ChampionMatch => ({
  slotId: 'x',
  championId: 'a',
  championName: 'a',
  confidence,
})

describe('scoreMatches — 캘리브레이션 재사용 가능 여부 점수', () => {
  it('전부 임계값 이상이면 1', () => {
    const matches = Array.from({ length: 10 }, () => match(MATCH_CONFIDENCE_THRESHOLD))
    expect(scoreMatches(matches)).toBe(1)
  })

  it('절반만 임계값 이상이면 0.5', () => {
    const matches = [
      ...Array.from({ length: 5 }, () => match(1)),
      ...Array.from({ length: 5 }, () => match(0)),
    ]
    expect(scoreMatches(matches)).toBe(0.5)
  })

  it('전부 낮으면 0', () => {
    const matches = Array.from({ length: 10 }, () => match(0.1))
    expect(scoreMatches(matches)).toBe(0)
  })

  it('빈 배열이면 0', () => {
    expect(scoreMatches([])).toBe(0)
  })
})
