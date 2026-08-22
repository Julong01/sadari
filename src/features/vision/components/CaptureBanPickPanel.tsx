import { useCallback, useEffect, useRef, useState } from 'react'
import ChampionPicker from '../../../components/ChampionPicker'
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
  matchChampionsInRegions,
  matchPlayerNamesInRegions,
  MATCH_CONFIDENCE_THRESHOLD,
  type ChampionMatch,
} from '../championMatch'
import { MIN_DRAG_SIZE, pointerToFramePixel, pointsToPixelRect, type Point } from '../regionDrag'
import { NAME_MATCH_CONFIDENCE_THRESHOLD } from '../textMatch'
import { useAutoRecognize } from '../useAutoRecognize'
import { useCaptureFrame } from '../useCaptureFrame'
import { useFrameHistory } from '../useFrameHistory'
import CalibrationMagnifier from './CalibrationMagnifier'
import FrameHistoryStrip from './FrameHistoryStrip'

const CALIBRATION_KIND = 'banpick'

export interface SidePlayer {
  id: string
  name: string
  lane: Lane | null
}

export interface BanPickApplyItem {
  playerId: string
  championName: string
  confidence: number
}

interface Props {
  /** 화면 표시용 — "왼쪽/오른쪽이 어느 팀인지"는 여기선 모르고 RecordMatch가 안다. */
  leftLabel: string
  rightLabel: string
  /** 각 5명 — 캡쳐 화면의 몇 번째 칸이 누구인지는 몰라서, 사람이 직접 골라 매칭한다. */
  leftPlayers: SidePlayer[]
  rightPlayers: SidePlayer[]
  onApply: (items: BanPickApplyItem[]) => void
  onClose: () => void
}

const SIDE_LABEL: Record<Side, string> = { left: '왼쪽', right: '오른쪽' }

/**
 * 밴픽 완료 화면(로딩 화면 등)을 캡쳐해서 10칸의 챔프를 인식한다. 처음엔 "좌우
 * 각각 TOP~SUP 고정 순서"라고 가정했었는데, 그건 역할 큐가 있는 랭크/일반 얘기고
 * 커스텀 내전 로비는 픽 순서·초대 순서대로 나열돼서 라인 순서가 보장되지 않는다.
 * 그래서 슬롯은 "몇 번째 칸"이라는 위치 정보만 갖고, 챔프는 아이콘 매칭으로
 * 자동 인식하되 "이 챔프가 누구 건지"는 매번 사람이 드롭다운으로 직접 골라야
 * 한다 — 대신 한쪽에 5명뿐이라 그 선택 자체는 몇 번 클릭이면 끝난다.
 */
export default function CaptureBanPickPanel({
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
  const [cursor, setCursor] = useState(0) // BANPICK_SLOT_SEQUENCE 인덱스, -1이면 다 지정됨
  const [dragStart, setDragStart] = useState<Point | null>(null)
  const [dragNow, setDragNow] = useState<Point | null>(null)
  /** 돋보기용 — 프레임 픽셀 좌표(어디를 확대해서 보여줄지)와 화면 좌표(돋보기를 어디 띄울지). */
  const [hoverFramePos, setHoverFramePos] = useState<Point | null>(null)
  const [hoverScreenPos, setHoverScreenPos] = useState<Point | null>(null)

  const [matches, setMatches] = useState<ChampionMatch[] | null>(null)
  const [matching, setMatching] = useState(false)
  const [matchError, setMatchError] = useState<string | null>(null)
  const [overrides, setOverrides] = useState<Record<string, string>>({})
  /** 슬롯 id -> 이 챔프를 고른 실제 플레이어 id. 텍스트로 자동매칭되거나 사람이 고른다. */
  const [assignedPlayer, setAssignedPlayer] = useState<Record<string, string>>({})
  /** assignedPlayer 중 어떤 게 자동매칭인지 — "자동" 배지 표시용. 사람이 직접 고르면 빠진다. */
  const [autoAssignedIds, setAutoAssignedIds] = useState<Record<string, boolean>>({})
  /** 정확히 같은 해상도가 없어서 다른 저장분을 시험해보는 중 — 이 확인 자체가 몇백ms 걸린다. */
  const [probingCalibration, setProbingCalibration] = useState(false)
  const [autoAdoptedNote, setAutoAdoptedNote] = useState<string | null>(null)
  /** 화면이 안정돼서 자동 인식이 지금 막 돌아가는 중인지 — 수동 "다시 인식"과 표시만 구분. */
  const [autoRecognizing, setAutoRecognizing] = useState(false)

  const playersOf = (side: Side) => (side === 'left' ? leftPlayers : rightPlayers)

  // 같은 해상도로 "다시 캡쳐"했을 뿐인데 저장 전(진행 중)이던 캘리브레이션 박스가
  // 초기화되던 버그가 있었다(실제로 겪음) — 매 프레임마다 무조건 localStorage 기준으로
  // 되감으면, 아직 다 안 그려서 저장 전인 박스가 재캡쳐할 때마다 날아가서 다시 그려야
  // 했다. 그래서 "해상도가 진짜 바뀌었을 때"만 되감고, 같은 해상도로 또 캡쳐한
  // 거면 지금 그리고 있던 박스를 그대로 둔다.
  const lastResolutionKeyRef = useRef<string | null>(null)

  // 새 프레임을 캡쳐할 때마다: 이 해상도로 저장된 캘리브레이션이 있으면 불러오고,
  // 빠진 슬롯이 있으면 거기서부터 이어서 지정하게 한다.
  useEffect(() => {
    if (!frame) {
      lastResolutionKeyRef.current = null
      setRegions({})
      setCursor(0)
      setMatches(null)
      setOverrides({})
      setAssignedPlayer({})
      setAutoAssignedIds({})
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
    setOverrides({})
    setAssignedPlayer({})
    setMatchError(null)
    setAutoAdoptedNote(null)

    const saved = loadCalibration(CALIBRATION_KIND, key)
    if (saved) {
      setRegions(saved.regions)
      setCursor(BANPICK_SLOT_SEQUENCE.findIndex((s) => !saved.regions[s.id]))
      return
    }

    // 정확히 같은 해상도가 없다 — 처음부터 다시 그리게 하기 전에, 저장해둔 다른
    // 해상도용 캘리브레이션 중 이 프레임에서도 잘 맞는 게 있는지 실제로 인식을
    // 돌려서 확인해본다(사용자가 제안한 방식) — 상대좌표라 레이아웃 비율이
    // 비슷하면 해상도가 달라도 맞아떨어질 수 있다.
    setRegions({})
    setCursor(0)
    const candidates = listCalibrations(CALIBRATION_KIND)
    if (candidates.length === 0) return

    let cancelled = false
    setProbingCalibration(true)
    findBestCalibration(frame, candidates)
      .then((best) => {
        if (cancelled) return
        if (best) {
          setRegions(best.calibration.regions)
          setCursor(-1)
          saveCalibration(CALIBRATION_KIND, key, best.calibration.regions) // 다음번엔 바로 정확히 맞게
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
    // 드래그 중이 아니어도(시작점 잡기 전에도) 돋보기가 커서를 따라가게 항상 갱신한다 —
    // 작은 클라이언트 창에서 텍스트 영역을 정밀하게 잡기 힘들다는 실사용 리포트로 추가.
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

  /**
   * 예전 스킴으로 저장된 캘리브레이션이 지금 슬롯 구성과 안 맞아서 10개를 다 그려도
   * cursor가 영영 -1이 안 되는 경우(실제로 겪음) 빠져나올 방법이 없었다 — 다 그린
   * 뒤에만 뜨던 "캘리브레이션 다시하기"를 그리는 도중에도 쓸 수 있게 뺐다. 이 해상도의
   * 저장분 자체를 지워서 다음에 새로 시작해도 옛날 값이 다시 안 섞이게 한다.
   */
  function resetCalibration() {
    if (frame) clearCalibration(CALIBRATION_KIND, resolutionKeyOf(frame.width, frame.height))
    setRegions({})
    setCursor(0)
    setMatches(null)
  }

  /**
   * 챔프는 아이콘으로, "누구 것인지"는 크롭 안에 소환사명 텍스트가 같이 잡혀 있으면
   * OCR로 자동 매칭한다(사용자 제안 — "있는 멤버는 인식해서 바인드 못 해줘?").
   * 텍스트가 없거나 신뢰도가 낮으면 그냥 못 채우고 지나갈 뿐이라, 기존 드롭다운
   * 경로는 그대로 살아있다 — 이미 사람이 고른 슬롯은 덮어쓰지 않는다.
   */
  const recognize = useCallback(
    async (targetFrame: HTMLCanvasElement) => {
      setMatches(await matchChampionsInRegions(targetFrame, regions))
      try {
        const playerMatches = await matchPlayerNamesInRegions(targetFrame, regions, [...leftPlayers, ...rightPlayers])
        const auto: Record<string, string> = {}
        for (const [slotId, m] of Object.entries(playerMatches)) {
          if (m && m.confidence >= NAME_MATCH_CONFIDENCE_THRESHOLD) auto[slotId] = m.id
        }
        if (Object.keys(auto).length > 0) {
          setAssignedPlayer((prev) => ({ ...auto, ...prev })) // prev(사람이 고른 값)가 우선한다
          const autoFlags = Object.fromEntries(Object.keys(auto).map((slotId) => [slotId, true]))
          setAutoAssignedIds((prev) => ({ ...autoFlags, ...prev }))
        }
      } catch {
        // 이름 자동매칭 실패는 조용히 넘어간다 — 챔프 인식은 이미 끝났으니 드롭다운으로 고르면 된다.
      }
    },
    [regions, leftPlayers, rightPlayers],
  )

  async function runMatch() {
    if (!frame) return
    setMatching(true)
    setMatchError(null)
    try {
      await recognize(frame)
    } catch {
      setMatchError('챔프 인식에 실패했습니다 — 네트워크 상태를 확인하고 다시 시도해주세요.')
    } finally {
      setMatching(false)
    }
  }

  /**
   * "롤 클라를 캡쳐만 하지 말고 상시 녹화하면서 인식될 때까지 하면 안 되나"(사용자
   * 제안) — 캘리브레이션이 끝나면(!calibrating) 화면이 안정될 때마다 이 콜백이
   * 자동으로 불린다(useAutoRecognize.ts). 수동 "다시 인식" 버튼과 로직은 같지만
   * 상태만 다르게 표시한다(matching 스피너를 같이 쓰면 자동/수동이 서로 헷갈릴 수
   * 있어 분리).
   */
  const handleStableFrame = useCallback(
    async (stableFrame: HTMLCanvasElement) => {
      setAutoRecognizing(true)
      try {
        await recognize(stableFrame)
        setMatchError(null)
      } catch {
        // 자동 인식 실패는 조용히 넘어간다 — 다음 안정 프레임에서 다시 시도되고,
        // 급하면 사람이 "다시 인식" 버튼으로 바로 돌릴 수 있다.
      } finally {
        setAutoRecognizing(false)
      }
    },
    [recognize],
  )
  useAutoRecognize(capture.session, !calibrating && !!frame, handleStableFrame)

  function championOf(slotId: string): { name: string; confidence: number } {
    if (overrides[slotId] !== undefined) return { name: overrides[slotId], confidence: 1 }
    const m = matches?.find((mm) => mm.slotId === slotId)
    return { name: m?.championName ?? '', confidence: m?.confidence ?? 0 }
  }

  /** 같은 사이드 안에서 이미 다른 칸에 배정된 선수는 후보에서 뺀다 — 한 사람이 두 칸에 겹치지 않게. */
  function availablePlayers(side: Side, slotId: string): SidePlayer[] {
    const usedElsewhere = new Set(
      Object.entries(assignedPlayer)
        .filter(([id, pid]) => id !== slotId && pid && id.startsWith(`${side}-`))
        .map(([, pid]) => pid),
    )
    return playersOf(side).filter((p) => !usedElsewhere.has(p.id))
  }

  const lowConfidenceCount =
    matches?.filter((m) => overrides[m.slotId] === undefined && m.confidence < MATCH_CONFIDENCE_THRESHOLD).length ?? 0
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
          <h2 style={{ margin: 0 }}>밴픽 캡쳐로 자동인식</h2>
          <span className="spacer" />
          <button className="btn ghost" onClick={onClose}>닫기</button>
        </div>

        {!capture.supported && <p className="empty">이 브라우저는 화면 공유를 지원하지 않습니다.</p>}

        {!capture.session && (
          // "창"으로 공유하면 배율(예: QHD 125%) 때문에 해상도가 상황마다 다르게 잡혀서
          // 캘리브레이션이 자꾸 새로 뜨는 걸 실측으로 확인했다 — "전체 화면"이 훨씬 안정적이다.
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
              ? ' · 처음 보는 해상도라 저장된 다른 캘리브레이션이 맞는지 확인 중…'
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
              <strong>{SIDE_LABEL[target.side]} 화면 {target.index + 1}번째 칸</strong>의 챔프 아이콘 위를
              드래그해서 표시해주세요. ({BANPICK_SLOT_SEQUENCE.length - Math.max(cursor, 0)}개 남음)
              {' '}
              <button type="button" className="btn tiny ghost" onClick={resetCalibration}>
                처음부터 다시
              </button>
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
                  {assignedCount}/10명 배정
                  {lowConfidenceCount > 0 && ` · ${lowConfidenceCount}개 챔프 확인 필요`}
                </span>
              )}
            </div>

            <p className="muted" style={{ fontSize: 12 }}>
              {autoRecognizing
                ? '🔴 화면이 멈춘 걸 감지해서 자동으로 다시 확인하는 중…'
                : '자동 인식 켜짐 — 화면이 바뀌었다가 멈추면 알아서 다시 확인합니다. 지금 바로 보고 싶으면 위 버튼을 누르세요.'}
            </p>

            <p className="note">
              화면 순서가 라인 순서와 같다는 보장이 없어서(커스텀 로비는 픽 순서대로 나열됨), 칸마다
              어떤 챔프인지는 자동 인식하되 그게 누구인지는 아래 드롭다운에서 직접 골라주세요.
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
                      const low = overrides[s.id] === undefined && confidence < MATCH_CONFIDENCE_THRESHOLD
                      const thumb = region ? cropFrame(frame, toPixelRect(frame.width, frame.height, region)) : null
                      const candidates = availablePlayers(side, s.id)
                      return (
                        <div key={s.id} className="vision-result-row">
                          {thumb && <img className="vision-thumb-sm" src={thumb.toDataURL()} alt={`칸 ${index + 1}`} />}
                          <span className="slot-name">{index + 1}번째</span>
                          <ChampionPicker
                            value={name}
                            onChange={(v) => setOverrides((prev) => ({ ...prev, [s.id]: v }))}
                            placeholder="미정"
                          />
                          {low && <span className="badge warn">확인</span>}
                          <select
                            className="vision-player-select"
                            value={assignedPlayer[s.id] ?? ''}
                            onChange={(e) => {
                              setAssignedPlayer((prev) => ({ ...prev, [s.id]: e.target.value }))
                              setAutoAssignedIds((prev) => ({ ...prev, [s.id]: false })) // 사람이 직접 고쳤으니 배지는 뗀다
                            }}
                          >
                            <option value="">→ 누구?</option>
                            {candidates.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.lane ? `${LANE_LABEL[p.lane]} · ` : ''}
                                {p.name}
                              </option>
                            ))}
                          </select>
                          {autoAssignedIds[s.id] && assignedPlayer[s.id] && <span className="badge ok">자동</span>}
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
