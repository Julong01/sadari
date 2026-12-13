import { parseRiotId } from '../../../server/riot'
import { rankToTier, riotStats, type RiotSnapshot } from '../riot/riot'
import type { Lane, Player } from '../../types'

/**
 * "롤 닉(이름#태그)만 넣으면 멤버 하나 완성" — 로그인/자가등록 대신 누구든 친구를
 * 명단에 바로 넣는다. 솔랭 스냅샷이 있으면 티어·많이 간 라인·주챔을 채우고,
 * 없으면(키 미설정·언랭·조회 실패) 이름만 넣고 나머지는 기본값으로 둔다.
 */
export function playerFromRiotId(
  input: string,
  id: string,
  snapshot?: RiotSnapshot,
  /** Data Dragon id → 한글명. 주챔은 한글명으로 저장한다(ChampionPicker와 같은 형식). */
  championName: (ddId: string) => string = (x) => x,
): Player | null {
  const parsed = parseRiotId(input)
  if (!parsed) return null
  const riotId = snapshot?.riotId ?? `${parsed.gameName}#${parsed.tagLine}`
  const tier = rankToTier(snapshot)
  const stats = riotStats(snapshot)
  const lanes: Lane[] = stats ? stats.lanes.slice(0, 2).map((l) => l.lane) : []
  return {
    id,
    name: parsed.gameName,
    origin: 'crew',
    tier: tier?.tier ?? 'GOLD',
    division: tier?.division ?? 4,
    possibleLanes: lanes.length > 0 ? lanes : ['MID'],
    mainChampions: stats ? stats.champions.slice(0, 3).map((c) => championName(c.id)) : [],
    manualScore: 0,
    active: true,
    riotId,
    riot: snapshot,
  }
}

/** 같은 Riot ID나 같은 이름이 이미 명단에 있는지 — 중복 추가 방지. */
export function findDuplicate(players: Player[], input: string): Player | undefined {
  const parsed = parseRiotId(input)
  if (!parsed) return undefined
  const rid = `${parsed.gameName}#${parsed.tagLine}`.toLowerCase()
  const name = parsed.gameName.toLowerCase()
  return players.find((p) => p.riotId?.toLowerCase() === rid || p.name.toLowerCase() === name)
}
