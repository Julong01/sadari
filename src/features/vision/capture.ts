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

/**
 * 화면/창/탭 공유를 요청하고, 숨겨진 <video>로 흘려서 언제든 프레임을 뽑을 수 있게 한다.
 *
 * 반드시 document에 붙여야 한다(실제로 겪은 버그) — `document.createElement('video')`만
 * 하고 어디에도 안 붙이면, 브라우저 탭이 백그라운드에 있을 때(게임 클라이언트·게임
 * 창에 포커스가 가 있는 게 이 기능의 기본 사용 시나리오다) 디코딩 자체가 아예 안
 * 돌아서 `play()`가 안 끝나거나 `loadedmetadata`가 영영 안 온다 — "공유는 됐는데
 * 캡쳐 버튼이 안 뜬다"는 증상으로 나타난다. `display:none`은 일부 브라우저에서
 * 렌더링을 멈추므로 화면 밖으로 밀어내는 방식으로 숨긴다.
 */
export async function startCapture(): Promise<CaptureSession> {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: 5 }, // 정지 프레임만 필요해서 낮게 잡아 대역폭을 아낀다
    audio: false,
  })
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.style.position = 'fixed'
  video.style.left = '-99999px'
  video.style.top = '0'
  video.srcObject = stream
  document.body.appendChild(video)
  await video.play()
  await waitForVideoSize(video)
  return { stream, video }
}

/**
 * `loadedmetadata`가 영영 안 오면(위 버그 말고 다른 이유로도 있을 수 있다) 화면이 그냥
 * "공유 중" 상태로 조용히 멈춰 있는 것처럼 보인다 — 타임아웃을 둬서 그 경우엔 에러로
 * 떨어지게 한다(`start()`가 잡아서 사용자에게 실패 메시지를 보여준다).
 */
function waitForVideoSize(video: HTMLVideoElement, timeoutMs = 8000): Promise<void> {
  if (video.videoWidth > 0) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('캡쳐 화면 크기를 확인하지 못했습니다')), timeoutMs)
    video.addEventListener(
      'loadedmetadata',
      () => {
        clearTimeout(timer)
        resolve()
      },
      { once: true },
    )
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
  session.video.remove()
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
