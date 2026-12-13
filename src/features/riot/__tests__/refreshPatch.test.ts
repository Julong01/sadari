import { describe, expect, it } from 'vitest'
import { refreshPatch, type RiotSnapshot } from '../riot'
import type { Player } from '../../../types'

const player = { id: 'a', name: '철수', tier: 'GOLD', division: 4, riotId: 'Cheolsu#KR1' } as Player
const snap = (rank: RiotSnapshot['rank']): RiotSnapshot => ({ riotId: 'Cheolsu#KR1', puuid: 'p', fetchedAt: 1, rank, matches: [] })

describe('refreshPatch', () => {
  it('솔랭 티어가 있으면 티어까지 바꾼다', () => {
    const { patch, tierChanged } = refreshPatch(player, snap({ tier: 'PLATINUM', division: 2, lp: 0, wins: 1, losses: 1 }))
    expect(patch.tier).toBe('PLATINUM')
    expect(patch.division).toBe(2)
    expect(tierChanged).toBe(true)
  })
  it('같은 티어면 tierChanged=false', () => {
    expect(refreshPatch(player, snap({ tier: 'GOLD', division: 4, lp: 0, wins: 1, losses: 1 })).tierChanged).toBe(false)
  })
  it('언랭이면 손으로 넣은 티어를 안 건드린다', () => {
    const { patch, tierChanged } = refreshPatch(player, snap(null))
    expect(patch.tier).toBeUndefined()
    expect(patch.riot?.rank).toBeNull()
    expect(tierChanged).toBe(false)
  })
})
