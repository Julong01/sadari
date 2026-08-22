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

/**
 * 사전이 이 비율보다 부족하면 "완성됐다"고 안 본다 — 실측(실사용 리포트)에서 전혀
 * 엉뚱한 챔프가 그럴듯한 신뢰도로 계속 나오는 문제를 겪었는데, 원인 후보 중 하나가
 * 이거였다: 170여 개 이미지를 병렬로 받다가 일부가 네트워크 문제로 실패하면, 그
 * 불완전한 사전이 24시간 동안 그대로 캐싱돼서 그 뒤로 계속 "있는 것 중에 제일
 * 가까운" 엉뚱한 챔프만 나온다. 완성도가 낮으면 아예 캐싱을 안 해서 다음 로드
 * 때 다시 시도하게 한다.
 */
const MIN_COMPLETE_RATIO = 0.9

/** 디버그 화면에서 "사전이 온전한지"를 눈으로 확인할 수 있게 노출한다. */
export function getCachedIconHashCount(): number {
  return readCache()?.hashes.length ?? 0
}

/** 캐시가 의심스러울 때(사전 불완전 등) 강제로 다시 만들게 하는 디버그용 진입점. */
export function clearChampionIconHashCache(): void {
  try {
    localStorage.removeItem(CACHE_KEY)
  } catch {
    // no-op
  }
}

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

async function fetchOne(c: { id: string; name: string; imageUrl: string }): Promise<ChampionHash> {
  const img = await loadImage(c.imageUrl)
  return { id: c.id, name: c.name, imageUrl: c.imageUrl, hash: computeImageHash(img) }
}

async function buildHashes(): Promise<ChampionHash[]> {
  const champions = await loadChampions()
  const firstPass = await mapWithConcurrency(champions, 8, fetchOne)

  // 실패한 것만 한 번 더 시도한다 — 170개 병렬 요청 중 일부가 일시적 네트워크
  // 문제로 실패하는 건 흔하다. 재시도 없이 그대로 굳히면 그 실패분이 통째로
  // 사전에서 영영 빠진 채 24시간 캐싱된다.
  const failedIndexes = firstPass.map((h, i) => (h ? -1 : i)).filter((i) => i >= 0)
  if (failedIndexes.length > 0) {
    const retried = await mapWithConcurrency(
      failedIndexes.map((i) => champions[i]),
      4,
      fetchOne,
    )
    retried.forEach((h, k) => {
      if (h) firstPass[failedIndexes[k]] = h
    })
  }

  const hashes = firstPass.filter((h): h is ChampionHash => h !== null)
  const completeRatio = champions.length > 0 ? hashes.length / champions.length : 1
  if (completeRatio >= MIN_COMPLETE_RATIO) {
    writeCache({ fetchedAt: Date.now(), hashes })
  } else {
    // 캐싱을 안 해서, 다음 loadChampionIconHashes() 호출(다음 캡쳐 판) 때 다시 시도된다.
    console.warn(
      `챔프 아이콘 사전이 불완전합니다(${hashes.length}/${champions.length}) — 캐싱하지 않고 다음에 다시 시도합니다.`,
    )
  }
  return hashes
}
