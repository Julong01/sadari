/** 사다리 한 칸의 가로줄. row 행에서 col ↔ col+1 을 잇는다. */
export interface Rung {
  row: number
  col: number
}

export interface Ladder {
  cols: number
  rows: number
  rungs: Rung[]
}

/**
 * 사다리 생성.
 *
 * 같은 행에서 한 기둥이 좌우 양쪽 가로줄을 동시에 갖지 못하게 막는다.
 * (그러면 어느 쪽으로 갈지 모호해져서 사다리가 성립하지 않는다)
 */
export function buildLadder(cols: number, density = 0.45, rows = Math.max(10, cols * 2)): Ladder {
  const rungs: Rung[] = []
  for (let row = 0; row < rows; row++) {
    const used = new Set<number>()
    for (let col = 0; col < cols - 1; col++) {
      if (used.has(col)) continue
      if (Math.random() < density) {
        rungs.push({ row, col })
        used.add(col)
        used.add(col + 1)
      }
    }
  }
  return { cols, rows, rungs }
}

/** 사다리가 실제로 섞이는지 확인. 전부 제자리면 게임이 아니다. */
export function isTrivial(ladder: Ladder): boolean {
  for (let i = 0; i < ladder.cols; i++) {
    if (trace(ladder, i).endCol !== i) return false
  }
  return true
}

/** 섞이는 사다리가 나올 때까지 다시 만든다. 1칸짜리는 애초에 섞일 수 없으니 예외. */
export function buildShuffledLadder(cols: number, density?: number): Ladder {
  if (cols < 2) return buildLadder(cols, density)
  for (let attempt = 0; attempt < 20; attempt++) {
    const ladder = buildLadder(cols, density)
    if (!isTrivial(ladder)) return ladder
  }
  return buildLadder(cols, 0.7)
}

export interface TracePath {
  /** 정규화 좌표(0~1)의 꺾은선. 애니메이션에 그대로 쓴다. */
  points: { x: number; y: number }[]
  endCol: number
}

/**
 * startCol 에서 출발해 아래로 내려간다.
 * 각 행에서 왼쪽에 가로줄이 있으면 왼쪽으로, 오른쪽에 있으면 오른쪽으로 한 칸 이동한다.
 */
export function trace(ladder: Ladder, startCol: number): TracePath {
  const { cols, rows, rungs } = ladder
  const at = (row: number, col: number) => rungs.some((r) => r.row === row && r.col === col)

  const denomX = Math.max(1, cols - 1)
  const denomY = rows + 1
  const px = (c: number) => (cols === 1 ? 0.5 : c / denomX)
  const py = (r: number) => (r + 1) / denomY

  let col = startCol
  const points = [{ x: px(col), y: 0 }]

  for (let row = 0; row < rows; row++) {
    if (col > 0 && at(row, col - 1)) {
      points.push({ x: px(col), y: py(row) })
      col -= 1
      points.push({ x: px(col), y: py(row) })
    } else if (col < cols - 1 && at(row, col)) {
      points.push({ x: px(col), y: py(row) })
      col += 1
      points.push({ x: px(col), y: py(row) })
    }
  }
  points.push({ x: px(col), y: 1 })
  return { points, endCol: col }
}

/** 출발 칸 → 도착 칸 전체 매핑. */
export function traceAll(ladder: Ladder): number[] {
  return Array.from({ length: ladder.cols }, (_, i) => trace(ladder, i).endCol)
}

/** 꺾은선의 총 길이(정규화). 선 길이에 비례해 애니메이션 시간을 준다. */
export function pathLength(points: { x: number; y: number }[], aspect = 1): number {
  let total = 0
  for (let i = 1; i < points.length; i++) {
    const dx = (points[i].x - points[i - 1].x) * aspect
    const dy = points[i].y - points[i - 1].y
    total += Math.hypot(dx, dy)
  }
  return total
}

export function shuffle<T>(items: T[]): T[] {
  const arr = [...items]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}
