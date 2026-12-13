import { useState } from 'react'
import { formatTier } from '../lib/scoring'
import { uid } from '../lib/storage'
import { LANE_LABEL, type Player, type Preset } from '../types'
import type { RatingBreakdown, RatingOptions } from '../features/rating/rating'
import { RatingToolbar, RiotChips, RiotDetail } from '../features/riot/RiotPanel'
import QuickAddByRiotId from '../features/quickAdd/QuickAddByRiotId'
import PlayerFields from './PlayerFields'

interface Props {
  players: Player[]
  presets: Preset[]
  selectedIds: string[]
  onChangePlayers: (players: Player[]) => void
  onChangePresets: (presets: Preset[]) => void
  onChangeSelected: (ids: string[]) => void
  ratings: Map<string, RatingBreakdown>
  ratingOptions: RatingOptions
  onChangeRatingOptions: (next: RatingOptions) => void
  /** 한 명만 부분 수정 — 전적 갱신처럼 비동기로 여러 번 들어와도 서로 안 덮어쓴다. */
  onUpdatePlayer: (id: string, patch: Partial<Player>) => void
  /** 롤 닉 빠른 추가 — 비동기로 여러 명이 연달아 들어온다. */
  onAddPlayer: (player: Player) => void
  onToast: (msg: string) => void
}

const BLANK: Omit<Player, 'id'> = {
  name: '',
  origin: 'crew',
  tier: 'GOLD',
  division: 4,
  possibleLanes: ['MID'],
  mainChampions: [],
  manualScore: 0,
  active: true,
}

export default function MemberPool({
  players, presets, selectedIds, onChangePlayers, onChangePresets, onChangeSelected,
  ratings, ratingOptions, onChangeRatingOptions, onUpdatePlayer, onAddPlayer, onToast,
}: Props) {
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [draft, setDraft] = useState<Omit<Player, 'id'>>(BLANK)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [presetName, setPresetName] = useState('')
  // 내전 때마다 게스트가 쌓여도 크루 명단이 그걸로 안 뒤덮이게 기본은 숨긴다.
  const [showGuests, setShowGuests] = useState(false)

  const guests = players.filter((p) => p.origin === 'guest')
  const visiblePlayers = showGuests ? players : players.filter((p) => p.origin !== 'guest')

  function submit() {
    if (!draft.name.trim()) return
    const riotId = draft.riotId?.trim() || undefined
    const prev = editingId ? players.find((p) => p.id === editingId) : undefined
    const cleaned = {
      ...draft,
      riotId,
      // Riot ID를 바꾸면 이전 계정 스냅샷은 버린다 — 다른 사람 전적이 남아 있으면 안 된다.
      riot: riotId && prev?.riotId?.toLowerCase() === riotId.toLowerCase() ? draft.riot : undefined,
      mainChampions: draft.mainChampions.map((c) => c.trim()).filter(Boolean),
    }
    if (editingId) {
      onChangePlayers(players.map((p) => (p.id === editingId ? { ...cleaned, id: editingId } : p)))
      setEditingId(null)
    } else {
      onChangePlayers([...players, { ...cleaned, id: uid() }])
    }
    setDraft(BLANK)
  }

  function edit(p: Player) {
    setEditingId(p.id)
    const { id: _id, ...rest } = p
    void _id
    setDraft(rest)
  }

  function remove(id: string) {
    onChangePlayers(players.filter((p) => p.id !== id))
    onChangeSelected(selectedIds.filter((s) => s !== id))
  }

  function toggle(id: string) {
    onChangeSelected(
      selectedIds.includes(id) ? selectedIds.filter((s) => s !== id) : [...selectedIds, id],
    )
  }

  function savePreset() {
    if (!presetName.trim() || selectedIds.length === 0) return
    onChangePresets([
      ...presets,
      { id: uid(), name: presetName.trim(), playerIds: [...selectedIds], createdAt: Date.now() },
    ])
    setPresetName('')
  }

  return (
    <div className="card">
      <div className="stage-head">
        <h2>멤버</h2>
        <div className="row-gap">
          {guests.length > 0 && (
            <button className="btn tiny ghost" onClick={() => setShowGuests((v) => !v)}>
              {showGuests ? '게스트 숨기기' : `게스트 ${guests.length}명 보기`}
            </button>
          )}
          <span className="muted">{selectedIds.length}명 선택 / 전체 {visiblePlayers.length}명</span>
        </div>
      </div>

      <QuickAddByRiotId players={players} onAdd={onAddPlayer} onUpdate={onUpdatePlayer} onToast={onToast} />

      <RatingToolbar
        players={players}
        options={ratingOptions}
        onChangeOptions={onChangeRatingOptions}
        onUpdatePlayer={onUpdatePlayer}
        onToast={onToast}
      />

      <div className="preset-bar">
        {presets.length > 0 && (
          <div className="preset-list">
            {presets.map((ps) => (
              <span key={ps.id} className="preset">
                <button
                  className="btn tiny"
                  onClick={() => onChangeSelected(ps.playerIds.filter((id) => players.some((p) => p.id === id)))}
                >
                  {ps.name} ({ps.playerIds.length})
                </button>
                <button
                  className="btn tiny danger"
                  onClick={() => onChangePresets(presets.filter((p) => p.id !== ps.id))}
                  title="프리셋 삭제"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="row-gap">
          <input
            placeholder="현재 선택을 조합으로 저장"
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && savePreset()}
          />
          <button className="btn ghost" onClick={savePreset} disabled={!presetName.trim() || !selectedIds.length}>
            저장
          </button>
          <button className="btn ghost" onClick={() => onChangeSelected([])}>선택 해제</button>
          <button
            className="btn ghost"
            // visiblePlayers 기준 — 게스트가 숨겨진 상태면 "전체 선택"도 그 게스트는 빼고 뽑는다.
            onClick={() => onChangeSelected(visiblePlayers.filter((p) => p.active).map((p) => p.id))}
          >
            전체 선택
          </button>
        </div>
      </div>

      <div className="member-form">
        <div className="row-gap">
          <input
            placeholder="닉네임"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
          />
        </div>

        <PlayerFields draft={draft} onChange={(next) => setDraft({ ...draft, ...next })} />

        <div className="row-gap">
          <button className="btn primary" onClick={submit}>{editingId ? '수정' : '추가'}</button>
          {editingId && (
            <button className="btn ghost" onClick={() => { setEditingId(null); setDraft(BLANK) }}>
              취소
            </button>
          )}
        </div>
      </div>

      {visiblePlayers.length === 0 ? (
        <p className="empty">멤버를 추가해주세요.</p>
      ) : (
        <ul className="member-list">
          {visiblePlayers.map((p) => {
            const on = selectedIds.includes(p.id)
            const expanded = expandedId === p.id
            return (
              <li key={p.id} className={`member ${on ? 'on' : ''} ${p.active ? '' : 'off'} ${expanded ? 'expanded' : ''}`}>
                <label className="pick">
                  <input type="checkbox" checked={on} onChange={() => toggle(p.id)} />
                  <span className="name">{p.name}</span>
                  {p.origin === 'guest' && <span className="badge">게스트</span>}
                </label>
                <span className="tier">{formatTier(p)}</span>
                <span className="lanes">{p.possibleLanes.map((l) => LANE_LABEL[l]).join(' · ')}</span>
                {p.mainChampions.length > 0 && (
                  <span className="muted">{p.mainChampions.join(', ')}</span>
                )}
                {p.manualScore !== 0 && (
                  <span className={`adj ${p.manualScore > 0 ? 'up' : 'down'}`}>
                    {p.manualScore > 0 ? '+' : ''}{p.manualScore}
                  </span>
                )}
                <RiotChips player={p} rating={ratings.get(p.id)} />
                <span className="spacer" />
                <button className="btn tiny" onClick={() => setExpandedId(expanded ? null : p.id)}>
                  {expanded ? '접기' : '전적'}
                </button>
                <button className="btn tiny" onClick={() => edit(p)}>수정</button>
                <button
                  className="btn tiny"
                  onClick={() => onChangePlayers(players.map((x) => x.id === p.id ? { ...x, active: !x.active } : x))}
                >
                  {p.active ? '비활성' : '활성'}
                </button>
                <button className="btn tiny danger" onClick={() => remove(p.id)}>삭제</button>
                {expanded && (
                  <RiotDetail
                    player={p}
                    rating={ratings.get(p.id)}
                    onUpdate={(patch) => onUpdatePlayer(p.id, patch)}
                    onToast={onToast}
                  />
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
