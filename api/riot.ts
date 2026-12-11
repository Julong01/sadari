// Vercel 함수 — 실제 로직은 server/riot.ts. 키는 Vercel 프로젝트 env의 RIOT_API_KEY.
import { handleRequest } from '../server/http.js'

export function POST(request: Request): Promise<Response> {
  return handleRequest('riot', request, process.env)
}
