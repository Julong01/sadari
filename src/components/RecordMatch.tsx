import { useState } from 'react'
import ChampionPicker from './ChampionPicker'
import type { Assignment } from './TeamResult'
import type { MatchOutcome } from '../types'

export interface RecordedChamp {
  playerId: string
  champion: string
  kills?: number
  deaths?: number
  assists?: number
}

interface Props {
  assignments: Assignment[]
  onSave: (winner: MatchOutcome, champions: RecordedChamp[]) => void
  /** 오늘 세션에서 이미 쓴 챔프 — 피어리스 위반을 미리 알려준다. */
  banned?: string[]
}

interface Kda {
  k: string
  d: string
  a: string
}

const EMPTY_KDA: Kda = { k: '', d: '', a: '' }

/** 숫자 입력칸에 값이 있을 때만 넘긴다 — KDA는 통째로 옵션이라 안 적어도 기록엔 지장 없다. */
function parseKda(kda: Kda) {
  const num = (s: string) => (s.trim() === '' ? undefined : Math.max(0, Number(s) || 0))
  return { kills: num(kda.k), deaths: num(kda.d), assists: num(kda.a) }
}

/**
 * 확정된 배정에 승패와 챔프를 붙여 한 판으로 기록한다. 스탬프·통계·피어리스가 전부 여기서 나온다.
 * 챔프 선택은 실제 게임 챔피언 선택 화면처럼 — 검색해서 초상화 클릭.
 */
export default function RecordMatch({ assignments, onSave, banned = [] }: Props) {
  const [winner, setWinner] = useState<MatchOutcome>('NONE')
  const [champs, setChamps] = useState<Record<string, string>>({})
  const [kdas, setKdas] = useState<Record<string, Kda>>({})

  const teams = [...new Set(assignments.map((a) => a.slot.team).filter(Boolean))] as string[]

  function save() {
    onSave(
      winner,
      assignments.map((a) => ({
        playerId: a.player.id,
        champion: (champs[a.player.id] ?? '').trim(),
        ...parseKda(kdas[a.player.id] ?? EMPTY_KDA),
      })),
    )
  }

  return (
    <div className="card">
      <div className="stage-head">
        <h2>판 기록</h2>
        <button className="btn primary" onClick={save}>기록하고 스탬프 받기</button>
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
        {assignments.map((a) => {
          const picked = (champs[a.player.id] ?? '').trim()
          const isBanned = picked && banned.some((c) => c.toLowerCase() === picked.toLowerCase())
          const kda = kdas[a.player.id] ?? EMPTY_KDA
          return (
            <li key={a.player.id}>
              <span className="slot-name">{a.slot.label}</span>
              <strong className="name">{a.player.name}</strong>
              <ChampionPicker
                placeholder="챔프 선택"
                value={champs[a.player.id] ?? ''}
                onChange={(v) => setChamps({ ...champs, [a.player.id]: v })}
              />
              {isBanned && <span className="badge danger">오늘 이미 씀</span>}
              <span className="kda-inputs" title="KDA — 옵션, 안 적어도 됩니다">
                <input
                  className="kda"
                  inputMode="numeric"
                  placeholder="K"
                  value={kda.k}
                  onChange={(e) => setKdas({ ...kdas, [a.player.id]: { ...kda, k: e.target.value } })}
                />
                <span className="muted">/</span>
                <input
                  className="kda"
                  inputMode="numeric"
                  placeholder="D"
                  value={kda.d}
                  onChange={(e) => setKdas({ ...kdas, [a.player.id]: { ...kda, d: e.target.value } })}
                />
                <span className="muted">/</span>
                <input
                  className="kda"
                  inputMode="numeric"
                  placeholder="A"
                  value={kda.a}
                  onChange={(e) => setKdas({ ...kdas, [a.player.id]: { ...kda, a: e.target.value } })}
                />
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
