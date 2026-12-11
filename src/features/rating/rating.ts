/**
 * 보정 점수 — 티어(정적) 위에 "실제로 어떻게 하고 있나"를 얹는다. 두 갈래:
 *
 * 1) 내전 Elo — 앱에 쌓인 내전 승패로 계산. 상대 팀이 강했는데 이기면 많이 오르고,
 *    약한 팀에게 지면 많이 깎인다(팀 실효 점수 합으로 기대 승률을 잡는다). 판 순서대로
 *    누적하니 최근 흐름이 반영된다. 표본이 적을 땐 크게 흔들리지 않게 K를 낮게 시작.
 * 2) 솔랭 폼 — Riot에서 가져온 최근 솔로랭크 N판의 승률·KDA. 티어는 시즌 내내
 *    늦게 움직이니 "요즘 폼"만 작게(±150) 반영한다.
 *
 * 둘 다 Player에 저장하지 않고 매번 계산한다(원천 데이터가 바뀌면 자동 반영).
 */
import { tierScore } from '../../lib/scoring'
import type { MatchRecord, Player } from '../../types'
import type { RiotSnapshot } from '../../../server/riot'

export interface RatingOptions {
  internal: boolean
  riotForm: boolean
}

export const DEFAULT_RATING_OPTIONS: RatingOptions = { internal: true, riotForm: true }

export interface RatingBreakdown {
  internal: number
  internalGames: number
  riotForm: number
  total: number
}

/** 팀 1인 평균 점수 차 → 기대 승률. 평균 400점(=한 티어) 차이면 약 76%. */
function expected(avgA: number, avgB: number): number {
  return 1 / (1 + 10 ** ((avgB - avgA) / 800))
}

const K_BASE = 60
const INTERNAL_CAP = 400

/**
 * 내전 Elo 보정치. 반환값은 tierScore 단위(1티어=400)로 더해진다.
 * 인원수가 달라도(드물게 5:5가 아닌 판) 비교되게 팀 합이 아니라 1인 평균으로 본다.
 */
export function internalRatings(players: Player[], matches: MatchRecord[]): Map<string, { adj: number; games: number }> {
  const byId = new Map(players.map((p) => [p.id, p]))
  const adj = new Map<string, number>()
  const games = new Map<string, number>()
  const base = (id: string) => {
    const p = byId.get(id)
    return p ? tierScore(p.tier, p.division) + p.manualScore : 1200
  }

  const ordered = [...matches].filter((m) => m.winner !== 'NONE').sort((a, b) => a.createdAt - b.createdAt)
  for (const m of ordered) {
    const sides = { A: [] as string[], B: [] as string[] }
    for (const l of m.lanes) {
      if (l.team === 'A' || l.team === 'B') sides[l.team].push(l.playerId)
    }
    if (sides.A.length === 0 || sides.B.length === 0) continue
    const avg = (ids: string[]) => ids.reduce((s, id) => s + base(id) + (adj.get(id) ?? 0), 0) / ids.length
    const eA = expected(avg(sides.A), avg(sides.B))
    for (const team of ['A', 'B'] as const) {
      const won = m.winner === team ? 1 : 0
      const e = team === 'A' ? eA : 1 - eA
      for (const id of sides[team]) {
        const n = games.get(id) ?? 0
        // 처음 몇 판은 K를 낮게 — 한 판 이겼다고 반 티어 뛰지 않게.
        const k = K_BASE * Math.min(1, (n + 1) / 5)
        const next = (adj.get(id) ?? 0) + k * (won - e)
        adj.set(id, Math.max(-INTERNAL_CAP, Math.min(INTERNAL_CAP, next)))
        games.set(id, n + 1)
      }
    }
  }

  const out = new Map<string, { adj: number; games: number }>()
  for (const p of players) out.set(p.id, { adj: Math.round(adj.get(p.id) ?? 0), games: games.get(p.id) ?? 0 })
  return out
}

export interface RiotFormSummary {
  games: number
  wins: number
  kda: number
}

export function summarizeRiot(snapshot: RiotSnapshot | undefined): RiotFormSummary | null {
  if (!snapshot || snapshot.matches.length === 0) return null
  const ms = snapshot.matches
  const wins = ms.filter((m) => m.win).length
  const k = ms.reduce((s, m) => s + m.kills, 0)
  const d = ms.reduce((s, m) => s + m.deaths, 0)
  const a = ms.reduce((s, m) => s + m.assists, 0)
  return { games: ms.length, wins, kda: Math.round(((k + a) / Math.max(1, d)) * 100) / 100 }
}

/** 솔랭 최근 폼 보정. 5판 미만이면 0. 승률 ±100, KDA ±50, 합 ±150. */
export function riotFormAdj(snapshot: RiotSnapshot | undefined): number {
  const s = summarizeRiot(snapshot)
  if (!s || s.games < 5) return 0
  const wr = Math.max(-100, Math.min(100, (s.wins / s.games - 0.5) * 400))
  const kda = Math.max(-50, Math.min(50, (s.kda - 2.5) * 20))
  return Math.round(wr + kda)
}

export function ratingBreakdowns(
  players: Player[],
  matches: MatchRecord[],
  options: RatingOptions,
): Map<string, RatingBreakdown> {
  const internal = options.internal ? internalRatings(players, matches) : null
  const out = new Map<string, RatingBreakdown>()
  for (const p of players) {
    const i = internal?.get(p.id) ?? { adj: 0, games: 0 }
    const f = options.riotForm ? riotFormAdj(p.riot) : 0
    out.set(p.id, { internal: i.adj, internalGames: i.games, riotForm: f, total: i.adj + f })
  }
  return out
}

/** 팀 편성 파이프라인에 넘길 선수 목록 — ratingAdj만 채운 사본(원본 state는 안 건드림). */
export function withRatings(players: Player[], breakdowns: Map<string, RatingBreakdown>): Player[] {
  return players.map((p) => ({ ...p, ratingAdj: breakdowns.get(p.id)?.total ?? 0 }))
}
