import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

const here = dirname(fileURLToPath(import.meta.url))

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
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
})
