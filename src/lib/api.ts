/**
 * /api/* 호출(Riot 프록시·AI 분석). 로컬은 vite 미들웨어, 배포는 Vercel 함수가 받는다.
 * 크루 코드를 헤더로 실어 보낸다 — 서버가 env의 크루 코드와 대조한다(server/http.ts).
 */
import { getCrewId } from './supabase'

export type ApiResult<T> = ({ ok: true } & T) | { ok: false; status?: number; error: string; retryAfter?: number }

export async function postApi<T>(route: 'riot' | 'ai', body: unknown): Promise<ApiResult<T>> {
  try {
    const crew = getCrewId()
    const res = await fetch(`/api/${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(crew ? { 'x-crew-id': crew } : {}) },
      body: JSON.stringify(body),
    })
    const json = (await res.json().catch(() => null)) as ApiResult<T> | null
    if (!json) return { ok: false, status: res.status, error: `서버 응답을 읽지 못했습니다 (${res.status})` }
    return json
  } catch {
    return { ok: false, error: '서버에 연결하지 못했습니다' }
  }
}
