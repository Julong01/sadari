import { LANES, type Lane, type MatchRecord, type Player } from '../types'

export interface LaneDistribution {
  counts: Record<Lane, number>
  total: number
  /** 균등 배정이었다면 기대되는 횟수 */
  expected: number
  /** 기대 대비 가장 많이 걸린 라인. 표본이 적으면 null */
  skewLane: Lane | null
  /** 기대 대비 초과 비율(%) — +50 이면 기대보다 1.5배 */
  skewPct: number
}

export function laneDistribution(playerId: string, matches: MatchRecord[]): LaneDistribution {
  const counts = Object.fromEntries(LANES.map((l) => [l, 0])) as Record<Lane, number>
  let total = 0
  for (const m of matches) {
    for (const row of m.lanes) {
      if (row.playerId === playerId && row.lane) {
        counts[row.lane] += 1
        total += 1
      }
    }
  }
  const expected = total / LANES.length

  // 표본이 라인 수의 2배도 안 되면 편향을 말할 수 없다. 10판은 돌아야 의미가 생긴다.
  if (total < LANES.length * 2 || expected === 0) {
    return { counts, total, expected, skewLane: null, skewPct: 0 }
  }

  let skewLane: Lane = LANES[0]
  for (const lane of LANES) if (counts[lane] > counts[skewLane]) skewLane = lane
  const skewPct = ((counts[skewLane] - expected) / expected) * 100

  // 기대치보다 30% 이상 많을 때만 "쏠렸다"고 말한다.
  return { counts, total, expected, skewLane: skewPct >= 30 ? skewLane : null, skewPct }
}

export interface WinRecord {
  wins: number
  losses: number
  total: number
  rate: number
}

export function winRecord(playerId: string, matches: MatchRecord[]): WinRecord {
  let wins = 0
  let losses = 0
  for (const m of matches) {
    if (m.winner === 'NONE') continue
    const row = m.lanes.find((l) => l.playerId === playerId)
    if (!row || !row.team) continue
    if (row.team === m.winner) wins += 1
    else losses += 1
  }
  const total = wins + losses
  return { wins, losses, total, rate: total ? (wins / total) * 100 : 0 }
}

/** 피어리스: 이 플레이어가 이미 쓴 챔프 목록(중복 제거). */
export function usedChampions(playerId: string, matches: MatchRecord[]): string[] {
  const set = new Set<string>()
  for (const m of matches) {
    for (const c of m.champions) {
      if (c.playerId === playerId && c.champion.trim()) set.add(c.champion.trim())
    }
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'ko'))
}

/** 세션(선택한 판들) 전체에서 쓰인 챔프 — 팀 단위 피어리스용. */
export function usedChampionsAll(matches: MatchRecord[]): string[] {
  const set = new Set<string>()
  for (const m of matches) {
    for (const c of m.champions) if (c.champion.trim()) set.add(c.champion.trim())
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'ko'))
}

export function playerById(players: Player[], id: string): Player | undefined {
  return players.find((p) => p.id === id)
}
