/**
 * 캡쳐한 밴픽 슬롯 이미지 하나하나를 챔프 아이콘 dHash 사전과 비교해서 제일 닮은
 * 챔프를 고른다. OCR이 아니라 아이콘 매칭인 이유: 텍스트는 폰트/스킨에 흔들리지만
 * 정사각 아이콘은 고정된 이미지라 훨씬 안정적으로 맞는다.
 */
import { cropFrame } from './capture'
import { toPixelRect, type Calibration, type RegionRect } from './calibration'
import { computeImageHash, hammingDistance, hashToConfidence, HASH_BITS } from './imageHash'
import { loadChampionIconHashes } from './iconHashCache'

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
