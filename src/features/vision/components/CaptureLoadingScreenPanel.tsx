import { useCallback, useEffect, useRef, useState } from 'react'
import ChampionPicker from '../../../components/ChampionPicker'
import { loadChampions } from '../../../lib/champions'
import { LANE_LABEL, type Lane } from '../../../types'
import { BANPICK_SLOT_SEQUENCE, SIDE_SLOT_COUNT, type Side } from '../banpickSlots'
import { cropFrame } from '../capture'
import {
  clearCalibration,
  fromPixelRect,
  listCalibrations,
  loadCalibration,
  resolutionKeyOf,
  saveCalibration,
  toPixelRect,
  type RegionRect,
} from '../calibration'
import {
  findBestCalibration,
  NAME_MATCH_CONFIDENCE_THRESHOLD,
  matchLoadingScreenSlots,
  type LoadingScreenSlotMatch,
} from '../loadingScreenMatch'
import { MIN_DRAG_SIZE, pointerToFramePixel, pointsToPixelRect, type Point } from '../regionDrag'
import { useAutoRecognize } from '../useAutoRecognize'
import { useCaptureFrame } from '../useCaptureFrame'
import { useFrameHistory } from '../useFrameHistory'
import CalibrationMagnifier from './CalibrationMagnifier'
import type { BanPickApplyItem } from './CaptureBanPickPanel'
import FrameHistoryStrip from './FrameHistoryStrip'

// 슬롯 위치 규칙(화면의 몇 번째 칸)은 밴픽 캡쳐와 똑같이 "왼쪽/오른쪽 5칸"이라 그대로
// 재사용한다 — banpickSlots.ts는 이름과 달리 화면 종류를 모르는 순수 위치 정보다.
const CALIBRATION_KIND = 'loading'

export interface SidePlayer {
  id: string
  name: string
  lane: Lane | null
}

interface Props {
  leftLabel: string
  rightLabel: string
  leftPlayers: SidePlayer[]
  rightPlayers: SidePlayer[]
  onApply: (items: BanPickApplyItem[]) => void
  onClose: () => void
}

const SIDE_LABEL: Record<Side, string> = { left: '왼쪽', right: '오른쪽' }

/**
 * 로딩 화면을 캡쳐해서 칸마다 챔피언명 + 소환사명을 텍스트로 읽는다(OCR, 아이콘 매칭
 * 아님 — 이유는 `loadingScreenMatch.ts` 상단 주석). 소환사명이 등록된 멤버와 충분히
 * 닮았으면 그 사람으로 자동 배정하고, 안 닮았거나 신뢰도가 낮으면 밴픽 캡쳐와 똑같이
 * 드롭다운으로 사람이 확인한다 — 자동 인식은 항상 제안값이라는 원칙은 그대로 지킨다.
 */
export default function CaptureLoadingScreenPanel({
  leftLabel,
  rightLabel,
  leftPlayers,
  rightPlayers,
  onApply,
  onClose,
}: Props) {
  const capture = useCaptureFrame()
  const { frame } = capture
  const history = useFrameHistory(capture.session)
  const frameWrapRef = useRef<HTMLDivElement>(null)

  const [regions, setRegions] = useState<Record<string, RegionRect>>({})
  const [cursor, setCursor] = useState(0)
  const [dragStart, setDragStart] = useState<Point | null>(null)
  const [dragNow, setDragNow] = useState<Point | null>(null)
  /** 돋보기용 — 프레임 픽셀 좌표(어디를 확대해서 보여줄지)와 화면 좌표(돋보기를 어디 띄울지). */
  const [hoverFramePos, setHoverFramePos] = useState<Point | null>(null)
  const [hoverScreenPos, setHoverScreenPos] = useState<Point | null>(null)

  const [matches, setMatches] = useState<LoadingScreenSlotMatch[] | null>(null)
  const [matching, setMatching] = useState(false)
  const [matchProgress, setMatchProgress] = useState(0)
  const [matchError, setMatchError] = useState<string | null>(null)
  const [championOverrides, setChampionOverrides] = useState<Record<string, string>>({})
  const [assignedPlayer, setAssignedPlayer] = useState<Record<string, string>>({})
  const [championNames, setChampionNames] = useState<{ id: string; name: string }[]>([])
  /** 정확히 같은 해상도가 없어서 다른 저장분을 시험해보는 중 — OCR이라 몇 초 걸릴 수 있다. */
  const [probingCalibration, setProbingCalibration] = useState(false)
  const [autoAdoptedNote, setAutoAdoptedNote] = useState<string | null>(null)
  /** 화면이 안정돼서 자동 인식이 지금 막 돌아가는 중인지. */
  const [autoRecognizing, setAutoRecognizing] = useState(false)

  const playersOf = (side: Side) => (side === 'left' ? leftPlayers : rightPlayers)

  useEffect(() => {
    loadChampions().then((list) => setChampionNames(list.map((c) => ({ id: c.id, name: c.name }))))
  }, [])

  // 같은 해상도로 "다시 캡쳐"했을 뿐인데 저장 전(진행 중)이던 캘리브레이션 박스가
  // 초기화되던 버그가 있었다(실제로 겪음) — "해상도가 진짜 바뀌었을 때"만 되감고,
  // 같은 해상도로 또 캡쳐한 거면 지금 그리고 있던 박스를 그대로 둔다.
  const lastResolutionKeyRef = useRef<string | null>(null)

  useEffect(() => {
    if (!frame) {
      lastResolutionKeyRef.current = null
      setRegions({})
      setCursor(0)
      setMatches(null)
      setChampionOverrides({})
      setAssignedPlayer({})
      return
    }
    const key = resolutionKeyOf(frame.width, frame.height)
    if (key === lastResolutionKeyRef.current) {
      // 같은 해상도로 재캡쳐 — 진행 중이던 캘리브레이션은 그대로 두고, 새 프레임이니
      // 인식 결과만 다시 하게 한다.
      setMatches(null)
      setMatchError(null)
      return
    }
    lastResolutionKeyRef.current = key
    setMatches(null)
    setChampionOverrides({})
    setAssignedPlayer({})
    setMatchError(null)
    setAutoAdoptedNote(null)

    const saved = loadCalibration(CALIBRATION_KIND, key)
    if (saved) {
      setRegions(saved.regions)
      setCursor(BANPICK_SLOT_SEQUENCE.findIndex((s) => !saved.regions[s.id]))
      return
    }

    // 정확히 같은 해상도가 없다 — 저장해둔 다른 해상도용 캘리브레이션 중 이 프레임에도
    // 잘 맞는 게 있는지 실제로 인식을 돌려서 확인해본다(사용자가 제안한 방식).
    setRegions({})
    setCursor(0)
    const candidates = listCalibrations(CALIBRATION_KIND)
    if (candidates.length === 0) return

    let cancelled = false
    setProbingCalibration(true)
    findBestCalibration(frame, candidates, championNames, [...leftPlayers, ...rightPlayers])
      .then((best) => {
        if (cancelled) return
        if (best) {
          setRegions(best.calibration.regions)
          setCursor(-1)
          saveCalibration(CALIBRATION_KIND, key, best.calibration.regions)
          setAutoAdoptedNote(
            `저장된 캘리브레이션(${best.calibration.resolutionKey})이 이 화면에도 잘 맞아서(${Math.round(best.score * 100)}%) 그대로 썼어요 — 이상하면 아래 "처음부터 다시"로 새로 그릴 수 있어요.`,
          )
        }
      })
      .finally(() => {
        if (!cancelled) setProbingCalibration(false)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    if (!frameWrapRef.current || !frame || !calibrating) return
    const framePos = pointerToFramePixel(e, frameWrapRef.current, frame)
    const wrapRect = frameWrapRef.current.getBoundingClientRect()
    setHoverScreenPos({ x: e.clientX - wrapRect.left, y: e.clientY - wrapRect.top })
    setHoverFramePos(framePos)
    if (dragStart) setDragNow(framePos)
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

  function redoSlot(id: string) {
    setRegions((prev) => {
      const next = { ...prev }
      delete next[id]
      return next
    })
    setCursor(BANPICK_SLOT_SEQUENCE.findIndex((s) => s.id === id))
    setMatches(null)
  }

  /**
   * 예전 스킴으로 저장된 캘리브레이션이 지금 슬롯 구성과 안 맞아서 10개를 다 그려도
   * cursor가 영영 -1이 안 되는 경우 빠져나올 방법이 없었다 — 다 그린 뒤에만 뜨던
   * "캘리브레이션 다시하기"를 그리는 도중에도 쓸 수 있게 뺐다.
   */
  function resetCalibration() {
    if (frame) clearCalibration(CALIBRATION_KIND, resolutionKeyOf(frame.width, frame.height))
    setRegions({})
    setCursor(0)
    setMatches(null)
  }

  async function runMatch() {
    if (!frame) return
    setMatching(true)
    setMatchError(null)
    setMatchProgress(0)
    try {
      // 10칸을 순차로 OCR 돌리는 동안 진행률을 보여준다 — 아이콘 매칭보다 훨씬 오래 걸려서
      // 아무 표시 없이 몇 초씩 멈춰 있으면 멈춘 줄 안다.
      const results: LoadingScreenSlotMatch[] = []
      for (const [slotId, region] of Object.entries(regions)) {
        const [one] = await matchLoadingScreenSlots(frame, { [slotId]: region }, championNames, [
          ...leftPlayers,
          ...rightPlayers,
        ])
        results.push(one)
        setMatchProgress((p) => p + 1)
      }
      setMatches(results)
      // 소환사명 매칭 신뢰도가 충분하면 자동 배정 — 낮으면 비워둬서 드롭다운으로 확인하게 한다.
      const auto: Record<string, string> = {}
      for (const m of results) {
        if (m.player && m.player.confidence >= NAME_MATCH_CONFIDENCE_THRESHOLD) {
          auto[m.slotId] = m.player.id
        }
      }
      setAssignedPlayer(auto)
    } catch {
      setMatchError('인식에 실패했습니다 — 다시 시도해주세요.')
    } finally {
      setMatching(false)
    }
  }

  /**
   * "롤 클라를 캡쳐만 하지 말고 상시 녹화하면서 인식될 때까지 하면 안 되나"(사용자
   * 제안) — 캘리브레이션이 끝나면(!calibrating) 화면이 안정될 때마다 자동으로
   * 불린다(useAutoRecognize.ts). 수동 버튼의 진행률 표시(슬롯별 순차 처리)는
   * 생략하고 한 번에 처리한다 — 자동 인식은 백그라운드에서 조용히 도는 게 목적이라
   * 진행률까지 안 보여줘도 된다.
   */
  const handleStableFrame = useCallback(
    async (stableFrame: HTMLCanvasElement) => {
      setAutoRecognizing(true)
      try {
        const results = await matchLoadingScreenSlots(stableFrame, regions, championNames, [
          ...leftPlayers,
          ...rightPlayers,
        ])
        setMatches(results)
        const auto: Record<string, string> = {}
        for (const m of results) {
          if (m.player && m.player.confidence >= NAME_MATCH_CONFIDENCE_THRESHOLD) auto[m.slotId] = m.player.id
        }
        setAssignedPlayer(auto)
        setMatchError(null)
      } catch {
        // 자동 인식 실패는 조용히 넘어간다 — 다음 안정 프레임에서 다시 시도된다.
      } finally {
        setAutoRecognizing(false)
      }
    },
    [regions, championNames, leftPlayers, rightPlayers],
  )
  useAutoRecognize(capture.session, !calibrating && !!frame, handleStableFrame)

  function championOf(slotId: string): { name: string; confidence: number } {
    if (championOverrides[slotId] !== undefined) return { name: championOverrides[slotId], confidence: 1 }
    const m = matches?.find((mm) => mm.slotId === slotId)
    return { name: m?.championName ?? '', confidence: m?.championConfidence ?? 0 }
  }

  function availablePlayers(side: Side, slotId: string): SidePlayer[] {
    const usedElsewhere = new Set(
      Object.entries(assignedPlayer)
        .filter(([id, pid]) => id !== slotId && pid && id.startsWith(`${side}-`))
        .map(([, pid]) => pid),
    )
    return playersOf(side).filter((p) => !usedElsewhere.has(p.id))
  }

  const lowConfidenceCount =
    matches?.filter(
      (m) => championOverrides[m.slotId] === undefined && m.championConfidence < NAME_MATCH_CONFIDENCE_THRESHOLD,
    ).length ?? 0
  const needsPlayerCheckCount = matches?.filter((m) => !assignedPlayer[m.slotId]).length ?? 0
  const assignedCount = Object.values(assignedPlayer).filter(Boolean).length

  function handleApply() {
    const items: BanPickApplyItem[] = BANPICK_SLOT_SEQUENCE.map((s) => {
      const playerId = assignedPlayer[s.id]
      const { name, confidence } = championOf(s.id)
      return playerId && name ? { playerId, championName: name, confidence } : null
    }).filter((i): i is BanPickApplyItem => i !== null)
    onApply(items)
    onClose()
  }

  const dragRect = dragStart && dragNow ? pointsToPixelRect(dragStart, dragNow) : null

  return (
    <div className="champ-modal-backdrop" onClick={onClose}>
      <div className="champ-modal wide" onClick={(e) => e.stopPropagation()}>
        <div className="champ-modal-head">
          <h2 style={{ margin: 0 }}>로딩 화면 캡쳐로 자동인식 (베타)</h2>
          <span className="spacer" />
          <button className="btn ghost" onClick={onClose}>닫기</button>
        </div>

        <p className="note">
          챔피언명·소환사명을 텍스트로 읽어서, 이름이 충분히 닮으면 자동으로 그 사람에게
          배정합니다. 확신이 낮으면(오탈자 등) 아래에서 직접 확인해주세요 — 자동 인식은
          항상 제안값입니다.
        </p>

        {!capture.supported && <p className="empty">이 브라우저는 화면 공유를 지원하지 않습니다.</p>}

        {!capture.session && (
          <p className="note">공유 대상은 "전체 화면"을 고르는 걸 추천합니다 — "창"은 배율 때문에 해상도가 매번 다르게 잡힐 수 있습니다.</p>
        )}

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

        {capture.session && (
          <FrameHistoryStrip history={history} onSelect={(canvas) => capture.selectFrame(canvas)} />
        )}

        {frame && (
          // 캘리브레이션이 자꾸 다시 뜨면 "해상도가 진짜 매번 똑같은지"부터 의심해야 한다 —
          // 창 캡쳐/전체화면 캡쳐를 섞어 고르거나 모니터를 옮기면 브라우저가 보고하는
          // 크기가 달라져서 저장된 캘리브레이션을 못 찾는다. 여기 숫자로 바로 눈에 띄게 한다.
          <p className="muted" style={{ fontSize: 12 }}>
            캡쳐 해상도 {frame.width}×{frame.height}
            {probingCalibration
              ? ' · 처음 보는 해상도라 저장된 다른 캘리브레이션이 맞는지 확인 중… (OCR이라 몇 초 걸릴 수 있어요)'
              : calibrating
                ? ' · 처음 보는 해상도라 새로 지정합니다'
                : ' · 저장된 캘리브레이션을 불러왔습니다'}
          </p>
        )}

        {autoAdoptedNote && <p className="note">{autoAdoptedNote}</p>}

        {frame && calibrating && !probingCalibration && target && (
          <>
            <p className="note">
              처음 보는 해상도({frame.width}×{frame.height})라 칸 위치를 한 번만 지정할게요. 지금:{' '}
              <strong>{SIDE_LABEL[target.side]} 화면 {target.index + 1}번째 칸</strong>의 챔피언명+소환사명
              텍스트가 보이는 영역을 드래그해서 표시해주세요. ({BANPICK_SLOT_SEQUENCE.length - Math.max(cursor, 0)}개 남음)
              {' '}
              <button type="button" className="btn tiny ghost" onClick={resetCalibration}>
                처음부터 다시
              </button>
            </p>
            <p className="note">
              💡 <strong>딱 텍스트 두 줄만</strong> 타이트하게 잡아주세요 — 초상화·룬 아이콘·테두리까지
              같이 잡히면 인식이 크게 흔들립니다(실측 확인). 커서 오른쪽 위에 뜨는 돋보기로 정확한
              위치를 확인하면서 그리면 됩니다.
            </p>
            <div
              className="vision-frame-wrap"
              ref={frameWrapRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={() => setHoverFramePos(null)}
            >
              <img className="vision-frame" src={frame.toDataURL()} alt="캡쳐된 프레임" draggable={false} />
              {hoverFramePos && hoverScreenPos && (
                <CalibrationMagnifier frame={frame} point={dragNow ?? hoverFramePos} screenPos={hoverScreenPos} />
              )}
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
                    <span>{SIDE_LABEL[s.side]} {s.index + 1}</span>
                    {/* 이 버튼이 드래그 감지 div(vision-frame-wrap) 안에 있어서, 포인터
                       이벤트가 그대로 버블링되면 클릭이 드래그 시작으로도 같이 잡혀 ×가
                       안 먹는 것처럼 보였다(실제로 겪음) — 여기서 확실히 끊는다. */}
                    <button
                      type="button"
                      className="btn tiny ghost"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => { e.stopPropagation(); redoSlot(s.id) }}
                    >
                      ×
                    </button>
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
                {matching ? `인식 중… ${matchProgress}/10` : matches ? '다시 인식' : '이름 인식 시작'}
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
                  {assignedCount}/10명 자동 배정
                  {needsPlayerCheckCount > 0 && ` · ${needsPlayerCheckCount}명 확인 필요`}
                  {lowConfidenceCount > 0 && ` · 챔프 ${lowConfidenceCount}개 확인 필요`}
                </span>
              )}
            </div>

            <p className="muted" style={{ fontSize: 12 }}>
              {autoRecognizing
                ? '🔴 화면이 멈춘 걸 감지해서 자동으로 다시 확인하는 중… (OCR이라 몇 초 걸릴 수 있어요)'
                : '자동 인식 켜짐 — 화면이 바뀌었다가 멈추면 알아서 다시 확인합니다. 지금 바로 보고 싶으면 위 버튼을 누르세요.'}
            </p>

            {matchError && <p className="note">{matchError}</p>}

            {matches && (
              <div className="vision-results">
                {(['left', 'right'] as Side[]).map((side) => (
                  <div key={side} className="vision-result-col">
                    <h3 className="stage-title" style={{ fontSize: 13 }}>
                      {side === 'left' ? leftLabel : rightLabel} ({SIDE_LABEL[side]})
                    </h3>
                    {Array.from({ length: SIDE_SLOT_COUNT }, (_, index) => {
                      const s = BANPICK_SLOT_SEQUENCE.find((x) => x.side === side && x.index === index)!
                      const region = regions[s.id]
                      const { name, confidence } = championOf(s.id)
                      const m = matches?.find((mm) => mm.slotId === s.id)
                      const champLow = championOverrides[s.id] === undefined && confidence < NAME_MATCH_CONFIDENCE_THRESHOLD
                      const thumb = region ? cropFrame(frame, toPixelRect(frame.width, frame.height, region)) : null
                      const candidates = availablePlayers(side, s.id)
                      const autoAssigned = !!assignedPlayer[s.id]
                      return (
                        <div key={s.id} className="vision-result-row">
                          {thumb && <img className="vision-thumb-sm" src={thumb.toDataURL()} alt={`칸 ${index + 1}`} />}
                          <span className="slot-name">{index + 1}번째</span>
                          <ChampionPicker
                            value={name}
                            onChange={(v) => setChampionOverrides((prev) => ({ ...prev, [s.id]: v }))}
                            placeholder="미정"
                          />
                          {champLow && <span className="badge warn">확인</span>}
                          <select
                            className="vision-player-select"
                            value={assignedPlayer[s.id] ?? ''}
                            onChange={(e) => setAssignedPlayer((prev) => ({ ...prev, [s.id]: e.target.value }))}
                          >
                            <option value="">→ 누구?</option>
                            {candidates.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.lane ? `${LANE_LABEL[p.lane]} · ` : ''}
                                {p.name}
                              </option>
                            ))}
                          </select>
                          {autoAssigned && <span className="badge ok">자동</span>}
                          {m && !autoAssigned && m.summonerNameRaw && (
                            <span className="muted" title="OCR로 읽은 원문(줄바꿈은 / 로 표시)">
                              "{m.summonerNameRaw.replace(/\n+/g, ' / ')}"
                            </span>
                          )}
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
