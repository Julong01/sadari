import { useEffect, useState } from 'react'
import { loadChampions, type ChampionInfo } from '../lib/champions'
import { balanceOf, effectiveScore, laneFitKind, LANE_FIT_LABEL, shortTier, toTeams } from '../lib/scoring'
import type { Lane, MatchRecord, Player } from '../types'
import AiAnalysis from '../features/ai/AiAnalysis'

export interface PredictionPair {
  lane: Lane | null
  a: Player
  b: Player
  aChampion: string
  bChampion: string
}

interface Props {
  teamLabels: [string, string]
  pairs: PredictionPair[]
  /** AI 분석 컨텍스트용 내전 기록 */
  matches?: MatchRecord[]
}

/**
 * "밴픽 완료 후" 나오는 리캡 카드. 새로 만든 승률 예측 모델이 아니다 — 사다리 배정
 * 때 이미 나온 `scoring.ts` 밸런스 점수(`TeamResult`가 배정 직후 보여주는 것과 같은
 * 계산)를, 이번 판에서 고른 챔프 구성과 함께 한 번 더 보여주는 확인 화면일 뿐이다.
 * 챔프가 이 점수에 영향을 주지는 않는다 — "우리 팀이 이렇게 됐다"를 게임 들어가기
 * 전에 정리해서 보여주는 용도.
 */
export default function PredictionScreen({ teamLabels, pairs, matches = [] }: Props) {
  const [champions, setChampions] = useState<ChampionInfo[]>([])

  useEffect(() => {
    let alive = true
    loadChampions().then((list) => {
      if (alive) setChampions(list)
    })
    return () => {
      alive = false
    }
  }, [])

  const champByName = (name: string) => champions.find((c) => c.name === name)

  const report = balanceOf(toTeams(pairs, teamLabels))

  return (
    <div className="card">
      <div className="stage-head">
        <h2>예상 매치업</h2>
        <span className="muted">밴픽 완료 — 사다리 때 나온 밸런스 점수에 이번 챔프 구성을 얹어 다시 보여줍니다</span>
      </div>

      <div className="balance">
        <div className="balance-bar">
          <div className="side a" style={{ width: `${report.shares[0]}%` }}>
            {report.shares[0].toFixed(1)}%
          </div>
          <div className="side b" style={{ width: `${report.shares[1]}%` }}>
            {report.shares[1].toFixed(1)}%
          </div>
        </div>
        <div className="balance-meta">
          <span className={`verdict v-${report.verdict}`}>{report.verdict}</span>
          <span className="muted">
            {teamLabels[0]} {Math.round(report.totals[0])} · {teamLabels[1]} {Math.round(report.totals[1])}
          </span>
        </div>
      </div>

      <table className="grid">
        <thead>
          <tr>
            <th>라인</th>
            <th>{teamLabels[0]}</th>
            <th>{teamLabels[1]}</th>
          </tr>
        </thead>
        <tbody>
          {pairs.map((p) => (
            <tr key={String(p.lane)}>
              <td className="lane-cell">{p.lane ?? '-'}</td>
              <td>
                <MatchupCell player={p.a} lane={p.lane} championName={p.aChampion} champion={champByName(p.aChampion)} />
              </td>
              <td>
                <MatchupCell player={p.b} lane={p.lane} championName={p.bChampion} champion={champByName(p.bChampion)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <AiAnalysis pairs={pairs} teamLabels={teamLabels} matches={matches} champions={champions} />
    </div>
  )
}

function MatchupCell({
  player,
  lane,
  championName,
  champion,
}: {
  player: Player
  lane: Lane | null
  championName: string
  champion?: ChampionInfo
}) {
  const fit = laneFitKind(player, lane)
  return (
    <div className="pcell">
      {champion ? (
        <img src={champion.imageUrl} alt={champion.name} className="champ-thumb" />
      ) : (
        <span className="champ-thumb placeholder" />
      )}
      <strong>{player.name}</strong>
      <span className="tier">{shortTier(player)}</span>
      <span className={`fit fit-${fit}`}>{LANE_FIT_LABEL[fit]}</span>
      <span className="muted">{championName || '미정'}</span>
      <span className="score">{Math.round(effectiveScore(player, lane))}</span>
    </div>
  )
}
