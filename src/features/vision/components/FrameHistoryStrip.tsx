import { relativeTimeLabel, type FrameHistoryEntry } from '../frameHistory'

interface Props {
  history: FrameHistoryEntry[]
  onSelect: (canvas: HTMLCanvasElement) => void
}

/**
 * 최근 몇 초간 뽑아둔 프레임을 썸네일로 늘어놓고 고르게 한다. 로딩화면처럼 순식간에
 * 지나가는 화면은 알트탭하는 사이에 이미 넘어가 있을 수 있어서, "지금 이 순간"
 * 대신 몇 초 전 걸 골라 쓸 수 있는 게 요점이다(`useFrameHistory.ts` 참고).
 */
export default function FrameHistoryStrip({ history, onSelect }: Props) {
  if (history.length === 0) return null
  const now = Date.now()

  return (
    <div className="frame-history">
      <span className="muted" style={{ fontSize: 12 }}>
        최근 프레임 — 로딩화면이 이미 지나갔으면 여기서 골라주세요
      </span>
      <div className="frame-history-strip">
        {[...history].reverse().map((h) => (
          <button
            key={h.capturedAt}
            type="button"
            className="frame-history-thumb"
            onClick={() => onSelect(h.canvas)}
            title={relativeTimeLabel(h.capturedAt, now)}
          >
            <img src={h.previewUrl} alt={relativeTimeLabel(h.capturedAt, now)} />
            <span>{relativeTimeLabel(h.capturedAt, now)}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
