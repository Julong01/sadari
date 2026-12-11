import { useEffect, useMemo, useState } from 'react'
import { shuffle } from '../../lib/ladder'
import { effectiveScore, shortTier } from '../../lib/scoring'
import { winRecord } from '../../lib/stats'
import { LANE_LABEL, LANES, type MatchRecord, type Player } from '../../types'
import { assignLanes, type LaneMode, type LanePair } from '../allRandom/allRandom'
import {
  canBid, compensatedBudgets, hammer, isDone, isFull, pass, placeBid, remaining, startAuction,
  type AuctionState, type TeamId,
} from './auction'

interface Props {
  players: Player[]
  matches: MatchRecord[]
  onResolved: (pairs: LanePair[]) => void
}

const INCREMENTS = [10, 50, 100]
const TIMERS = [0, 10, 15, 20]

export default function AuctionStage({ players, matches, onResolved }: Props) {
  const [captains, setCaptains] = useState<string[]>([])
  const [base, setBase] = useState(1000)
  const [compensate, setCompensate] = useState(true)
  const [order, setOrder] = useState<'random' | 'score'>('random')
  const [timerSec, setTimerSec] = useState(15)
  const [history, setHistory] = useState<AuctionState[]>([])
  const [state, setState] = useState<AuctionState | null>(null)

  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players])

  const budgets = useMemo<[number, number]>(() => {
    if (captains.length !== 2) return [base, base]
    const caps = captains.map((id) => byId.get(id)!) as [Player, Player]
    return compensate ? compensatedBudgets(caps, base) : [base, base]
  }, [captains, base, compensate, byId])

  function toggleCaptain(id: string) {
    setCaptains((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length < 2 ? [...c, id] : c))
  }

  function begin() {
    const rest = players.filter((p) => !captains.includes(p.id))
    const lots =
      order === 'random'
        ? shuffle(rest)
        : [...rest].sort((a, b) => effectiveScore(b, null) - effectiveScore(a, null))
    setHistory([])
    setState(startAuction(captains as [string, string], budgets, lots.map((p) => p.id)))
  }

  function apply(next: AuctionState) {
    if (!state || next === state) return
    setHistory((h) => [...h, state])
    setState(next)
  }

  function undo() {
    if (history.length === 0) return
    setState(history[history.length - 1])
    setHistory(history.slice(0, -1))
  }

  // ── 타이머: 매물이 바뀌거나 입찰이 들어올 때마다 다시 센다. 0이 되면 자동 낙찰/유찰.
  const [deadline, setDeadline] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const lotKey = state ? `${state.current}|${state.bid?.teamId}|${state.bid?.amount}` : ''
  useEffect(() => {
    setDeadline(state?.current && timerSec > 0 ? Date.now() + timerSec * 1000 : null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lotKey, timerSec])
  useEffect(() => {
    if (deadline === null) return
    const t = window.setInterval(() => setNow(Date.now()), 200)
    return () => window.clearInterval(t)
  }, [deadline])
  useEffect(() => {
    if (deadline !== null && state && now >= deadline) {
      setDeadline(null)
      apply(hammer(state))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, deadline])

  // ── 설정 화면
  if (!state) {
    return (
      <div className="card">
        <div className="stage-head">
          <h2>💰 경매 팀짜기</h2>
          <span className="muted">팀장 2명을 고르세요 ({captains.length}/2)</span>
        </div>
        <div className="chips" style={{ marginBottom: 14 }}>
          {players.map((p) => (
            <button
              key={p.id}
              className={`chip drag ${captains.includes(p.id) ? 'on' : ''}`}
              onClick={() => toggleCaptain(p.id)}
            >
              {captains.indexOf(p.id) >= 0 && <b>{captains.indexOf(p.id) === 0 ? 'A' : 'B'}팀장 · </b>}
              {p.name} <span className="tier">{shortTier(p)}</span>
            </button>
          ))}
        </div>

        <div className="ar-options">
          <div className="ar-opt">
            <span className="field-label">기본 포인트</span>
            <input
              className="kda"
              style={{ width: 90 }}
              type="number"
              min={0}
              step={50}
              value={base}
              onChange={(e) => setBase(Math.max(0, Number(e.target.value) || 0))}
            />
          </div>
          <div className="ar-opt">
            <span className="field-label">실력 보정</span>
            <div className="seg">
              <button className={compensate ? 'on' : ''} onClick={() => setCompensate(true)}>
                약한 팀장 +포인트
              </button>
              <button className={!compensate ? 'on' : ''} onClick={() => setCompensate(false)}>
                동일
              </button>
            </div>
          </div>
          <div className="ar-opt">
            <span className="field-label">매물 순서</span>
            <div className="seg">
              <button className={order === 'random' ? 'on' : ''} onClick={() => setOrder('random')}>
                랜덤
              </button>
              <button className={order === 'score' ? 'on' : ''} onClick={() => setOrder('score')}>
                점수 높은 순
              </button>
            </div>
          </div>
          <div className="ar-opt">
            <span className="field-label">입찰 타이머</span>
            <div className="seg">
              {TIMERS.map((t) => (
                <button key={t} className={timerSec === t ? 'on' : ''} onClick={() => setTimerSec(t)}>
                  {t === 0 ? '끔' : `${t}초`}
                </button>
              ))}
            </div>
          </div>
        </div>

        {captains.length === 2 && (
          <p className="note">
            A팀장 {byId.get(captains[0])?.name} {budgets[0]}P · B팀장 {byId.get(captains[1])?.name} {budgets[1]}P
          </p>
        )}
        <button className="btn primary big" disabled={captains.length !== 2} onClick={begin}>
          경매 시작
        </button>
      </div>
    )
  }

  const lot = state.current ? byId.get(state.current) : undefined
  const left = deadline !== null ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null

  return (
    <div className="card">
      <div className="stage-head">
        <h2>💰 경매 {isDone(state) ? '종료' : `진행 중 · 남은 매물 ${state.queue.length + 1}`}</h2>
        <div className="row-gap">
          <button className="btn ghost" onClick={undo} disabled={history.length === 0}>
            ↶ 되돌리기
          </button>
        </div>
      </div>

      <div className="auc-layout">
        <TeamPanel state={state} teamId="A" byId={byId} />

        <div className="auc-center">
          {lot ? (
            <>
              <div className="auc-lot">
                <div className="muted">
                  매물 {state.passedOnce.includes(lot.id) && <span className="badge">유찰 1회</span>}
                </div>
                <div className="auc-lot-name">{lot.name}</div>
                <div className="row-gap" style={{ justifyContent: 'center' }}>
                  <span className="tier">{shortTier(lot)}</span>
                  <span className="muted">{lot.possibleLanes.map((l) => LANE_LABEL[l]).join('·') || '포지션 미정'}</span>
                  <span className="score">{Math.round(effectiveScore(lot, null))}점</span>
                </div>
                <LotRecord player={lot} matches={matches} />
                {lot.mainChampions.length > 0 && <div className="muted">주챔 {lot.mainChampions.join(', ')}</div>}
              </div>

              <div className="auc-bid">
                {state.bid ? (
                  <>
                    <span className={`team-tag team-${state.bid.teamId.toLowerCase()}`}>{state.bid.teamId}팀</span>
                    <strong>{state.bid.amount}P</strong>
                  </>
                ) : (
                  <span className="muted">입찰 없음</span>
                )}
                {left !== null && <span className={`auc-timer ${left <= 3 ? 'hot' : ''}`}>{left}s</span>}
              </div>

              <div className="row-gap" style={{ justifyContent: 'center' }}>
                <button className="btn primary" onClick={() => apply(hammer(state))} disabled={!state.bid}>
                  🔨 낙찰
                </button>
                <button className="btn ghost" onClick={() => apply(pass(state))}>
                  유찰
                </button>
              </div>
            </>
          ) : (
            <Finish state={state} byId={byId} onResolved={onResolved} />
          )}
        </div>

        <TeamPanel state={state} teamId="B" byId={byId} />
      </div>

      {lot && (
        <div className="auc-controls">
          {(['A', 'B'] as TeamId[]).map((teamId) => (
            <BidControls key={teamId} state={state} teamId={teamId} onBid={(amt) => apply(placeBid(state, teamId, amt))} />
          ))}
        </div>
      )}
    </div>
  )
}

function LotRecord({ player, matches }: { player: Player; matches: MatchRecord[] }) {
  const r = winRecord(player.id, matches)
  if (r.wins + r.losses === 0) return <div className="muted">내전 기록 없음</div>
  return (
    <div className="muted">
      내전 {r.wins}승 {r.losses}패 ({Math.round((r.wins / (r.wins + r.losses)) * 100)}%)
    </div>
  )
}

function TeamPanel({ state, teamId, byId }: { state: AuctionState; teamId: TeamId; byId: Map<string, Player> }) {
  const team = state.teams[teamId]
  const leading = state.bid?.teamId === teamId
  return (
    <div className={`auc-team team-${teamId.toLowerCase()} ${leading ? 'leading' : ''}`}>
      <h3>
        {teamId}팀 <span className="auc-points">{remaining(team)}P</span>
      </h3>
      <ul>
        {team.members.map((m, i) => {
          const p = byId.get(m.playerId)
          return (
            <li key={m.playerId}>
              {i === 0 ? '👑 ' : ''}
              {p?.name} <span className="tier">{p && shortTier(p)}</span>
              {i > 0 && <span className="muted"> {m.price}P</span>}
            </li>
          )
        })}
        {Array.from({ length: 5 - team.members.length }, (_, i) => (
          <li key={`e${i}`} className="muted">—</li>
        ))}
      </ul>
    </div>
  )
}

function BidControls({ state, teamId, onBid }: { state: AuctionState; teamId: TeamId; onBid: (amount: number) => void }) {
  const [custom, setCustom] = useState('')
  const team = state.teams[teamId]
  const baseAmt = state.bid?.amount ?? 0
  if (isFull(team)) return <div className="auc-bidbox muted">{teamId}팀 완성</div>
  return (
    <div className={`auc-bidbox team-${teamId.toLowerCase()}`}>
      <span className="field-label">{teamId}팀 입찰</span>
      {!state.bid && (
        <button className="btn tiny" disabled={!!canBid(state, teamId, 0)} onClick={() => onBid(0)}>
          0P
        </button>
      )}
      {INCREMENTS.map((inc) => {
        const amt = (state.bid ? baseAmt : 0) + inc
        return (
          <button key={inc} className="btn tiny" disabled={!!canBid(state, teamId, amt)} onClick={() => onBid(amt)}>
            +{inc}
          </button>
        )
      })}
      <input
        className="kda"
        style={{ width: 70 }}
        type="number"
        placeholder="직접"
        value={custom}
        onChange={(e) => setCustom(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && custom !== '' && !canBid(state, teamId, Number(custom))) {
            onBid(Number(custom))
            setCustom('')
          }
        }}
      />
      <button
        className="btn tiny"
        disabled={custom === '' || !!canBid(state, teamId, Number(custom))}
        onClick={() => {
          onBid(Number(custom))
          setCustom('')
        }}
      >
        입찰
      </button>
      <button
        className="btn tiny"
        disabled={!!canBid(state, teamId, remaining(team))}
        onClick={() => onBid(remaining(team))}
        title="남은 포인트 전부"
      >
        올인
      </button>
    </div>
  )
}

function Finish({
  state, byId, onResolved,
}: { state: AuctionState; byId: Map<string, Player>; onResolved: (pairs: LanePair[]) => void }) {
  const [laneMode, setLaneMode] = useState<LaneMode>('preference')
  function go() {
    const team = (id: TeamId) =>
      assignLanes(state.teams[id].members.map((m) => byId.get(m.playerId)!), laneMode, Math.random)
    const a = team('A')
    const b = team('B')
    onResolved(LANES.map((lane, i) => ({ lane, a: a[i], b: b[i] })))
  }
  return (
    <div className="auc-lot">
      <div className="auc-lot-name">🎉 팀 완성</div>
      <p className="muted">라인은 어떻게 정할까요? 다음 화면에서 팀 안 라인을 직접 바꿀 수도 있습니다.</p>
      <div className="seg" style={{ justifyContent: 'center' }}>
        <button className={laneMode === 'preference' ? 'on' : ''} onClick={() => setLaneMode('preference')}>
          가능 포지션 우선
        </button>
        <button className={laneMode === 'random' ? 'on' : ''} onClick={() => setLaneMode('random')}>
          랜덤
        </button>
      </div>
      <button className="btn primary" style={{ marginTop: 10 }} onClick={go}>
        라인 정하고 진행
      </button>
    </div>
  )
}
