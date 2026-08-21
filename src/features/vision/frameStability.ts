/**
 * 자동 폴링용 "화면이 멈춰 있는지" 판정 — 순수 로직이라 DOM 없이 테스트된다. 실제로
 * 몇 초 간격으로 프레임을 뽑는 루프(`capture.ts`/`useCaptureFrame.ts`)는 아직 안 붙였다
 * (docs/vision-capture-design.md의 "자동 폴링" 절 참고) — 이건 그 전에 필요한 판정
 * 로직만 먼저 만들어 둔 것.
 *
 * 왜 필요한가: 화면공유 스트림에서 몇 초마다 프레임을 뽑아도, 게임 화면이 계속 바뀌는
 * 중(로딩 애니메이션, 마우스 움직임 등)엔 인식을 돌려봐야 의미가 없다. 같은 해시가
 * 연속으로 몇 번 나오면 그제서야 "지금 이 화면이 자리를 잡았다"고 보고 인식을 1번만
 * 실행한다 — 안정된 동안 매 틱마다 다시 돌리면 낭비다.
 */

/** 이 정도 연속으로 같은 해시가 나와야 "화면이 안 움직인다"고 본다. */
export const STABLE_STREAK = 3

export interface StabilityState {
  lastHash: string | null
  /** lastHash가 몇 번 연속으로 나왔는지 */
  streak: number
  /** 이미 인식을 실행한 해시 — 안정 상태가 유지되는 동안 재실행을 막는다. */
  firedForHash: string | null
}

export function initStability(): StabilityState {
  return { lastHash: null, streak: 0, firedForHash: null }
}

export interface StabilityResult {
  next: StabilityState
  /** 이번 틱에서 새로 안정 판정이 나서 인식을 실행해야 하면 true. 안정 상태 동안 한 번만 true다. */
  shouldRecognize: boolean
}

/** 새 프레임 해시 하나를 밀어넣고, 인식을 실행해야 하는지와 다음 상태를 받는다. */
export function pushFrameHash(
  state: StabilityState,
  hash: string,
  stableStreak: number = STABLE_STREAK,
): StabilityResult {
  const streak = hash === state.lastHash ? state.streak + 1 : 1
  const isStable = streak >= stableStreak
  const shouldRecognize = isStable && state.firedForHash !== hash
  return {
    next: { lastHash: hash, streak, firedForHash: shouldRecognize ? hash : state.firedForHash },
    shouldRecognize,
  }
}
