/**
 * 캡쳐한 밴픽 슬롯 이미지 하나하나를 챔프 아이콘 dHash 사전과 비교해서 제일 닮은
 * 챔프를 고른다. OCR이 아니라 아이콘 매칭인 이유: 텍스트는 폰트/스킨에 흔들리지만
 * 정사각 아이콘은 고정된 이미지라 훨씬 안정적으로 맞는다.
 */
import { cropFrame } from './capture'
import { toPixelRect, type Calibration, type RegionRect } from './calibration'
import { computeImageHash, hammingDistance, hashToConfidence, HASH_BITS } from './imageHash'
import { loadChampionIconHashes } from './iconHashCache'
import { recognizeText } from './ocr'
import { bestNameMatchInLines, type NameMatch } from './textMatch'

export interface ChampionMatch {
  slotId: string
  championId: string | null
  championName: string | null
  /** 0~1, 높을수록 확실. 사전에 아예 매치가 없으면 0. */
  confidence: number
}

/** 이 밑으로는 "미정" 취급하고 그리드/선택기에서 사람이 직접 골라야 한다. */
export const MATCH_CONFIDENCE_THRESHOLD = 0.8

export async function matchChampionsInRegions(
  frame: HTMLCanvasElement,
  regions: Record<string, RegionRect>,
): Promise<ChampionMatch[]> {
  const dict = await loadChampionIconHashes()
  return Object.entries(regions).map(([slotId, region]) => {
    const crop = cropFrame(frame, toPixelRect(frame.width, frame.height, region))
    const hash = computeImageHash(crop)
    let best: { id: string; name: string; dist: number } | null = null
    for (const c of dict) {
      const dist = hammingDistance(hash, c.hash)
      if (!best || dist < best.dist) best = { id: c.id, name: c.name, dist }
    }
    return {
      slotId,
      championId: best?.id ?? null,
      championName: best?.name ?? null,
      confidence: best ? hashToConfidence(best.dist, HASH_BITS) : 0,
    }
  })
}

/**
 * 밴픽 캡쳐는 아이콘 매칭이 메인이지만(위), 사용자가 지정한 크롭 안에 소환사명
 * 텍스트도 같이 잡혀 있으면(사용자 제안 — "있는 멤버는 인식해서 바인드 못 해줘?")
 * 그걸 OCR로 읽어서 등록된 멤버와 매칭한다 — 로딩화면 캡쳐(loadingScreenMatch.ts)와
 * 같은 원리다. 크롭에 이름 텍스트가 없거나 안 읽히면 그냥 null이 나올 뿐이라 —
 * 기존처럼 사람이 드롭다운으로 고르는 경로는 그대로 살아있다(하위호환).
 */
export async function matchPlayerNamesInRegions(
  frame: HTMLCanvasElement,
  regions: Record<string, RegionRect>,
  players: { id: string; name: string }[],
): Promise<Record<string, NameMatch | null>> {
  const result: Record<string, NameMatch | null> = {}
  for (const [slotId, region] of Object.entries(regions)) {
    const crop = cropFrame(frame, toPixelRect(frame.width, frame.height, region))
    const text = await recognizeText(crop)
    result[slotId] = bestNameMatchInLines(text, players)
  }
  return result
}

/** 슬롯 중 몇 %가 "확실히 맞다" 싶은 정도인지 — 캘리브레이션을 그대로 재사용해도 될지 판단하는 점수. */
export function scoreMatches(matches: ChampionMatch[]): number {
  if (matches.length === 0) return 0
  return matches.filter((m) => m.confidence >= MATCH_CONFIDENCE_THRESHOLD).length / matches.length
}

/** 이 점수 이상이어야 "이 저장분을 그대로 쓰자"고 채택한다. 그 밑이면 수동 캘리브레이션으로 폴백. */
export const CALIBRATION_REUSE_MIN_SCORE = 0.8

/**
 * 정확히 같은 해상도의 캘리브레이션이 없을 때, 이미 저장해둔 다른 해상도용 캘리브레이션
 * 후보들을 이 프레임에 그대로 적용해보고 제일 잘 맞는 걸 찾는다(실측 기반 판단 —
 * 상대좌표라 해상도가 좀 달라도 레이아웃 비율이 비슷하면 꽤 맞아떨어질 수 있다).
 * 후보를 실제로 해시 매칭까지 돌려봐야 해서 순수 함수가 아니다 — 점수 계산
 * 자체(scoreMatches)만 순수 로직으로 분리해 테스트했다.
 */
export async function findBestCalibration(
  frame: HTMLCanvasElement,
  candidates: Calibration[],
): Promise<{ calibration: Calibration; score: number } | null> {
  let best: { calibration: Calibration; score: number } | null = null
  for (const c of candidates) {
    const matches = await matchChampionsInRegions(frame, c.regions)
    const score = scoreMatches(matches)
    if (!best || score > best.score) best = { calibration: c, score }
  }
  return best && best.score >= CALIBRATION_REUSE_MIN_SCORE ? best : null
}
