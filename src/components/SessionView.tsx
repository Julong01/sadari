import { useMemo, useState } from 'react'
import { dateKey, usedChampionsAll } from '../lib/stats'
import type { MatchRecord, Player } from '../types'

interface Props {
  date: string
  matches: MatchRecord[]
  players: Player[]
  /** 이 날짜의 피어리스 초기화 시각(없으면 0) — 이 시각 이전 판은 금지 목록에서 뺀다. */
  resetAt: number
  onBack: () => void
  /** 오늘 날짜일 때만 넘긴다 — 지난 세션은 그냥 기록이라 새 세트를 못 붙인다. */
  onStartSet?: () => void
  /** 오늘 날짜일 때만 넘긴다. */
  onResetFearless?: () => void
}

/**
 * 하루 = 세션. 그 안의 판들은 1판, 2판… depth로 펼쳐 본다.
 * 피어리스는 더 이상 수동으로 판을 골라 묶지 않는다 — 이 날짜에 속한 판이면 자동으로 묶인다.
 * 목록 자체(1판, 2판…)는 초기화와 무관하게 전부 보여준다 — 초기화는 "금지 목록"에만 영향을 준다.
 */
export default function SessionView({ date, matches, players, resetAt, onBack, onStartSet, onResetFearless }: Props) {
  const sessionMatches = useMemo(
    () => matches.filter((m) => dateKey(m.createdAt) === date).sort((a, b) => a.createdAt - b.createdAt),
    [matches, date],
  )
  const [openId, setOpenId] = useState<string | null>(null)
  const bannedAll = useMemo(
    () => usedChampionsAll(sessionMatches.filter((m) => m.createdAt > resetAt)),
    [sessionMatches, resetAt],
  )

  const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? '(삭제된 멤버)'

  return (
    <div className="card">
      <div className="stage-head">
        <div>
          <h2>{date}</h2>
          <span className="muted">{sessionMatches.length}판 · 피어리스 금지 {bannedAll.length}개</span>
        </div>
        <div className="row-gap">
          {onStartSet && <button className="btn primary" onClick={onStartSet}>새 세트 시작</button>}
          {onResetFearless && bannedAll.length > 0 && (
            <button
              className="btn ghost"
              onClick={() => {
                if (window.confirm('피어리스 금지 목록을 초기화할까요? 이전 판 기록은 안 지워집니다.')) {
                  onResetFearless()
                }
              }}
            >
              피어리스 초기화
            </button>
          )}
          <button className="btn ghost" onClick={onBack}>‹ 달력으로</button>
        </div>
      </div>

      {bannedAll.length > 0 && (
        <div className="chips session-banned">
          {bannedAll.map((c) => <span key={c} className="chip banned">{c}</span>)}
        </div>
      )}

      {sessionMatches.length === 0 ? (
        <p className="empty">이 날 기록된 세트가 없습니다.</p>
      ) : (
        <ul className="session-list">
          {sessionMatches.map((m, i) => {
            const open = openId === m.id
            return (
              <li key={m.id} className="session-set">
                <button className="set-head" onClick={() => setOpenId(open ? null : m.id)}>
                  <strong>{i + 1}판</strong>
                  <span className="muted">
                    {new Date(m.createdAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                  {m.winner !== 'NONE' && <span className="badge ok">{m.winner}팀 승</span>}
                  <span className="spacer" />
                  <span className="muted">{open ? '접기 ▲' : '펼치기 ▼'}</span>
                </button>
                {open && (
                  <ul className="simple-list">
                    {m.lanes.map((row) => {
                      const c = m.champions.find((cc) => cc.playerId === row.playerId)
                      const hasKda = c && (c.kills !== undefined || c.deaths !== undefined || c.assists !== undefined)
                      return (
                        <li key={row.playerId}>
                          <span className="slot-name">{row.team ?? '-'} {row.lane ?? ''}</span>
                          <strong>{nameOf(row.playerId)}</strong>
                          {c?.champion && <span className="muted">{c.champion}</span>}
                          {hasKda && (
                            <span className="muted">
                              {c!.kills ?? 0}/{c!.deaths ?? 0}/{c!.assists ?? 0}
                            </span>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
