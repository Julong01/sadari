import { useState } from 'react'
import { formatTier } from '../lib/scoring'
import { uid } from '../lib/storage'
import { LANE_LABEL, type Player, type Preset } from '../types'
import PlayerFields from './PlayerFields'

interface Props {
  players: Player[]
  presets: Preset[]
  selectedIds: string[]
  onChangePlayers: (players: Player[]) => void
  onChangePresets: (presets: Preset[]) => void
  onChangeSelected: (ids: string[]) => void
}

const BLANK: Omit<Player, 'id'> = {
  name: '',
  tier: 'GOLD',
  division: 4,
  possibleLanes: ['MID'],
  mainChampions: [],
  manualScore: 0,
  active: true,
}

export default function MemberPool({
  players, presets, selectedIds, onChangePlayers, onChangePresets, onChangeSelected,
}: Props) {
  const [draft, setDraft] = useState<Omit<Player, 'id'>>(BLANK)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [presetName, setPresetName] = useState('')

  function submit() {
    if (!draft.name.trim()) return
    const cleaned = { ...draft, mainChampions: draft.mainChampions.map((c) => c.trim()).filter(Boolean) }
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
        <span className="muted">{selectedIds.length}명 선택 / 전체 {players.length}명</span>
      </div>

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
            onClick={() => onChangeSelected(players.filter((p) => p.active).map((p) => p.id))}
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

      {players.length === 0 ? (
        <p className="empty">멤버를 추가해주세요.</p>
      ) : (
        <ul className="member-list">
          {players.map((p) => {
            const on = selectedIds.includes(p.id)
            return (
              <li key={p.id} className={`member ${on ? 'on' : ''} ${p.active ? '' : 'off'}`}>
                <label className="pick">
                  <input type="checkbox" checked={on} onChange={() => toggle(p.id)} />
                  <span className="name">{p.name}</span>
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
                <span className="spacer" />
                <button className="btn tiny" onClick={() => edit(p)}>수정</button>
                <button
                  className="btn tiny"
                  onClick={() => onChangePlayers(players.map((x) => x.id === p.id ? { ...x, active: !x.active } : x))}
                >
                  {p.active ? '비활성' : '활성'}
                </button>
                <button className="btn tiny danger" onClick={() => remove(p.id)}>삭제</button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
