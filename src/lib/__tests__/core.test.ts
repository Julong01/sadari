import { describe, expect, it } from 'vitest'
import { buildShuffledLadder, trace, traceAll } from '../ladder'
import { balanceOf, effectiveScore, optimizeTeams, suggestLanePairs, tierScore, toTeams } from '../scoring'
import { buildSlots } from '../slots'
import { champRecords, laneDistribution, longestStreaks } from '../stats'
import type { Lane, MatchRecord, Player, Tier } from '../../types'

const mk = (
  id: string,
  tier: Tier,
  division: 1 | 2 | 3 | 4,
  mainLane: Lane,
  subLane: Lane | null = null,
  manualScore = 0,
): Player => ({
  id,
  name: id,
  origin: 'crew',
  tier,
  division,
  possibleLanes: subLane ? [mainLane, subLane] : [mainLane],
  mainChampions: [],
  manualScore,
  active: true,
})

const LANES5: Lane[] = ['TOP', 'JUG', 'MID', 'ADC', 'SUP']

describe('사다리', () => {
  // 사다리의 유일한 필수 성질. 이게 깨지면 두 명이 같은 칸에 도착하거나 아무도 안 가는 칸이 생긴다.
  it.each([2, 5, 7, 10, 12])('%i명 — 도착 칸이 전단사(bijection)', (n) => {
    for (let i = 0; i < 300; i++) {
      const ends = traceAll(buildShuffledLadder(n))
      expect(new Set(ends).size).toBe(n)
      expect(ends.every((e) => e >= 0 && e < n)).toBe(true)
    }
  })

  it('실제로 섞인다 — 전부 제자리인 사다리는 내놓지 않는다', () => {
    for (let i = 0; i < 50; i++) {
      const ends = traceAll(buildShuffledLadder(6))
      expect(ends.some((e, idx) => e !== idx)).toBe(true)
    }
  })

  it('경로가 맨 위에서 맨 아래까지 이어진다', () => {
    const ladder = buildShuffledLadder(8)
    const path = trace(ladder, 0)
    expect(path.points[0].y).toBe(0)
    expect(path.points.at(-1)!.y).toBe(1)
    expect(path.points.length).toBeGreaterThan(1)
  })
})

describe('도착 칸', () => {
  it.each([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])('%i명 — 인원과 칸 수가 같다', (n) => {
    expect(buildSlots(n, 'auto')).toHaveLength(n)
  })

  it('10명이면 2팀 × 5라인', () => {
    const slots = buildSlots(10, 'auto')
    expect(slots.filter((s) => s.team === 'A')).toHaveLength(5)
    expect(slots.filter((s) => s.team === 'B')).toHaveLength(5)
  })

  it('라인 모드는 5칸을 넘지 못한다 — 호출부가 번호로 폴백해야 한다', () => {
    expect(buildSlots(7, 'lanes').length).toBeLessThan(7)
  })
})

describe('스코어', () => {
  it('티어 = 400, 디비전 = 100 간격', () => {
    expect(tierScore('GOLD', 4)).toBe(1200)
    expect(tierScore('GOLD', 1)).toBe(1500)
    expect(tierScore('PLATINUM', 4)).toBe(1600)
  })

  it('마스터 이상은 디비전을 무시한다', () => {
    expect(tierScore('MASTER', 1)).toBe(tierScore('MASTER', 4))
    expect(tierScore('CHALLENGER', 4)).toBe(3200)
  })

  it('가능 포지션은 그대로, 아니면 생라인 배율로 깎인다(이진 모델)', () => {
    const p = mk('a', 'GOLD', 4, 'TOP', 'MID')
    expect(effectiveScore(p, 'TOP')).toBe(1200)
    expect(effectiveScore(p, 'MID')).toBe(1200)
    expect(Math.round(effectiveScore(p, 'SUP'))).toBe(900)
  })

  it('수동 보정으로 음수가 되어도 0 밑으로는 안 내려간다', () => {
    expect(effectiveScore(mk('a', 'IRON', 4, 'TOP', null, -9999), 'TOP')).toBe(0)
  })
})

describe('팀 밸런스', () => {
  it('한쪽 몰빵을 "많이 기움"으로 판정', () => {
    const pairs = LANES5.map((l, i) => ({
      lane: l,
      a: mk(`a${i}`, 'CHALLENGER', 1, l),
      b: mk(`b${i}`, 'IRON', 4, l),
    }))
    expect(balanceOf(toTeams(pairs)).verdict).toBe('많이 기움')
  })

  it('최적화가 격차를 줄인다', () => {
    const pairs = LANES5.map((l, i) => ({
      lane: l,
      a: mk(`a${i}`, 'CHALLENGER', 1, l),
      b: mk(`b${i}`, 'IRON', 4, l),
    }))
    const before = balanceOf(toTeams(pairs)).gapRatio
    const after = balanceOf(toTeams(optimizeTeams(pairs))).gapRatio
    expect(after).toBeLessThan(before)
  })

  it('완전 균형이 가능한 구성이면 0에 수렴한다', () => {
    // 라인마다 같은 실력 두 명 → 어떻게 갈라도 되지만 최적화는 0을 찾아야 한다.
    const pairs = LANES5.map((l, i) => ({
      lane: l,
      a: mk(`a${i}`, 'GOLD', 2, l),
      b: mk(`b${i}`, 'GOLD', 2, l),
    }))
    expect(balanceOf(toTeams(optimizeTeams(pairs))).gapRatio).toBeCloseTo(0, 6)
  })

  it('라인 내 스왑만 하므로 홀수 불균형은 완전 해소되지 않는다 (구조적 한계)', () => {
    // 5라인 각각 다이아1·실버1 → 한 팀은 반드시 다이아를 3명 갖는다. 2.5명으로 나눌 수 없다.
    // 라인을 넘나드는 재배치를 허용하면 풀 수 있지만, 그러면 사다리로 뽑은 포지션이 무의미해진다.
    const pairs = LANES5.map((l, i) => ({
      lane: l,
      a: mk(`a${i}`, i % 2 ? 'DIAMOND' : 'SILVER', 2, l),
      b: mk(`b${i}`, i % 2 ? 'SILVER' : 'DIAMOND', 2, l),
    }))
    const after = balanceOf(toTeams(optimizeTeams(pairs)))
    expect(after.gapRatio).toBeGreaterThan(0)
    // 다이아 1명 차이 = 2600 − 1000 = 1600, 총합 18000 → 8.9%
    expect(after.gapRatio).toBeCloseTo(1600 / 18000, 6)
  })

  it('점유율 합은 항상 100', () => {
    const pairs = LANES5.map((l, i) => ({
      lane: l,
      a: mk(`a${i}`, 'GOLD', 2, l),
      b: mk(`b${i}`, 'EMERALD', 3, l),
    }))
    const r = balanceOf(toTeams(pairs))
    expect(r.shares[0] + r.shares[1]).toBeCloseTo(100, 6)
  })
})

describe('밸런스 추천(사다리 없이 라인+팀 동시 배정)', () => {
  it('10명 전부를 라인 하나씩에 정확히 둘로 배정한다', () => {
    const players = LANES5.flatMap((l, i) => [
      mk(`a${i}`, 'GOLD', 2, l),
      mk(`b${i}`, 'GOLD', 2, l),
    ])
    const pairs = suggestLanePairs(players)
    expect(pairs).toHaveLength(5)
    expect(new Set(pairs.map((p) => p.lane)).size).toBe(5)
    const used = new Set(pairs.flatMap((p) => [p.a.id, p.b.id]))
    expect(used.size).toBe(10)
  })

  it('한 라인만 되는 사람이 몰려도(생라인 감수) 모든 라인이 채워진다', () => {
    // 10명 전원이 MID만 가능해도 5라인 다 채워야 한다 — 사다리 없이 바로 배정하는 경우라
    // "이 라인은 아무도 없음"이 되면 안 된다.
    const players = Array.from({ length: 10 }, (_, i) => mk(`p${i}`, 'GOLD', 2, 'MID'))
    const pairs = suggestLanePairs(players)
    expect(pairs).toHaveLength(5)
    expect(new Set(pairs.flatMap((p) => [p.a.id, p.b.id])).size).toBe(10)
  })
})

describe('포지션 분포', () => {
  const match = (lane: Lane): MatchRecord => ({
    id: Math.random().toString(),
    draftId: 'd',
    createdAt: 0,
    winner: 'NONE',
    lanes: [{ playerId: 'p1', team: 'A', lane }],
    champions: [],
  })

  it('표본이 적으면 쏠림을 단정하지 않는다', () => {
    const dist = laneDistribution('p1', [match('SUP'), match('SUP'), match('SUP')])
    expect(dist.total).toBe(3)
    expect(dist.skewLane).toBeNull()
  })

  it('충분히 쌓이고 한쪽으로 몰리면 잡아낸다', () => {
    const matches = [...Array(9)].map(() => match('SUP')).concat([...Array(3)].map(() => match('TOP')))
    const dist = laneDistribution('p1', matches)
    expect(dist.total).toBe(12)
    expect(dist.skewLane).toBe('SUP')
    expect(dist.skewPct).toBeGreaterThan(30)
  })
})

describe('챔프별 승률', () => {
  const played = (winner: 'A' | 'B' | 'NONE', champion: string): MatchRecord => ({
    id: Math.random().toString(),
    draftId: 'd',
    createdAt: 0,
    winner,
    lanes: [{ playerId: 'p1', team: 'A', lane: 'MID' }],
    champions: [{ playerId: 'p1', champion }],
  })

  it('챔프별로 승패를 나누고 게임 수 내림차순으로 정렬한다', () => {
    const records = champRecords('p1', [
      played('A', '아리'), played('A', '아리'), played('B', '아리'),
      played('A', '럭스'),
    ])
    expect(records[0]).toMatchObject({ champion: '아리', wins: 2, losses: 1, total: 3 })
    expect(records[1]).toMatchObject({ champion: '럭스', wins: 1, losses: 0, total: 1 })
  })

  it('기록 안 한 판(NONE)과 챔프 미입력은 집계에서 뺀다', () => {
    const records = champRecords('p1', [played('NONE', '아리'), played('A', '')])
    expect(records).toHaveLength(0)
  })
})

describe('역대 최다 연승·연패', () => {
  const played = (id: string, winner: 'A' | 'B'): MatchRecord => ({
    id,
    draftId: 'd',
    createdAt: Number(id),
    winner,
    lanes: [{ playerId: 'p1', team: 'A', lane: 'MID' }],
    champions: [],
  })

  it('시간순으로 이어서 봤을 때 가장 긴 연승·연패만 남긴다', () => {
    // 승,승,패,패,패,승 — 최다 연승 2, 최다 연패 3.
    const matches = ['1', '2', '3', '4', '5', '6'].map((id, i) =>
      played(id, i === 2 || i === 3 || i === 4 ? 'B' : 'A'),
    )
    const [rec] = longestStreaks(matches)
    expect(rec.longestWinStreak).toBe(2)
    expect(rec.longestLossStreak).toBe(3)
  })
})
