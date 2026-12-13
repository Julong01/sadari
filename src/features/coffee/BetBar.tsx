import { BEST_OF_LABEL, type BestOf } from '../../types'
import { seriesScore, winsNeeded, type SeriesStatus } from './series'

interface Props {
  /** 진행 중인 세트. 없으면 이번 판(부터)을 내기로 걸지 고른다. */
  active: SeriesStatus | null
  choice: BestOf | 0
  onChoose: (next: BestOf | 0) => void
  /** 세트 중단 — 끝나지 않은 세트는 커피가 안 오간다. */
  onStop: () => void
}

const CHOICES: (BestOf | 0)[] = [0, 1, 3, 5]

/** 판 기록 화면 위 한 줄 — "이 판 커피 내기?" 체크와 진행 중인 세트 스코어. */
export default function BetBar({ active, choice, onChoose, onStop }: Props) {
  if (active) {
    const played = active.games.filter((g) => g.winner !== 'NONE').length
    return (
      <div className="card slim bet-bar on">
        <span>
          ☕ <b>{BEST_OF_LABEL[active.bestOf]}</b> 커피 내기 진행 중 — <b>{seriesScore(active)}</b>
          <span className="muted"> · {played + 1}판째 · {winsNeeded(active.bestOf)}승 먼저 하는 팀이 승리</span>
        </span>
        <span className="spacer" />
        <button className="btn tiny ghost danger" onClick={onStop} title="끝나지 않은 세트는 커피가 안 오갑니다">
          세트 중단
        </button>
      </div>
    )
  }
  return (
    <div className="card slim bet-bar">
      <span>☕ 커피 내기</span>
      <div className="seg">
        {CHOICES.map((c) => (
          <button key={c} className={choice === c ? 'on' : ''} onClick={() => onChoose(c)}>
            {c === 0 ? '안 함' : BEST_OF_LABEL[c]}
          </button>
        ))}
      </div>
      <span className="muted">
        {choice === 0
          ? '이번 판은 내기 아님'
          : `세트가 끝나면 진 팀 각 라인 → 이긴 팀 같은 라인에게 1잔(총 5잔)`}
      </span>
    </div>
  )
}
