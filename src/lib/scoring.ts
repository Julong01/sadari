import { LANES, TIERS, TIERS_WITHOUT_DIVISION, type Lane, type Player, type Tier } from '../types'

/**
 * 티어 기본 점수. 한 티어 = 400, 한 디비전 = 100.
 * 마스터 이상은 디비전이 없어 티어 점수만 쓴다.
 */
const TIER_BASE: Record<Tier, number> = {
  IRON: 0,
  BRONZE: 400,
  SILVER: 800,
  GOLD: 1200,
  PLATINUM: 1600,
  EMERALD: 2000,
  DIAMOND: 2400,
  MASTER: 2800,
  GRANDMASTER: 3000,
  CHALLENGER: 3200,
}

export function tierScore(tier: Tier, division: number): number {
  const base = TIER_BASE[tier]
  if (TIERS_WITHOUT_DIVISION.includes(tier)) return base
  // 4부 → +0, 1부 → +300
  return base + (4 - division) * 100
}

/**
 * 라인 적합도 배수.
 *
 * 가능한 포지션이면 그대로, 아니면 크게 깎는다(이진 모델 — 주/부 단계 구분 없음).
 * 곱으로 두는 이유: 고티어일수록 생라인 페널티의 절대값도 커야 실제 체감과 맞는다.
 * (챌린저가 생라인 가는 것과 아이언이 생라인 가는 손해는 크기가 다르다)
 */
export const LANE_FIT = {
  possible: 1.0,
  off: 0.75,
} as const

export type LaneFitKind = keyof typeof LANE_FIT

export function laneFitKind(player: Player, lane: Lane | null): LaneFitKind {
  if (!lane) return 'possible'
  return player.possibleLanes.includes(lane) ? 'possible' : 'off'
}

export const LANE_FIT_LABEL: Record<LaneFitKind, string> = {
  possible: '가능 포지션',
  off: '생라인',
}

/** 특정 라인에 섰을 때의 실효 점수. 팀 밸런스는 이 값의 합으로 본다. */
export function effectiveScore(player: Player, lane: Lane | null): number {
  const raw = tierScore(player.tier, player.division) + player.manualScore + (player.ratingAdj ?? 0)
  return Math.max(0, raw) * LANE_FIT[laneFitKind(player, lane)]
}

export interface TeamSide {
  name: string
  members: { player: Player; lane: Lane | null }[]
}

export interface BalanceReport {
  totals: number[]
  /** 0(완전 균형) ~ 1(한쪽 몰빵) */
  gapRatio: number
  /** 각 팀 점유율(%) — 막대 그래프용. 합이 100 */
  shares: number[]
  /** 사람이 읽는 판정 */
  verdict: '균형' | '약간 기움' | '기움' | '많이 기움'
}

export function balanceOf(teams: TeamSide[]): BalanceReport {
  const totals = teams.map((t) =>
    t.members.reduce((sum, m) => sum + effectiveScore(m.player, m.lane), 0),
  )
  const grand = totals.reduce((a, b) => a + b, 0)
  if (grand <= 0) {
    return {
      totals,
      gapRatio: 0,
      shares: totals.map(() => 100 / Math.max(1, totals.length)),
      verdict: '균형',
    }
  }
  const shares = totals.map((t) => (t / grand) * 100)
  const gapRatio = (Math.max(...totals) - Math.min(...totals)) / grand

  // 임계값은 감으로 잡은 게 아니라 "점유율 차이"로 읽는다.
  // gapRatio 0.04 = 52:48, 0.10 = 55:45, 0.20 = 60:40.
  let verdict: BalanceReport['verdict'] = '균형'
  if (gapRatio >= 0.2) verdict = '많이 기움'
  else if (gapRatio >= 0.1) verdict = '기움'
  else if (gapRatio >= 0.04) verdict = '약간 기움'

  return { totals, gapRatio, shares, verdict }
}

/**
 * 라인은 고정한 채 팀만 바꿔가며 가장 균형에 가까운 조합을 찾는다.
 *
 * 사다리로 이미 "누가 어느 라인"은 정해졌으므로, 같은 라인끼리 스왑하는 것만 후보다.
 * 라인당 2명(A/B) × 5라인 = 2^5 = 32가지뿐이라 전수 탐색으로 충분하다.
 * 사람이 납득 가능한 범위의 조정이기도 하다 — 정글러가 갑자기 서폿이 되지 않는다.
 */
export function optimizeTeams(
  pairs: { lane: Lane | null; a: Player; b: Player }[],
): { lane: Lane | null; a: Player; b: Player }[] {
  const n = pairs.length
  if (n === 0 || n > 12) return pairs

  let best = pairs
  let bestGap = Number.POSITIVE_INFINITY

  for (let mask = 0; mask < 1 << n; mask++) {
    const candidate = pairs.map((p, i) =>
      mask & (1 << i) ? { lane: p.lane, a: p.b, b: p.a } : p,
    )
    const gap = balanceOf(toTeams(candidate)).gapRatio
    if (gap < bestGap) {
      bestGap = gap
      best = candidate
    }
  }
  return best
}

export function toTeams(
  pairs: { lane: Lane | null; a: Player; b: Player }[],
  names: [string, string] = ['A팀', 'B팀'],
): TeamSide[] {
  return [
    { name: names[0], members: pairs.map((p) => ({ player: p.a, lane: p.lane })) },
    { name: names[1], members: pairs.map((p) => ({ player: p.b, lane: p.lane })) },
  ]
}

/**
 * 사다리 없이 바로 "밸런스 추천"할 때 쓴다. 라인부터 정해야 optimizeTeams(라인 내
 * 스왑만 하는 함수)를 그대로 재사용할 수 있어서, 2단계로 나눈다:
 *   1) 라인 배정 — 후보가 적은 라인(생라인 인원이 몰린 라인)부터 채워
 *      "아무도 못 가는 라인"이 생기지 않게 한다.
 *   2) 라인별 페어를 optimizeTeams에 넘겨 팀 스왑 최적해를 구한다(기존 로직 재사용).
 */
export function suggestLanePairs(players: Player[]): { lane: Lane; a: Player; b: Player }[] {
  const scarcity = (lane: Lane) => players.filter((p) => p.possibleLanes.includes(lane)).length
  const laneOrder = [...LANES].sort((a, b) => scarcity(a) - scarcity(b))

  let pool = [...players]
  const pairs: { lane: Lane; a: Player; b: Player }[] = []

  for (const lane of laneOrder) {
    const byFit = (a: Player, b: Player) => effectiveScore(b, lane) - effectiveScore(a, lane)
    const eligible = pool.filter((p) => p.possibleLanes.includes(lane)).sort(byFit)
    const picked = eligible.slice(0, 2)
    // 후보가 모자라면(예: 이 라인 가능자가 1명뿐) 남은 풀에서 생라인 페널티를 감수하고 채운다.
    while (picked.length < 2) {
      const rest = pool.filter((p) => !picked.includes(p)).sort(byFit)
      if (rest.length === 0) break
      picked.push(rest[0])
    }
    const [a, b] = picked
    pairs.push({ lane, a, b })
    pool = pool.filter((p) => !picked.includes(p))
  }
  return pairs
}

export function formatTier(player: Player): string {
  const t = player.tier
  const label = t.charAt(0) + t.slice(1).toLowerCase()
  return TIERS_WITHOUT_DIVISION.includes(t) ? label : `${label} ${player.division}`
}

export function shortTier(player: Player): string {
  const initials: Record<Tier, string> = {
    IRON: 'I',
    BRONZE: 'B',
    SILVER: 'S',
    GOLD: 'G',
    PLATINUM: 'P',
    EMERALD: 'E',
    DIAMOND: 'D',
    MASTER: 'M',
    GRANDMASTER: 'GM',
    CHALLENGER: 'C',
  }
  return TIERS_WITHOUT_DIVISION.includes(player.tier)
    ? initials[player.tier]
    : `${initials[player.tier]}${player.division}`
}

export { TIERS }
