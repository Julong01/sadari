/**
 * 커피 내기 — "커피 내기"로 체크하고 친 세트(단판 / 3판2선 / 5판3선)가 끝나면, 진 팀의
 * 각 라인이 이긴 팀 같은 라인에게 커피 1잔(세트당 5잔). 라인은 세트를 끝낸 판 기준.
 *
 * 따로 저장하지 않고 판 기록(MatchRecord.bet)에서 매번 계산한다. 내기로 체크 안 한 판,
 * 끝나지 않은(중단된) 세트, 이 기능 전에 기록된 판은 커피가 오가지 않는다.
 */
import { dateKey } from '../../lib/stats'
import { LANES, type Lane, type MatchRecord } from '../../types'
import { allSeries } from './series'

export interface CoffeeTransfer {
  /** 세트를 끝낸 판 id */
  matchId: string
  /** 세트 id */
  betId: string
  at: number
  lane: Lane
  /** 사는 사람(진 쪽) */
  from: string
  /** 받는 사람(이긴 쪽) */
  to: string
}

export function coffeeTransfers(matches: MatchRecord[]): CoffeeTransfer[] {
  const out: CoffeeTransfer[] = []
  for (const s of allSeries(matches)) {
    const m = s.decider
    if (!m || !s.winner) continue
    for (const lane of LANES) {
      const winner = m.lanes.find((l) => l.lane === lane && l.team === s.winner)
      const loser = m.lanes.find((l) => l.lane === lane && l.team && l.team !== s.winner)
      if (!winner || !loser || winner.playerId === loser.playerId) continue
      out.push({ matchId: m.id, betId: s.betId, at: m.createdAt, lane, from: loser.playerId, to: winner.playerId })
    }
  }
  return out.sort((a, b) => a.at - b.at)
}

export type CoffeePeriod = 'all' | 'month' | 'week' | 'today'

export const PERIOD_LABEL: Record<CoffeePeriod, string> = {
  all: '전체',
  month: '이번 달',
  week: '최근 7일',
  today: '오늘',
}

export function inPeriod(at: number, period: CoffeePeriod, now = Date.now()): boolean {
  if (period === 'all') return true
  if (period === 'today') return dateKey(at) === dateKey(now)
  if (period === 'week') return now - at <= 7 * 86400_000
  const a = new Date(at)
  const n = new Date(now)
  return a.getFullYear() === n.getFullYear() && a.getMonth() === n.getMonth()
}

export interface PersonCoffee {
  playerId: string
  given: number
  received: number
  /** 받은 − 산. +면 커피 부자, −면 커피 빚 */
  net: number
}

/** 개인별 산/받은 잔 수. 순이익(net) 높은 순, 같으면 받은 순. */
export function personTotals(transfers: CoffeeTransfer[]): PersonCoffee[] {
  const acc = new Map<string, PersonCoffee>()
  const get = (id: string) => {
    let p = acc.get(id)
    if (!p) acc.set(id, (p = { playerId: id, given: 0, received: 0, net: 0 }))
    return p
  }
  for (const t of transfers) {
    get(t.from).given += 1
    get(t.to).received += 1
  }
  for (const p of acc.values()) p.net = p.received - p.given
  return [...acc.values()].sort((a, b) => b.net - a.net || b.received - a.received)
}

export interface CoffeeRoute {
  from: string
  to: string
  count: number
  /** 반대 방향(to → from)으로 간 잔 수 — "갚은" 정도 */
  back: number
}

/** "누가 누구에게 제일 많이 샀나" — 방향 있는 쌍. 많이 간 순. */
export function topRoutes(transfers: CoffeeTransfer[]): CoffeeRoute[] {
  const count = new Map<string, number>()
  const key = (a: string, b: string) => `${a}\u0000${b}`
  for (const t of transfers) count.set(key(t.from, t.to), (count.get(key(t.from, t.to)) ?? 0) + 1)
  return [...count.entries()]
    .map(([k, n]) => {
      const [from, to] = k.split('\u0000')
      return { from, to, count: n, back: count.get(key(to, from)) ?? 0 }
    })
    .sort((a, b) => b.count - a.count || (b.count - b.back) - (a.count - a.back))
}

export interface CoffeeBalance {
  otherId: string
  /** 내가 그 사람에게 산 잔 */
  iGave: number
  /** 그 사람이 나에게 산 잔 */
  iGot: number
  /** iGot − iGave. +면 그 사람이 나에게 빚, −면 내가 빚 */
  net: number
}

/** 한 사람 기준 1:1 장부. 빚이 큰 순(절댓값). */
export function balancesFor(playerId: string, transfers: CoffeeTransfer[]): CoffeeBalance[] {
  const acc = new Map<string, CoffeeBalance>()
  const get = (id: string) => {
    let b = acc.get(id)
    if (!b) acc.set(id, (b = { otherId: id, iGave: 0, iGot: 0, net: 0 }))
    return b
  }
  for (const t of transfers) {
    if (t.from === playerId) get(t.to).iGave += 1
    else if (t.to === playerId) get(t.from).iGot += 1
  }
  for (const b of acc.values()) b.net = b.iGot - b.iGave
  return [...acc.values()].sort((a, b) => Math.abs(b.net) - Math.abs(a.net) || b.iGot + b.iGave - (a.iGot + a.iGave))
}

/** 라인별 커피왕 — 그 라인에서 가장 많이 받은 사람. */
export function laneKings(transfers: CoffeeTransfer[]): { lane: Lane; playerId: string; received: number }[] {
  return LANES.flatMap((lane) => {
    const best = personTotals(transfers.filter((t) => t.lane === lane)).sort((a, b) => b.received - a.received)[0]
    return best && best.received > 0 ? [{ lane, playerId: best.playerId, received: best.received }] : []
  })
}
