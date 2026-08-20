/**
 * 캡쳐 프레임 위에서 드래그로 사각형을 그리는 두 화면(CapturePreview, CaptureBanPickPanel)이
 * 공유하는 포인터 좌표 변환. 화면에 보이는 크기(CSS 픽셀)와 실제 캡쳐 해상도가 달라서
 * 스케일 보정이 필요하다.
 */
import type { PixelRect } from './calibration'

export interface Point {
  x: number
  y: number
}

/** 너무 작은 드래그(클릭 실수)는 영역으로 안 친다. */
export const MIN_DRAG_SIZE = 6

export function pointerToFramePixel(
  e: { clientX: number; clientY: number },
  wrapEl: HTMLElement,
  frame: { width: number; height: number },
): Point {
  const rect = wrapEl.getBoundingClientRect()
  const scaleX = rect.width ? frame.width / rect.width : 1
  const scaleY = rect.height ? frame.height / rect.height : 1
  return {
    x: Math.round((e.clientX - rect.left) * scaleX),
    y: Math.round((e.clientY - rect.top) * scaleY),
  }
}

export function pointsToPixelRect(a: Point, b: Point): PixelRect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x),
    h: Math.abs(a.y - b.y),
  }
}
