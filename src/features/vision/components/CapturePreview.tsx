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
import { matchChampionsInRegions, matchPlayerNamesInRegions, type ChampionMatch } from '../championMatch'
import { clearChampionIconHashCache, loadChampionIconHashes } from '../iconHashCache'
import { loadChampions } from '../../../lib/champions'
import { MIN_DRAG_SIZE, pointerToFramePixel, pointsToPixelRect, type Point } from '../regionDrag'
import type { NameMatch } from '../textMatch'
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

  // "판 기록 화면까지 안 가고 캡쳐 파이프라인만 바로 테스트하고 싶다"(사용자 제안,
  // Vercel 배포에서 밴픽 인식이 안 되는데 원인이 캡쳐/인식 로직인지 RecordMatch 쪽
  // 연결인지 구분이 안 되던 상황) — 여기서 실제 인식 함수를 바로 돌려볼 수 있게 한다.
  // 진짜 멤버 명단이 없는 화면이라, 이름은 줄바꿈으로 구분해 직접 입력받는다.
  const [testNamesText, setTestNamesText] = useState('')
  const [champResults, setChampResults] = useState<ChampionMatch[] | null>(null)
  const [playerResults, setPlayerResults] = useState<Record<string, NameMatch | null> | null>(null)
  const [testing, setTesting] = useState(false)
  const [testError, setTestError] = useState<string | null>(null)

  // 실사용 리포트 — 캡쳐만 하면 항상 엉뚱한 챔프가 그럴듯한 신뢰도로 나오는 문제가
  // 있었다. 원인 후보 중 하나가 "아이콘 사전이 애초에 불완전하게 캐싱됨"이라
  // 여기서 사전 크기를 바로 눈으로 확인할 수 있게 한다(iconHashCache.ts 참고).
  const [dictSize, setDictSize] = useState<{ loaded: number; total: number } | null>(null)
  const [rebuildingDict, setRebuildingDict] = useState(false)

  async function checkDict() {
    const [champions, hashes] = await Promise.all([loadChampions(), loadChampionIconHashes()])
    setDictSize({ loaded: hashes.length, total: champions.length })
  }

  useEffect(() => {
    checkDict()
  }, [])

  async function rebuildDict() {
    setRebuildingDict(true)
    clearChampionIconHashCache()
    try {
      await checkDict()
    } finally {
      setRebuildingDict(false)
    }
  }

  async function runRecognitionTest() {
    if (!frame || Object.keys(regions).length === 0) return
    setTesting(true)
    setTestError(null)
    try {
      const testPlayers = testNamesText
        .split('\n')
        .map((n) => n.trim())
        .filter(Boolean)
        .map((name) => ({ id: name, name }))
      const [champ, player] = await Promise.all([
        matchChampionsInRegions(frame, regions),
        matchPlayerNamesInRegions(frame, regions, testPlayers),
      ])
      setChampResults(champ)
      setPlayerResults(player)
    } catch (e) {
      setTestError(e instanceof Error ? e.message : '인식 테스트 실패')
    } finally {
      setTesting(false)
    }
  }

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
        <h2>화면 캡쳐 (베타 · 디버그용)</h2>
        <span className="muted">캘리브레이션+인식 실험용 — 실제 사용 화면은 판 기록의 "밴픽/로딩화면 캡쳐로 자동인식"</span>
      </div>

      <p className="muted" style={{ fontSize: 11 }} title="Vercel 배포가 최신 커밋인지 확인용">
        빌드: {__BUILD_COMMIT__} · {__BUILD_TIME__}
      </p>

      <div className="row-gap">
        <span className={`muted ${dictSize && dictSize.loaded < dictSize.total * 0.9 ? 'badge danger' : ''}`}>
          챔프 아이콘 사전: {dictSize ? `${dictSize.loaded}/${dictSize.total}개` : '확인 중…'}
          {dictSize && dictSize.loaded < dictSize.total * 0.9 && ' — 불완전함, 아래에서 다시 만들어보세요'}
        </span>
        <button className="btn tiny ghost" onClick={rebuildDict} disabled={rebuildingDict}>
          {rebuildingDict ? '다시 만드는 중…' : '사전 다시 만들기'}
        </button>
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

          {kind === 'banpick' && Object.keys(regions).length > 0 && (
            <div className="member-form">
              <h3 className="stage-title" style={{ fontSize: 13 }}>인식 테스트 (판 기록 화면 안 거치고 바로 확인)</h3>
              <p className="muted" style={{ fontSize: 11 }}>
                아이콘 매칭은 실제 챔프 사전으로 바로 돌아간다. 소환사명 자동매칭 테스트용으로
                한 줄에 한 명씩 이름을 넣으면 그 목록 기준으로 매칭해본다(실제 멤버 명단 아님).
              </p>
              <textarea
                rows={4}
                placeholder={'테스트용 이름(한 줄에 하나)\n예: 김주영\naywill'}
                value={testNamesText}
                onChange={(e) => setTestNamesText(e.target.value)}
              />
              <div className="row-gap">
                <button className="btn primary" onClick={runRecognitionTest} disabled={testing}>
                  {testing ? '인식 중…' : '인식 테스트 실행'}
                </button>
              </div>
              {testError && <p className="note">{testError}</p>}
              {champResults && (
                <ul className="champ-list">
                  {champResults.map((c) => (
                    <li key={c.slotId}>
                      <span className="slot-name">{c.slotId}</span>
                      <strong className="name">{c.championName ?? '미정'}</strong>
                      <span className="muted">신뢰도 {Math.round(c.confidence * 100)}%</span>
                      <span className="muted">
                        이름 매칭: {playerResults?.[c.slotId]
                          ? `${playerResults[c.slotId]!.name} (${Math.round(playerResults[c.slotId]!.confidence * 100)}%)`
                          : '없음'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
