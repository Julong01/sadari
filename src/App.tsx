import { useEffect, useMemo, useRef, useState } from 'react'
import CalendarView from './components/CalendarView'
import Dashboard from './components/Dashboard'
import LadderStage from './components/LadderStage'
import ManualAssign from './components/ManualAssign'
import MemberPool from './components/MemberPool'
import ParticipantPicker from './components/ParticipantPicker'
import RecordMatch from './components/RecordMatch'
import SessionView from './components/SessionView'
import TeamResult, { type Assignment } from './components/TeamResult'
import CapturePreview from './features/vision/components/CapturePreview'
import AllRandomStage from './features/allRandom/AllRandomStage'
import type { LanePair } from './features/allRandom/allRandom'
import AuctionStage from './features/auction/AuctionStage'
import CoffeeBoard from './features/coffee/CoffeeBoard'
import BetBar from './features/coffee/BetBar'
import { coffeeTransfers } from './features/coffee/coffee'
import { seriesScore, seriesStatus } from './features/coffee/series'
import { DEFAULT_RATING_OPTIONS, ratingBreakdowns, withRatings } from './features/rating/rating'
import { shuffle } from './lib/ladder'
import { pullRemoteState, pushFearlessReset, pushMatch, pushPlayer, removeRemotePlayer } from './lib/remoteSync'
import { optimizeTeams, suggestLanePairs } from './lib/scoring'
import { buildSlots } from './lib/slots'
import { exportState, importState, loadState, saveState, uid } from './lib/storage'
import { dateKey, usedChampionsAll } from './lib/stats'
import {
  BEST_OF_LABEL, EMPTY_STATE, LANES, type AppState, type BestOf, type MatchBet, type MatchOutcome, type MatchRecord, type Player,
} from './types'
import './styles.css'

type View = 'dashboard' | 'calendar' | 'session' | 'draft' | 'members' | 'coffee' | 'vision'
/** 새 세트 화면 안에서의 단계 — 참가자를 다 뽑기 전엔 방법을 고를 수 없다. */
type DraftMode = 'pick' | 'ladder' | 'manual' | 'allRandom' | 'auction'

const PARTY_SIZE = 10 // 5v5 고정

export default function App() {
  const [state, setState] = useState<AppState>(loadState)
  const [view, setView] = useState<View>('dashboard')
  const [sessionDate, setSessionDate] = useState<string>(() => dateKey(Date.now()))
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [assignments, setAssignments] = useState<Assignment[] | null>(null)
  const [confirmed, setConfirmed] = useState<Assignment[] | null>(null)
  const [draftMode, setDraftMode] = useState<DraftMode>('pick')
  /** 올랜덤처럼 챔프까지 미리 정해진 판 — 기록 화면에 채워서 넘긴다. */
  const [presetChampions, setPresetChampions] = useState<Record<string, string> | undefined>()
  /** 다음 판을 커피 내기로 걸지(0 = 안 함). 판마다 체크 — 세트가 끝나면 다시 '안 함'. */
  const [betChoice, setBetChoice] = useState<BestOf | 0>(0)
  /** 진행 중인 커피 내기 세트. 같은 팀으로 이어서 치는 동안 유지된다. */
  const [activeBet, setActiveBet] = useState<MatchBet | null>(null)
  /** 세트 다음 판으로 넘어갈 때 기록 화면(승자·챔프 입력)을 새로 그리기 위한 키 */
  const [recordKey, setRecordKey] = useState(0)
  const [toast, setToast] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => saveState(state), [state])

  // Supabase가 설정돼 있으면(.env.local) 원격 players/matches로 덮어쓴다.
  // 설정 안 돼 있으면 pullRemoteState가 null을 반환하고 그냥 로컬로 계속 간다.
  // 실시간 구독이 아니라 "요청할 때만" 당겨오는 방식이라, 다른 사람이 방금 등록/기록한
  // 걸 보려면 이 함수를 다시 불러야 한다(헤더의 새로고침 버튼).
  function refreshRemote(showToast = false) {
    pullRemoteState()
      .then((remote) => {
        if (!remote) {
          if (showToast) setToast('로컬 모드 — Supabase 설정 없음')
          return
        }
        setState((s) => ({
          ...s,
          // riot 컬럼 마이그레이션 전 DB면 원격 행에 Riot 정보가 없다 — 이 기기에 있던 건 살린다.
          players: remote.players.map((rp) => {
            const local = s.players.find((p) => p.id === rp.id)
            return local && !rp.riotId && local.riotId ? { ...rp, riotId: local.riotId, riot: local.riot } : rp
          }),
          // bet 컬럼 마이그레이션 전 DB면 원격 판에 내기 정보가 없다 — 이 기기에 있던 건 살린다.
          matches: remote.matches.map((rm) => {
            const local = s.matches.find((m) => m.id === rm.id)
            return !rm.bet && local?.bet ? { ...rm, bet: local.bet } : rm
          }),
          fearlessResets: remote.fearlessResets,
        }))
        if (showToast) setToast('새로고침 완료')
      })
      .catch(() => setToast('원격 동기화 실패 — 로컬로 계속합니다'))
  }

  useEffect(() => {
    refreshRemote()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 2600)
    return () => window.clearTimeout(t)
  }, [toast])

  const ratingOptions = state.ratingOptions ?? DEFAULT_RATING_OPTIONS
  const ratings = useMemo(
    () => ratingBreakdowns(state.players, state.matches, ratingOptions),
    [state.players, state.matches, ratingOptions],
  )

  const picked = useMemo(
    // 사다리 출발 순서까지 고정이면 재미가 없다. 고른 순서를 매번 섞는다.
    // 팀 편성 쪽엔 보정 점수(ratingAdj)를 얹은 사본을 넘긴다 — 원본 state엔 안 남는다.
    () => shuffle(withRatings(state.players.filter((p) => selectedIds.includes(p.id)), ratings)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedIds, state.players, ratings],
  )

  // 비동기(전적 갱신)로 여러 번 들어오는 단건 수정용 — 항상 최신 players를 보게 ref로 든다.
  const playersRef = useRef(state.players)
  playersRef.current = state.players

  function updatePlayer(id: string, patch: Partial<Player>) {
    const current = playersRef.current.find((p) => p.id === id)
    if (!current) return
    const next = { ...current, ...patch }
    playersRef.current = playersRef.current.map((p) => (p.id === id ? next : p))
    pushPlayer(next).catch(() => setToast('동기화 실패 — 이 기기엔 저장됐습니다'))
    setState((s) => ({ ...s, players: s.players.map((p) => (p.id === id ? { ...p, ...patch } : p)) }))
  }

  const slots = useMemo(() => buildSlots(picked.length, 'auto'), [picked.length])

  const rerollsLeft = Math.floor(state.stamps / state.stampsPerReroll)
  const todayKey = dateKey(Date.now())
  const todayResetAt = state.fearlessResets[todayKey] ?? 0
  const bannedToday = useMemo(
    () =>
      usedChampionsAll(
        state.matches.filter((m) => dateKey(m.createdAt) === todayKey && m.createdAt > todayResetAt),
      ),
    [state.matches, todayKey, todayResetAt],
  )

  function resetFearless(date: string) {
    const ts = Date.now()
    setState((s) => ({ ...s, fearlessResets: { ...s.fearlessResets, [date]: ts } }))
    pushFearlessReset(date, ts).catch(() => setToast('동기화 실패 — 이 기기엔 저장됐습니다'))
    setToast('피어리스 초기화 — 이제부터 새로 쌓입니다')
  }

  /** 롤 닉 일괄 추가처럼 비동기로 연달아 들어와도 서로 안 덮어쓰게 함수형으로 갱신한다. */
  function addPlayer(player: Player) {
    playersRef.current = [...playersRef.current, player]
    pushPlayer(player).catch(() => setToast('동기화 실패 — 이 기기엔 저장됐습니다'))
    setState((s) => ({ ...s, players: [...s.players, player] }))
  }

  function handleChangePlayers(next: Player[]) {
    const prevById = new Map(state.players.map((p) => [p.id, p]))
    const nextIds = new Set(next.map((p) => p.id))
    for (const p of next) {
      const prev = prevById.get(p.id)
      if (!prev || JSON.stringify(prev) !== JSON.stringify(p)) {
        pushPlayer(p).catch(() => setToast('동기화 실패 — 이 기기엔 저장됐습니다'))
      }
    }
    for (const p of state.players) {
      if (!nextIds.has(p.id)) removeRemotePlayer(p.id).catch(() => {})
    }
    setState((s) => ({ ...s, players: next }))
  }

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

  /** 라인별 A/B 페어 → 10칸 배정. 밸런스 추천·올랜덤·경매가 같이 쓴다. */
  function applyPairs(pairs: LanePair[], champions?: Record<string, string>) {
    const tenSlots = buildSlots(PARTY_SIZE, 'teams')
    const next: Assignment[] = []
    for (const pair of pairs) {
      const li = LANES.indexOf(pair.lane)
      next.push({ slot: tenSlots[li], player: pair.a })
      next.push({ slot: tenSlots[5 + li], player: pair.b })
    }
    next.sort((a, b) => tenSlots.indexOf(a.slot) - tenSlots.indexOf(b.slot))
    setAssignments(next)
    setConfirmed(null)
    setPresetChampions(champions && Object.keys(champions).length > 0 ? champions : undefined)
  }

  /** 사다리 없이 바로 — 라인 배정 + optimizeTeams(라인 내 스왑)로 밸런스를 맞춘 팀을 제안한다. */
  function handleBalanceSuggest() {
    // suggestLanePairs는 항상 라인을 채우므로 null 필터는 타입용일 뿐이다.
    applyPairs(optimizeTeams(suggestLanePairs(picked)).filter((p): p is LanePair => p.lane !== null))
  }

  /**
   * 미등록 상대 내전용 — 이름 입력 없이 "게스트1", "게스트2"... 순번으로 즉석 등록한다.
   * 순번은 지금 세트에 이미 뽑힌 게스트 수 기준(세션마다 1부터 다시 셈). 같은 이름의
   * row가 이미 있으면(직전 내전 잔재) 새로 안 만들고 그걸 재사용한다 — 게스트는 개인
   * 식별·전적 추적 대상이 아니라서 실제 인물이 매번 달라도 문제 없다.
   */
  function addGuest() {
    const pickedGuestCount = selectedIds.filter(
      (id) => state.players.find((p) => p.id === id)?.origin === 'guest',
    ).length
    const name = `게스트${pickedGuestCount + 1}`
    const existing = state.players.find((p) => p.origin === 'guest' && p.name === name)
    if (existing) {
      if (!existing.active) {
        handleChangePlayers(state.players.map((p) => (p.id === existing.id ? { ...p, active: true } : p)))
      }
      setSelectedIds((ids) => [...ids, existing.id])
      return
    }
    const guest: Player = {
      id: uid(),
      name,
      origin: 'guest',
      tier: 'GOLD',
      division: 4,
      possibleLanes: [...LANES],
      mainChampions: [],
      manualScore: 0,
      active: true,
    }
    handleChangePlayers([...state.players, guest])
    setSelectedIds((ids) => [...ids, guest.id])
  }

  function resetDraft() {
    setActiveBet(null)
    setSelectedIds([])
    setAssignments(null)
    setConfirmed(null)
    setDraftMode('pick')
    setPresetChampions(undefined)
  }

  function saveMatch(winner: MatchOutcome, finalOrder: Assignment[], champions: MatchRecord['champions']) {
    if (!confirmed) return
    const draftId = uid()
    const matchId = uid()
    const bet: MatchBet | undefined = activeBet ?? (betChoice ? { id: uid(), bestOf: betChoice } : undefined)
    const match: MatchRecord = {
      id: matchId,
      draftId,
      createdAt: Date.now(),
      winner,
      // finalOrder — 챔프 선택 화면에서 포지션을 드래그로 바꿨을 수 있어서, 사다리/추천
      // 직후의 confirmed가 아니라 실제 마지막 배치를 기록한다.
      lanes: finalOrder.map((a) => ({
        playerId: a.player.id,
        team: a.slot.team,
        lane: a.slot.lane,
      })),
      champions: champions.filter((c) => c.champion),
      ...(bet ? { bet } : {}),
    }
    pushMatch(match).catch(() => setToast('동기화 실패 — 이 기기엔 저장됐습니다'))
    setState((s) => ({
      ...s,
      drafts: [
        ...s.drafts,
        {
          id: draftId,
          createdAt: match.createdAt,
          rerolled: false,
          assignments: finalOrder.map((a) => ({
            slot: a.slot.label,
            team: a.slot.team,
            lane: a.slot.lane,
            playerId: a.player.id,
          })),
        },
      ],
      matches: [...s.matches, match],
      stamps: s.stamps + 1,
    }))

    const series = bet
      ? seriesStatus(bet.id, bet.bestOf, [...state.matches.filter((m) => m.bet?.id === bet.id), match])
      : null
    if (bet && series && !series.winner) {
      // 세트 진행 중 — 같은 팀 그대로 다음 판 기록 화면으로(라인은 거기서 드래그로 바꿀 수 있다).
      setActiveBet(bet)
      setAssignments(finalOrder)
      setConfirmed(finalOrder)
      setPresetChampions(undefined)
      setRecordKey((k) => k + 1)
      setToast(`☕ ${BEST_OF_LABEL[bet.bestOf]} ${seriesScore(series)} — 같은 팀으로 다음 판`)
      return
    }
    setActiveBet(null)
    setBetChoice(0)
    setAssignments(null)
    setConfirmed(null)
    setPresetChampions(undefined)
    setSelectedIds([])
    setSessionDate(todayKey)
    setView('session')
    if (series?.winner) {
      const coffee = coffeeTransfers([...state.matches, match]).filter((t) => t.betId === bet!.id).length
      setToast(`☕ ${BEST_OF_LABEL[bet!.bestOf]} ${series.winner}팀 승리 (${seriesScore(series)}) — 커피 ${coffee}잔 이동`)
    } else {
      setToast('기록 완료 — 스탬프 +1')
    }
  }

  /**
   * 이 기기의 로컬 데이터만 지운다(더미로 테스트해본 것 등). Supabase가 설정돼 있으면
   * 다음 로드 때 원격 players/matches로 다시 채워진다 — 공유 데이터 자체를 지우는 게
   * 아니라 "이 브라우저가 들고 있던 로컬 상태"를 리셋하는 것.
   */
  function resetLocal() {
    if (!window.confirm('이 기기의 로컬 데이터를 전부 지울까요? (공유 데이터는 안 지워집니다)')) return
    setState(EMPTY_STATE)
  }

  function useReroll() {
    if (rerollsLeft < 1) return
    setState((s) => ({ ...s, stamps: s.stamps - s.stampsPerReroll }))
    setAssignments(null)
    setConfirmed(null)
    setPresetChampions(undefined)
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
          <button className="btn ghost" onClick={() => refreshRemote(true)}>↻ 새로고침</button>
          <button className="btn ghost" onClick={() => exportState(state)}>내보내기</button>
          <button className="btn ghost" onClick={() => fileRef.current?.click()}>불러오기</button>
          <button className="btn ghost danger" onClick={resetLocal}>로컬 초기화</button>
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
          ['dashboard', '대시보드'],
          ['calendar', '달력'],
          // 게스트는 MemberPool에서 기본 숨김이라, 탭 숫자도 크루 고정 멤버만 센다 —
          // 안 그러면 게스트 추가할 때마다 숫자만 몰래 올라가서 숨김 필터랑 안 맞는다.
          ['members', `멤버 ${state.players.filter((p) => p.origin === 'crew').length}`],
          ['coffee', '☕ 커피'],
          ['vision', '캡쳐(베타)'],
        ] as [View, string][]).map(([id, label]) => (
          <button key={id} className={`tab ${view === id ? 'on' : ''}`} onClick={() => setView(id)}>
            {label}
          </button>
        ))}
      </nav>

      <main>
        {view === 'dashboard' && (
          <Dashboard
            players={state.players}
            matches={state.matches}
            onStartToday={() => { setSessionDate(todayKey); setView('session') }}
          />
        )}

        {view === 'calendar' && (
          <CalendarView
            matches={state.matches}
            onSelectDate={(key) => { setSessionDate(key); setView('session') }}
          />
        )}

        {view === 'session' && (
          <SessionView
            date={sessionDate}
            matches={state.matches}
            players={state.players}
            resetAt={state.fearlessResets[sessionDate] ?? 0}
            onBack={() => setView('calendar')}
            onStartSet={sessionDate === todayKey ? () => { resetDraft(); setView('draft') } : undefined}
            onResetFearless={sessionDate === todayKey ? () => resetFearless(sessionDate) : undefined}
          />
        )}

        {view === 'draft' && (
          <>
            <div className="card slim">
              <div className="stage-head">
                <h2>새 세트 · 참가 {selectedIds.length}/{PARTY_SIZE}명</h2>
                <div className="row-gap">
                  {(assignments || draftMode !== 'pick') && (
                    <button className="btn ghost" onClick={resetDraft}>처음부터</button>
                  )}
                  <button className="btn ghost" onClick={() => setView('session')}>‹ 세션으로</button>
                </div>
              </div>
            </div>

            {!assignments && draftMode === 'pick' && (
              <>
                <ParticipantPicker
                  players={state.players.filter((p) => p.active)}
                  pickedIds={selectedIds}
                  onChange={setSelectedIds}
                  onAddGuest={addGuest}
                />
                {selectedIds.length === PARTY_SIZE ? (
                  <div className="card slim row-gap">
                    <span className="muted">팀 구성 방법을 고르세요</span>
                    <button className="btn primary" onClick={() => setDraftMode('ladder')}>랜덤 사다리</button>
                    <button className="btn primary" onClick={handleBalanceSuggest}>밸런스 추천</button>
                    <button className="btn primary" onClick={() => setDraftMode('manual')}>수동 배정</button>
                    <button className="btn primary" onClick={() => setDraftMode('allRandom')}>🎲 올랜덤</button>
                    <button className="btn primary" onClick={() => setDraftMode('auction')}>💰 경매</button>
                  </div>
                ) : (
                  <p className="empty">정확히 {PARTY_SIZE}명이어야 팀을 짤 수 있습니다.</p>
                )}
              </>
            )}

            {!assignments && draftMode === 'ladder' && (
              <LadderStage players={picked} slots={slots} onResolved={handleResolved} />
            )}

            {!assignments && draftMode === 'manual' && (
              <ManualAssign players={picked} onConfirm={(a) => { setAssignments(a); setConfirmed(null) }} />
            )}

            {!assignments && draftMode === 'allRandom' && (
              <AllRandomStage
                players={picked}
                banned={bannedToday}
                rerollsLeft={rerollsLeft}
                onUseReroll={() => setState((s) => ({ ...s, stamps: s.stamps - s.stampsPerReroll }))}
                onResolved={applyPairs}
              />
            )}

            {!assignments && draftMode === 'auction' && (
              <AuctionStage players={picked} matches={state.matches} onResolved={(pairs) => applyPairs(pairs)} />
            )}

            {assignments && (
              <TeamResult
                assignments={assignments}
                confirmed={!!confirmed}
                onConfirm={(final) => { setConfirmed(final); setToast('확정했습니다') }}
              />
            )}

            {confirmed && (
              <BetBar
                active={
                  activeBet
                    ? seriesStatus(activeBet.id, activeBet.bestOf, state.matches.filter((m) => m.bet?.id === activeBet.id))
                    : null
                }
                choice={betChoice}
                onChoose={setBetChoice}
                onStop={() => {
                  if (!window.confirm('세트를 중단할까요? 끝나지 않은 세트는 커피가 오가지 않습니다.')) return
                  setActiveBet(null)
                  setBetChoice(0)
                }}
              />
            )}

            {confirmed && (
              <RecordMatch
                key={recordKey}
                assignments={confirmed}
                onSave={saveMatch}
                banned={bannedToday}
                initialChampions={presetChampions}
                matches={state.matches}
                onBack={() => setConfirmed(null)}
              />
            )}
          </>
        )}

        {view === 'members' && (
          <MemberPool
            players={state.players}
            presets={state.presets}
            selectedIds={selectedIds}
            onChangePlayers={handleChangePlayers}
            onChangePresets={(presets) => setState((s) => ({ ...s, presets }))}
            onChangeSelected={setSelectedIds}
            ratings={ratings}
            ratingOptions={ratingOptions}
            onChangeRatingOptions={(next) => setState((s) => ({ ...s, ratingOptions: next }))}
            onUpdatePlayer={updatePlayer}
            onAddPlayer={addPlayer}
            onToast={setToast}
          />
        )}

        {view === 'coffee' && <CoffeeBoard players={state.players} matches={state.matches} />}

        {view === 'vision' && <CapturePreview />}
      </main>

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
