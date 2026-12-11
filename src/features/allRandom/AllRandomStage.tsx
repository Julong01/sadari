import { useEffect, useMemo, useState } from 'react'
import { loadChampions, type ChampionInfo } from '../../lib/champions'
import { shortTier } from '../../lib/scoring'
import { LANE_LABEL, type Player } from '../../types'
import { allRandomDraft, DEFAULT_OPTIONS, type AllRandomOptions, type AllRandomResult, type LanePair } from './allRandom'

interface Props {
  players: Player[]
  /** 오늘 피어리스로 막힌 챔프 */
  banned: string[]
  onResolved: (pairs: LanePair[], champions: Record<string, string>) => void
  rerollsLeft: number
  /** 스탬프 리롤권 1장 차감 — 다시 굴리는 건 이 컴포넌트가 한다. */
  onUseReroll: () => void
}

const GUARDS: { value: number | null; label: string }[] = [
  { value: null, label: '완전 랜덤' },
  { value: 0.1, label: '55:45 이내' },
  { value: 0.04, label: '52:48 이내' },
]

/** 한 칸씩 뒤집히며 공개되는 간격(ms). 10명 + 여유 ≈ 2초. */
const REVEAL_STEP_MS = 180

/**
 * 옵션 고르고 "돌리기" → 라인 순서대로 한 칸씩 공개. 결과 화면 안에서 공짜로 다시
 * 돌리는 버튼은 일부러 없다 — 사다리와 똑같이 리롤은 스탬프 리롤권으로만(헤더).
 */
export default function AllRandomStage({ players, banned, onResolved, rerollsLeft, onUseReroll }: Props) {
  const [options, setOptions] = useState<AllRandomOptions>(DEFAULT_OPTIONS)
  const [champions, setChampions] = useState<ChampionInfo[]>([])
  const [result, setResult] = useState<AllRandomResult | null>(null)
  const [revealed, setRevealed] = useState(0)

  useEffect(() => {
    let alive = true
    loadChampions().then((list) => alive && setChampions(list))
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (!result || revealed >= 10) return
    const t = window.setTimeout(() => setRevealed((n) => n + 1), REVEAL_STEP_MS)
    return () => window.clearTimeout(t)
  }, [result, revealed])

  const imageByName = useMemo(() => new Map(champions.map((c) => [c.name, c.imageUrl])), [champions])

  function roll() {
    setResult(allRandomDraft(players, options, champions, banned))
    setRevealed(0)
  }

  const set = <K extends keyof AllRandomOptions>(key: K, value: AllRandomOptions[K]) =>
    setOptions((o) => ({ ...o, [key]: value }))

  if (!result) {
    return (
      <div className="card">
        <div className="stage-head">
          <h2>🎲 올랜덤</h2>
          <span className="muted">팀 · 라인 · 챔프 전부 운으로</span>
        </div>

        <div className="ar-options">
          <div className="ar-opt">
            <span className="field-label">라인</span>
            <div className="seg">
              <button className={options.laneMode === 'random' ? 'on' : ''} onClick={() => set('laneMode', 'random')}>
                랜덤
              </button>
              <button
                className={options.laneMode === 'preference' ? 'on' : ''}
                onClick={() => set('laneMode', 'preference')}
              >
                가능 포지션 우선
              </button>
            </div>
          </div>

          <div className="ar-opt">
            <span className="field-label">팀 밸런스 가드</span>
            <div className="seg">
              {GUARDS.map((g) => (
                <button
                  key={String(g.value)}
                  className={options.balanceGuard === g.value ? 'on' : ''}
                  onClick={() => set('balanceGuard', g.value)}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>

          <div className="ar-opt">
            <span className="field-label">챔프</span>
            <div className="seg">
              <button className={!options.champions ? 'on' : ''} onClick={() => set('champions', false)}>
                각자 고르기
              </button>
              <button
                className={options.champions && options.championByRole ? 'on' : ''}
                onClick={() => setOptions((o) => ({ ...o, champions: true, championByRole: true }))}
              >
                랜덤 (라인 성향)
              </button>
              <button
                className={options.champions && !options.championByRole ? 'on' : ''}
                onClick={() => setOptions((o) => ({ ...o, champions: true, championByRole: false }))}
              >
                완전 랜덤
              </button>
            </div>
          </div>
        </div>

        {options.champions && (
          <p className="note">
            오늘 피어리스로 쓴 챔프 {banned.length}개는 제외하고 뽑습니다.
            {champions.length === 0 && ' (챔프 목록을 불러오는 중…)'}
          </p>
        )}

        <button
          className="btn primary big"
          onClick={roll}
          disabled={options.champions && champions.length === 0}
        >
          돌리기
        </button>
      </div>
    )
  }

  const done = revealed >= 10
  return (
    <div className="card">
      <div className="stage-head">
        <h2>🎲 올랜덤 결과</h2>
        {done && (
          <span className={`badge ${result.guardMet ? 'ok' : ''}`}>
            {options.balanceGuard === null
              ? '완전 랜덤'
              : result.guardMet
                ? `가드 통과 후보 ${result.candidates.eligible}/${result.candidates.total}`
                : '가드 만족 조합 없음 — 가장 균형인 조합'}
          </span>
        )}
      </div>

      <div className="ar-board">
        {(['A', 'B'] as const).map((team, ti) => (
          <div key={team} className={`ar-team team-${team.toLowerCase()}`}>
            <h3>{team}팀</h3>
            {result.pairs.map((pair, li) => {
              const player = team === 'A' ? pair.a : pair.b
              // 공개 순서: A탑, B탑, A정글, B정글 …
              const shown = li * 2 + ti < revealed
              const champ = result.champions[player.id]
              return (
                <div key={pair.lane} className={`ar-slot ${shown ? 'shown' : ''}`}>
                  <span className="ar-lane">{LANE_LABEL[pair.lane]}</span>
                  {shown ? (
                    <>
                      <span className="ar-name">
                        {player.name} <span className="tier">{shortTier(player)}</span>
                      </span>
                      {champ && (
                        <span className="ar-champ">
                          {imageByName.get(champ) && <img src={imageByName.get(champ)} alt="" />}
                          {champ}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="ar-hidden">?</span>
                  )}
                </div>
              )
            })}
          </div>
        ))}
      </div>

      {done && (
        <div className="row-gap" style={{ marginTop: 14 }}>
          <button className="btn primary" onClick={() => onResolved(result.pairs, result.champions)}>
            이대로 진행
          </button>
          <button
            className="btn ghost"
            disabled={rerollsLeft < 1}
            onClick={() => {
              onUseReroll()
              roll()
            }}
          >
            리롤권 써서 다시 ({rerollsLeft})
          </button>
        </div>
      )}
    </div>
  )
}
