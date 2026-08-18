import { champRecords, laneDistribution, winRecord } from '../lib/stats'
import { LANES, LANE_LABEL, type MatchRecord, type Player } from '../types'

interface Props {
  players: Player[]
  matches: MatchRecord[]
}

export default function StatsPanel({ players, matches }: Props) {
  if (matches.length === 0) {
    return (
      <div className="card">
        <h2>전적 · 포지션 분포</h2>
        <p className="empty">기록된 판이 없습니다. 배정을 확정하고 승패를 남기면 여기 쌓입니다.</p>
      </div>
    )
  }

  const played = players.filter((p) => matches.some((m) => m.lanes.some((l) => l.playerId === p.id)))

  return (
    <div className="card">
      <div className="stage-head">
        <h2>전적 · 포지션 분포</h2>
        <span className="muted">{matches.length}판 기록</span>
      </div>

      <table className="grid stats">
        <thead>
          <tr>
            <th>멤버</th>
            {LANES.map((l) => <th key={l} className="num">{LANE_LABEL[l]}</th>)}
            <th className="num">판</th>
            <th className="num">승률</th>
            <th>쏠림</th>
            <th>주력 챔프</th>
          </tr>
        </thead>
        <tbody>
          {played.map((p) => {
            const dist = laneDistribution(p.id, matches)
            const rec = winRecord(p.id, matches)
            const champs = champRecords(p.id, matches)
            const top = champs[0]
            const max = Math.max(1, ...LANES.map((l) => dist.counts[l]))
            return (
              <tr key={p.id}>
                <td><strong>{p.name}</strong></td>
                {LANES.map((l) => (
                  <td key={l} className="num bar-cell">
                    <span className="mini-bar" style={{ width: `${(dist.counts[l] / max) * 100}%` }} />
                    <span className="bar-num">{dist.counts[l] || ''}</span>
                  </td>
                ))}
                <td className="num">{dist.total}</td>
                <td className="num">
                  {rec.total ? (
                    <span className={rec.rate >= 50 ? 'up' : 'down'}>
                      {rec.rate.toFixed(0)}%
                      <em className="muted"> {rec.wins}승{rec.losses}패</em>
                    </span>
                  ) : '-'}
                </td>
                <td>
                  {dist.skewLane ? (
                    <span className="badge warn">
                      {LANE_LABEL[dist.skewLane]} +{dist.skewPct.toFixed(0)}%
                    </span>
                  ) : (
                    <span className="muted">{dist.total < LANES.length * 2 ? '표본 부족' : '고름'}</span>
                  )}
                </td>
                <td>
                  {top ? (
                    <span>
                      {top.champion}
                      <em className="muted"> {top.rate.toFixed(0)}% ({top.wins}승{top.losses}패)</em>
                    </span>
                  ) : (
                    <span className="muted">-</span>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>

      <p className="note">
        쏠림은 <strong>균등 배정 기대치 대비 +30% 이상</strong>일 때만 표시합니다.
        10판도 안 되면 편향이라 부를 수 없어 "표본 부족"으로 둡니다.
      </p>
    </div>
  )
}
