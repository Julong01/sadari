import { useEffect, useMemo, useState } from 'react'
import { loadChampions, type ChampionInfo } from '../lib/champions'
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
  /**
   * finalOrder: 이 화면에서 포지션을 드래그로 스왑했을 수 있어서, 확정 당시의
   * assignments가 아니라 실제로 기록해야 할 최종 팀/라인 배치를 함께 넘긴다.
   */
  onSave: (winner: MatchOutcome, finalOrder: Assignment[], champions: RecordedChamp[]) => void
  /** 오늘 세션에서 이미 쓴 챔프 — 그리드에서 아예 못 고르게 막는다(피어리스). */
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
 * 실제 게임 챔피언 선택 화면처럼: 왼쪽 A팀 · 가운데 챔프 그리드 · 오른쪽 B팀.
 * 그리드에서 드래그해 유저 옆에 놓거나, 유저를 먼저 클릭(활성화)한 뒤 그리드에서
 * 클릭해도 된다. 세션에서 이미 쓴 챔프와 이 판에서 남이 이미 고른 챔프는 그리드에서
 * 아예 흐리게 막아둔다 — 골랐다가 나중에 걸러내는 게 아니라 애초에 못 고르게.
 */
const CHAMPION_DRAG = 'application/x-champion'
const PLAYER_DRAG = 'application/x-player-id'

export default function RecordMatch({ assignments, onSave, banned = [] }: Props) {
  const [winner, setWinner] = useState<MatchOutcome>('NONE')
  const [champs, setChamps] = useState<Record<string, string>>({})
  const [kdas, setKdas] = useState<Record<string, Kda>>({})
  const [champions, setChampions] = useState<ChampionInfo[]>([])
  const [query, setQuery] = useState('')
  const [activeId, setActiveId] = useState<string | null>(assignments[0]?.player.id ?? null)
  // 슬롯(팀·라인)은 그대로 두고 누가 거기 있는지만 바꾼다 — 챔프/KDA는 playerId로 매달려
  // 있어서 스왑해도 안 꼬인다. 사다리/밸런스추천/수동배정 후 여기서도 마지막으로 조정 가능.
  const [order, setOrder] = useState<Assignment[]>(assignments)

  function swapPlayers(idA: string, idB: string) {
    if (idA === idB) return
    setOrder((prev) => {
      const ia = prev.findIndex((a) => a.player.id === idA)
      const ib = prev.findIndex((a) => a.player.id === idB)
      if (ia < 0 || ib < 0) return prev
      const next = [...prev]
      next[ia] = { slot: prev[ia].slot, player: prev[ib].player }
      next[ib] = { slot: prev[ib].slot, player: prev[ia].player }
      return next
    })
  }

  useEffect(() => {
    let alive = true
    loadChampions().then((list) => {
      if (alive) setChampions(list)
    })
    return () => {
      alive = false
    }
  }, [])

  const teams = [...new Set(order.map((a) => a.slot.team).filter(Boolean))] as string[]
  const twoTeams = teams.length === 2 ? teams : null

  const pickedElsewhere = useMemo(
    () => new Set(Object.values(champs).filter(Boolean).map((c) => c.toLowerCase())),
    [champs],
  )
  const bannedLower = useMemo(() => new Set(banned.map((c) => c.toLowerCase())), [banned])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? champions.filter((c) => c.name.toLowerCase().includes(q)) : champions
  }, [champions, query])

  function isDisabled(name: string) {
    const lower = name.toLowerCase()
    const activeCurrent = activeId ? champs[activeId]?.toLowerCase() : undefined
    if (lower === activeCurrent) return false // 지금 활성 유저가 이미 고른 챔프는 다시 눌러도 그대로
    return bannedLower.has(lower) || pickedElsewhere.has(lower)
  }

  function assign(playerId: string, championName: string) {
    if (isDisabled(championName)) return
    const nextChamps = { ...champs, [playerId]: championName }
    setChamps(nextChamps)
    const ids = order.map((a) => a.player.id)
    const idx = ids.indexOf(playerId)
    const nextEmpty =
      ids.slice(idx + 1).find((id) => !nextChamps[id]) ?? ids.find((id) => !nextChamps[id]) ?? null
    setActiveId(nextEmpty)
  }

  function clear(playerId: string) {
    setChamps((prev) => {
      const next = { ...prev }
      delete next[playerId]
      return next
    })
  }

  function save() {
    onSave(
      winner,
      order,
      order.map((a) => ({
        playerId: a.player.id,
        champion: (champs[a.player.id] ?? '').trim(),
        ...parseKda(kdas[a.player.id] ?? EMPTY_KDA),
      })),
    )
  }

  function setKda(playerId: string, patch: Partial<Kda>) {
    setKdas((prev) => ({ ...prev, [playerId]: { ...(prev[playerId] ?? EMPTY_KDA), ...patch } }))
  }

  const winnerPicker = twoTeams && (
    <div className="winner-pick">
      <span className="muted">승리 팀</span>
      {twoTeams.map((t) => (
        <button
          key={t}
          className={`btn ${winner === t ? 'primary' : 'ghost'}`}
          onClick={() => setWinner(t as MatchOutcome)}
        >
          {t}팀 승
        </button>
      ))}
      <button className={`btn ${winner === 'NONE' ? 'primary' : 'ghost'}`} onClick={() => setWinner('NONE')}>
        기록 안 함
      </button>
    </div>
  )

  if (!twoTeams) {
    // 2팀 구조가 아닌 캐주얼 배정(번호만 등) — 챔프 선택 화면 레이아웃이 성립 안 해서
    // 이전 방식(유저별 픽커)으로 그대로 기록한다.
    return (
      <div className="card">
        <div className="stage-head">
          <h2>판 기록</h2>
          <button className="btn primary" onClick={save}>기록하고 스탬프 받기</button>
        </div>
        <ul className="champ-list">
          {order.map((a) => {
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
                  <input className="kda" inputMode="numeric" placeholder="K" value={kda.k}
                    onChange={(e) => setKda(a.player.id, { k: e.target.value })} />
                  <span className="muted">/</span>
                  <input className="kda" inputMode="numeric" placeholder="D" value={kda.d}
                    onChange={(e) => setKda(a.player.id, { d: e.target.value })} />
                  <span className="muted">/</span>
                  <input className="kda" inputMode="numeric" placeholder="A" value={kda.a}
                    onChange={(e) => setKda(a.player.id, { a: e.target.value })} />
                </span>
              </li>
            )
          })}
        </ul>
      </div>
    )
  }

  const [teamA, teamB] = twoTeams
  const rowsFor = (team: string) => order.filter((a) => a.slot.team === team)

  const Row = ({ a }: { a: Assignment }) => {
    const champName = champs[a.player.id] ?? ''
    const champ = champions.find((c) => c.name === champName)
    const active = activeId === a.player.id
    const kda = kdas[a.player.id] ?? EMPTY_KDA
    return (
      <div
        className={`cs-row ${active ? 'active' : ''}`}
        draggable
        onClick={() => setActiveId(a.player.id)}
        onDragStart={(e) => e.dataTransfer.setData(PLAYER_DRAG, a.player.id)}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.stopPropagation()
          const draggedPlayerId = e.dataTransfer.getData(PLAYER_DRAG)
          if (draggedPlayerId) {
            swapPlayers(draggedPlayerId, a.player.id)
            return
          }
          assign(a.player.id, e.dataTransfer.getData(CHAMPION_DRAG))
        }}
      >
        <div className="cs-row-head">
          <span className="slot-name">{a.slot.lane ?? a.slot.label}</span>
          <strong>{a.player.name}</strong>
          <span className="drag-hint muted" title="드래그해서 포지션 교체">⠿</span>
        </div>
        <div className="cs-row-champ">
          {champ ? (
            <img src={champ.imageUrl} alt={champ.name} className="champ-thumb" />
          ) : (
            <span className="champ-thumb placeholder" />
          )}
          <span>{champName || '미정'}</span>
          {champName && (
            <button
              type="button"
              className="btn tiny ghost"
              draggable={false}
              onClick={(e) => { e.stopPropagation(); clear(a.player.id) }}
            >
              ×
            </button>
          )}
        </div>
        <div className="kda-inputs" draggable={false} onClick={(e) => e.stopPropagation()} title="KDA — 옵션">
          <input className="kda" inputMode="numeric" placeholder="K" value={kda.k}
            onChange={(e) => setKda(a.player.id, { k: e.target.value })} />
          <span className="muted">/</span>
          <input className="kda" inputMode="numeric" placeholder="D" value={kda.d}
            onChange={(e) => setKda(a.player.id, { d: e.target.value })} />
          <span className="muted">/</span>
          <input className="kda" inputMode="numeric" placeholder="A" value={kda.a}
            onChange={(e) => setKda(a.player.id, { a: e.target.value })} />
        </div>
      </div>
    )
  }

  return (
    <div className="card">
      <div className="stage-head">
        <h2>챔피언 선택</h2>
        <button className="btn primary" onClick={save}>기록하고 스탬프 받기</button>
      </div>

      {winnerPicker}

      <div className="cs-layout">
        <div className="cs-team">
          {rowsFor(teamA).map((a) => <Row key={a.player.id} a={a} />)}
        </div>

        <div className="cs-center">
          <input
            className="cs-search"
            placeholder="챔프 검색"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="champ-grid cs-grid">
            {filtered.map((c) => {
              const disabled = isDisabled(c.name)
              return (
                <button
                  type="button"
                  key={c.id}
                  className={`champ-cell ${disabled ? 'disabled' : ''}`}
                  disabled={disabled}
                  draggable={!disabled}
                  onDragStart={(e) => e.dataTransfer.setData(CHAMPION_DRAG, c.name)}
                  onClick={() => activeId && assign(activeId, c.name)}
                >
                  <img src={c.imageUrl} alt="" loading="lazy" />
                  <span>{c.name}</span>
                </button>
              )
            })}
            {champions.length === 0 && (
              <p className="empty">챔프 목록을 못 불러왔습니다 — 유저 이름 옆 칸에 직접 입력하세요.</p>
            )}
          </div>
        </div>

        <div className="cs-team">
          {rowsFor(teamB).map((a) => <Row key={a.player.id} a={a} />)}
        </div>
      </div>
    </div>
  )
}
