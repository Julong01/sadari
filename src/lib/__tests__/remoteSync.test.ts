import { describe, expect, it } from 'vitest'
import { matchToRows, playerToRow, rowsToMatch, rowToPlayer } from '../remoteSync'
import type { MatchRecord, Player } from '../../types'

const CREW = 'crew-1'

const player: Player = {
  id: 'p1',
  name: '김주영',
  origin: 'crew',
  tier: 'DIAMOND',
  division: 2,
  possibleLanes: ['MID', 'TOP'],
  mainChampions: ['아리', '럭스'],
  manualScore: 50,
  active: true,
}

function fiveVFive(): MatchRecord {
  const lanes: MatchRecord['lanes'] = []
  const champions: MatchRecord['champions'] = []
  const positions = ['TOP', 'JUG', 'MID', 'ADC', 'SUP'] as const
  for (const team of ['A', 'B'] as const) {
    for (const lane of positions) {
      const playerId = `${team}-${lane}`
      lanes.push({ playerId, team, lane })
      champions.push({ playerId, champion: `챔프-${playerId}` })
    }
  }
  return { id: 'm1', draftId: 'd1', createdAt: 1700000000000, winner: 'A', lanes, champions }
}

describe('remoteSync — player 매핑', () => {
  it('행으로 바꿨다가 되돌리면 원래 값과 같다(칼럼명만 스네이크케이스)', () => {
    const row = playerToRow(player, CREW)
    expect(row.crew_id).toBe(CREW)
    expect(row.possible_lanes).toEqual(['MID', 'TOP'])
    expect(row.origin).toBe('crew')
    expect(rowToPlayer(row)).toEqual(player)
  })

  it('origin 컬럼이 없던 옛 행은 크루 고정 멤버로 취급한다', () => {
    const row = playerToRow(player, CREW)
    const legacyRow = { ...row, origin: undefined as unknown as string }
    expect(rowToPlayer(legacyRow)).toEqual(player)
  })

  it('게스트로 저장하면 게스트로 되돌아온다', () => {
    const guest: Player = { ...player, id: 'p2', origin: 'guest' }
    const row = playerToRow(guest, CREW)
    expect(rowToPlayer(row)).toEqual(guest)
  })
})

describe('remoteSync — match 매핑', () => {
  it('5v5(슬롯 10개)가 온전히 채워진 판만 행으로 만든다', () => {
    const rows = matchToRows(fiveVFive(), CREW)
    expect(rows).not.toBeNull()
    expect(rows!.slots).toHaveLength(10)
    expect(rows!.match.winner).toBe('A')
  })

  it('팀/라인이 비어 있는 캐주얼 판은 null — 로컬에만 남긴다', () => {
    const casual: MatchRecord = {
      id: 'm2',
      draftId: 'd2',
      createdAt: 1700000000000,
      winner: 'NONE',
      lanes: [{ playerId: 'p1', team: null, lane: null }],
      champions: [],
    }
    expect(matchToRows(casual, CREW)).toBeNull()
  })

  it('행 → MatchRecord로 되돌리면 팀/라인/챔프가 그대로 복원된다', () => {
    const original = fiveVFive()
    const rows = matchToRows(original, CREW)!
    const restored = rowsToMatch(rows.match, rows.slots)
    expect(restored.winner).toBe('A')
    expect(restored.createdAt).toBe(original.createdAt)
    expect(restored.lanes).toHaveLength(10)
    expect(restored.champions).toHaveLength(10)
    expect(restored.lanes.find((l) => l.playerId === 'A-MID')).toEqual({
      playerId: 'A-MID', team: 'A', lane: 'MID',
    })
  })

  it('무승부(기록 안 함)는 winner를 null 행으로 저장했다가 NONE으로 되돌아온다', () => {
    const m = { ...fiveVFive(), winner: 'NONE' as const }
    const rows = matchToRows(m, CREW)!
    expect(rows.match.winner).toBeNull()
    expect(rowsToMatch(rows.match, rows.slots).winner).toBe('NONE')
  })
})
