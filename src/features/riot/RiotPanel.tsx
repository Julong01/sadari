import { useEffect, useMemo, useState } from 'react'
import { loadChampions, type ChampionInfo } from '../../lib/champions'
import { formatTier } from '../../lib/scoring'
import { LANE_LABEL, TIER_LABEL, type Player } from '../../types'
import type { RatingBreakdown, RatingOptions } from '../rating/rating'
import { canRefresh, fetchRiotSnapshot, rankToTier, refreshPatch, riotStats } from './riot'

function useChampionNames() {
  const [list, setList] = useState<ChampionInfo[]>([])
  useEffect(() => {
    let alive = true
    loadChampions().then((l) => alive && setList(l))
    return () => {
      alive = false
    }
  }, [])
  return useMemo(() => new Map(list.map((c) => [c.id, c])), [list])
}

/** 멤버 줄에 붙는 한 줄 요약 — 솔랭 티어 · 최근 승패 · 보정 점수. */
export function RiotChips({ player, rating }: { player: Player; rating?: RatingBreakdown }) {
  const stats = riotStats(player.riot)
  const rank = player.riot?.rank
  return (
    <>
      {rank && (
        <span className="chip" title="솔로랭크">
          솔랭 {TIER_LABEL[rank.tier as keyof typeof TIER_LABEL] ?? rank.tier} {rank.division} · {rank.lp}LP
        </span>
      )}
      {stats && (
        <span className="chip" title="최근 솔랭">
          최근 {stats.wins}승 {stats.games - stats.wins}패 · KDA {stats.kda}
        </span>
      )}
      {rating && rating.total !== 0 && (
        <span
          className={`adj ${rating.total > 0 ? 'up' : 'down'}`}
          title={`내전 Elo ${signed(rating.internal)} (${rating.internalGames}판) · 솔랭 폼 ${signed(rating.riotForm)}`}
        >
          보정 {signed(rating.total)}
        </span>
      )}
    </>
  )
}

function signed(n: number) {
  return `${n > 0 ? '+' : ''}${n}`
}

interface DetailProps {
  player: Player
  rating?: RatingBreakdown
  onUpdate: (patch: Partial<Player>) => void
  onToast: (msg: string) => void
}

/** 펼침 상세 — 불러오기·티어 적용·최근 경기 목록. */
export function RiotDetail({ player, rating, onUpdate, onToast }: DetailProps) {
  const [busy, setBusy] = useState(false)
  const champs = useChampionNames()
  const stats = riotStats(player.riot)
  const soloTier = rankToTier(player.riot)

  async function refresh() {
    if (!player.riotId) return
    setBusy(true)
    const res = await fetchRiotSnapshot(player.riotId)
    setBusy(false)
    if (!res.ok) return onToast(res.error)
    const { patch, tierChanged } = refreshPatch(player, res.snapshot)
    onUpdate(patch)
    onToast(tierChanged ? `${player.name} 갱신 완료 — 티어 ${formatTier({ ...player, ...patch })}` : `${player.name} 전적 갱신 완료`)
  }

  if (!player.riotId) {
    return <div className="riot-detail muted">수정에서 Riot ID(이름#태그)를 넣으면 솔랭 전적을 불러올 수 있습니다.</div>
  }

  const tierDiffers = soloTier && (soloTier.tier !== player.tier || soloTier.division !== player.division)

  return (
    <div className="riot-detail">
      <div className="row-gap">
        <strong>{player.riotId}</strong>
        <button className="btn tiny" disabled={busy} onClick={refresh}>
          {busy ? '불러오는 중…' : player.riot ? '↻ 갱신' : '전적 불러오기'}
        </button>
        {player.riot && (
          <span className="muted">{new Date(player.riot.fetchedAt).toLocaleString('ko-KR')} 기준</span>
        )}
        {tierDiffers && (
          <button
            className="btn tiny primary"
            onClick={() => {
              onUpdate({ tier: soloTier.tier, division: soloTier.division })
              onToast('솔랭 티어를 적용했습니다')
            }}
            title={`지금 ${formatTier(player)}`}
          >
            솔랭 티어 적용 ({TIER_LABEL[soloTier.tier]} {soloTier.division})
          </button>
        )}
      </div>

      {player.riot && !player.riot.rank && <p className="muted">이번 시즌 솔랭 기록 없음(언랭)</p>}

      {stats && (
        <>
          <div className="row-gap" style={{ marginTop: 6 }}>
            <span>
              최근 솔랭 {stats.games}판 {stats.wins}승 ({Math.round((stats.wins / stats.games) * 100)}%)
            </span>
            <span>KDA {stats.kda}</span>
            <span className="muted">
              주 라인 {stats.lanes.slice(0, 2).map((l) => `${LANE_LABEL[l.lane]} ${l.games}`).join(' · ') || '-'}
            </span>
          </div>
          <div className="riot-champs">
            {stats.champions.slice(0, 5).map((c) => {
              const info = champs.get(c.id)
              return (
                <span key={c.id} className="chip">
                  {info && <img src={info.imageUrl} alt="" />}
                  {info?.name ?? c.id} {c.wins}/{c.games}
                </span>
              )
            })}
          </div>
          <div className="riot-games">
            {player.riot!.matches.map((m) => (
              <span
                key={m.matchId}
                className={`riot-game ${m.win ? 'win' : 'loss'}`}
                title={`${champs.get(m.championId)?.name ?? m.championId} ${m.kills}/${m.deaths}/${m.assists} · 딜 비중 ${Math.round(m.damageShare * 100)}%`}
              >
                {m.win ? '승' : '패'}
              </span>
            ))}
          </div>
        </>
      )}

      {rating && (
        <p className="note">
          보정 점수 {signed(rating.total)} = 내전 Elo {signed(rating.internal)} ({rating.internalGames}판) + 솔랭 폼{' '}
          {signed(rating.riotForm)}
        </p>
      )}
    </div>
  )
}

/** 상단 툴바 — 보정 켜기/끄기 + 전원 갱신(순차, 429면 멈춤). */
export function RatingToolbar({
  players, options, onChangeOptions, onUpdatePlayer, onToast,
}: {
  players: Player[]
  options: RatingOptions
  onChangeOptions: (next: RatingOptions) => void
  onUpdatePlayer: (id: string, patch: Partial<Player>) => void
  onToast: (msg: string) => void
}) {
  const [progress, setProgress] = useState<string | null>(null)
  const targets = players.filter((p) => p.active && canRefresh(p))

  async function refreshAll() {
    let done = 0
    let tierChanges = 0
    for (const p of targets) {
      setProgress(`${done}/${targets.length} · ${p.name}`)
      const res = await fetchRiotSnapshot(p.riotId!)
      if (!res.ok) {
        setProgress(null)
        onToast(`${p.name}: ${res.error}${res.retryAfter ? ` (${res.retryAfter}초 뒤)` : ''} — 여기서 멈춥니다`)
        return
      }
      const { patch, tierChanged } = refreshPatch(p, res.snapshot)
      onUpdatePlayer(p.id, patch)
      if (tierChanged) tierChanges += 1
      done += 1
    }
    setProgress(null)
    onToast(`전적 ${done}명 갱신 완료${tierChanges ? ` · 티어 바뀐 사람 ${tierChanges}명` : ''}`)
  }

  return (
    <div className="row-gap rating-bar">
      <span className="field-label">점수 보정</span>
      <label>
        <input
          type="checkbox"
          checked={options.internal}
          onChange={(e) => onChangeOptions({ ...options, internal: e.target.checked })}
        />
        내전 Elo
      </label>
      <label>
        <input
          type="checkbox"
          checked={options.riotForm}
          onChange={(e) => onChangeOptions({ ...options, riotForm: e.target.checked })}
        />
        솔랭 최근 폼
      </label>
      <span className="spacer" />
      <button className="btn ghost" disabled={!!progress || targets.length === 0} onClick={refreshAll}>
        {progress ? `갱신 중 ${progress}` : `솔랭 전적·티어 갱신 (${targets.length}명)`}
      </button>
    </div>
  )
}
