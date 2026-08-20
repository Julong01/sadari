/**
 * 밴픽/KDA 캡쳐 화면마다 "슬롯이 어디 있는지"를 유저가 한 번 지정하면 그다음부턴
 * 재사용한다. 게임 클라이언트 해상도·창모드·UI 배율이 사람마다 달라서 고정 픽셀
 * 좌표를 하드코딩할 수 없다 — 대신 캡쳐 프레임 크기 대비 상대좌표(0~1)로 저장하고,
 * 프레임 크기(=resolutionKey)가 달라지면 예전 좌표를 재사용하지 않고 다시 지정하게 한다.
 *
 * kind로 화면 종류(밴픽/KDA/…)를 구분한다 — 화면마다 필요한 슬롯 구성이 다르므로
 * 슬롯 id/개수는 이 모듈이 모르고, 호출하는 쪽(championMatch.ts, kdaOcr.ts 등)이 정한다.
 */

export interface RegionRect {
  /** 프레임 너비 대비 0~1 */
  x: number
  /** 프레임 높이 대비 0~1 */
  y: number
  w: number
  h: number
}

export interface PixelRect {
  x: number
  y: number
  w: number
  h: number
}

export interface Calibration {
  kind: string
  resolutionKey: string
  regions: Record<string, RegionRect>
  savedAt: number
}

const PREFIX = 'ladder-draft:calibration'

function storageKey(kind: string, resolutionKey: string): string {
  return `${PREFIX}:${kind}:${resolutionKey}`
}

/** 캡쳐 프레임 크기를 캘리브레이션 재사용 키로 쓴다 — 해상도가 바뀌면 예전 좌표가 안 맞는다. */
export function resolutionKeyOf(width: number, height: number): string {
  return `${Math.round(width)}x${Math.round(height)}`
}

export function loadCalibration(kind: string, resolutionKey: string): Calibration | null {
  try {
    const raw = localStorage.getItem(storageKey(kind, resolutionKey))
    return raw ? (JSON.parse(raw) as Calibration) : null
  } catch {
    return null
  }
}

export function saveCalibration(
  kind: string,
  resolutionKey: string,
  regions: Record<string, RegionRect>,
): Calibration {
  const calibration: Calibration = { kind, resolutionKey, regions, savedAt: Date.now() }
  try {
    localStorage.setItem(storageKey(kind, resolutionKey), JSON.stringify(calibration))
  } catch {
    // 저장 실패해도 이번 세션 상태로는 계속 쓸 수 있다.
  }
  return calibration
}

export function clearCalibration(kind: string, resolutionKey: string): void {
  try {
    localStorage.removeItem(storageKey(kind, resolutionKey))
  } catch {
    // no-op
  }
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

/** 상대좌표 region → 프레임 픽셀 사각형. 프레임 경계를 못 벗어나게 clamp한다. */
export function toPixelRect(frameW: number, frameH: number, region: RegionRect): PixelRect {
  const x = clamp01(region.x)
  const y = clamp01(region.y)
  const w = clamp01(region.w)
  const h = clamp01(region.h)
  const px = Math.round(x * frameW)
  const py = Math.round(y * frameH)
  const pw = Math.max(1, Math.round(Math.min(w, 1 - x) * frameW))
  const ph = Math.max(1, Math.round(Math.min(h, 1 - y) * frameH))
  return { x: px, y: py, w: pw, h: ph }
}

/** 유저가 캡쳐 프레임 위에서 픽셀 좌표로 드래그한 박스 → 저장용 상대좌표로 변환. */
export function fromPixelRect(frameW: number, frameH: number, rect: PixelRect): RegionRect {
  if (!frameW || !frameH) return { x: 0, y: 0, w: 0, h: 0 }
  return {
    x: clamp01(rect.x / frameW),
    y: clamp01(rect.y / frameH),
    w: clamp01(rect.w / frameW),
    h: clamp01(rect.h / frameH),
  }
}
