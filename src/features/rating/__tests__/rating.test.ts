import { describe, expect, it } from 'vitest'
import { effectiveScore } from '../../../lib/scoring'
import type { MatchRecord, Player, Tier } from '../../../types'
import type { RiotSnapshot } from '../../../../server/riot'
import { internalRatings, ratingBreakdowns, riotFormAdj, withRatings } from '../rating'

const mk = (id: string, tier: Tier = 'GOLD'): Player => ({
  id, name: id, origin: 'crew', tier, division: 2, possibleLanes: ['MID'], mainChampions: [], manualScore: 0, active: true,
})

const A = ['a1', 'a2', 'a3', 'a4', 'a5']
const B = ['b1', 'b2', 'b3', 'b4', 'b5']
const players = [...A, ...B].map((id) => mk(id))

let t = 0
const match = (winner: 'A' | 'B' | 'NONE', a = A, b = B): MatchRecord => ({
  id: `m${++t}`, draftId: '', createdAt: t, winner, champions: [],
  lanes: [...a.map((playerId) => ({ playerId, team: 'A', lane: null })), ...b.map((playerId) => ({ playerId, team: 'B', lane: null }))],
})

const snapshot = (wins: number, games: number, kda = [3, 3, 3]): RiotSnapshot => ({
  riotId: 'x#y', puuid: 'p', fetchedAt: 0, rank: null,
  matches: Array.from({ length: games }, (_, i) => ({
    matchId: `${i}`, endedAt: 0, durationSec: 1800, championId: 'Ahri', lane: 'MID', win: i < wins,
    kills: kda[0], deaths: kda[1], assists: kda[2], damageShare: 0.2, csPerMin: 7,
  })),
})

describe('내전 Elo', () => {
  it('이기면 오르고 지면 내린다, 합은 0(동일 실력일 때)', () => {
    const r = internalRatings(players, [match('A')])
    expect(r.get('a1')!.adj).toBeGreaterThan(0)
    expect(r.get('b1')!.adj).toBeLessThan(0)
    expect(r.get('a1')!.adj + r.get('b1')!.adj).toBe(0)
    expect(r.get('a1')!.games).toBe(1)
  })

  it('결과 미기록(NONE)은 반영하지 않는다', () => {
    const r = internalRatings(players, [match('NONE')])
    expect(r.get('a1')).toEqual({ adj: 0, games: 0 })
  })

  it('강팀을 이기면 약팀을 이길 때보다 더 많이 오른다', () => {
    const strongB = [...A.map((id) => mk(id, 'SILVER')), ...B.map((id) => mk(id, 'DIAMOND'))]
    const weakB = [...A.map((id) => mk(id, 'DIAMOND')), ...B.map((id) => mk(id, 'SILVER'))]
    const upset = internalRatings(strongB, [match('A')]).get('a1')!.adj
    const expected = internalRatings(weakB, [match('A')]).get('a1')!.adj
    expect(upset).toBeGreaterThan(expected)
  })

  it('계속 이겨도 상한(±400)을 넘지 않는다', () => {
    const many = Array.from({ length: 300 }, () => match('A'))
    const r = internalRatings(players, many)
    expect(r.get('a1')!.adj).toBeLessThanOrEqual(400)
    expect(r.get('b1')!.adj).toBeGreaterThanOrEqual(-400)
  })
})

describe('솔랭 폼', () => {
  it('5판 미만이면 0', () => {
    expect(riotFormAdj(snapshot(4, 4))).toBe(0)
    expect(riotFormAdj(undefined)).toBe(0)
  })
  it('승률·KDA가 좋으면 +, 나쁘면 −, 최대 ±150', () => {
    expect(riotFormAdj(snapshot(10, 10, [10, 0, 10]))).toBe(150)
    expect(riotFormAdj(snapshot(0, 10, [0, 10, 0]))).toBe(-150)
    expect(riotFormAdj(snapshot(5, 10, [2, 2, 3]))).toBe(0) // 50%, KDA 2.5
  })
})

describe('보정 합치기', () => {
  it('옵션을 끄면 그 항목은 0, 실효 점수에 ratingAdj가 더해진다', () => {
    const ps = players.map((p) => (p.id === 'a1' ? { ...p, riot: snapshot(10, 10, [10, 0, 10]) } : p))
    const on = ratingBreakdowns(ps, [match('A')], { internal: true, riotForm: true }).get('a1')!
    expect(on.riotForm).toBe(150)
    expect(on.total).toBe(on.internal + 150)
    const off = ratingBreakdowns(ps, [match('A')], { internal: false, riotForm: false }).get('a1')!
    expect(off.total).toBe(0)

    const base = effectiveScore(ps[0], 'MID')
    const rated = withRatings(ps, ratingBreakdowns(ps, [match('A')], { internal: true, riotForm: true }))[0]
    expect(effectiveScore(rated, 'MID')).toBe(base + on.total)
    // 원본은 안 건드린다
    expect(ps[0].ratingAdj).toBeUndefined()
  })
})
