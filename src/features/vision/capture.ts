/**
 * 게임 클라이언트 화면을 브라우저 화면공유로 받아 정지 프레임을 뽑아내는 얇은 래퍼.
 * getDisplayMedia는 브라우저 보안 정책상 사용자 클릭 없이는 못 띄우고 자동 폴링도
 * 안 된다 — 그래서 "화면 공유 시작"을 한 번 누른 뒤, "캡쳐" 버튼을 누를 때마다 그
 * 시점의 프레임 한 장만 꺼내는 방식으로 쓴다. DOM/미디어 API에만 붙어 있어서
 * 유닛 테스트 대상이 아니다 — 순수 로직은 calibration.ts 쪽에 있다.
 */

export interface CaptureSession {
  stream: MediaStream
  video: HTMLVideoElement
}

export function isCaptureSupported(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia
}

/** 화면/창/탭 공유를 요청하고, 숨겨진 <video>로 흘려서 언제든 프레임을 뽑을 수 있게 한다. */
export async function startCapture(): Promise<CaptureSession> {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: 5 }, // 정지 프레임만 필요해서 낮게 잡아 대역폭을 아낀다
    audio: false,
  })
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.srcObject = stream
  await video.play()
  await waitForVideoSize(video)
  return { stream, video }
}

function waitForVideoSize(video: HTMLVideoElement): Promise<void> {
  if (video.videoWidth > 0) return Promise.resolve()
  return new Promise((resolve) => {
    video.addEventListener('loadedmetadata', () => resolve(), { once: true })
  })
}

/** 사용자가 브라우저 자체 "공유 중지" 버튼을 눌러 스트림이 끊기는 걸 감지하고 싶을 때. */
export function onCaptureEnded(session: CaptureSession, cb: () => void): () => void {
  const track = session.stream.getVideoTracks()[0]
  track?.addEventListener('ended', cb)
  return () => track?.removeEventListener('ended', cb)
}

export function stopCapture(session: CaptureSession): void {
  session.stream.getTracks().forEach((t) => t.stop())
  session.video.srcObject = null
}

/** 지금 이 순간의 비디오 프레임을 캔버스에 그려서 반환한다 — 이후 크롭/분석은 이 캔버스 기준. */
export function grabFrame(session: CaptureSession): HTMLCanvasElement | null {
  const { video } = session
  if (!video.videoWidth || !video.videoHeight) return null
  const canvas = document.createElement('canvas')
  canvas.width = video.videoWidth
  canvas.height = video.videoHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
  return canvas
}

/** 프레임 캔버스에서 픽셀 사각형만 잘라 새 캔버스로 — 아이콘 매칭/OCR엔 이 결과를 먹인다. */
export function cropFrame(
  frame: HTMLCanvasElement,
  rect: { x: number; y: number; w: number; h: number },
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = rect.w
  canvas.height = rect.h
  const ctx = canvas.getContext('2d')
  if (ctx) ctx.drawImage(frame, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h)
  return canvas
}
