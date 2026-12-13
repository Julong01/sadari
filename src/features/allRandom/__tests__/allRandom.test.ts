import { describe, expect, it } from 'vitest'
import type { ChampionInfo } from '../../../lib/champions'
import { balanceOf, toTeams } from '../../../lib/scoring'
import { LANES, type Lane, type Player, type Tier } from '../../../types'
import { allRandomDraft, assignLanes, LANE_TAGS, pickChampions, teamSplits } from '../allRandom'

const mk = (id: string, tier: Tier, lanes: Lane[] = [...LANES]): Player => ({
  id, name: id, origin: 'crew', tier, division: 2, possibleLanes: lanes, mainChampions: [], manualScore: 0, active: true,
})

const ten = (): Player[] => [
  mk('c1', 'CHALLENGER'), mk('c2', 'GRANDMASTER'), mk('d1', 'DIAMOND'), mk('d2', 'DIAMOND'), mk('p1', 'PLATINUM'),
  mk('g1', 'GOLD'), mk('s1', 'SILVER'), mk('s2', 'SILVER'), mk('b1', 'BRONZE'), mk('i1', 'IRON'),
]

const champ = (name: string, tags: string[]): ChampionInfo => ({ id: name, name, imageUrl: '', tags })
const POOL: ChampionInfo[] = [
  ...Array.from({ length: 6 }, (_, i) => champ(`탱${i}`, ['Tank'])),
  ...Array.from({ length: 6 }, (_, i) => champ(`전${i}`, ['Fighter'])),
  ...Array.from({ length: 6 }, (_, i) => champ(`법${i}`, ['Mage'])),
  ...Array.from({ length: 6 }, (_, i) => champ(`원${i}`, ['Marksman'])),
  ...Array.from({ length: 6 }, (_, i) => champ(`폿${i}`, ['Support'])),
]

describe('올랜덤', () => {
  it('5:5 분할은 거울상 없이 126가지, 전부 서로소', () => {
    const splits = teamSplits(ten())
    expect(splits).toHaveLength(126)
    for (const [a, b] of splits) {
      expect(a).toHaveLength(5)
      expect(b).toHaveLength(5)
      expect(a.some((p) => b.includes(p))).toBe(false)
    }
    const keys = new Set(splits.map(([a]) => a.map((p) => p.id).sort().join()))
    expect(keys.size).toBe(126)
  })

  it('10명 전원이 정확히 한 칸씩 — 라인 5개 × 2팀', () => {
    for (let i = 0; i < 100; i++) {
      const r = allRandomDraft(ten(), { laneMode: 'random', champions: false, championByRole: false, balanceGuard: null })
      expect(r.pairs.map((p) => p.lane)).toEqual([...LANES])
      const ids = r.pairs.flatMap((p) => [p.a.id, p.b.id])
      expect(new Set(ids).size).toBe(10)
    }
  })

  it('밸런스 가드를 지킨다 — 결과 격차가 기준 이하', () => {
    for (let i = 0; i < 100; i++) {
      const r = allRandomDraft(ten(), { laneMode: 'random', champions: false, championByRole: false, balanceGuard: 0.04 })
      expect(r.guardMet).toBe(true)
      expect(balanceOf(toTeams(r.pairs)).gapRatio).toBeLessThanOrEqual(0.04 + 1e-9)
    }
  })

  it('가드 만족 조합이 없으면 가장 균형인 걸 고르고 guardMet=false', () => {
    const players = ten()
    // 한 명만 압도적이면 어떤 분할도 0% 격차는 불가능
    players[0] = { ...players[0], manualScore: 100000 }
    const r = allRandomDraft(players, { laneMode: 'random', champions: false, championByRole: false, balanceGuard: 0 })
    expect(r.guardMet).toBe(false)
    expect(r.candidates.eligible).toBe(0)
  })

  it('가능 포지션 우선 — 팀 안에서 각자 되는 라인으로 간다', () => {
    const team = [...LANES].reverse().map((lane) => mk(lane, 'GOLD', [lane]))
    for (let i = 0; i < 30; i++) {
      const ordered = assignLanes(team, 'preference', Math.random)
      ordered.forEach((p, li) => expect(p.possibleLanes).toEqual([LANES[li]]))
    }
  })

  it('챔프: 중복 없음 · 피어리스 제외 · 라인 성향 반영', () => {
    const banned = ['원0', '원1']
    for (let i = 0; i < 50; i++) {
      const r = allRandomDraft(ten(), { laneMode: 'random', champions: true, championByRole: true, balanceGuard: null }, POOL, banned)
      const picks = Object.values(r.champions)
      expect(picks).toHaveLength(10)
      expect(new Set(picks).size).toBe(10)
      expect(picks.some((c) => banned.includes(c))).toBe(false)
      for (const pair of r.pairs) {
        for (const p of [pair.a, pair.b]) {
          const tags = POOL.find((c) => c.name === r.champions[p.id])!.tags!
          expect(tags.some((t) => LANE_TAGS[pair.lane].includes(t))).toBe(true)
        }
      }
    }
  })

  it('라인 성향 풀이 바닥나면 전체 풀로 폴백한다', () => {
    const tiny = [champ('원딜', ['Marksman']), champ('a', ['Tank']), champ('b', ['Tank'])]
    const p = ten()
    const pairs = [{ lane: 'ADC' as Lane, a: p[0], b: p[1] }]
    const r = pickChampions(pairs, tiny, [], true)
    expect(Object.values(r)).toHaveLength(2)
    expect(Object.values(r)).toContain('원딜')
  })

  it('10명이 아니면 거부', () => {
    expect(() => allRandomDraft(ten().slice(0, 8), { laneMode: 'random', champions: false, championByRole: false, balanceGuard: null })).toThrow()
  })
})
