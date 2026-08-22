import { useEffect, useState } from 'react'
import {
  grabFrame,
  isCaptureSupported,
  onCaptureEnded,
  startCapture,
  stopCapture,
  type CaptureSession,
} from './capture'

export interface UseCaptureFrame {
  session: CaptureSession | null
  frame: HTMLCanvasElement | null
  error: string | null
  supported: boolean
  start: () => Promise<void>
  stop: () => void
  grab: () => void
  /** 지금 이 순간이 아니라 이전에 뽑아둔(예: 최근 프레임 히스토리) 캔버스를 그대로 쓸 때. */
  selectFrame: (canvas: HTMLCanvasElement) => void
}

/**
 * 화면공유 시작/중지 + "지금 이 순간 프레임 한 장 뽑기"를 캘리브레이션 화면과 인식
 * 화면이 똑같이 필요로 해서 훅으로 뺐다. capture.ts는 얇은 브라우저 API 래퍼일 뿐이고,
 * 여기서 그걸 React 상태에 붙인다.
 */
export function useCaptureFrame(): UseCaptureFrame {
  const [session, setSession] = useState<CaptureSession | null>(null)
  const [frame, setFrame] = useState<HTMLCanvasElement | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!session) return
    return onCaptureEnded(session, () => {
      setSession(null)
      setError('화면 공유가 종료됐습니다(브라우저 쪽에서 중지).')
    })
  }, [session])

  async function start() {
    setError(null)
    try {
      setSession(await startCapture())
    } catch {
      setError('화면 공유를 시작하지 못했습니다 — 권한을 허용했는지 확인해주세요.')
    }
  }

  function stop() {
    if (session) stopCapture(session)
    setSession(null)
    setFrame(null)
  }

  function grab() {
    if (!session) return
    const canvas = grabFrame(session)
    if (!canvas) {
      setError('아직 화면 정보를 못 받았습니다 — 잠시 후 다시 시도해주세요.')
      return
    }
    setError(null)
    setFrame(canvas)
  }

  return { session, frame, error, supported: isCaptureSupported(), start, stop, grab, selectFrame: setFrame }
}
