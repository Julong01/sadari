/**
 * 밴픽 캡쳐 화면의 10개 슬롯을 가리키는 이름 규칙 — 화면 위 "몇 번째 칸"일 뿐,
 * 그 칸에 어느 라인 선수가 나오는지는 여기서 단정하지 않는다.
 *
 * 처음엔 LoL 클라이언트가 밴픽 완료 후(로딩 화면 등)엔 좌우 각각 TOP~SUP 고정
 * 순서로 보여준다고 가정했는데, 그건 역할 큐가 있는 랭크/일반에서나 그렇고
 * 커스텀 내전 로비는 픽 순서·초대 순서대로 나열돼서 라인 순서가 보장되지 않는다.
 * 그래서 슬롯은 "왼쪽/오른쪽 화면의 N번째 칸"이라는 위치 정보만 갖고, 그 칸이
 * 실제로 어느 선수인지는 인식 후 사람이 직접 골라야 한다(CaptureBanPickPanel).
 */
export type Side = 'left' | 'right'
export const SIDES: Side[] = ['left', 'right']
export const SIDE_SLOT_COUNT = 5

export function banpickSlotId(side: Side, index: number): string {
  return `${side}-${index}`
}

/** 캘리브레이션을 순서대로 안내하는 용도 — 왼쪽 위부터 아래로, 그다음 오른쪽. */
export const BANPICK_SLOT_SEQUENCE: { id: string; side: Side; index: number }[] = SIDES.flatMap((side) =>
  Array.from({ length: SIDE_SLOT_COUNT }, (_, index) => ({ id: banpickSlotId(side, index), side, index })),
)

export function parseBanpickSlotId(id: string): { side: Side; index: number } | null {
  const dash = id.indexOf('-')
  if (dash < 0) return null
  const side = id.slice(0, dash)
  const index = Number(id.slice(dash + 1))
  if (side !== 'left' && side !== 'right') return null
  if (!Number.isInteger(index) || index < 0 || index >= SIDE_SLOT_COUNT) return null
  return { side, index }
}
