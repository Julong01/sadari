import { postApi } from '../../lib/api'
import { TIERS, type Division, type Lane, type Player, type Tier } from '../../types'
import type { RiotSnapshot } from '../../../server/riot'

export type { RiotSnapshot }

export async function fetchRiotSnapshot(riotId: string) {
  return postApi<{ snapshot: RiotSnapshot }>('riot', { riotId })
}

/** 솔랭 티어를 앱 티어로. 언랭이거나 모르는 값이면 null. */
export function rankToTier(snapshot: RiotSnapshot | undefined): { tier: Tier; division: Division } | null {
  const rank = snapshot?.rank
  if (!rank) return null
  const tier = rank.tier.toUpperCase() as Tier
  if (!TIERS.includes(tier)) return null
  return { tier, division: rank.division }
}

export interface RiotStats {
  games: number
  wins: number
  kda: number
  /** 많이 간 라인 순 */
  lanes: { lane: Lane; games: number }[]
  /** 많이 한 챔프 순 (Data Dragon id) */
  champions: { id: string; games: number; wins: number }[]
}

export function riotStats(snapshot: RiotSnapshot | undefined): RiotStats | null {
  if (!snapshot || snapshot.matches.length === 0) return null
  const ms = snapshot.matches
  const laneCount = new Map<Lane, number>()
  const champ = new Map<string, { games: number; wins: number }>()
  let k = 0
  let d = 0
  let a = 0
  for (const m of ms) {
    if (m.lane) laneCount.set(m.lane as Lane, (laneCount.get(m.lane as Lane) ?? 0) + 1)
    const c = champ.get(m.championId) ?? { games: 0, wins: 0 }
    champ.set(m.championId, { games: c.games + 1, wins: c.wins + (m.win ? 1 : 0) })
    k += m.kills
    d += m.deaths
    a += m.assists
  }
  return {
    games: ms.length,
    wins: ms.filter((m) => m.win).length,
    kda: Math.round(((k + a) / Math.max(1, d)) * 100) / 100,
    lanes: [...laneCount].map(([lane, games]) => ({ lane, games })).sort((x, y) => y.games - x.games),
    champions: [...champ].map(([id, v]) => ({ id, ...v })).sort((x, y) => y.games - x.games),
  }
}

/** 갱신 간격 가드 — 개발 키 한도가 빡빡해서 방금 받은 걸 또 받지 않는다. */
export const RIOT_REFRESH_COOLDOWN_MS = 5 * 60 * 1000

export function canRefresh(player: Player, now = Date.now()): boolean {
  return !!player.riotId && (!player.riot || now - player.riot.fetchedAt > RIOT_REFRESH_COOLDOWN_MS)
}

/**
 * 전적 갱신 결과를 멤버에 반영할 패치. 솔랭 티어가 있으면 티어까지 같이 바꾼다
 * (갱신 = 최신 티어 적용). 언랭이면 손으로 넣어둔 티어를 건드리지 않는다.
 */
export function refreshPatch(player: Player, snapshot: RiotSnapshot): { patch: Partial<Player>; tierChanged: boolean } {
  const solo = rankToTier(snapshot)
  const tierChanged = !!solo && (solo.tier !== player.tier || solo.division !== player.division)
  return {
    patch: { riot: snapshot, riotId: snapshot.riotId, ...(solo ? { tier: solo.tier, division: solo.division } : {}) },
    tierChanged,
  }
}
