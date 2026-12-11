import ChampionPicker from './ChampionPicker'
import {
  LANES, LANE_LABEL, TIERS, TIER_LABEL, TIERS_WITHOUT_DIVISION,
  type Division, type Lane, type Player, type Tier,
} from '../types'

type Draft = Omit<Player, 'id' | 'name' | 'active'>

interface Props {
  draft: Draft
  onChange: (next: Draft) => void
}

/**
 * 티어/포지션/주챔 입력 — MemberPool(등록·수정)과 IdentityGate(닉네임 자가등록)가
 * 똑같은 필드를 쓰길래 여기 하나로 뺐다.
 */
export default function PlayerFields({ draft, onChange }: Props) {
  const needsDivision = !TIERS_WITHOUT_DIVISION.includes(draft.tier)

  function toggleLane(lane: Lane) {
    const has = draft.possibleLanes.includes(lane)
    const next = has ? draft.possibleLanes.filter((l) => l !== lane) : [...draft.possibleLanes, lane]
    if (next.length === 0) return // 최소 1개는 있어야 사다리에서 라인을 배정할 수 있다.
    onChange({ ...draft, possibleLanes: next })
  }

  function setChampion(index: number, value: string) {
    const next = [draft.mainChampions[0] ?? '', draft.mainChampions[1] ?? '', draft.mainChampions[2] ?? '']
    next[index] = value
    onChange({ ...draft, mainChampions: next })
  }

  return (
    <>
      <div className="row-gap">
        <select value={draft.tier} onChange={(e) => onChange({ ...draft, tier: e.target.value as Tier })}>
          {TIERS.map((t) => <option key={t} value={t}>{TIER_LABEL[t]}</option>)}
        </select>
        <select
          value={draft.division}
          disabled={!needsDivision}
          onChange={(e) => onChange({ ...draft, division: Number(e.target.value) as Division })}
        >
          {[1, 2, 3, 4].map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
        <input
          type="number"
          step={50}
          title="수동 보정 점수 — 티어로 안 잡히는 체감 실력"
          value={draft.manualScore}
          onChange={(e) => onChange({ ...draft, manualScore: Number(e.target.value) || 0 })}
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

      <div className="row-gap">
        <span className="field-label">Riot ID</span>
        <input
          placeholder="이름#KR1 (선택)"
          value={draft.riotId ?? ''}
          onChange={(e) => onChange({ ...draft, riotId: e.target.value.trim() ? e.target.value : undefined })}
        />
      </div>

      <div className="champ-inputs">
        <span className="field-label">주챔 (최대 3)</span>
        {[0, 1, 2].map((i) => (
          <ChampionPicker
            key={i}
            placeholder={`주챔 ${i + 1}`}
            value={draft.mainChampions[i] ?? ''}
            onChange={(v) => setChampion(i, v)}
          />
        ))}
      </div>
    </>
  )
}
