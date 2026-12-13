/**
 * 챔프 목록 — Riot Data Dragon(무료, 키 불필요, CORS 전체 허용). 자체 서버 없이
 * 브라우저에서 바로 fetch한다. 실패하면(오프라인 등) 자유 입력으로 자연스럽게
 * 폴백하도록 빈 배열을 준다 — ChampionPicker가 목록 없이도 직접 입력으로 동작한다.
 */

export interface ChampionInfo {
  id: string
  name: string
  /** 정사각 초상화. 버전을 못 구했을 때(캐시 없이 오프라인 등)만 없다. */
  imageUrl: string
  /**
   * Data Dragon 역할 태그(Fighter/Tank/Mage/Assassin/Marksman/Support). 올랜덤의
   * "라인 성향 반영" 챔프 뽑기에 쓴다. 태그 도입 전 캐시엔 없어서 옵셔널.
   */
  tags?: string[]
}

const VERSIONS_URL = 'https://ddragon.leagueoflegends.com/api/versions.json'
const CHAMPION_URL = (version: string) =>
  `https://ddragon.leagueoflegends.com/cdn/${version}/data/ko_KR/champion.json`
const IMAGE_URL = (version: string, id: string) =>
  `https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${id}.png`

const CACHE_KEY = 'ladder-draft:champions-cache'
const CACHE_TTL_MS = 24 * 60 * 60 * 1000 // 하루 — 패치 나오는 주기보다 짧게

interface Cache {
  version: string
  fetchedAt: number
  champions: ChampionInfo[]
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
    // 저장 실패해도 이번 세션에서 쓰는 덴 지장 없다.
  }
}

async function fetchChampions(): Promise<ChampionInfo[]> {
  const versions = (await fetch(VERSIONS_URL).then((r) => r.json())) as string[]
  const version = versions[0]
  const data = (await fetch(CHAMPION_URL(version)).then((r) => r.json())) as {
    data: Record<string, { id: string; name: string; tags?: string[] }>
  }
  const champions = Object.values(data.data)
    .map((c) => ({ id: c.id, name: c.name, imageUrl: IMAGE_URL(version, c.id), tags: c.tags ?? [] }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
  writeCache({ version, fetchedAt: Date.now(), champions })
  return champions
}

let inflight: Promise<ChampionInfo[]> | null = null

/** 여러 컴포넌트가 동시에 불러도 fetch는 한 번만 나가게 프로미스를 공유한다. */
export function loadChampions(): Promise<ChampionInfo[]> {
  const cached = readCache()
  // 태그 필드 도입 전 캐시는 아직 신선해도 다시 받는다 — 올랜덤 라인 성향이 태그를 본다.
  const hasTags = !!cached?.champions[0]?.tags
  if (cached && hasTags && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return Promise.resolve(cached.champions)
  }
  if (!inflight) {
    inflight = fetchChampions()
      .catch(() => cached?.champions ?? [])
      .finally(() => {
        inflight = null
      })
  }
  return inflight
}
