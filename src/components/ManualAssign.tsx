import { useState } from 'react'
import { buildSlots } from '../lib/slots'
import type { Player } from '../types'
import type { Assignment } from './TeamResult'

interface Props {
  players: Player[]
  onConfirm: (assignments: Assignment[]) => void
}

const SLOTS = buildSlots(10, 'teams')

/** 사다리도 추천도 아니고 직접 손으로 짠다. 드래그로 칸에 꽂고, 찬 칸끼리는 서로 스왑된다. */
export default function ManualAssign({ players, onConfirm }: Props) {
  const [placed, setPlaced] = useState<(string | null)[]>(() => SLOTS.map(() => null))

  const placedIds = new Set(placed.filter((id): id is string => !!id))
  const pool = players.filter((p) => !placedIds.has(p.id))
  const filled = placed.filter(Boolean).length

  function place(playerId: string, slotIndex: number) {
    if (!playerId) return
    setPlaced((prev) => {
      const next = [...prev]
      const from = next.indexOf(playerId)
      const bumped = next[slotIndex]
      // 다른 칸에서 온 거면 그 칸엔 원래 여기 있던 사람(없으면 빈칸)을 남긴다 — 스왑.
      // 풀에서 온 거면(from < 0) 밀려난 사람은 그냥 placed에서 빠져 풀로 돌아간다.
      if (from >= 0) next[from] = bumped
      next[slotIndex] = playerId
      return next
    })
  }

  function clear(slotIndex: number) {
    setPlaced((prev) => prev.map((id, i) => (i === slotIndex ? null : id)))
  }

  function confirm() {
    const assignments: Assignment[] = SLOTS.map((slot, i) => ({
      slot,
      player: players.find((p) => p.id === placed[i])!,
    }))
    onConfirm(assignments)
  }

  return (
    <div className="card">
      <div className="stage-head">
        <h2>수동 배정</h2>
        <span className="muted">{filled}/10 배치됨</span>
      </div>

      <div className="manual-pool">
        {pool.map((p) => (
          <span
            key={p.id}
            className="chip drag"
            draggable
            onDragStart={(e) => e.dataTransfer.setData('text/plain', p.id)}
          >
            {p.name}
          </span>
        ))}
        {pool.length === 0 && <span className="muted">전부 배치됐습니다</span>}
      </div>

      <div className="manual-grid">
        {SLOTS.map((slot, i) => {
          const player = players.find((p) => p.id === placed[i])
          return (
            <div
              key={slot.label}
              className={`manual-cell ${player ? 'filled' : ''}`}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => place(e.dataTransfer.getData('text/plain'), i)}
            >
              <span className="slot-name">{slot.label}</span>
              {player ? (
                <span
                  className="chip drag"
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', player.id)}
                  onDoubleClick={() => clear(i)}
                  title="더블클릭하면 뺍니다"
                >
                  {player.name}
                </span>
              ) : (
                <span className="muted">드래그해서 놓기</span>
              )}
            </div>
          )
        })}
      </div>

      <button className="btn primary" onClick={confirm} disabled={filled < 10}>
        이 배정으로 확정
      </button>
    </div>
  )
}
