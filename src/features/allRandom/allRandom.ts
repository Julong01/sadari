/**
 * 올랜덤(CK식) — 팀·라인·챔프를 전부 운에 맡기는 모드.
 *
 * 완전 랜덤은 재밌지만 가끔 한쪽 몰빵 팀이 나와 판 자체가 김이 샌다. 그래서 "밸런스
 * 가드"를 둔다: 10명을 5:5로 나누는 경우는 대칭을 빼면 C(9,4) = 126가지뿐이라 전부
 * 만들어 본 뒤, 격차(gapRatio)가 기준 이하인 후보들 중에서 **균등하게** 하나를 뽑는다.
 * 기준을 만족하는 조합이 하나도 없으면(구조적으로 불가능한 명단) 격차가 가장 작은 걸
 * 고르고 guardMet=false로 알려준다. 재시도 루프(될 때까지 다시 굴리기)가 아니라 전수
 * 후보에서 뽑으니 무한 루프·편향 걱정이 없다.
 */
import type { ChampionInfo } from '../../lib/champions'
import { balanceOf, effectiveScore, toTeams } from '../../lib/scoring'
import { LANES, type Lane, type Player } from '../../types'

export type LaneMode = 'random' | 'preference'

export interface AllRandomOptions {
  /** random: 팀 안에서 라인도 무작위 / preference: 가능 포지션이 최대한 맞게 */
  laneMode: LaneMode
  /** 챔프까지 랜덤으로 뽑을지 */
  champions: boolean
  /** 챔프를 라인 성향(Data Dragon 태그)에 맞는 풀에서 뽑을지. false면 전체 풀. */
  championByRole: boolean
  /** 허용 격차(gapRatio). null이면 완전 랜덤. 0.04 = 52:48, 0.10 = 55:45 */
  balanceGuard: number | null
}

export const DEFAULT_OPTIONS: AllRandomOptions = {
  laneMode: 'random',
  champions: true,
  championByRole: true,
  balanceGuard: 0.1,
}

export interface LanePair {
  lane: Lane
  a: Player
  b: Player
}

export interface AllRandomResult {
  pairs: LanePair[]
  /** playerId → 챔프명. 챔프 랜덤을 껐으면 빈 객체. */
  champions: Record<string, string>
  gapRatio: number
  /** 밸런스 가드를 만족했는지. 가드를 껐으면 항상 true. */
  guardMet: boolean
  /** 가드를 만족한 후보 수 / 전체 후보 수 — "얼마나 랜덤이었나" 표시용 */
  candidates: { eligible: number; total: number }
}

type Rng = () => number

/**
 * 라인별 챔프 성향 — Data Dragon 태그 기준. 완벽하진 않지만(예: 미드 가는 탱커)
 * "서폿에 베인" 같은 대참사만 막으면 된다. 해당 풀이 비면 전체 풀로 폴백한다.
 */
export const LANE_TAGS: Record<Lane, string[]> = {
  TOP: ['Fighter', 'Tank'],
  JUG: ['Fighter', 'Assassin', 'Tank'],
  MID: ['Mage', 'Assassin'],
  ADC: ['Marksman'],
  SUP: ['Support', 'Tank'],
}

function shuffleWith<T>(items: T[], rng: Rng): T[] {
  const arr = [...items]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items]
  const out: T[][] = []
  items.forEach((head, i) => {
    const rest = [...items.slice(0, i), ...items.slice(i + 1)]
    for (const tail of permutations(rest)) out.push([head, ...tail])
  })
  return out
}

const LANE_PERMS = permutations([...LANES])

/** 10명 중 첫 번째를 A팀에 고정하고 나머지 9명 중 4명을 고른다 → 거울상 중복 없는 126가지. */
export function teamSplits(players: Player[]): [Player[], Player[]][] {
  const [first, ...rest] = players
  const per = players.length / 2
  const out: [Player[], Player[]][] = []
  const pick = (start: number, chosen: Player[]) => {
    if (chosen.length === per - 1) {
      const a = [first, ...chosen]
      out.push([a, players.filter((p) => !a.includes(p))])
      return
    }
    for (let i = start; i < rest.length; i++) pick(i + 1, [...chosen, rest[i]])
  }
  pick(0, [])
  return out
}

/** 한 팀(5명)의 라인을 정한다. 결과는 LANES 순서로 정렬된 선수 배열. */
export function assignLanes(team: Player[], mode: LaneMode, rng: Rng): Player[] {
  if (mode === 'random') {
    const lanes = shuffleWith([...LANES], rng)
    return LANES.map((lane) => team[lanes.indexOf(lane)])
  }
  // 가능 포지션 최대 반영 — 120가지 전수. 동점(흔함)은 섞어 두고 처음 만난 최댓값을 써서
  // 매번 같은 배치만 나오지 않게 한다.
  let best: Player[] = team
  let bestScore = -Infinity
  for (const perm of shuffleWith(LANE_PERMS, rng)) {
    const score = perm.reduce((sum, lane, i) => sum + effectiveScore(team[i], lane), 0)
    if (score > bestScore) {
      bestScore = score
      best = LANES.map((lane) => team[perm.indexOf(lane)])
    }
  }
  return best
}

/**
 * 챔프 뽑기. 피어리스로 막힌 챔프와 이번 판에서 이미 나온 챔프는 제외한다.
 * 라인 순서(TOP→SUP)로 A/B 번갈아 뽑아서 특정 팀이 "좋은 풀"을 먼저 독점하지 않게 한다.
 */
export function pickChampions(
  pairs: LanePair[],
  pool: ChampionInfo[],
  banned: string[],
  byRole: boolean,
  rng: Rng = Math.random,
): Record<string, string> {
  const blocked = new Set(banned.map((c) => c.toLowerCase()))
  const result: Record<string, string> = {}
  for (const pair of pairs) {
    for (const player of [pair.a, pair.b]) {
      const available = pool.filter((c) => !blocked.has(c.name.toLowerCase()))
      if (available.length === 0) continue
      const roleFit = byRole
        ? available.filter((c) => c.tags?.some((t) => LANE_TAGS[pair.lane].includes(t)))
        : []
      const from = roleFit.length > 0 ? roleFit : available
      const champ = from[Math.floor(rng() * from.length)]
      result[player.id] = champ.name
      blocked.add(champ.name.toLowerCase())
    }
  }
  return result
}

export function allRandomDraft(
  players: Player[],
  options: AllRandomOptions,
  championPool: ChampionInfo[] = [],
  banned: string[] = [],
  rng: Rng = Math.random,
): AllRandomResult {
  if (players.length !== LANES.length * 2) {
    throw new Error(`올랜덤은 정확히 ${LANES.length * 2}명이어야 합니다 (현재 ${players.length}명)`)
  }

  const candidates = teamSplits(players).map(([ta, tb]) => {
    // 팀 이름(A/B)도 랜덤 — 첫 번째 선수가 항상 A팀이면 티가 난다.
    const [x, y] = rng() < 0.5 ? [ta, tb] : [tb, ta]
    const la = assignLanes(x, options.laneMode, rng)
    const lb = assignLanes(y, options.laneMode, rng)
    const pairs: LanePair[] = LANES.map((lane, i) => ({ lane, a: la[i], b: lb[i] }))
    return { pairs, gap: balanceOf(toTeams(pairs)).gapRatio }
  })

  const guard = options.balanceGuard
  const eligible = guard === null ? candidates : candidates.filter((c) => c.gap <= guard + 1e-9)

  const chosen =
    eligible.length > 0
      ? eligible[Math.floor(rng() * eligible.length)]
      : candidates.reduce((best, c) => (c.gap < best.gap ? c : best))

  const champions = options.champions
    ? pickChampions(chosen.pairs, championPool, banned, options.championByRole, rng)
    : {}

  return {
    pairs: chosen.pairs,
    champions,
    gapRatio: chosen.gap,
    guardMet: eligible.length > 0,
    candidates: { eligible: eligible.length, total: candidates.length },
  }
}
