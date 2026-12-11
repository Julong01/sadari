// Vercel 함수 — 실제 로직은 server/ai.ts. 키는 Vercel 프로젝트 env의 ANTHROPIC_API_KEY.
import { handleRequest } from '../server/http.js'

// AI 응답은 수십 초 걸릴 수 있다(기본 타임아웃보다 길게).
export const maxDuration = 60

export function POST(request: Request): Promise<Response> {
  return handleRequest('ai', request, process.env)
}
