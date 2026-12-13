/**
 * Supabase 동기화. 여기 있는 매핑 함수(rowToPlayer 등)는 순수 함수라 네트워크 없이
 * 테스트할 수 있다 — 실제 fetch가 도는 함수들은 크루 프로젝트가 있어야 검증 가능하다.
 *
 * 공유되는 건 players/matches뿐이다. presets·drafts·stamps는 기기별 개인 편의 기능이라
 * 로컬에만 남긴다(docs/db.md 참고).
 */
import { dateKey } from './stats'
import { getCrewId, getSupabaseClient, isSupabaseConfigured } from './supabase'
import { LANES, type BestOf, type Lane, type MatchOutcome, type MatchRecord, type Player } from '../types'
import type { RiotSnapshot } from '../../server/riot'

interface PlayerRow {
  id: string
  crew_id: string
  name: string
  origin: string
  tier: string
  division: number | null
  possible_lanes: string[]
  main_champions: string[]
  manual_score: number
  active: boolean
  /** 나중에 추가된 컬럼(docs/db.md 마이그레이션). 적용 전 DB엔 없다. */
  riot_id?: string | null
  riot_snapshot?: RiotSnapshot | null
}

interface MatchRow {
  id: string
  crew_id: string
  session_key: string
  played_at: string
  winner: string | null
  /** 커피 내기 세트 — 마이그레이션 전 DB엔 컬럼이 없어서 옵셔널 */
  bet_id?: string | null
  bet_best_of?: number | null
}

interface MatchSlotRow {
  match_id: string
  player_id: string
  team: string
  lane: string
  champion: string | null
}

export function playerToRow(p: Player, crewId: string): PlayerRow {
  return {
    id: p.id,
    crew_id: crewId,
    name: p.name,
    origin: p.origin,
    tier: p.tier,
    division: p.division,
    possible_lanes: p.possibleLanes,
    main_champions: p.mainChampions,
    manual_score: p.manualScore,
    active: p.active,
    riot_id: p.riotId ?? null,
    riot_snapshot: p.riot ?? null,
  }
}

export function rowToPlayer(row: PlayerRow): Player {
  return {
    id: row.id,
    name: row.name,
    // 컬럼 추가 전 행이 남아있을 수 있어 없으면 크루 고정 멤버로 취급.
    origin: row.origin === 'guest' ? 'guest' : 'crew',
    tier: row.tier as Player['tier'],
    division: (row.division ?? 4) as Player['division'],
    possibleLanes: (row.possible_lanes ?? []).filter((l): l is Lane => (LANES as readonly string[]).includes(l)),
    mainChampions: row.main_champions ?? [],
    manualScore: row.manual_score,
    active: row.active,
    ...(row.riot_id ? { riotId: row.riot_id } : {}),
    ...(row.riot_snapshot ? { riot: row.riot_snapshot } : {}),
  }
}

/**
 * riot_id/riot_snapshot 컬럼 마이그레이션 전 DB면 PostgREST가 "그런 컬럼 없음"(PGRST204)
 * 으로 upsert 전체를 거절한다. 그때는 Riot 필드만 빼고 다시 보낸다 — 마이그레이션을
 * 안 돌린 크루도 기존 기능이 안 깨지게. (Riot 정보는 그 기기 로컬에만 남는다)
 */
export function isMissingColumnError(error: { code?: string; message?: string } | null): boolean {
  return !!error && (error.code === 'PGRST204' || /riot_(id|snapshot)/.test(error.message ?? ''))
}

/**
 * 5v5(팀+라인 10칸)로 온전히 채워진 판만 공유 저장한다 — match_slot의
 * team/lane not-null 제약과도 맞고, 캐주얼(인원수 자유) 판은 굳이 셋이서
 * 볼 것도 없어 로컬에만 남는다.
 */
export function matchToRows(m: MatchRecord, crewId: string): { match: MatchRow; slots: MatchSlotRow[] } | null {
  const slots = m.lanes
    .filter((l): l is { playerId: string; team: string; lane: Lane } => !!l.team && !!l.lane)
    .map((l) => ({
      match_id: m.id,
      player_id: l.playerId,
      team: l.team,
      lane: l.lane,
      champion: m.champions.find((c) => c.playerId === l.playerId)?.champion || null,
    }))
  if (slots.length !== 10) return null

  return {
    match: {
      id: m.id,
      crew_id: crewId,
      session_key: dateKey(m.createdAt),
      played_at: new Date(m.createdAt).toISOString(),
      winner: m.winner === 'NONE' ? null : m.winner,
      ...(m.bet ? { bet_id: m.bet.id, bet_best_of: m.bet.bestOf } : {}),
    },
    slots,
  }
}

export function rowsToMatch(row: MatchRow, slotRows: MatchSlotRow[]): MatchRecord {
  return {
    id: row.id,
    draftId: row.id, // 원격엔 드래프트 감사기록이 없다 — 안 쓰이는 필드라 자기 id로 채운다.
    createdAt: new Date(row.played_at).getTime(),
    winner: (row.winner ?? 'NONE') as MatchOutcome,
    lanes: slotRows.map((s) => ({ playerId: s.player_id, team: s.team, lane: s.lane as Lane })),
    champions: slotRows
      .filter((s) => s.champion)
      .map((s) => ({ playerId: s.player_id, champion: s.champion! })),
    ...(row.bet_id && [1, 3, 5].includes(row.bet_best_of ?? 0)
      ? { bet: { id: row.bet_id, bestOf: row.bet_best_of as BestOf } }
      : {}),
  }
}

export async function pullRemoteState(): Promise<
  { players: Player[]; matches: MatchRecord[]; fearlessResets: Record<string, number> } | null
> {
  if (!isSupabaseConfigured()) return null
  const supabase = getSupabaseClient()
  const [playersRes, matchesRes, slotsRes, crewRes] = await Promise.all([
    supabase.from('player').select('*'),
    supabase.from('match').select('*'),
    supabase.from('match_slot').select('*'),
    supabase.from('crew').select('fearless_resets').eq('id', getCrewId()).maybeSingle(),
  ])
  if (playersRes.error) throw playersRes.error
  if (matchesRes.error) throw matchesRes.error
  if (slotsRes.error) throw slotsRes.error
  if (crewRes.error) throw crewRes.error

  const slotsByMatch = new Map<string, MatchSlotRow[]>()
  for (const s of (slotsRes.data ?? []) as MatchSlotRow[]) {
    const list = slotsByMatch.get(s.match_id)
    if (list) list.push(s)
    else slotsByMatch.set(s.match_id, [s])
  }

  const rawResets = (crewRes.data as { fearless_resets: Record<string, string> } | null)?.fearless_resets ?? {}
  const fearlessResets = Object.fromEntries(
    Object.entries(rawResets).map(([date, iso]) => [date, new Date(iso).getTime()]),
  )

  return {
    players: ((playersRes.data ?? []) as PlayerRow[]).map(rowToPlayer),
    matches: ((matchesRes.data ?? []) as MatchRow[]).map((row) =>
      rowsToMatch(row, slotsByMatch.get(row.id) ?? []),
    ),
    fearlessResets,
  }
}

/**
 * 날짜별 피어리스 초기화 — 크루 공용 jsonb 맵이라 여기서 바꾸면 다른 사람 화면에도
 * (새로고침 시) 반영된다. read-modify-write라 같은 순간 서로 다른 날짜를 동시에
 * 초기화하면 드물게 덮어쓸 수 있다 — 친구끼리 캐주얼하게 쓰는 도구라 감수한다.
 */
export async function pushFearlessReset(date: string, ts: number): Promise<void> {
  if (!isSupabaseConfigured()) return
  const supabase = getSupabaseClient()
  const { data, error: readErr } = await supabase
    .from('crew')
    .select('fearless_resets')
    .eq('id', getCrewId())
    .maybeSingle()
  if (readErr) throw readErr
  const current = (data as { fearless_resets: Record<string, string> } | null)?.fearless_resets ?? {}
  const merged = { ...current, [date]: new Date(ts).toISOString() }
  const { error } = await supabase.from('crew').update({ fearless_resets: merged }).eq('id', getCrewId())
  if (error) throw error
}

export async function pushPlayer(p: Player): Promise<void> {
  if (!isSupabaseConfigured()) return
  const supabase = getSupabaseClient()
  const row = playerToRow(p, getCrewId())
  const { error } = await supabase.from('player').upsert(row)
  if (isMissingColumnError(error)) {
    const { riot_id: _id, riot_snapshot: _snap, ...legacy } = row
    void _id
    void _snap
    const { error: retryErr } = await supabase.from('player').upsert(legacy)
    if (retryErr) throw retryErr
    return
  }
  if (error) throw error
}

export async function removeRemotePlayer(id: string): Promise<void> {
  if (!isSupabaseConfigured()) return
  const { error } = await getSupabaseClient().from('player').delete().eq('id', id)
  if (error) throw error
}

export async function pushMatch(m: MatchRecord): Promise<void> {
  if (!isSupabaseConfigured()) return
  const rows = matchToRows(m, getCrewId())
  if (!rows) return
  const supabase = getSupabaseClient()
  let { error: matchErr } = await supabase.from('match').upsert(rows.match)
  // bet 컬럼 마이그레이션 전 DB — 내기 정보만 빼고 판 자체는 올린다(내기는 이 기기 로컬에만).
  if (matchErr?.code === 'PGRST204' && 'bet_id' in rows.match) {
    const { bet_id: _id, bet_best_of: _bo, ...plain } = rows.match
    void _id
    void _bo
    ;({ error: matchErr } = await supabase.from('match').upsert(plain))
  }
  if (matchErr) throw matchErr
  const { error: slotErr } = await supabase.from('match_slot').upsert(rows.slots)
  if (slotErr) throw slotErr
}
