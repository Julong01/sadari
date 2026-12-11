/**
 * Riot API 프록시 — 서버 전용. API 키를 브라우저에 노출할 수 없고(Riot API는 CORS도
 * 막혀 있다) 그래서 Vercel 함수(api/riot.ts)와 로컬 vite 미들웨어(vite.config.ts)가
 * 이 핸들러 하나를 같이 쓴다.
 *
 * 주의: match-v5는 커스텀 게임(내전)을 주지 않는다. 여기서 가져오는 건 솔로랭크
 * 티어와 최근 솔랭 경기뿐이다 — 내전 기록은 앱이 직접 쌓는다.
 *
 * 개발 키 한도: 초당 20 / 2분당 100. 한 명 조회 = 계정 1 + 리그 1 + 매치목록 1 +
 * 매치 N(기본 10) ≈ 13콜이라, 여러 명을 한 번에 갱신하면 금방 429가 난다. 429는
 * retryAfter와 함께 그대로 돌려주고 재시도는 클라이언트가 한다.
 */

export interface RiotRank {
  tier: string
  /** I~IV → 1~4. 마스터 이상은 1 */
  division: 1 | 2 | 3 | 4
  lp: number
  wins: number
  losses: number
}

export interface RiotMatchBrief {
  matchId: string
  endedAt: number
  durationSec: number
  /** Data Dragon id (예: "MissFortune") — 한글명은 클라이언트가 매핑 */
  championId: string
  /** TOP / JUG / MID / ADC / SUP / '' */
  lane: string
  win: boolean
  kills: number
  deaths: number
  assists: number
  /** 팀 내 챔프 피해량 비중(0~1) */
  damageShare: number
  csPerMin: number
}

export interface RiotSnapshot {
  riotId: string
  puuid: string
  fetchedAt: number
  rank: RiotRank | null
  matches: RiotMatchBrief[]
}

export type RiotResult =
  | { ok: true; snapshot: RiotSnapshot }
  | { ok: false; status: number; error: string; retryAfter?: number }

const PLATFORM = 'https://kr.api.riotgames.com'
const REGIONAL = 'https://asia.api.riotgames.com'
const SOLO_QUEUE = 420
const DIVISIONS: Record<string, 1 | 2 | 3 | 4> = { I: 1, II: 2, III: 3, IV: 4 }
const LANE_MAP: Record<string, string> = { TOP: 'TOP', JUNGLE: 'JUG', MIDDLE: 'MID', BOTTOM: 'ADC', UTILITY: 'SUP' }

class RiotHttpError extends Error {
  status: number
  retryAfter?: number
  constructor(status: number, retryAfter?: number) {
    super(`riot ${status}`)
    this.status = status
    this.retryAfter = retryAfter
  }
}

export function parseRiotId(input: string): { gameName: string; tagLine: string } | null {
  const trimmed = input.trim()
  const i = trimmed.lastIndexOf('#')
  if (i <= 0 || i === trimmed.length - 1) return null
  return { gameName: trimmed.slice(0, i).trim(), tagLine: trimmed.slice(i + 1).trim() }
}

interface Participant {
  puuid: string
  championName: string
  teamId: number
  teamPosition: string
  win: boolean
  kills: number
  deaths: number
  assists: number
  totalDamageDealtToChampions: number
  totalMinionsKilled: number
  neutralMinionsKilled: number
}

export function summarizeMatch(matchId: string, info: {
  gameEndTimestamp: number
  gameDuration: number
  participants: Participant[]
}, puuid: string): RiotMatchBrief | null {
  const me = info.participants.find((p) => p.puuid === puuid)
  if (!me) return null
  const teamDamage = info.participants
    .filter((p) => p.teamId === me.teamId)
    .reduce((s, p) => s + p.totalDamageDealtToChampions, 0)
  const minutes = Math.max(1, info.gameDuration / 60)
  return {
    matchId,
    endedAt: info.gameEndTimestamp,
    durationSec: info.gameDuration,
    championId: me.championName,
    lane: LANE_MAP[me.teamPosition] ?? '',
    win: me.win,
    kills: me.kills,
    deaths: me.deaths,
    assists: me.assists,
    damageShare: teamDamage > 0 ? me.totalDamageDealtToChampions / teamDamage : 0,
    csPerMin: Math.round(((me.totalMinionsKilled + me.neutralMinionsKilled) / minutes) * 10) / 10,
  }
}

export async function lookupRiot(
  riotId: string,
  apiKey: string | undefined,
  opts: { matchCount?: number; fetchImpl?: typeof fetch } = {},
): Promise<RiotResult> {
  if (!apiKey) {
    return { ok: false, status: 503, error: 'RIOT_API_KEY가 서버에 설정돼 있지 않습니다' }
  }
  const parsed = parseRiotId(riotId)
  if (!parsed) return { ok: false, status: 400, error: 'Riot ID는 "이름#태그" 형식이어야 합니다' }

  const doFetch = opts.fetchImpl ?? fetch
  const count = Math.min(Math.max(opts.matchCount ?? 10, 1), 20)

  async function get<T>(url: string): Promise<T> {
    const res = await doFetch(url, { headers: { 'X-Riot-Token': apiKey! } })
    if (!res.ok) {
      const ra = Number(res.headers.get('Retry-After'))
      throw new RiotHttpError(res.status, Number.isFinite(ra) && ra > 0 ? ra : undefined)
    }
    return (await res.json()) as T
  }

  try {
    const account = await get<{ puuid: string; gameName: string; tagLine: string }>(
      `${REGIONAL}/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(parsed.gameName)}/${encodeURIComponent(parsed.tagLine)}`,
    )
    const [entries, matchIds] = await Promise.all([
      get<{ queueType: string; tier: string; rank: string; leaguePoints: number; wins: number; losses: number }[]>(
        `${PLATFORM}/lol/league/v4/entries/by-puuid/${account.puuid}`,
      ),
      get<string[]>(
        `${REGIONAL}/lol/match/v5/matches/by-puuid/${account.puuid}/ids?queue=${SOLO_QUEUE}&start=0&count=${count}`,
      ),
    ])
    const solo = entries.find((e) => e.queueType === 'RANKED_SOLO_5x5')
    const rank: RiotRank | null = solo
      ? {
          tier: solo.tier,
          division: DIVISIONS[solo.rank] ?? 1,
          lp: solo.leaguePoints,
          wins: solo.wins,
          losses: solo.losses,
        }
      : null

    // 매치 상세는 순차로 — 병렬로 쏘면 개발 키 초당 한도에 바로 걸린다.
    const matches: RiotMatchBrief[] = []
    for (const id of matchIds) {
      const m = await get<{ info: Parameters<typeof summarizeMatch>[1] }>(`${REGIONAL}/lol/match/v5/matches/${id}`)
      const brief = summarizeMatch(id, m.info, account.puuid)
      if (brief) matches.push(brief)
    }

    return {
      ok: true,
      snapshot: {
        riotId: `${account.gameName}#${account.tagLine}`,
        puuid: account.puuid,
        fetchedAt: Date.now(),
        rank,
        matches,
      },
    }
  } catch (e) {
    if (e instanceof RiotHttpError) {
      const msg: Record<number, string> = {
        400: '잘못된 요청입니다',
        401: 'API 키가 없거나 잘못됐습니다',
        403: 'API 키가 만료됐거나 권한이 없습니다 (개발 키는 24시간마다 재발급 필요)',
        404: '해당 Riot ID를 찾을 수 없습니다',
        429: 'Riot API 호출 한도 초과 — 잠시 후 다시 시도하세요',
      }
      return { ok: false, status: e.status, error: msg[e.status] ?? `Riot API 오류 (${e.status})`, retryAfter: e.retryAfter }
    }
    return { ok: false, status: 502, error: 'Riot API에 연결하지 못했습니다' }
  }
}
