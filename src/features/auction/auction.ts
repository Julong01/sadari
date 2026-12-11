/**
 * 경매 팀짜기 — 한 화면 진행자 모드의 순수 상태 머신.
 *
 * 규칙(롤 내전 경매에서 흔히 쓰는 형태):
 *  - 팀장 2명이 각자 포인트를 들고 시작한다. 팀장은 자기 팀 1번 멤버로 자동 포함.
 *  - 나머지 선수를 한 명씩 매물로 올린다. 더 높은 금액을 부른 팀장이 가져간다.
 *  - 아무도 안 사면 "유찰" — 큐 맨 뒤로 한 번 더 돈다. 두 번째도 유찰이면 인원이 적은
 *    팀(같으면 남은 포인트가 적은 팀)에 0포인트로 자동 배정한다.
 *  - 한 팀이 5명을 채우면 남은 선수는 전부 다른 팀으로 0포인트에 간다.
 *
 * UI(타이머·버튼)는 이 위에 얹기만 한다. 모든 전이는 새 상태를 반환하는 순수 함수라
 * 되돌리기(undo)도 이전 상태를 쌓아두면 끝난다.
 */
import { effectiveScore } from '../../lib/scoring'
import type { Player } from '../../types'

export type TeamId = 'A' | 'B'
export const TEAM_SIZE = 5

export interface AuctionTeam {
  id: TeamId
  captainId: string
  budget: number
  members: { playerId: string; price: number }[]
}

export type AuctionEvent =
  | { kind: 'sold'; playerId: string; teamId: TeamId; price: number }
  | { kind: 'passed'; playerId: string }
  | { kind: 'auto'; playerId: string; teamId: TeamId; reason: 'second-pass' | 'team-full' }

export interface AuctionState {
  teams: Record<TeamId, AuctionTeam>
  /** 아직 매물로 안 올라온(또는 유찰돼서 뒤로 간) 선수 id */
  queue: string[]
  /** 지금 경매 중인 선수. 끝났으면 null */
  current: string | null
  bid: { teamId: TeamId; amount: number } | null
  /** 한 번 유찰된 선수 */
  passedOnce: string[]
  log: AuctionEvent[]
}

export function spent(team: AuctionTeam): number {
  return team.members.reduce((s, m) => s + m.price, 0)
}

export function remaining(team: AuctionTeam): number {
  return team.budget - spent(team)
}

export function isFull(team: AuctionTeam): boolean {
  return team.members.length >= TEAM_SIZE
}

export function isDone(state: AuctionState): boolean {
  return state.current === null
}

/**
 * 실력 보정 예산 — 약한 팀장에게 점수 차의 절반만큼 포인트를 더 준다.
 * 강한 팀장이 좋은 선수를 쓸어가는 걸 완전히 막진 않되, 경쟁은 되게.
 */
export function compensatedBudgets(captains: [Player, Player], base: number): [number, number] {
  const [sa, sb] = captains.map((c) => effectiveScore(c, null))
  const bonus = (mine: number, other: number) => Math.max(0, Math.round((other - mine) / 2 / 10) * 10)
  return [base + bonus(sa, sb), base + bonus(sb, sa)]
}

export function startAuction(
  captains: [string, string],
  budgets: [number, number],
  lotOrder: string[],
): AuctionState {
  const queue = lotOrder.filter((id) => !captains.includes(id))
  const state: AuctionState = {
    teams: {
      A: { id: 'A', captainId: captains[0], budget: budgets[0], members: [{ playerId: captains[0], price: 0 }] },
      B: { id: 'B', captainId: captains[1], budget: budgets[1], members: [{ playerId: captains[1], price: 0 }] },
    },
    queue,
    current: null,
    bid: null,
    passedOnce: [],
    log: [],
  }
  return advance(state)
}

/** 다음 매물을 올린다. 한쪽이 꽉 찼으면 남은 인원을 반대쪽에 몰아준다. */
function advance(state: AuctionState): AuctionState {
  const { A, B } = state.teams
  if (isFull(A) || isFull(B)) {
    const target: TeamId = isFull(A) ? 'B' : 'A'
    const rest = [...(state.current ? [state.current] : []), ...state.queue]
    let teams = state.teams
    const log = [...state.log]
    for (const playerId of rest) {
      if (isFull(teams[target])) break
      teams = addMember(teams, target, playerId, 0)
      log.push({ kind: 'auto', playerId, teamId: target, reason: 'team-full' })
    }
    return { ...state, teams, queue: [], current: null, bid: null, log }
  }
  const [next, ...queue] = state.queue
  return { ...state, current: next ?? null, queue, bid: null }
}

function addMember(
  teams: Record<TeamId, AuctionTeam>,
  teamId: TeamId,
  playerId: string,
  price: number,
): Record<TeamId, AuctionTeam> {
  const team = teams[teamId]
  return { ...teams, [teamId]: { ...team, members: [...team.members, { playerId, price }] } }
}

export type BidError = 'no-lot' | 'team-full' | 'not-higher' | 'over-budget' | 'negative'

export function canBid(state: AuctionState, teamId: TeamId, amount: number): BidError | null {
  if (!state.current) return 'no-lot'
  const team = state.teams[teamId]
  if (isFull(team)) return 'team-full'
  if (amount < 0) return 'negative'
  if (amount > remaining(team)) return 'over-budget'
  if (state.bid && amount <= state.bid.amount) return 'not-higher'
  return null
}

export function placeBid(state: AuctionState, teamId: TeamId, amount: number): AuctionState {
  if (canBid(state, teamId, amount)) return state
  return { ...state, bid: { teamId, amount } }
}

/** 낙찰 — 최고 입찰자에게. 입찰이 없으면 유찰로 처리한다. */
export function hammer(state: AuctionState): AuctionState {
  if (!state.current) return state
  if (!state.bid) return pass(state)
  const { teamId, amount } = state.bid
  const playerId = state.current
  return advance({
    ...state,
    teams: addMember(state.teams, teamId, playerId, amount),
    current: null,
    log: [...state.log, { kind: 'sold', playerId, teamId, price: amount }],
  })
}

export function pass(state: AuctionState): AuctionState {
  const playerId = state.current
  if (!playerId) return state
  if (!state.passedOnce.includes(playerId)) {
    return advance({
      ...state,
      current: null,
      queue: [...state.queue, playerId],
      passedOnce: [...state.passedOnce, playerId],
      log: [...state.log, { kind: 'passed', playerId }],
    })
  }
  const { A, B } = state.teams
  const target: TeamId =
    A.members.length !== B.members.length
      ? A.members.length < B.members.length
        ? 'A'
        : 'B'
      : remaining(A) <= remaining(B)
        ? 'A'
        : 'B'
  return advance({
    ...state,
    teams: addMember(state.teams, target, playerId, 0),
    current: null,
    log: [...state.log, { kind: 'auto', playerId, teamId: target, reason: 'second-pass' }],
  })
}
