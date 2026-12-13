import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { defineConfig } from 'vitest/config'
import { loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { handleApi, type ApiEnv } from './server/http.js'

const here = dirname(fileURLToPath(import.meta.url))

/**
 * "지금 배포된 게 진짜 최신 코드 맞아?"를 눈으로 확인할 방법이 없어서 실제로 헷갈렸다
 * (Vercel 배포로 테스트하면서 옛날 버그를 계속 겪는 줄 알았던 사례) — 빌드 시점 커밋
 * 해시를 화면(캡쳐 베타 탭)에 찍어서 즉시 확인할 수 있게 한다. Vercel은 이 env var를
 * 빌드 컨테이너에 자동으로 심어준다 — 로컬 `npm run dev`/`npm run build`는 그게 없으니
 * git 명령으로 대체한다.
 */
function getCommitHash(): string {
  if (process.env.VERCEL_GIT_COMMIT_SHA) return process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 7)
  try {
    return execSync('git rev-parse --short HEAD').toString().trim()
  } catch {
    return 'unknown'
  }
}

/**
 * 로컬 `npm run dev`에서도 /api/riot, /api/ai가 돌게 한다 — 배포(Vercel 함수)와 같은
 * server/http.ts 핸들러를 쓴다. 키는 .env.local의 RIOT_API_KEY / ANTHROPIC_API_KEY
 * (VITE_ 접두사 없음 = 브라우저 번들에 안 들어감).
 */
function localApi(env: ApiEnv): Plugin {
  return {
    name: 'local-api',
    configureServer(server) {
      server.middlewares.use('/api', (req, res) => {
        const route = (req.url ?? '').replace(/^\//, '').split('?')[0]
        const send = (status: number, body: unknown) => {
          res.statusCode = status
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.end(JSON.stringify(body))
        }
        if (req.method !== 'POST') return send(405, { ok: false, error: 'POST만 받습니다' })
        let raw = ''
        req.on('data', (chunk) => (raw += chunk))
        req.on('end', async () => {
          let body: unknown
          try {
            body = JSON.parse(raw || 'null')
          } catch {
            return send(400, { ok: false, error: 'JSON 본문이 필요합니다' })
          }
          const header = req.headers['x-crew-id']
          const result = await handleApi(route, body, typeof header === 'string' ? header : null, env)
          send(result.status, result.body)
        })
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), localApi(loadEnv(mode, process.cwd(), ''))],
  define: {
    __BUILD_COMMIT__: JSON.stringify(getCommitHash()),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  build: {
    // Vercel의 빌드 컨테이너(리눅스, /vercel/path0 심링크 경로)에서 상대경로로
    // index.html 엔트리를 못 찾는 경우가 있었다 — 절대경로로 못 박아 회피한다.
    rollupOptions: {
      input: resolve(here, 'index.html'),
    },
  },
  test: {
    // 기본(node) 환경엔 localStorage가 없다 — jsdom 없이 최소 폴리필만 심는다.
    setupFiles: ['./src/test/setup.ts'],
  },
}))
