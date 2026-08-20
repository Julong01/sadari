/**
 * 밴픽 캡쳐 화면의 10개 슬롯을 가리키는 이름 규칙. "누가 A팀/B팀인지"는 이 패키지가
 * 몰라도 되게 화면에 보이는 대로 좌/우로만 구분한다 — 실제 팀 라벨(A/B) 매핑은
 * RecordMatch 쪽에서 사다리 배정 결과(team, lane)를 갖고 처리한다.
 *
 * LoL 클라이언트는 밴픽 완료 후(로딩 화면·스코어보드)엔 좌우 각각 TOP·JUG·MID·ADC·SUP
 * 순으로 고정 정렬해서 보여준다 — 이 순서를 캘리브레이션 가이드 순서로 그대로 쓴다.
 */
import { LANES, type Lane } from '../../types'

export type Side = 'left' | 'right'
export const SIDES: Side[] = ['left', 'right']

export function banpickSlotId(side: Side, lane: Lane): string {
  return `${side}-${lane}`
}

export const BANPICK_SLOT_SEQUENCE: { id: string; side: Side; lane: Lane }[] = SIDES.flatMap((side) =>
  LANES.map((lane) => ({ id: banpickSlotId(side, lane), side, lane })),
)

export function parseBanpickSlotId(id: string): { side: Side; lane: Lane } | null {
  const dash = id.indexOf('-')
  if (dash < 0) return null
  const side = id.slice(0, dash)
  const lane = id.slice(dash + 1)
  if (side !== 'left' && side !== 'right') return null
  if (!(LANES as readonly string[]).includes(lane)) return null
  return { side, lane: lane as Lane }
}
