/**
 * 화면공유 중 최근 프레임 몇 장을 계속 들고 있는 회전 버퍼 — 순수한 배열 조작이라
 * DOM 없이 테스트된다. 실제로 몇 초마다 프레임을 뽑는 쪽(`useFrameHistory.ts`)은
 * 타이머/캔버스가 필요해서 브라우저 전용이다.
 *
 * 왜 필요한가: 로딩화면처럼 순식간에 지나가는 화면은, 게임에서 브라우저 탭으로
 * 알트탭하는 시간만으로도 이미 놓칠 수 있다. "그 순간 딱 눌러야" 하는 대신, 공유
 * 켜놓은 동안 몇 초 간격으로 계속 저장해두면 늦게 알트탭해도 몇 초 전 프레임을
 * 골라 쓸 수 있다.
 */

export interface FrameHistoryEntry {
  canvas: HTMLCanvasElement
  /** 미리보기용 — 매 렌더마다 canvas.toDataURL()을 다시 부르면 낭비라 캡쳐 시점에 한 번 만들어 둔다. */
  previewUrl: string
  capturedAt: number
}

/** 몇 초 간격으로 뽑을지 — 너무 짧으면 게임 프레임에 부담, 너무 길면 놓칠 확률이 올라간다. */
export const HISTORY_INTERVAL_MS = 1000
/** 이 개수 넘으면 제일 오래된 것부터 버린다. 1초 간격이면 대략 최근 5초를 커버한다. */
export const HISTORY_MAX_SIZE = 5

/** 새 항목을 넣고, 초과분은 오래된 것부터 버린 새 배열을 반환한다(원본은 안 건드림). */
export function pushToHistory(
  history: FrameHistoryEntry[],
  entry: FrameHistoryEntry,
  maxSize: number = HISTORY_MAX_SIZE,
): FrameHistoryEntry[] {
  const next = [...history, entry]
  return next.length > maxSize ? next.slice(next.length - maxSize) : next
}

/** "지금" / "N초 전" 라벨. 화면에 그대로 쓴다. */
export function relativeTimeLabel(capturedAt: number, now: number): string {
  const seconds = Math.round((now - capturedAt) / 1000)
  return seconds <= 0 ? '지금' : `${seconds}초 전`
}
