/**
 * AI 분석에 보낼 "이번 판 컨텍스트". 필요한 숫자만 추려 보낸다 — 경기 원본 전체를
 * 넘기면 토큰만 늘고 판단은 안 좋아진다. 이름·숫자만 들어가고 크루 코드 같은 건 없다.
 */
import type { ChampionInfo } from '../../lib/champions'
import { effectiveScore, formatTier } from '../../lib/scoring'
import { champRecords, winRecord } from '../../lib/stats'
import type { Lane, MatchRecord, Player } from '../../types'
import type { AiMatchInput, AiPlayerContext } from '../../../server/ai'
import { riotStats } from '../riot/riot'

export interface ContextPair {
  lane: Lane | null
  a: Player
  b: Player
  aChampion: string
  bChampion: string
}

function playerContext(
  player: Player,
  lane: Lane | null,
  champion: string,
  matches: MatchRecord[],
  champions: ChampionInfo[],
): AiPlayerContext {
  const win = winRecord(player.id, matches)
  let laneGames = 0
  let laneWins = 0
  for (const m of matches) {
    if (m.winner === 'NONE') continue
    const row = m.lanes.find((l) => l.playerId === player.id)
    if (!row || row.lane !== lane) continue
    laneGames += 1
    if (row.team === m.winner) laneWins += 1
  }
  const champ = champRecords(player.id, matches).find((c) => c.champion === champion)
  const stats = riotStats(player.riot)
  const champId = champions.find((c) => c.name === champion)?.id
  const rank = player.riot?.rank
  return {
    lane: lane ?? '',
    name: player.name,
    tier: formatTier(player),
    score: Math.round(effectiveScore(player, lane)),
    champion,
    possibleLanes: player.possibleLanes,
    internal: {
      games: win.total,
      wins: win.wins,
      laneGames,
      laneWins,
      champGames: champ?.total ?? 0,
      champWins: champ?.wins ?? 0,
    },
    ...(stats
      ? {
          ranked: {
            soloTier: rank ? `${rank.tier} ${rank.division} ${rank.lp}LP` : null,
            recentGames: stats.games,
            recentWins: stats.wins,
            kda: stats.kda,
            mainLanes: stats.lanes.slice(0, 2).map((l) => l.lane),
            champGames: stats.champions.find((c) => c.id === champId)?.games ?? 0,
          },
        }
      : {}),
  }
}

export function buildMatchContext(
  pairs: ContextPair[],
  teamLabels: [string, string],
  matches: MatchRecord[],
  champions: ChampionInfo[],
): AiMatchInput {
  return {
    teams: [
      { name: teamLabels[0], players: pairs.map((p) => playerContext(p.a, p.lane, p.aChampion, matches, champions)) },
      { name: teamLabels[1], players: pairs.map((p) => playerContext(p.b, p.lane, p.bChampion, matches, champions)) },
    ],
  }
}
