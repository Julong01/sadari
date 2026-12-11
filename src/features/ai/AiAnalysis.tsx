import { useState } from 'react'
import { postApi } from '../../lib/api'
import type { ChampionInfo } from '../../lib/champions'
import { LANE_LABEL, type Lane, type MatchRecord } from '../../types'
import type { AiMatchAnalysis } from '../../../server/ai'
import { buildMatchContext, type ContextPair } from './context'

interface Props {
  pairs: ContextPair[]
  teamLabels: [string, string]
  matches: MatchRecord[]
  champions: ChampionInfo[]
}

type Status =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'error'; msg: string }
  | { kind: 'done'; a: AiMatchAnalysis; key: string }

/**
 * 밴픽 완료 후 "AI 분석" — 팀·챔프·내전 기록·솔랭 폼을 보내 승률 예측과 라인별 코멘트를
 * 받는다. 버튼을 눌렀을 때만 호출한다(자동 호출하면 챔프 하나 바꿀 때마다 비용이 나간다).
 */
export default function AiAnalysis({ pairs, teamLabels, matches, champions }: Props) {
  const [status, setStatus] = useState<Status>({ kind: 'idle' })

  const key = pairs.map((p) => `${p.a.id}:${p.aChampion}|${p.b.id}:${p.bChampion}`).join(',')
  const stale = status.kind === 'done' && status.key !== key

  async function run() {
    setStatus({ kind: 'loading' })
    const res = await postApi<{ analysis: AiMatchAnalysis }>(
      'ai',
      buildMatchContext(pairs, teamLabels, matches, champions),
    )
    setStatus(res.ok ? { kind: 'done', a: res.analysis, key } : { kind: 'error', msg: res.error })
  }

  const teamName = (edge: 'A' | 'B') => (edge === 'A' ? teamLabels[0] : teamLabels[1])

  return (
    <div className="ai-box">
      <div className="row-gap">
        <strong>🤖 AI 매치 분석</strong>
        <button className="btn tiny primary" onClick={run} disabled={status.kind === 'loading'}>
          {status.kind === 'loading' ? '분석 중… (수십 초 걸릴 수 있음)' : status.kind === 'done' ? '다시 분석' : '분석하기'}
        </button>
        {stale && <span className="muted">챔프 구성이 바뀌었습니다 — 다시 분석해 보세요</span>}
      </div>

      {status.kind === 'error' && <p className="ai-error">{status.msg}</p>}

      {status.kind === 'done' && (
        <div className="ai-result">
          <div className="balance-bar" style={{ marginTop: 10 }}>
            <div className="side a" style={{ width: `${status.a.winProbabilityA}%` }}>
              {teamLabels[0]} {status.a.winProbabilityA}%
            </div>
            <div className="side b" style={{ width: `${100 - status.a.winProbabilityA}%` }}>
              {teamLabels[1]} {100 - status.a.winProbabilityA}%
            </div>
          </div>
          <p className="ai-headline">{status.a.headline}</p>
          <ul className="ai-factors">
            {status.a.keyFactors.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
          <table className="grid">
            <tbody>
              {status.a.lanes.map((l) => (
                <tr key={l.lane}>
                  <td className="lane-cell">{LANE_LABEL[l.lane as Lane] ?? l.lane}</td>
                  <td>
                    <span className={`ai-edge edge-${l.edge}`}>
                      {l.edge === 'even' ? '팽팽' : `${teamName(l.edge)} 우세`}
                    </span>{' '}
                    {l.comment}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="ai-tips">
            <p>
              <b>{teamLabels[0]}</b> {status.a.tipsA}
            </p>
            <p>
              <b>{teamLabels[1]}</b> {status.a.tipsB}
            </p>
          </div>
          <p className="note">재미용 예측입니다. 내전 기록·솔랭 최근 전적·챔프 구성만 보고 판단합니다.</p>
        </div>
      )}
    </div>
  )
}
