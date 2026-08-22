import { useEffect, useState } from 'react'
import { grabFrame, type CaptureSession } from './capture'
import { HISTORY_INTERVAL_MS, pushToHistory, type FrameHistoryEntry } from './frameHistory'

/**
 * 화면공유가 켜져 있는 동안 몇 초 간격으로 프레임을 계속 뽑아 최근 몇 장을 들고 있는다
 * (`frameHistory.ts` 참고 — "그 순간 딱 눌러야" 하는 문제를 완화하려는 것).
 *
 * 다운스케일 안 하고 원본 해상도 그대로 저장한다 — 나중에 이 중 하나를 골라 실제
 * 인식/캘리브레이션에 쓸 건데, 텍스트 OCR은 원본 해상도가 이미 작아서(실측으로
 * 확인) 여기서 더 줄이면 못 쓰게 된다. 대신 메모리 부담을 줄이려고 개수를 5장으로
 * 짧게 잡는다(session이 바뀌거나 이 컴포넌트가 언마운트되면 비운다).
 */
export function useFrameHistory(session: CaptureSession | null): FrameHistoryEntry[] {
  const [history, setHistory] = useState<FrameHistoryEntry[]>([])

  useEffect(() => {
    if (!session) {
      setHistory([])
      return
    }
    const timer = window.setInterval(() => {
      const canvas = grabFrame(session)
      if (!canvas) return
      setHistory((prev) =>
        pushToHistory(prev, { canvas, previewUrl: canvas.toDataURL(), capturedAt: Date.now() }),
      )
    }, HISTORY_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [session])

  return history
}
