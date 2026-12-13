/**
 * 이 기기에서 커피 장부를 마지막으로 본 사람. 로그인은 없다 — 명단은 누구나 추가·수정하고,
 * 이건 화면 편의용 기억일 뿐이다(AppState와 분리, 공유 안 됨).
 */

const KEY = 'ladder-draft:me'

export function loadMyId(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

export function saveMyId(id: string): void {
  try {
    localStorage.setItem(KEY, id)
  } catch {
    // 저장 실패해도 이번 세션 안에서는 상태로 계속 쓸 수 있다.
  }
}

export function clearMyId(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // no-op
  }
}
