import { useEffect, useMemo, useRef, useState } from 'react'
import { buildShuffledLadder, pathLength, trace, type Ladder } from '../lib/ladder'
import type { Slot } from '../lib/slots'
import type { Player } from '../types'

const VB_W = 1000
const VB_H = 520
const PAD_X = 40
const PAD_Y = 12

/** 한 사람 경로를 그리는 데 걸리는 시간(ms). 경로 길이에 비례시킨다. */
const DRAW_MS = 1100
/** 다음 사람이 출발하기까지의 간격 */
const STAGGER_MS = 260

const COLORS = [
  '#f97066', '#fdb022', '#fde047', '#84cc16', '#34d399',
  '#22d3ee', '#60a5fa', '#a78bfa', '#f472b6', '#fb923c',
]

interface Props {
  players: Player[]
  slots: Slot[]
  onResolved: (mapping: { playerId: string; slotIndex: number }[]) => void
}

export default function LadderStage({ players, slots, onResolved }: Props) {
  const [ladder, setLadder] = useState<Ladder | null>(null)
  const [revealed, setRevealed] = useState(0)
  const [phase, setPhase] = useState<'idle' | 'running' | 'done'>('idle')
  const timers = useRef<number[]>([])

  const cols = players.length

  useEffect(() => {
    // 인원이 바뀌면 이전 사다리는 의미가 없다.
    reset()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cols])

  useEffect(() => () => clearTimers(), [])

  function clearTimers() {
    timers.current.forEach((t) => window.clearTimeout(t))
    timers.current = []
  }

  function reset() {
    clearTimers()
    setLadder(null)
    setRevealed(0)
    setPhase('idle')
  }

  const paths = useMemo(() => {
    if (!ladder) return []
    return players.map((_, i) => trace(ladder, i))
  }, [ladder, players])

  function start() {
    clearTimers()
    const next = buildShuffledLadder(cols)
    setLadder(next)
    setRevealed(0)
    setPhase('running')

    for (let i = 0; i < cols; i++) {
      timers.current.push(
        window.setTimeout(() => setRevealed(i + 1), STAGGER_MS * i + 30),
      )
    }
    const totalMs = STAGGER_MS * (cols - 1) + DRAW_MS + 120
    timers.current.push(
      window.setTimeout(() => {
        setPhase('done')
        const resolved = players.map((p, i) => ({
          playerId: p.id,
          slotIndex: trace(next, i).endCol,
        }))
        onResolved(resolved)
      }, totalMs),
    )
  }

  const colX = (c: number) =>
    cols === 1 ? VB_W / 2 : PAD_X + (c / (cols - 1)) * (VB_W - PAD_X * 2)
  const rowY = (t: number) => PAD_Y + t * (VB_H - PAD_Y * 2)

  return (
    <div className="stage">
      <div className="stage-head">
        <div className="stage-title">
          <h2>사다리</h2>
          <span className="muted">{cols}명 · 도착 {slots.length}칸</span>
        </div>
        <div className="row-gap">
          <button className="btn primary" onClick={start} disabled={phase === 'running' || cols < 2}>
            {phase === 'idle' ? '사다리 타기' : phase === 'running' ? '내려가는 중…' : '다시 돌리기'}
          </button>
          {phase !== 'idle' && (
            <button className="btn ghost" onClick={reset} disabled={phase === 'running'}>
              초기화
            </button>
          )}
        </div>
      </div>

      {cols < 2 ? (
        <p className="empty">멤버를 2명 이상 골라주세요.</p>
      ) : (
        <div className="ladder-wrap">
          <div className="ladder-labels top" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
            {players.map((p, i) => (
              <div key={p.id} className="chip" style={{ borderColor: COLORS[i % COLORS.length] }}>
                <span className="dot" style={{ background: COLORS[i % COLORS.length] }} />
                {p.name}
              </div>
            ))}
          </div>

          <svg viewBox={`0 0 ${VB_W} ${VB_H}`} className="ladder-svg" preserveAspectRatio="none">
            {Array.from({ length: cols }, (_, c) => (
              <line
                key={`v${c}`}
                x1={colX(c)} y1={rowY(0)} x2={colX(c)} y2={rowY(1)}
                className="rail"
              />
            ))}

            {ladder?.rungs.map((r, i) => {
              const y = rowY((r.row + 1) / (ladder.rows + 1))
              return (
                <line
                  key={`r${i}`}
                  x1={colX(r.col)} y1={y} x2={colX(r.col + 1)} y2={y}
                  className="rung"
                />
              )
            })}

            {paths.map((path, i) => {
              const pts = path.points
                .map((pt) => `${colX(pt.x * (cols - 1 || 1))},${rowY(pt.y)}`)
                .join(' ')
              const len = pathLength(path.points, VB_W / VB_H) * VB_H * 1.6
              const on = i < revealed
              return (
                <polyline
                  key={`p${i}`}
                  points={pts}
                  className="trail"
                  stroke={COLORS[i % COLORS.length]}
                  style={{
                    strokeDasharray: len,
                    strokeDashoffset: on ? 0 : len,
                    transition: on ? `stroke-dashoffset ${DRAW_MS}ms cubic-bezier(.4,.1,.3,1)` : 'none',
                  }}
                />
              )
            })}
          </svg>

          <div className="ladder-labels bottom" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
            {slots.map((s, i) => (
              <div key={i} className={`slot ${phase === 'done' ? 'lit' : ''}`}>
                {s.label}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
