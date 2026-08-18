import { EMPTY_STATE, type AppState, type Player } from '../types'

const KEY = 'ladder-draft:v1'

/**
 * 옛 저장본은 mainLane/subLane 2단계였다. possibleLanes 이진 모델로 바뀌면서
 * 이 모양 그대로 두면 `p.possibleLanes.includes(...)`에서 죽는다. 있으면 그대로,
 * 없으면 옛 필드에서 만들어준다.
 */
function migratePlayer(p: unknown): Player {
  const raw = p as Record<string, unknown>
  if (Array.isArray(raw.possibleLanes)) {
    return { mainChampions: [], ...raw } as unknown as Player
  }
  const legacyMain = raw.mainLane as Player['possibleLanes'][number] | undefined
  const legacySub = raw.subLane as Player['possibleLanes'][number] | null | undefined
  return {
    ...(raw as Omit<Player, 'possibleLanes' | 'mainChampions'>),
    possibleLanes: [legacyMain, legacySub].filter((l): l is Player['possibleLanes'][number] => !!l),
    mainChampions: (raw.mainChampions as string[]) ?? [],
  }
}

function migrateState(parsed: Partial<AppState>): AppState {
  const merged = { ...EMPTY_STATE, ...parsed }
  return { ...merged, players: (merged.players ?? []).map(migratePlayer) }
}

export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return EMPTY_STATE
    const parsed = JSON.parse(raw) as Partial<AppState>
    // 스키마가 늘어나도 예전 저장본이 깨지지 않도록 기본값 위에 덮는다.
    return migrateState(parsed)
  } catch {
    return EMPTY_STATE
  }
}

export function saveState(state: AppState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch (e) {
    console.warn('저장 실패', e)
  }
}

/** 기기 간 이동·백업용. localStorage 는 브라우저마다 따로 놀아서 내보내기가 필요하다. */
export function exportState(state: AppState): void {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  const stamp = new Date().toISOString().slice(0, 10)
  a.href = url
  a.download = `ladder-draft-${stamp}.json`
  a.click()
  URL.revokeObjectURL(url)
}

export function importState(file: File): Promise<AppState> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as Partial<AppState>
        if (!Array.isArray(parsed.players)) throw new Error('players 배열이 없습니다')
        resolve(migrateState(parsed))
      } catch (e) {
        reject(e)
      }
    }
    reader.onerror = () => reject(reader.error)
    reader.readAsText(file)
  })
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
}
