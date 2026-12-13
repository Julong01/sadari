/**
 * 커피 내기 세트(단판 / 3판2선 / 5판3선) 진행 상황. 저장하지 않고 판 기록에서 계산한다.
 * "기록 안 함"(NONE)으로 남긴 판은 세트 승수에 안 들어간다 — 다시 하는 판으로 본다.
 */
import type { BestOf, MatchRecord } from '../../types'

export interface SeriesStatus {
  betId: string
  bestOf: BestOf
  wins: { A: number; B: number }
  /** 과반을 먼저 채운 팀. 아직이면 null(진행 중이거나 중단됨). */
  winner: 'A' | 'B' | null
  /** 세트를 끝낸 판 — 커피 라인 매칭 기준 */
  decider: MatchRecord | null
  games: MatchRecord[]
}

export const winsNeeded = (bestOf: BestOf) => Math.floor(bestOf / 2) + 1

/** 한 세트의 판들(시간순)을 훑어 승패를 센다. 과반을 채운 뒤의 판은 무시. */
export function seriesStatus(betId: string, bestOf: BestOf, games: MatchRecord[]): SeriesStatus {
  const sorted = [...games].sort((a, b) => a.createdAt - b.createdAt)
  const wins = { A: 0, B: 0 }
  let winner: 'A' | 'B' | null = null
  let decider: MatchRecord | null = null
  for (const g of sorted) {
    if (g.winner === 'NONE') continue
    wins[g.winner] += 1
    if (wins[g.winner] >= winsNeeded(bestOf)) {
      winner = g.winner
      decider = g
      break
    }
  }
  return { betId, bestOf, wins, winner, decider, games: sorted }
}

/** 판 기록 전체를 세트별로 묶는다. 내기 아닌 판은 빠진다. */
export function allSeries(matches: MatchRecord[]): SeriesStatus[] {
  const groups = new Map<string, MatchRecord[]>()
  const bestOf = new Map<string, BestOf>()
  for (const m of matches) {
    if (!m.bet) continue
    const list = groups.get(m.bet.id)
    if (list) list.push(m)
    else groups.set(m.bet.id, [m])
    bestOf.set(m.bet.id, m.bet.bestOf)
  }
  return [...groups].map(([id, games]) => seriesStatus(id, bestOf.get(id)!, games))
}

export function seriesScore(s: Pick<SeriesStatus, 'wins'>): string {
  return `A ${s.wins.A} : ${s.wins.B} B`
}
