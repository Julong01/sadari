import { describe, expect, it } from 'vitest'
import { planQuickAdd, playerFromRiotId } from '../quickAdd'
import type { RiotSnapshot } from '../../riot/riot'
import type { Player } from '../../../types'

const match = (championId: string, lane: string) => ({
  matchId: championId + lane + Math.random(),
  endedAt: 0,
  durationSec: 1800,
  championId,
  lane,
  win: true,
  kills: 1,
  deaths: 1,
  assists: 1,
  damageShare: 0.2,
  csPerMin: 7,
})

describe('playerFromRiotId', () => {
  it('형식이 틀리면 null', () => {
    expect(playerFromRiotId('태그없음', 'x')).toBeNull()
    expect(playerFromRiotId('이름#', 'x')).toBeNull()
  })

  it('스냅샷 없으면 이름만 채우고 기본값', () => {
    const p = playerFromRiotId(' Hide on bush #KR1 ', 'id1')!
    expect(p.name).toBe('Hide on bush')
    expect(p.riotId).toBe('Hide on bush#KR1')
    expect(p.tier).toBe('GOLD')
    expect(p.possibleLanes).toEqual(['MID'])
    expect(p.origin).toBe('crew')
  })

  it('스냅샷이 있으면 티어·상위 라인 2개·주챔 3개(한글명)', () => {
    const snap: RiotSnapshot = {
      riotId: 'Faker#KR1',
      puuid: 'p',
      fetchedAt: 1,
      rank: { tier: 'DIAMOND', division: 2, lp: 10, wins: 1, losses: 1 },
      matches: [
        match('Ahri', 'MID'), match('Ahri', 'MID'), match('Azir', 'MID'),
        match('LeeSin', 'JUG'), match('Orianna', 'MID'), match('Ahri', 'JUG'),
      ],
    }
    const names: Record<string, string> = { Ahri: '아리', Azir: '아지르', LeeSin: '리 신', Orianna: '오리아나' }
    const p = playerFromRiotId('faker#kr1', 'id', snap, (id) => names[id] ?? id)!
    expect(p.riotId).toBe('Faker#KR1')
    expect(p.tier).toBe('DIAMOND')
    expect(p.division).toBe(2)
    expect(p.possibleLanes).toEqual(['MID', 'JUG'])
    expect(p.mainChampions[0]).toBe('아리')
    expect(p.mainChampions).toHaveLength(3)
  })
})

describe('planQuickAdd', () => {
  const roster = [
    { id: 'a', name: '철수', riotId: 'Cheolsu#KR1' },
    { id: 'b', name: '영희' },
  ] as Player[]

  it('같은 Riot ID(대소문자 무시)는 exists', () => {
    expect(planQuickAdd(roster, 'cheolsu#kr1')).toMatchObject({ kind: 'exists', player: { id: 'a' } })
  })
  it('Riot ID 없는 같은 이름 멤버엔 붙인다(attach)', () => {
    expect(planQuickAdd(roster, '영희#KR9')).toMatchObject({ kind: 'attach', player: { id: 'b' } })
  })
  it('같은 이름에 다른 Riot ID가 있으면 conflict', () => {
    expect(planQuickAdd(roster, '철수#KR2')).toMatchObject({ kind: 'conflict', player: { id: 'a' } })
  })
  it('새 사람은 new', () => {
    expect(planQuickAdd(roster, '민수#KR1').kind).toBe('new')
  })
})
