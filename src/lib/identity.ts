/**
 * "내가 누구인지" — AppState(공유될 수 있는 데이터)와 분리된 이 기기만의 값이다.
 * 닉네임이 곧 권한이라 로그인은 없다. 그냥 "이 브라우저는 이 플레이어다"만 기억한다.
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
