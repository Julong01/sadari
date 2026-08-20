import { useEffect, useRef, useState } from 'react'
import ChampionPicker from '../../../components/ChampionPicker'
import { BANPICK_SLOT_SEQUENCE, type Side } from '../banpickSlots'
import { cropFrame } from '../capture'
import {
  fromPixelRect,
  loadCalibration,
  resolutionKeyOf,
  saveCalibration,
  toPixelRect,
  type RegionRect,
} from '../calibration'
import { matchChampionsInRegions, MATCH_CONFIDENCE_THRESHOLD, type ChampionMatch } from '../championMatch'
import { MIN_DRAG_SIZE, pointerToFramePixel, pointsToPixelRect, type Point } from '../regionDrag'
import { useCaptureFrame } from '../useCaptureFrame'

const CALIBRATION_KIND = 'banpick'

export interface BanPickApplyItem {
  side: Side
  lane: (typeof BANPICK_SLOT_SEQUENCE)[number]['lane']
  championName: string
  confidence: number
}

interface Props {
  /** 화면 표시용 — "왼쪽/오른쪽이 어느 팀인지"는 여기선 모르고 RecordMatch가 안다. */
  leftLabel: string
  rightLabel: string
  onApply: (items: BanPickApplyItem[]) => void
  onClose: () => void
}

const SIDE_LABEL: Record<Side, string> = { left: '왼쪽', right: '오른쪽' }

/**
 * 밴픽 완료 화면(로딩 화면 등, 좌우 각각 TOP~SUP 고정 정렬)을 캡쳐해서 10개 챔프를
 * 인식한다. 처음 쓰는 해상도면 슬롯 위치를 순서대로 지정하게 안내하고(캘리브레이션),
 * 그다음부턴 같은 해상도에서 재사용한다. 인식 결과는 항상 사람이 확인/수정할 수 있게
 * 슬롯마다 챔프 선택기를 같이 보여준다 — 신뢰도가 낮아도 저장을 막지 않는다.
 */
export default function CaptureBanPickPanel({ leftLabel, rightLabel, onApply, onClose }: Props) {
  const capture = useCaptureFrame()
  const { frame } = capture
  const frameWrapRef = useRef<HTMLDivElement>(null)

  const [regions, setRegions] = useState<Record<string, RegionRect>>({})
  const [cursor, setCursor] = useState(0) // BANPICK_SLOT_SEQUENCE 인덱스, -1이면 다 지정됨
  const [dragStart, setDragStart] = useState<Point | null>(null)
  const [dragNow, setDragNow] = useState<Point | null>(null)

  const [matches, setMatches] = useState<ChampionMatch[] | null>(null)
  const [matching, setMatching] = useState(false)
  const [matchError, setMatchError] = useState<string | null>(null)
  const [overrides, setOverrides] = useState<Record<string, string>>({})

  // 새 프레임을 캡쳐할 때마다: 이 해상도로 저장된 캘리브레이션이 있으면 불러오고,
  // 빠진 슬롯이 있으면 거기서부터 이어서 지정하게 한다.
  useEffect(() => {
    if (!frame) {
      setRegions({})
      setCursor(0)
      setMatches(null)
      setOverrides({})
      return
    }
    const saved = loadCalibration(CALIBRATION_KIND, resolutionKeyOf(frame.width, frame.height))
    const initial = saved?.regions ?? {}
    setRegions(initial)
    setCursor(BANPICK_SLOT_SEQUENCE.findIndex((s) => !initial[s.id]))
    setMatches(null)
    setOverrides({})
    setMatchError(null)
  }, [frame])

  const calibrating = cursor >= 0
  const target = calibrating ? BANPICK_SLOT_SEQUENCE[cursor] : null

  function handlePointerDown(e: React.PointerEvent) {
    if (!frameWrapRef.current || !frame || !calibrating) return
    const pos = pointerToFramePixel(e, frameWrapRef.current, frame)
    setDragStart(pos)
    setDragNow(pos)
  }

  function handlePointerMove(e: React.PointerEvent) {
    if (!dragStart || !frameWrapRef.current || !frame) return
    setDragNow(pointerToFramePixel(e, frameWrapRef.current, frame))
  }

  function handlePointerUp() {
    if (!dragStart || !dragNow || !frame || !target) {
      setDragStart(null)
      setDragNow(null)
      return
    }
    const rect = pointsToPixelRect(dragStart, dragNow)
    setDragStart(null)
    setDragNow(null)
    if (rect.w < MIN_DRAG_SIZE || rect.h < MIN_DRAG_SIZE) return
    const next = { ...regions, [target.id]: fromPixelRect(frame.width, frame.height, rect) }
    setRegions(next)
    const nextCursor = BANPICK_SLOT_SEQUENCE.findIndex((s) => !next[s.id])
    setCursor(nextCursor)
    if (nextCursor === -1) {
      saveCalibration(CALIBRATION_KIND, resolutionKeyOf(frame.width, frame.height), next)
    }
  }

  /** 잘못 지정한 슬롯을 지우고 그 슬롯부터 다시 그리게 한다. */
  function redoSlot(id: string) {
    setRegions((prev) => {
      const next = { ...prev }
      delete next[id]
      return next
    })
    const idx = BANPICK_SLOT_SEQUENCE.findIndex((s) => s.id === id)
    setCursor(idx)
    setMatches(null)
  }

  async function runMatch() {
    if (!frame) return
    setMatching(true)
    setMatchError(null)
    try {
      setMatches(await matchChampionsInRegions(frame, regions))
    } catch {
      setMatchError('챔프 인식에 실패했습니다 — 네트워크 상태를 확인하고 다시 시도해주세요.')
    } finally {
      setMatching(false)
    }
  }

  function championOf(slotId: string): { name: string; confidence: number } {
    if (overrides[slotId] !== undefined) return { name: overrides[slotId], confidence: 1 }
    const m = matches?.find((mm) => mm.slotId === slotId)
    return { name: m?.championName ?? '', confidence: m?.confidence ?? 0 }
  }

  const lowConfidenceCount =
    matches?.filter((m) => overrides[m.slotId] === undefined && m.confidence < MATCH_CONFIDENCE_THRESHOLD).length ?? 0

  function handleApply() {
    const items: BanPickApplyItem[] = BANPICK_SLOT_SEQUENCE.map((s) => {
      const { name, confidence } = championOf(s.id)
      return { side: s.side, lane: s.lane, championName: name, confidence }
    }).filter((i) => i.championName)
    onApply(items)
    onClose()
  }

  const dragRect = dragStart && dragNow ? pointsToPixelRect(dragStart, dragNow) : null

  return (
    <div className="champ-modal-backdrop" onClick={onClose}>
      <div className="champ-modal wide" onClick={(e) => e.stopPropagation()}>
        <div className="champ-modal-head">
          <h2 style={{ margin: 0 }}>밴픽 캡쳐로 자동인식</h2>
          <span className="spacer" />
          <button className="btn ghost" onClick={onClose}>닫기</button>
        </div>

        {!capture.supported && <p className="empty">이 브라우저는 화면 공유를 지원하지 않습니다.</p>}

        <div className="row-gap">
          {!capture.session ? (
            <button className="btn primary" onClick={capture.start} disabled={!capture.supported}>
              화면 공유 시작
            </button>
          ) : (
            <>
              <button className="btn primary" onClick={capture.grab}>
                {frame ? '다시 캡쳐' : '프레임 캡쳐'}
              </button>
              <button className="btn ghost danger" onClick={capture.stop}>공유 중지</button>
            </>
          )}
        </div>

        {capture.error && <p className="note">{capture.error}</p>}

        {frame && calibrating && target && (
          <>
            <p className="note">
              처음 보는 해상도({frame.width}×{frame.height})라 슬롯 위치를 한 번만 지정할게요. 지금:{' '}
              <strong>{SIDE_LABEL[target.side]} · {target.lane}</strong> 챔프 아이콘 위를 드래그해서 표시해주세요.
              ({BANPICK_SLOT_SEQUENCE.length - Math.max(cursor, 0)}개 남음)
            </p>
            <div
              className="vision-frame-wrap"
              ref={frameWrapRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
            >
              <img className="vision-frame" src={frame.toDataURL()} alt="캡쳐된 프레임" draggable={false} />
              {BANPICK_SLOT_SEQUENCE.filter((s) => regions[s.id]).map((s) => {
                const px = toPixelRect(frame.width, frame.height, regions[s.id])
                return (
                  <div
                    key={s.id}
                    className="vision-region"
                    style={{
                      left: `${(px.x / frame.width) * 100}%`,
                      top: `${(px.y / frame.height) * 100}%`,
                      width: `${(px.w / frame.width) * 100}%`,
                      height: `${(px.h / frame.height) * 100}%`,
                    }}
                  >
                    <span>{SIDE_LABEL[s.side]} {s.lane}</span>
                    <button type="button" className="btn tiny ghost" onClick={() => redoSlot(s.id)}>×</button>
                  </div>
                )
              })}
              {dragRect && (
                <div
                  className="vision-region dragging"
                  style={{
                    left: `${(dragRect.x / frame.width) * 100}%`,
                    top: `${(dragRect.y / frame.height) * 100}%`,
                    width: `${(dragRect.w / frame.width) * 100}%`,
                    height: `${(dragRect.h / frame.height) * 100}%`,
                  }}
                />
              )}
            </div>
          </>
        )}

        {frame && !calibrating && (
          <>
            <div className="row-gap">
              <button className="btn primary" onClick={runMatch} disabled={matching}>
                {matching ? '인식 중…' : matches ? '다시 인식' : '챔프 인식 시작'}
              </button>
              <button
                className="btn ghost"
                onClick={() => {
                  setRegions({})
                  setCursor(0)
                  setMatches(null)
                }}
              >
                캘리브레이션 다시하기
              </button>
              {matches && (
                <span className="muted">
                  {lowConfidenceCount > 0 ? `${lowConfidenceCount}개 확인 필요 — 아래에서 직접 골라주세요` : '전부 확실하게 인식됨'}
                </span>
              )}
            </div>

            {matchError && <p className="note">{matchError}</p>}

            {matches && (
              <div className="vision-results">
                {(['left', 'right'] as Side[]).map((side) => (
                  <div key={side} className="vision-result-col">
                    <h3 className="stage-title" style={{ fontSize: 13 }}>
                      {side === 'left' ? leftLabel : rightLabel} ({SIDE_LABEL[side]})
                    </h3>
                    {BANPICK_SLOT_SEQUENCE.filter((s) => s.side === side).map((s) => {
                      const region = regions[s.id]
                      const { name, confidence } = championOf(s.id)
                      const low = overrides[s.id] === undefined && confidence < MATCH_CONFIDENCE_THRESHOLD
                      const thumb = region ? cropFrame(frame, toPixelRect(frame.width, frame.height, region)) : null
                      return (
                        <div key={s.id} className="vision-result-row">
                          {thumb && <img className="vision-thumb-sm" src={thumb.toDataURL()} alt={s.lane} />}
                          <span className="slot-name">{s.lane}</span>
                          <ChampionPicker
                            value={name}
                            onChange={(v) => setOverrides((prev) => ({ ...prev, [s.id]: v }))}
                            placeholder="미정"
                          />
                          {low && <span className="badge warn">확인</span>}
                        </div>
                      )
                    })}
                  </div>
                ))}
              </div>
            )}

            {matches && (
              <div className="row-gap">
                <button className="btn primary" onClick={handleApply}>판 기록에 적용</button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
