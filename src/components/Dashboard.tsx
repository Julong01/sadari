import { useMemo } from 'react'
import { champPickCounts, dateKey, longestStreaks, winRecord } from '../lib/stats'
import type { MatchRecord, Player } from '../types'
import StatsPanel from './StatsPanel'

interface Props {
  players: Player[]
  matches: MatchRecord[]
  onStartToday: () => void
}

/** 승률 리더보드는 표본 10판부터 — 쏠림 판정과 같은 기준을 쓴다. */
const MIN_SAMPLE = 10

export default function Dashboard({ players, matches, onStartToday }: Props) {
  const decided = useMemo(() => matches.filter((m) => m.winner !== 'NONE'), [matches])

  const topRate = useMemo(() => {
    let best: { player: Player; rate: number; total: number } | null = null
    for (const p of players) {
      const rec = winRecord(p.id, matches)
      if (rec.total < MIN_SAMPLE) continue
      if (!best || rec.rate > best.rate) best = { player: p, rate: rec.rate, total: rec.total }
    }
    return best
  }, [players, matches])

  /** 승률과 별개로 "그냥 제일 많이 이긴/진 사람" — 표본 임계값 없이 전체 기간 누적. */
  const topWins = useMemo(() => {
    let best: { player: Player; wins: number } | null = null
    for (const p of players) {
      const wins = winRecord(p.id, matches).wins
      if (wins > 0 && (!best || wins > best.wins)) best = { player: p, wins }
    }
    return best
  }, [players, matches])

  const topLosses = useMemo(() => {
    let best: { player: Player; losses: number } | null = null
    for (const p of players) {
      const losses = winRecord(p.id, matches).losses
      if (losses > 0 && (!best || losses > best.losses)) best = { player: p, losses }
    }
    return best
  }, [players, matches])

  const streaks = useMemo(() => longestStreaks(matches), [matches])
  const topWinStreak = useMemo(
    () => streaks.reduce<typeof streaks[number] | null>((a, b) => (!a || b.longestWinStreak > a.longestWinStreak ? b : a), null),
    [streaks],
  )
  const topLossStreak = useMemo(
    () => streaks.reduce<typeof streaks[number] | null>((a, b) => (!a || b.longestLossStreak > a.longestLossStreak ? b : a), null),
    [streaks],
  )
  const topChamp = useMemo(() => champPickCounts(matches)[0], [matches])

  const todayKey = dateKey(Date.now())
  const todayCount = matches.filter((m) => dateKey(m.createdAt) === todayKey).length

  const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? '?'

  return (
    <div>
      <div className="card slim dash-cta">
        <div>
          <h2>오늘 {todayKey}</h2>
          <span className="muted">{todayCount > 0 ? `오늘 ${todayCount}판 기록됨` : '아직 기록 없음'}</span>
        </div>
        <button className="btn primary" onClick={onStartToday}>
          {todayCount > 0 ? '오늘 세션 이어하기' : '오늘 세션 시작하기'}
        </button>
      </div>

      <h3 className="sub">전체 기록 — 역대 누적</h3>
      <div className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">📋 총 판수</span>
          <span className="kpi-value">{matches.length}</span>
          <span className="kpi-sub">기록 안 함 제외 {decided.length}판</span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">🏆 최다승</span>
          {topWins ? (
            <>
              <span className="kpi-value up">{topWins.player.name}</span>
              <span className="kpi-sub">{topWins.wins}승</span>
            </>
          ) : (
            <span className="kpi-sub">기록 없음</span>
          )}
        </div>

        <div className="kpi-card">
          <span className="kpi-label">💀 최다패</span>
          {topLosses ? (
            <>
              <span className="kpi-value down">{topLosses.player.name}</span>
              <span className="kpi-sub">{topLosses.losses}패</span>
            </>
          ) : (
            <span className="kpi-sub">기록 없음</span>
          )}
        </div>

        <div className="kpi-card">
          <span className="kpi-label">📈 최다 승률</span>
          {topRate ? (
            <>
              <span className="kpi-value up">{topRate.player.name}</span>
              <span className="kpi-sub">{topRate.rate.toFixed(0)}% · {topRate.total}판</span>
            </>
          ) : (
            <span className="kpi-sub">표본 {MIN_SAMPLE}판 채운 사람 없음</span>
          )}
        </div>

        <div className="kpi-card">
          <span className="kpi-label">🔥 역대 최다 연승</span>
          {topWinStreak && topWinStreak.longestWinStreak > 0 ? (
            <>
              <span className="kpi-value up">{nameOf(topWinStreak.playerId)}</span>
              <span className="kpi-sub">{topWinStreak.longestWinStreak}연승</span>
            </>
          ) : (
            <span className="kpi-sub">기록 없음</span>
          )}
        </div>

        <div className="kpi-card">
          <span className="kpi-label">🥶 역대 최다 연패</span>
          {topLossStreak && topLossStreak.longestLossStreak > 0 ? (
            <>
              <span className="kpi-value down">{nameOf(topLossStreak.playerId)}</span>
              <span className="kpi-sub">{topLossStreak.longestLossStreak}연패</span>
            </>
          ) : (
            <span className="kpi-sub">기록 없음</span>
          )}
        </div>

        <div className="kpi-card">
          <span className="kpi-label">⭐ 최다 픽 챔프</span>
          {topChamp ? (
            <>
              <span className="kpi-value">{topChamp.champion}</span>
              <span className="kpi-sub">{topChamp.count}회</span>
            </>
          ) : (
            <span className="kpi-sub">기록 없음</span>
          )}
        </div>
      </div>

      <h3 className="sub">멤버별 상세</h3>
      <StatsPanel players={players} matches={matches} />
    </div>
  )
}
