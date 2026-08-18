import { useState } from 'react'
import { formatTier } from '../lib/scoring'
import { uid } from '../lib/storage'
import {
  LANES, LANE_LABEL, TIERS, TIER_LABEL, TIERS_WITHOUT_DIVISION,
  type Division, type Lane, type Player, type Preset, type Tier,
} from '../types'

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

// 정적 배포라 번들을 열어보면 그대로 보인다 — 진짜 보안이 아니라
// "친구가 실수로 명단을 안 건드리게" 정도의 UX 게이트다. 실제 쓰기 권한은
// 여러 명이 공유하는 단계에선 크루 코드(docs/db.md)가 결정한다.
const ADMIN_PASSWORD = import.meta.env.VITE_ADMIN_PASSWORD || 'sadari'
const UNLOCK_KEY = 'ladder-draft:admin-unlocked'

export default function MemberPool({
  players, presets, selectedIds, onChangePlayers, onChangePresets, onChangeSelected,
}: Props) {
  const [draft, setDraft] = useState<Omit<Player, 'id'>>(BLANK)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [presetName, setPresetName] = useState('')
  const [unlocked, setUnlocked] = useState(() => sessionStorage.getItem(UNLOCK_KEY) === '1')
  const [pwInput, setPwInput] = useState('')
  const [pwError, setPwError] = useState(false)

  function tryUnlock() {
    if (pwInput === ADMIN_PASSWORD) {
      sessionStorage.setItem(UNLOCK_KEY, '1')
      setUnlocked(true)
      setPwError(false)
      setPwInput('')
    } else {
      setPwError(true)
    }
  }

  function toggleLane(lane: Lane) {
    const has = draft.possibleLanes.includes(lane)
    const next = has ? draft.possibleLanes.filter((l) => l !== lane) : [...draft.possibleLanes, lane]
    // 최소 1개는 있어야 사다리에서 라인을 배정할 수 있다.
    if (next.length === 0) return
    setDraft({ ...draft, possibleLanes: next })
  }

  function setChampion(index: number, value: string) {
    const next = [draft.mainChampions[0] ?? '', draft.mainChampions[1] ?? '', draft.mainChampions[2] ?? '']
    next[index] = value
    setDraft({ ...draft, mainChampions: next })
  }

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

  const needsDivision = !TIERS_WITHOUT_DIVISION.includes(draft.tier)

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

      {!unlocked ? (
        <div className="admin-gate">
          <span>멤버 등록·수정은 관리자만. 비밀번호를 입력하세요.</span>
          <input
            type="password"
            placeholder="비밀번호"
            value={pwInput}
            onChange={(e) => { setPwInput(e.target.value); setPwError(false) }}
            onKeyDown={(e) => e.key === 'Enter' && tryUnlock()}
          />
          <button className="btn ghost" onClick={tryUnlock}>확인</button>
          {pwError && <span className="muted" style={{ color: 'var(--danger)' }}>틀렸습니다</span>}
        </div>
      ) : (
        <div className="member-form">
          <div className="row-gap">
            <input
              placeholder="닉네임"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
            />
            <select value={draft.tier} onChange={(e) => setDraft({ ...draft, tier: e.target.value as Tier })}>
              {TIERS.map((t) => <option key={t} value={t}>{TIER_LABEL[t]}</option>)}
            </select>
            <select
              value={draft.division}
              disabled={!needsDivision}
              onChange={(e) => setDraft({ ...draft, division: Number(e.target.value) as Division })}
            >
              {[1, 2, 3, 4].map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
            <input
              type="number"
              step={50}
              title="수동 보정 점수 — 티어로 안 잡히는 체감 실력"
              value={draft.manualScore}
              onChange={(e) => setDraft({ ...draft, manualScore: Number(e.target.value) || 0 })}
            />
          </div>

          <div className="lane-checks">
            <span className="field-label">가능 포지션</span>
            {LANES.map((l) => (
              <label key={l}>
                <input
                  type="checkbox"
                  checked={draft.possibleLanes.includes(l)}
                  onChange={() => toggleLane(l)}
                />
                {LANE_LABEL[l]}
              </label>
            ))}
          </div>

          <div className="champ-inputs">
            <span className="field-label">주챔 (최대 3)</span>
            {[0, 1, 2].map((i) => (
              <input
                key={i}
                placeholder={`주챔 ${i + 1}`}
                value={draft.mainChampions[i] ?? ''}
                onChange={(e) => setChampion(i, e.target.value)}
              />
            ))}
          </div>

          <div className="row-gap">
            <button className="btn primary" onClick={submit}>{editingId ? '수정' : '추가'}</button>
            {editingId && (
              <button className="btn ghost" onClick={() => { setEditingId(null); setDraft(BLANK) }}>
                취소
              </button>
            )}
          </div>
        </div>
      )}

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
                {unlocked && (
                  <>
                    <button className="btn tiny" onClick={() => edit(p)}>수정</button>
                    <button
                      className="btn tiny"
                      onClick={() => onChangePlayers(players.map((x) => x.id === p.id ? { ...x, active: !x.active } : x))}
                    >
                      {p.active ? '비활성' : '활성'}
                    </button>
                    <button className="btn tiny danger" onClick={() => remove(p.id)}>삭제</button>
                  </>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
