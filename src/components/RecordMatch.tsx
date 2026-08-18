import { useState } from 'react'
import type { Assignment } from './TeamResult'
import type { MatchOutcome } from '../types'

interface Props {
  assignments: Assignment[]
  onSave: (winner: MatchOutcome, champions: { playerId: string; champion: string }[]) => void
}

/** 확정된 배정에 승패와 챔프를 붙여 한 판으로 기록한다. 스탬프·통계·피어리스가 전부 여기서 나온다. */
export default function RecordMatch({ assignments, onSave }: Props) {
  const [winner, setWinner] = useState<MatchOutcome>('NONE')
  const [champs, setChamps] = useState<Record<string, string>>({})

  const teams = [...new Set(assignments.map((a) => a.slot.team).filter(Boolean))] as string[]

  return (
    <div className="card">
      <div className="stage-head">
        <h2>판 기록</h2>
        <button
          className="btn primary"
          onClick={() =>
            onSave(
              winner,
              assignments.map((a) => ({
                playerId: a.player.id,
                champion: (champs[a.player.id] ?? '').trim(),
              })),
            )
          }
        >
          기록하고 스탬프 받기
        </button>
      </div>

      {teams.length === 2 && (
        <div className="winner-pick">
          <span className="muted">승리 팀</span>
          {teams.map((t) => (
            <button
              key={t}
              className={`btn ${winner === t ? 'primary' : 'ghost'}`}
              onClick={() => setWinner(t as MatchOutcome)}
            >
              {t}팀 승
            </button>
          ))}
          <button
            className={`btn ${winner === 'NONE' ? 'primary' : 'ghost'}`}
            onClick={() => setWinner('NONE')}
          >
            기록 안 함
          </button>
        </div>
      )}

      <ul className="champ-list">
        {assignments.map((a) => (
          <li key={a.player.id}>
            <span className="slot-name">{a.slot.label}</span>
            <strong className="name">{a.player.name}</strong>
            <input
              placeholder="사용 챔프 (피어리스용)"
              value={champs[a.player.id] ?? ''}
              onChange={(e) => setChamps({ ...champs, [a.player.id]: e.target.value })}
            />
          </li>
        ))}
      </ul>
    </div>
  )
}
