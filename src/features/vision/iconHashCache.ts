/**
 * Data Dragon 챔프 아이콘을 전부 내려받아 dHash 사전을 한 번 만들고 localStorage에
 * 캐싱한다. 170여 개 이미지를 매번 다시 계산하면 느려서, champions.ts의 캐시 패턴을
 * 그대로 따라 TTL로 재사용한다.
 */
import { loadChampions } from '../../lib/champions'
import { computeImageHash } from './imageHash'

export interface ChampionHash {
  id: string
  name: string
  imageUrl: string
  hash: string
}

const CACHE_KEY = 'ladder-draft:champion-icon-hashes'
const CACHE_TTL_MS = 24 * 60 * 60 * 1000 // champions.ts와 같은 주기 — 패치 나오는 텀보다 짧게

interface Cache {
  fetchedAt: number
  hashes: ChampionHash[]
}

function readCache(): Cache | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    return raw ? (JSON.parse(raw) as Cache) : null
  } catch {
    return null
  }
}

function writeCache(cache: Cache): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache))
  } catch {
    // 저장 실패해도 이번 세션에서 계산한 값은 그대로 쓸 수 있다.
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous' // Data Dragon은 CORS 전체 허용 — 캔버스에서 픽셀을 읽으려면 필요
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`이미지를 못 불러왔습니다: ${url}`))
    img.src = url
  })
}

/** 이미지 하나가 실패해도 나머지 사전은 살아있게, 실패분은 조용히 걸러낸다. */
async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<(R | null)[]> {
  const results: (R | null)[] = new Array(items.length).fill(null)
  let next = 0
  async function worker() {
    while (next < items.length) {
      const i = next++
      try {
        results[i] = await fn(items[i])
      } catch {
        results[i] = null
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}

let inflight: Promise<ChampionHash[]> | null = null

/** 여러 컴포넌트가 동시에 불러도 계산은 한 번만 나가게 프로미스를 공유한다. */
export function loadChampionIconHashes(): Promise<ChampionHash[]> {
  const cached = readCache()
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return Promise.resolve(cached.hashes)
  }
  if (!inflight) {
    inflight = buildHashes()
      .catch(() => cached?.hashes ?? [])
      .finally(() => {
        inflight = null
      })
  }
  return inflight
}

async function buildHashes(): Promise<ChampionHash[]> {
  const champions = await loadChampions()
  const results = await mapWithConcurrency(champions, 8, async (c) => {
    const img = await loadImage(c.imageUrl)
    return { id: c.id, name: c.name, imageUrl: c.imageUrl, hash: computeImageHash(img) }
  })
  const hashes = results.filter((h): h is ChampionHash => h !== null)
  writeCache({ fetchedAt: Date.now(), hashes })
  return hashes
}
