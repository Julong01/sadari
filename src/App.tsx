import { useEffect, useMemo, useRef, useState } from 'react'
import FearlessPanel from './components/FearlessPanel'
import LadderStage from './components/LadderStage'
import MemberPool from './components/MemberPool'
import RecordMatch from './components/RecordMatch'
import StatsPanel from './components/StatsPanel'
import TeamResult, { type Assignment } from './components/TeamResult'
import { shuffle } from './lib/ladder'
import { buildSlots } from './lib/slots'
import { exportState, importState, loadState, saveState, uid } from './lib/storage'
import type { AppState, MatchOutcome } from './types'
import './styles.css'

type Tab = 'draft' | 'members' | 'stats' | 'fearless'

export default function App() {
  const [state, setState] = useState<AppState>(loadState)
  const [tab, setTab] = useState<Tab>('draft')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [assignments, setAssignments] = useState<Assignment[] | null>(null)
  const [confirmed, setConfirmed] = useState<Assignment[] | null>(null)
  const [sessionIds, setSessionIds] = useState<string[]>([])
  const [slotMode, setSlotMode] = useState<'auto' | 'teams' | 'lanes' | 'numbers'>('auto')
  const [toast, setToast] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => saveState(state), [state])

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 2600)
    return () => window.clearTimeout(t)
  }, [toast])

  const picked = useMemo(
    // 사다리 출발 순서까지 고정이면 재미가 없다. 고른 순서를 매번 섞는다.
    () => shuffle(state.players.filter((p) => selectedIds.includes(p.id))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedIds, state.players],
  )

  const slots = useMemo(() => {
    const built = buildSlots(picked.length, slotMode)
    // 도착 칸이 인원과 안 맞으면(예: 7명인데 '라인만' 선택) 배정이 통째로 깨진다. 번호로 되돌린다.
    return built.length === picked.length ? built : buildSlots(picked.length, 'numbers')
  }, [picked.length, slotMode])

  const rerollsLeft = Math.floor(state.stamps / state.stampsPerReroll)

  function handleResolved(mapping: { playerId: string; slotIndex: number }[]) {
    const next: Assignment[] = mapping
      .map((m) => ({
        slot: slots[m.slotIndex],
        player: picked.find((p) => p.id === m.playerId)!,
      }))
      .filter((a) => a.slot && a.player)
      .sort((a, b) => slots.indexOf(a.slot) - slots.indexOf(b.slot))
    setAssignments(next)
    setConfirmed(null)
  }

  function saveMatch(winner: MatchOutcome, champions: { playerId: string; champion: string }[]) {
    if (!confirmed) return
    const draftId = uid()
    const matchId = uid()
    setState((s) => ({
      ...s,
      drafts: [
        ...s.drafts,
        {
          id: draftId,
          createdAt: Date.now(),
          rerolled: false,
          assignments: confirmed.map((a) => ({
            slot: a.slot.label,
            team: a.slot.team,
            lane: a.slot.lane,
            playerId: a.player.id,
          })),
        },
      ],
      matches: [
        ...s.matches,
        {
          id: matchId,
          draftId,
          createdAt: Date.now(),
          winner,
          lanes: confirmed.map((a) => ({
            playerId: a.player.id,
            team: a.slot.team,
            lane: a.slot.lane,
          })),
          champions: champions.filter((c) => c.champion),
        },
      ],
      stamps: s.stamps + 1,
    }))
    setSessionIds((ids) => [...ids, matchId])
    setAssignments(null)
    setConfirmed(null)
    setToast('기록 완료 — 스탬프 +1')
  }

  function useReroll() {
    if (rerollsLeft < 1) return
    setState((s) => ({ ...s, stamps: s.stamps - s.stampsPerReroll }))
    setAssignments(null)
    setConfirmed(null)
    setToast('리롤권 사용 — 다시 돌려주세요')
  }

  const stampDots = Array.from({ length: state.stampsPerReroll }, (_, i) => i < state.stamps % state.stampsPerReroll)

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo">🪜</span>
          <div>
            <h1>사다리 드래프트</h1>
            <p className="muted">포지션은 운으로, 팀은 점수로</p>
          </div>
        </div>

        <div className="stamp-area" title={`${state.stampsPerReroll}개 모으면 리롤 1회`}>
          <div className="stamps">
            {stampDots.map((on, i) => (
              <span key={i} className={`stamp ${on ? 'on' : ''}`}>★</span>
            ))}
          </div>
          <button className="btn ghost" onClick={useReroll} disabled={rerollsLeft < 1}>
            리롤권 {rerollsLeft}
          </button>
        </div>

        <div className="row-gap">
          <button className="btn ghost" onClick={() => exportState(state)}>내보내기</button>
          <button className="btn ghost" onClick={() => fileRef.current?.click()}>불러오기</button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0]
              if (!f) return
              try {
                setState(await importState(f))
                setToast('불러왔습니다')
              } catch {
                setToast('파일을 읽지 못했습니다')
              }
              e.target.value = ''
            }}
          />
        </div>
      </header>

      <nav className="tabs">
        {([
          ['draft', '사다리'],
          ['members', `멤버 ${state.players.length}`],
          ['stats', `전적 ${state.matches.length}`],
          ['fearless', '피어리스'],
        ] as [Tab, string][]).map(([id, label]) => (
          <button key={id} className={`tab ${tab === id ? 'on' : ''}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </nav>

      <main>
        {tab === 'draft' && (
          <>
            <div className="card slim">
              <div className="stage-head">
                <h2>참가 {picked.length}명</h2>
                <div className="row-gap">
                  <select value={slotMode} onChange={(e) => setSlotMode(e.target.value as typeof slotMode)}>
                    <option value="auto">자동</option>
                    <option value="teams">2팀 × 라인</option>
                    <option value="lanes">라인만</option>
                    <option value="numbers">번호만</option>
                  </select>
                  <button className="btn ghost" onClick={() => setTab('members')}>멤버 고르기</button>
                </div>
              </div>
              {picked.length === 0 && <p className="empty">「멤버」 탭에서 참가자를 선택하세요.</p>}
            </div>

            {picked.length > 0 && (
              <LadderStage players={picked} slots={slots} onResolved={handleResolved} />
            )}

            {assignments && (
              <TeamResult
                assignments={assignments}
                confirmed={!!confirmed}
                onConfirm={(final) => { setConfirmed(final); setToast('확정했습니다') }}
              />
            )}

            {confirmed && <RecordMatch assignments={confirmed} onSave={saveMatch} />}
          </>
        )}

        {tab === 'members' && (
          <MemberPool
            players={state.players}
            presets={state.presets}
            selectedIds={selectedIds}
            onChangePlayers={(players) => setState((s) => ({ ...s, players }))}
            onChangePresets={(presets) => setState((s) => ({ ...s, presets }))}
            onChangeSelected={setSelectedIds}
          />
        )}

        {tab === 'stats' && <StatsPanel players={state.players} matches={state.matches} />}

        {tab === 'fearless' && (
          <FearlessPanel
            players={state.players}
            matches={state.matches}
            sessionIds={sessionIds}
            onChangeSession={setSessionIds}
          />
        )}
      </main>

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
