import { useMemo, useState } from 'react'
import {
  balanceOf, effectiveScore, laneFitKind, LANE_FIT_LABEL, optimizeTeams, shortTier, toTeams,
} from '../lib/scoring'
import type { Slot } from '../lib/slots'
import type { Lane, Player } from '../types'

export interface Assignment {
  slot: Slot
  player: Player
}

interface Props {
  assignments: Assignment[]
  onConfirm: (final: Assignment[]) => void
  confirmed: boolean
}

export default function TeamResult({ assignments, onConfirm, confirmed }: Props) {
  const [rows, setRows] = useState<Assignment[] | null>(null)
  const current = rows ?? assignments

  const twoTeams = useMemo(() => {
    const teams = [...new Set(current.map((a) => a.slot.team).filter(Boolean))]
    return teams.length === 2 ? (teams as string[]) : null
  }, [current])

  const pairs = useMemo(() => {
    if (!twoTeams) return []
    const [ta, tb] = twoTeams
    const lanes = [...new Set(current.map((a) => a.slot.lane))]
    return lanes.map((lane) => ({
      lane: lane as Lane | null,
      a: current.find((c) => c.slot.team === ta && c.slot.lane === lane)!.player,
      b: current.find((c) => c.slot.team === tb && c.slot.lane === lane)!.player,
    }))
  }, [current, twoTeams])

  const report = useMemo(
    () => (twoTeams ? balanceOf(toTeams(pairs, twoTeams as [string, string])) : null),
    [pairs, twoTeams],
  )

  function applyPairs(next: typeof pairs) {
    if (!twoTeams) return
    const [ta, tb] = twoTeams
    setRows(
      current.map((row) => {
        const pair = next.find((p) => p.lane === row.slot.lane)
        if (!pair) return row
        return { ...row, player: row.slot.team === ta ? pair.a : pair.b }
      }),
    )
    void tb
  }

  function swapLane(lane: Lane | null) {
    applyPairs(pairs.map((p) => (p.lane === lane ? { ...p, a: p.b, b: p.a } : p)))
  }

  if (current.length === 0) return null

  return (
    <div className="card result">
      <div className="stage-head">
        <h2>배정 결과</h2>
        {!confirmed && (
          <div className="row-gap">
            {twoTeams && (
              <button className="btn ghost" onClick={() => applyPairs(optimizeTeams(pairs))}>
                밸런스 맞추기
              </button>
            )}
            <button className="btn primary" onClick={() => onConfirm(current)}>
              이걸로 확정
            </button>
          </div>
        )}
        {confirmed && <span className="badge ok">확정됨</span>}
      </div>

      {report && twoTeams && (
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
              {twoTeams[0]} {Math.round(report.totals[0])} · {twoTeams[1]} {Math.round(report.totals[1])}
            </span>
          </div>
        </div>
      )}

      {twoTeams ? (
        <table className="grid">
          <thead>
            <tr>
              <th>라인</th>
              <th>{twoTeams[0]}</th>
              <th className="swap-col" />
              <th>{twoTeams[1]}</th>
            </tr>
          </thead>
          <tbody>
            {pairs.map((p) => (
              <tr key={String(p.lane)}>
                <td className="lane-cell">{p.lane ?? '-'}</td>
                <td><PlayerCell player={p.a} lane={p.lane} /></td>
                <td className="swap-col">
                  {!confirmed && (
                    <button className="btn tiny" onClick={() => swapLane(p.lane)} title="좌우 교체">
                      ⇄
                    </button>
                  )}
                </td>
                <td><PlayerCell player={p.b} lane={p.lane} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <ul className="simple-list">
          {current.map((a, i) => (
            <li key={i}>
              <span className="slot-name">{a.slot.label}</span>
              <PlayerCell player={a.player} lane={a.slot.lane} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function PlayerCell({ player, lane }: { player: Player; lane: Lane | null }) {
  const fit = laneFitKind(player, lane)
  return (
    <div className="pcell">
      <strong>{player.name}</strong>
      <span className="tier">{shortTier(player)}</span>
      <span className={`fit fit-${fit}`}>{LANE_FIT_LABEL[fit]}</span>
      <span className="score">{Math.round(effectiveScore(player, lane))}</span>
    </div>
  )
}
