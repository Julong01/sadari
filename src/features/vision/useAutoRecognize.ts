import { useEffect, useRef } from 'react'
import { grabFrame, type CaptureSession } from './capture'
import { initStability, pushFrameHash } from './frameStability'
import { computeImageHash } from './imageHash'

const POLL_INTERVAL_MS = 1000

/**
 * "롤 클라를 그냥 캡쳐하는 게 아니라 상시 녹화하면서 인식될 때까지 하면 안 되나"
 * (사용자 제안) — 캘리브레이션이 끝난 뒤엔 화면공유를 계속 지켜보다가 화면이
 * 안정된 순간에만 자동으로 인식을 돌린다. 매초 무조건 (특히 OCR을 쓰는 로딩화면
 * 인식은 슬롯 10개를 순서대로 읽어야 해서 한 번에 몇 초씩 걸린다) 다 돌리면
 * 너무 비싸서, 화면 전체를 가볍게 다운샘플한 해시(`imageHash.ts`, 9×8라
 * 연산량이 거의 없다)로 "바뀌었는지"만 먼저 보고, 몇 프레임 연속 그대로일 때만
 * 실제(무거운) 인식 콜백을 부른다(`frameStability.ts`).
 */
export function useAutoRecognize(
  session: CaptureSession | null,
  enabled: boolean,
  onStableFrame: (frame: HTMLCanvasElement) => void | Promise<void>,
): void {
  const stabilityRef = useRef(initStability())
  const runningRef = useRef(false)

  // 꺼졌다 켜지면(예: 캘리브레이션을 다시 시작) 이전 화면 기억을 안 들고 가게 리셋한다.
  useEffect(() => {
    stabilityRef.current = initStability()
  }, [enabled])

  useEffect(() => {
    if (!session || !enabled) return
    const timer = window.setInterval(() => {
      if (runningRef.current) return // 이전 인식이 아직 끝나기 전이면(특히 OCR) 겹쳐 돌리지 않는다.
      const frame = grabFrame(session)
      if (!frame) return
      const hash = computeImageHash(frame)
      const { next, shouldRecognize } = pushFrameHash(stabilityRef.current, hash)
      stabilityRef.current = next
      if (!shouldRecognize) return
      runningRef.current = true
      Promise.resolve(onStableFrame(frame)).finally(() => {
        runningRef.current = false
      })
    }, POLL_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [session, enabled, onStableFrame])
}
