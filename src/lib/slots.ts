import { LANES, LANE_LABEL, type Lane } from '../types'

export interface Slot {
  label: string
  team: string | null
  lane: Lane | null
}

/**
 * 인원수에 맞는 도착 칸을 만든다.
 *
 * 10명이면 2팀×5라인이 당연하지만, 6명·8명처럼 애매한 수도 실제로 자주 모인다.
 * 그때 억지로 라인을 비우기보다 "앞 라인부터 채우는" 편이 쓰기 편하다.
 */
export function buildSlots(count: number, mode: 'auto' | 'teams' | 'lanes' | 'numbers' = 'auto'): Slot[] {
  if (mode === 'numbers') {
    return Array.from({ length: count }, (_, i) => ({
      label: `${i + 1}번`,
      team: null,
      lane: null,
    }))
  }

  const resolved =
    mode !== 'auto'
      ? mode
      : count === 10 || (count % 2 === 0 && count >= 4)
        ? 'teams'
        : count <= 5
          ? 'lanes'
          : 'numbers'

  if (resolved === 'lanes') {
    return LANES.slice(0, count).map((lane) => ({
      label: LANE_LABEL[lane],
      team: null,
      lane,
    }))
  }

  if (resolved === 'teams') {
    if (count % 2 !== 0) return buildSlots(count, 'numbers')
    const per = count / 2
    if (per > LANES.length) return buildSlots(count, 'numbers')
    const slots: Slot[] = []
    for (const team of ['A', 'B']) {
      for (let i = 0; i < per; i++) {
        const lane = LANES[i]
        slots.push({ label: `${team} ${LANE_LABEL[lane]}`, team, lane })
      }
    }
    return slots
  }

  return buildSlots(count, 'numbers')
}

/** 도착 칸이 2팀 구조인지 — 팀 밸런스 패널을 띄울지 결정한다. */
export function hasTwoTeams(slots: Slot[]): boolean {
  const teams = new Set(slots.map((s) => s.team).filter(Boolean))
  return teams.size === 2
}
