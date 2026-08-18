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

export interface ChampRecord {
  champion: string
  wins: number
  losses: number
  total: number
  rate: number
}

/**
 * 챔프별 승률. 챔프 선택 화면의 참고 정보용이라 표본 임계값을 두지 않는다
 * — "3판이라 못 믿는다"는 판단은 보는 사람 몫으로 남긴다.
 * 게임 수 내림차순, 동률이면 승률 내림차순으로 정렬한다(가장 많이 쓴 챔프가 위로).
 */
export function champRecords(playerId: string, matches: MatchRecord[]): ChampRecord[] {
  const acc = new Map<string, { wins: number; losses: number }>()
  for (const m of matches) {
    if (m.winner === 'NONE') continue
    const laneRow = m.lanes.find((l) => l.playerId === playerId)
    if (!laneRow || !laneRow.team) continue
    const champ = m.champions.find((c) => c.playerId === playerId)?.champion.trim()
    if (!champ) continue
    const rec = acc.get(champ) ?? { wins: 0, losses: 0 }
    if (laneRow.team === m.winner) rec.wins += 1
    else rec.losses += 1
    acc.set(champ, rec)
  }
  return [...acc.entries()]
    .map(([champion, { wins, losses }]) => ({
      champion,
      wins,
      losses,
      total: wins + losses,
      rate: (wins / (wins + losses)) * 100,
    }))
    .sort((a, b) => b.total - a.total || b.rate - a.rate)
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

/** 로컬 타임존 기준 YYYY-MM-DD. 달력·세션은 전부 이 키로 판을 묶는다. */
export function dateKey(ts: number): string {
  const d = new Date(ts)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export interface ChampPickCount {
  champion: string
  count: number
}

/** 전체 기록에서 가장 많이 픽힌 챔프 — 개인 승률과 별개로 "요즘 유행"을 보는 용도. */
export function champPickCounts(matches: MatchRecord[]): ChampPickCount[] {
  const acc = new Map<string, number>()
  for (const m of matches) {
    for (const c of m.champions) {
      const champ = c.champion.trim()
      if (!champ) continue
      acc.set(champ, (acc.get(champ) ?? 0) + 1)
    }
  }
  return [...acc.entries()]
    .map(([champion, count]) => ({ champion, count }))
    .sort((a, b) => b.count - a.count)
}

export interface StreakRecord {
  playerId: string
  longestWinStreak: number
  longestLossStreak: number
}

/**
 * 역대 최다 연승·연패. 세션 단위가 아니라 전체 기간 누적으로 본다 —
 * 대시보드는 "역대 기록판"이지 "지금 이 세션 스트릭"이 아니다.
 */
export function longestStreaks(matches: MatchRecord[]): StreakRecord[] {
  const byPlayer = new Map<string, MatchRecord[]>()
  for (const m of matches) {
    if (m.winner === 'NONE') continue
    for (const row of m.lanes) {
      if (!row.team) continue
      const list = byPlayer.get(row.playerId)
      if (list) list.push(m)
      else byPlayer.set(row.playerId, [m])
    }
  }

  const records: StreakRecord[] = []
  for (const [playerId, list] of byPlayer) {
    const sorted = [...list].sort((a, b) => a.createdAt - b.createdAt)
    let curWin = 0
    let curLoss = 0
    let bestWin = 0
    let bestLoss = 0
    for (const m of sorted) {
      const row = m.lanes.find((l) => l.playerId === playerId)!
      if (row.team === m.winner) {
        curWin += 1
        curLoss = 0
      } else {
        curLoss += 1
        curWin = 0
      }
      bestWin = Math.max(bestWin, curWin)
      bestLoss = Math.max(bestLoss, curLoss)
    }
    records.push({ playerId, longestWinStreak: bestWin, longestLossStreak: bestLoss })
  }
  return records
}
