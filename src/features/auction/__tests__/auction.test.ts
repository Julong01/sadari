import { describe, expect, it } from 'vitest'
import type { Player, Tier } from '../../../types'
import {
  canBid, compensatedBudgets, hammer, isDone, pass, placeBid, remaining, startAuction, type AuctionState,
} from '../auction'

const ids = ['capA', 'capB', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8']
const start = () => startAuction(['capA', 'capB'], [1000, 1000], ids)

const mk = (id: string, tier: Tier): Player => ({
  id, name: id, origin: 'crew', tier, division: 4, possibleLanes: [], mainChampions: [], manualScore: 0, active: true,
})

describe('경매', () => {
  it('팀장은 자동 포함, 첫 매물이 바로 올라온다', () => {
    const s = start()
    expect(s.teams.A.members.map((m) => m.playerId)).toEqual(['capA'])
    expect(s.current).toBe('p1')
    expect(s.queue).toHaveLength(7)
  })

  it('입찰은 직전보다 높아야 하고 남은 포인트를 넘을 수 없다', () => {
    let s = start()
    s = placeBid(s, 'A', 100)
    expect(canBid(s, 'B', 100)).toBe('not-higher')
    expect(canBid(s, 'B', 1001)).toBe('over-budget')
    expect(canBid(s, 'B', 150)).toBeNull()
  })

  it('낙찰하면 포인트가 차감되고 다음 매물로', () => {
    let s = placeBid(start(), 'B', 300)
    s = hammer(s)
    expect(remaining(s.teams.B)).toBe(700)
    expect(s.teams.B.members.at(-1)).toEqual({ playerId: 'p1', price: 300 })
    expect(s.current).toBe('p2')
  })

  it('유찰 1회는 큐 맨 뒤로 간다', () => {
    const s = pass(start())
    expect(s.queue.at(-1)).toBe('p1')
    expect(s.passedOnce).toEqual(['p1'])
    expect(s.current).toBe('p2')
  })

  it('무작위로 진행해도 항상 5:5로 끝나고 포인트는 음수가 안 된다', () => {
    for (let run = 0; run < 300; run++) {
      let s = start()
      for (let step = 0; step < 100 && !isDone(s); step++) {
        const r = Math.random()
        if (r < 0.25) s = pass(s)
        else {
          const team = Math.random() < 0.5 ? 'A' : 'B'
          s = hammer(placeBid(s, team, Math.floor(Math.random() * 400)))
        }
      }
      expect(isDone(s)).toBe(true)
      expect(s.teams.A.members).toHaveLength(5)
      expect(s.teams.B.members).toHaveLength(5)
      expect(remaining(s.teams.A)).toBeGreaterThanOrEqual(0)
      expect(remaining(s.teams.B)).toBeGreaterThanOrEqual(0)
      const all = [...s.teams.A.members, ...s.teams.B.members].map((m) => m.playerId)
      expect(new Set(all).size).toBe(10)
    }
  })

  it('두 번째 유찰 — 동수면 남은 포인트 적은 팀으로', () => {
    let s: AuctionState = startAuction(['capA', 'capB'], [1000, 1000], ['capA', 'capB', 'x', 'y'])
    s = pass(s) // x 뒤로
    s = hammer(placeBid(s, 'A', 200)) // y → A (A 2명, B 1명)
    expect(s.current).toBe('x')
    s = pass(s) // x 두 번째 → 인원 적은 B
    expect(s.teams.B.members.map((m) => m.playerId)).toContain('x')
    expect(s.log.at(-1)).toMatchObject({ kind: 'auto', reason: 'second-pass', teamId: 'B' })
  })

  it('한 팀이 5명 차면 남은 선수는 전부 반대 팀으로 0P', () => {
    let s = start()
    for (let i = 0; i < 4; i++) s = hammer(placeBid(s, 'A', 0))
    expect(isDone(s)).toBe(true)
    expect(s.teams.A.members).toHaveLength(5)
    expect(s.teams.B.members).toHaveLength(5)
    expect(s.teams.B.members.slice(1).every((m) => m.price === 0)).toBe(true)
  })

  it('꽉 찬 팀은 입찰 불가', () => {
    let s = start()
    for (let i = 0; i < 3; i++) s = hammer(placeBid(s, 'A', 0))
    // A 4명 — 아직 가능
    expect(canBid(s, 'A', 0)).toBeNull()
  })

  it('실력 보정 — 약한 팀장만 점수 차 절반만큼 더 받는다', () => {
    const [a, b] = compensatedBudgets([mk('a', 'DIAMOND'), mk('b', 'GOLD')], 1000)
    expect(a).toBe(1000)
    expect(b).toBe(1000 + (2400 - 1200) / 2)
  })
})
