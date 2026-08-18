import { useMemo, useState } from 'react'
import { usedChampions, usedChampionsAll } from '../lib/stats'
import type { MatchRecord, Player } from '../types'

interface Props {
  players: Player[]
  matches: MatchRecord[]
  /** 이번 세션(피어리스 묶음)으로 볼 판들의 id */
  sessionIds: string[]
  onChangeSession: (ids: string[]) => void
}

/**
 * 피어리스: 같은 세션 안에서 한 번 쓴 챔프는 다시 못 쓴다.
 * "팀 단위 금지"와 "개인 단위 금지"가 룰마다 달라 둘 다 보여준다.
 */
export default function FearlessPanel({ players, matches, sessionIds, onChangeSession }: Props) {
  const [query, setQuery] = useState('')

  const sessionMatches = useMemo(
    () => matches.filter((m) => sessionIds.includes(m.id)),
    [matches, sessionIds],
  )

  const bannedAll = useMemo(() => usedChampionsAll(sessionMatches), [sessionMatches])

  const hit = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return null
    return bannedAll.some((c) => c.toLowerCase() === q)
  }, [query, bannedAll])

  return (
    <div className="card">
      <div className="stage-head">
        <h2>피어리스</h2>
        <span className="muted">세션 {sessionMatches.length}판 · 금지 {bannedAll.length}개</span>
      </div>

      <div className="fearless-check">
        <input
          placeholder="챔프 이름을 넣어 사용 가능한지 확인"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query.trim() && (
          <span className={`badge ${hit ? 'danger' : 'ok'}`}>
            {hit ? '이미 사용됨 — 금지' : '사용 가능'}
          </span>
        )}
      </div>

      <div className="session-pick">
        <span className="muted">세션에 포함할 판</span>
        <div className="chips">
          {matches.slice().reverse().slice(0, 20).map((m, i) => {
            const on = sessionIds.includes(m.id)
            const no = matches.length - i
            return (
              <button
                key={m.id}
                className={`btn tiny ${on ? 'primary' : 'ghost'}`}
                onClick={() =>
                  onChangeSession(on ? sessionIds.filter((s) => s !== m.id) : [...sessionIds, m.id])
                }
              >
                {no}판
              </button>
            )
          })}
          {matches.length === 0 && <span className="muted">기록된 판 없음</span>}
        </div>
      </div>

      {bannedAll.length > 0 && (
        <>
          <h3 className="sub">팀 전체 금지</h3>
          <div className="chips">
            {bannedAll.map((c) => <span key={c} className="chip banned">{c}</span>)}
          </div>
        </>
      )}

      <h3 className="sub">개인별 사용 챔프</h3>
      <ul className="simple-list">
        {players.map((p) => {
          const used = usedChampions(p.id, sessionMatches)
          if (used.length === 0) return null
          return (
            <li key={p.id}>
              <span className="slot-name">{p.name}</span>
              <div className="chips">
                {used.map((c) => <span key={c} className="chip banned">{c}</span>)}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
