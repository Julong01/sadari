import { useEffect, useRef, useState } from 'react'
import { cropFrame } from '../capture'
import {
  fromPixelRect,
  loadCalibration,
  resolutionKeyOf,
  saveCalibration,
  toPixelRect,
  type RegionRect,
} from '../calibration'
import { MIN_DRAG_SIZE, pointerToFramePixel, pointsToPixelRect, type Point } from '../regionDrag'
import { useCaptureFrame } from '../useCaptureFrame'

type Kind = 'banpick' | 'kda'

const KIND_LABEL: Record<Kind, string> = {
  banpick: '밴픽',
  kda: 'KDA',
}

/**
 * 1단계 인프라 검증용 화면: 화면공유 → 프레임 캡쳐 → 슬롯 영역 지정(캘리브레이션) →
 * 같은 해상도로 다시 캡쳐해도 영역이 재사용되는지까지 눈으로 확인한다. 실제 밴픽
 * 인식 흐름(가이드된 캘리브레이션 + 챔프 매칭)은 `CaptureBanPickPanel`에 있다 —
 * 여기는 슬롯 id를 자유롭게 붙여보며 캘리브레이션 자체를 실험하는 용도로 남겨둔다.
 */
export default function CapturePreview() {
  const [kind, setKind] = useState<Kind>('banpick')
  const [regions, setRegions] = useState<Record<string, RegionRect>>({})
  const [dragStart, setDragStart] = useState<Point | null>(null)
  const [dragNow, setDragNow] = useState<Point | null>(null)
  const frameWrapRef = useRef<HTMLDivElement>(null)
  const capture = useCaptureFrame()
  const { frame } = capture

  const resolutionKey = frame ? resolutionKeyOf(frame.width, frame.height) : null

  // 같은 kind+해상도의 캘리브레이션이 이미 있으면 프레임을 새로 캡쳐할 때마다 불러온다 —
  // "저장한 영역이 다음 캡쳐에서도 재사용되는지"가 이 단계의 핵심 검증 포인트.
  useEffect(() => {
    if (!resolutionKey) return
    const saved = loadCalibration(kind, resolutionKey)
    setRegions(saved?.regions ?? {})
  }, [kind, resolutionKey])

  function handlePointerDown(e: React.PointerEvent) {
    if (!frameWrapRef.current || !frame) return
    const pos = pointerToFramePixel(e, frameWrapRef.current, frame)
    setDragStart(pos)
    setDragNow(pos)
  }

  function handlePointerMove(e: React.PointerEvent) {
    if (!dragStart || !frameWrapRef.current || !frame) return
    setDragNow(pointerToFramePixel(e, frameWrapRef.current, frame))
  }

  function handlePointerUp() {
    if (!dragStart || !dragNow || !frame) {
      setDragStart(null)
      setDragNow(null)
      return
    }
    const rect = pointsToPixelRect(dragStart, dragNow)
    setDragStart(null)
    setDragNow(null)
    if (rect.w < MIN_DRAG_SIZE || rect.h < MIN_DRAG_SIZE) return // 너무 작은 드래그(클릭 실수)는 무시
    const id = window.prompt('이 영역의 슬롯 id (예: ally-0, ban-3)')?.trim()
    if (!id) return
    setRegions((prev) => ({ ...prev, [id]: fromPixelRect(frame.width, frame.height, rect) }))
  }

  function removeRegion(id: string) {
    setRegions((prev) => {
      const next = { ...prev }
      delete next[id]
      return next
    })
  }

  function handleSave() {
    if (!resolutionKey) return
    saveCalibration(kind, resolutionKey, regions)
  }

  const dragRect = dragStart && dragNow ? pointsToPixelRect(dragStart, dragNow) : null

  return (
    <div className="card">
      <div className="stage-head">
        <h2>화면 캡쳐 (베타)</h2>
        <span className="muted">캘리브레이션 실험용 — 실제 밴픽 인식은 판 기록 화면의 "밴픽 캡쳐로 자동인식"에 있음</span>
      </div>

      {!capture.supported && <p className="empty">이 브라우저는 화면 공유(getDisplayMedia)를 지원하지 않습니다.</p>}

      <div className="row-gap">
        {(['banpick', 'kda'] as Kind[]).map((k) => (
          <button key={k} className={`btn ${kind === k ? 'primary' : 'ghost'}`} onClick={() => setKind(k)}>
            {KIND_LABEL[k]} 화면
          </button>
        ))}
        <span className="spacer" />
        {!capture.session ? (
          <button className="btn primary" onClick={capture.start} disabled={!capture.supported}>
            화면 공유 시작
          </button>
        ) : (
          <>
            <button className="btn primary" onClick={capture.grab}>프레임 캡쳐</button>
            <button className="btn ghost danger" onClick={capture.stop}>공유 중지</button>
          </>
        )}
      </div>

      {capture.error && <p className="note">{capture.error}</p>}

      {frame && (
        <>
          <p className="note">
            캡쳐 해상도 {frame.width}×{frame.height} — 프레임 위를 드래그해서 슬롯 영역을 지정하세요.
            같은 해상도로 다시 캡쳐하면 저장된 영역이 자동으로 채워집니다.
          </p>
          <div
            className="vision-frame-wrap"
            ref={frameWrapRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
          >
            <img className="vision-frame" src={frame.toDataURL()} alt="캡쳐된 프레임" draggable={false} />
            {Object.entries(regions).map(([id, region]) => {
              const px = toPixelRect(frame.width, frame.height, region)
              return (
                <div
                  key={id}
                  className="vision-region"
                  style={{
                    left: `${(px.x / frame.width) * 100}%`,
                    top: `${(px.y / frame.height) * 100}%`,
                    width: `${(px.w / frame.width) * 100}%`,
                    height: `${(px.h / frame.height) * 100}%`,
                  }}
                >
                  <span>{id}</span>
                  <button type="button" className="btn tiny ghost" onClick={() => removeRegion(id)}>×</button>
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

          <div className="row-gap">
            <button className="btn primary" onClick={handleSave} disabled={Object.keys(regions).length === 0}>
              이 해상도에 캘리브레이션 저장
            </button>
            <span className="muted">{Object.keys(regions).length}개 슬롯 지정됨</span>
          </div>

          {Object.keys(regions).length > 0 && (
            <div className="vision-thumbs">
              {Object.entries(regions).map(([id, region]) => {
                const crop = cropFrame(frame, toPixelRect(frame.width, frame.height, region))
                return (
                  <figure key={id} className="vision-thumb">
                    <img src={crop.toDataURL()} alt={id} />
                    <figcaption>{id}</figcaption>
                  </figure>
                )
              })}
            </div>
          )}
        </>
      )}
    </div>
  )
}
