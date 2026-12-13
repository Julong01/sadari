import { describe, expect, it } from 'vitest'
import { LANES, type MatchRecord } from '../../../types'
import { balancesFor, coffeeTransfers, inPeriod, laneKings, personTotals, topRoutes } from '../coffee'

let n = 0
/** a[i]는 A팀 i번 라인, b[i]는 B팀 i번 라인 */
/** 기본은 판마다 따로 건 단판 내기. bet: null이면 내기 아닌 판. */
const match = (
  winner: 'A' | 'B' | 'NONE', a: string[], b: string[], at = 1_000,
  bet: MatchRecord['bet'] | null = undefined,
): MatchRecord => ({
  id: `m${++n}`, draftId: '', createdAt: at, winner, champions: [],
  bet: bet === null ? undefined : bet ?? { id: `bet${n}`, bestOf: 1 },
  lanes: [
    ...a.map((playerId, i) => ({ playerId, team: 'A', lane: LANES[i] })),
    ...b.map((playerId, i) => ({ playerId, team: 'B', lane: LANES[i] })),
  ],
})

const A = ['a1', 'a2', 'a3', 'a4', 'a5']
const B = ['b1', 'b2', 'b3', 'b4', 'b5']

describe('세트 내기', () => {
  const bo3 = { id: 'set1', bestOf: 3 as const }
  it('내기 아닌 판(이전 기록 포함)은 커피 없음', () => {
    expect(coffeeTransfers([match('A', A, B, 1, null)])).toHaveLength(0)
  })
  it('3판2선 — 1:0에선 아직 커피 없음, 2승 채우면 5잔', () => {
    const g1 = match('A', A, B, 1, bo3)
    expect(coffeeTransfers([g1])).toHaveLength(0)
    const g2 = match('B', A, B, 2, bo3)
    const g3 = match('B', A, B, 3, bo3)
    const t = coffeeTransfers([g1, g2, g3])
    expect(t).toHaveLength(5)
    expect(t.every((x) => x.to.startsWith('b') && x.matchId === g3.id)).toBe(true)
  })
  it('라인은 세트를 끝낸 판 기준(중간에 라인 바꿔도)', () => {
    const swapped = [A[1], A[0], ...A.slice(2)] // A팀 탑·정글 스왑
    const t = coffeeTransfers([match('A', A, B, 1, bo3), match('A', swapped, B, 2, bo3)])
    expect(t.find((x) => x.lane === 'TOP')).toMatchObject({ from: 'b1', to: 'a2' })
  })
  it('기록 안 함(NONE) 판은 승수에 안 들어감', () => {
    const t = coffeeTransfers([match('A', A, B, 1, bo3), match('NONE', A, B, 2, bo3)])
    expect(t).toHaveLength(0)
  })
  it('5판3선은 3승해야 끝', () => {
    const bo5 = { id: 'set5', bestOf: 5 as const }
    const games = [match('A', A, B, 1, bo5), match('A', A, B, 2, bo5)]
    expect(coffeeTransfers(games)).toHaveLength(0)
    expect(coffeeTransfers([...games, match('A', A, B, 3, bo5)])).toHaveLength(5)
  })
})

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
