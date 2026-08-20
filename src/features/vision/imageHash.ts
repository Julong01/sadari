/**
 * 지각적 이미지 해시(dHash) — 챔프 아이콘처럼 고정된 이미지끼리 비교할 때 텍스트
 * OCR보다 훨씬 안정적이다. 이미지를 아주 작게(9x8) 줄여서 각 행에서 인접 픽셀끼리
 * 밝기를 비교한 비트열을 만들고, 다른 이미지의 비트열과 해밍 거리로 "얼마나 닮았는지"를 잰다.
 *
 * grid → 비트열 변환/거리 계산은 DOM 없이 테스트 가능한 순수 로직이라 그대로 두고,
 * `computeImageHash`만 canvas가 필요해서(실제 리사이즈) 브라우저 전용이다.
 */

export const HASH_COLS = 9
export const HASH_ROWS = 8
export const HASH_BITS = HASH_ROWS * (HASH_COLS - 1) // 64

/** 밝기 그리드(rows x cols) → 비트 문자열('0'/'1'). 각 행에서 왼쪽이 오른쪽보다 밝으면 1. */
export function dHashFromGrid(grid: number[][]): string {
  let bits = ''
  for (const row of grid) {
    for (let c = 0; c < row.length - 1; c++) {
      bits += row[c] > row[c + 1] ? '1' : '0'
    }
  }
  return bits
}

/** 같은 자리 비트가 몇 개 다른지. 길이가 다르면 그만큼도 "다름"으로 친다. */
export function hammingDistance(a: string, b: string): number {
  const len = Math.min(a.length, b.length)
  let dist = Math.abs(a.length - b.length)
  for (let i = 0; i < len; i++) {
    if (a[i] !== b[i]) dist++
  }
  return dist
}

/** 거리를 0~1 신뢰도로 뒤집는다 — 0비트 다르면 1.0, totalBits만큼 다 다르면 0.0. */
export function hashToConfidence(distance: number, totalBits: number): number {
  if (totalBits <= 0) return 0
  return Math.max(0, 1 - distance / totalBits)
}

/**
 * 이미지를 HASH_COLS x HASH_ROWS로 뭉개서(캔버스가 알아서 다운샘플링) dHash를 뽑는다.
 * 캔버스가 필요해 브라우저에서만 동작 — jsdom 없이 유닛테스트하지 않는다.
 */
export function computeImageHash(source: CanvasImageSource): string {
  const canvas = document.createElement('canvas')
  canvas.width = HASH_COLS
  canvas.height = HASH_ROWS
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  ctx.drawImage(source, 0, 0, HASH_COLS, HASH_ROWS)
  const { data } = ctx.getImageData(0, 0, HASH_COLS, HASH_ROWS)
  const grid: number[][] = []
  for (let r = 0; r < HASH_ROWS; r++) {
    const row: number[] = []
    for (let c = 0; c < HASH_COLS; c++) {
      const i = (r * HASH_COLS + c) * 4
      row.push(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) // 밝기(luminance)
    }
    grid.push(row)
  }
  return dHashFromGrid(grid)
}
