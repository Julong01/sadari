/**
 * /api/* 공통 진입점 — Vercel 함수(api/*.ts)와 로컬 vite 미들웨어(vite.config.ts)가
 * 똑같이 이걸 부른다. 그래서 로컬에서 테스트한 동작이 배포에서도 그대로다.
 *
 * 크루 가드: 서버 env에 CREW_ID(또는 VITE_CREW_ID)가 있으면 요청 헤더 x-crew-id가
 * 같아야 한다. 크루 코드는 원래 공유 코드라 비밀은 아니지만, 배포 URL만 아는 아무나
 * 우리 Riot/AI 키 한도를 태우는 걸 막는 최소한의 문턱이다.
 */
import { analyzeMatch } from './ai.js'
import { lookupRiot } from './riot.js'

export interface ApiEnv {
  RIOT_API_KEY?: string
  ANTHROPIC_API_KEY?: string
  CREW_ID?: string
  VITE_CREW_ID?: string
}

export interface ApiResponse {
  status: number
  body: unknown
}

export async function handleApi(
  route: string,
  body: unknown,
  crewHeader: string | null,
  env: ApiEnv,
): Promise<ApiResponse> {
  const crewId = env.CREW_ID || env.VITE_CREW_ID
  if (crewId && crewHeader !== crewId) {
    return { status: 403, body: { ok: false, error: '크루 코드가 맞지 않습니다' } }
  }

  if (route === 'riot') {
    const riotId = (body as { riotId?: unknown })?.riotId
    if (typeof riotId !== 'string' || riotId.length > 60) {
      return { status: 400, body: { ok: false, error: 'riotId가 필요합니다' } }
    }
    const result = await lookupRiot(riotId, env.RIOT_API_KEY)
    return { status: result.ok ? 200 : result.status, body: result }
  }

  if (route === 'ai') {
    const result = await analyzeMatch(body, env.ANTHROPIC_API_KEY)
    return { status: result.ok ? 200 : result.status, body: result }
  }

  return { status: 404, body: { ok: false, error: '없는 API입니다' } }
}

/** Web 표준 Request → Response. Vercel 함수가 그대로 쓴다. */
export async function handleRequest(route: string, request: Request, env: ApiEnv): Promise<Response> {
  if (request.method !== 'POST') {
    return Response.json({ ok: false, error: 'POST만 받습니다' }, { status: 405 })
  }
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ ok: false, error: 'JSON 본문이 필요합니다' }, { status: 400 })
  }
  const res = await handleApi(route, body, request.headers.get('x-crew-id'), env)
  return Response.json(res.body, { status: res.status })
}
