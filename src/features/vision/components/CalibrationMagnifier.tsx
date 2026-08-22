import { useMemo } from 'react'
import type { Point } from '../regionDrag'

interface Props {
  frame: HTMLCanvasElement
  /** 프레임 픽셀 좌표계 — 확대해서 보여줄 지점(보통 드래그 중이면 드래그 끝점, 아니면 커서). */
  point: Point
  /** 화면(CSS) 좌표계 — vision-frame-wrap 기준, 돋보기 자체를 어디에 띄울지. */
  screenPos: Point
  zoom?: number
}

const SIZE = 160

/**
 * 게임 클라이언트 창이 작을 때(실사용 리포트) 챔프명·소환사명처럼 작은 텍스트
 * 영역을 커서로 정밀하게 드래그하기 어렵다 — 커서 따라다니는 확대경을 띄워서
 * 실제로 어디를 잡고 있는지 크게 보여준다. OS 스크린샷 도구의 돋보기와 같은 방식.
 */
export default function CalibrationMagnifier({ frame, point, screenPos, zoom = 4 }: Props) {
  // frame.toDataURL()은 이미지 인코딩이라 꽤 무겁다 — point가 바뀔 때마다(포인터 움직일
  // 때마다) 다시 부르면 안 되고, frame이 진짜 바뀔 때만(새 캡쳐) 다시 계산해야 한다.
  const dataUrl = useMemo(() => frame.toDataURL(), [frame])

  // 커서 위를 그대로 덮으면 지금 뭘 가리키는지 안 보이니 오른쪽 위로 살짝 띄운다.
  const left = screenPos.x + 24
  const top = Math.max(0, screenPos.y - SIZE - 24)

  return (
    <div
      className="calibration-magnifier"
      style={{
        left,
        top,
        width: SIZE,
        height: SIZE,
        backgroundImage: `url(${dataUrl})`,
        backgroundSize: `${frame.width * zoom}px ${frame.height * zoom}px`,
        backgroundPosition: `${-(point.x * zoom - SIZE / 2)}px ${-(point.y * zoom - SIZE / 2)}px`,
      }}
    >
      <div className="calibration-magnifier-crosshair" />
    </div>
  )
}
