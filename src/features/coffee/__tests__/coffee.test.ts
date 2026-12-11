import { describe, expect, it } from 'vitest'
import { LANES, type MatchRecord } from '../../../types'
import { balancesFor, coffeeTransfers, inPeriod, laneKings, personTotals, topRoutes } from '../coffee'

let n = 0
/** a[i]는 A팀 i번 라인, b[i]는 B팀 i번 라인 */
const match = (winner: 'A' | 'B' | 'NONE', a: string[], b: string[], at = 1_000): MatchRecord => ({
  id: `m${++n}`, draftId: '', createdAt: at, winner, champions: [],
  lanes: [
    ...a.map((playerId, i) => ({ playerId, team: 'A', lane: LANES[i] })),
    ...b.map((playerId, i) => ({ playerId, team: 'B', lane: LANES[i] })),
  ],
})

const A = ['a1', 'a2', 'a3', 'a4', 'a5']
const B = ['b1', 'b2', 'b3', 'b4', 'b5']

describe('커피 내기', () => {
  it('판당 라인별로 진 사람 → 이긴 사람 1잔, 총 5잔', () => {
    const t = coffeeTransfers([match('A', A, B)])
    expect(t).toHaveLength(5)
    expect(t.map((x) => [x.lane, x.from, x.to])).toEqual(LANES.map((l, i) => [l, B[i], A[i]]))
  })

  it('결과 미기록·라인 없는 판은 커피 없음', () => {
    const casual: MatchRecord = { ...match('A', A, B), lanes: A.map((playerId) => ({ playerId, team: null, lane: null })) }
    expect(coffeeTransfers([match('NONE', A, B), casual])).toHaveLength(0)
  })

  it('개인 합계와 순이익', () => {
    const t = coffeeTransfers([match('A', A, B), match('A', A, B), match('B', A, B)])
    const people = personTotals(t)
    const a1 = people.find((p) => p.playerId === 'a1')!
    expect(a1).toMatchObject({ received: 2, given: 1, net: 1 })
    expect(people[0].net).toBeGreaterThanOrEqual(people.at(-1)!.net)
    // 전체 순이익 합은 항상 0
    expect(people.reduce((s, p) => s + p.net, 0)).toBe(0)
  })

  it('루트 랭킹 — 방향별, 역방향(갚은 잔) 표시', () => {
    const t = coffeeTransfers([match('A', A, B), match('A', A, B), match('B', A, B)])
    const top = topRoutes(t)[0]
    expect(top.count).toBe(2)
    expect(top.back).toBe(1)
    expect(top.from.startsWith('b')).toBe(true)
  })

  it('라인을 바꿔 서면 상대도 바뀐다', () => {
    const swapped = ['a2', 'a1', 'a3', 'a4', 'a5']
    const t = coffeeTransfers([match('B', swapped, B)])
    expect(t.find((x) => x.lane === 'TOP')).toMatchObject({ from: 'a2', to: 'b1' })
  })

  it('1:1 장부', () => {
    const t = coffeeTransfers([match('A', A, B), match('A', A, B), match('B', A, B)])
    const mine = balancesFor('a1', t)
    expect(mine).toEqual([{ otherId: 'b1', iGave: 1, iGot: 2, net: 1 }])
  })

  it('라인별 커피왕 · 기간 필터', () => {
    const t = coffeeTransfers([match('A', A, B), match('A', A, B)])
    expect(laneKings(t).find((k) => k.lane === 'MID')).toMatchObject({ playerId: 'a3', received: 2 })
    const now = new Date(2026, 11, 11, 20).getTime()
    expect(inPeriod(now - 3600_000, 'today', now)).toBe(true)
    expect(inPeriod(now - 3 * 86400_000, 'week', now)).toBe(true)
    expect(inPeriod(now - 10 * 86400_000, 'week', now)).toBe(false)
    expect(inPeriod(new Date(2026, 10, 30).getTime(), 'month', now)).toBe(false)
  })
})
