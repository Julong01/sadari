/**
 * 캡쳐한 밴픽 슬롯 이미지 하나하나를 챔프 아이콘 dHash 사전과 비교해서 제일 닮은
 * 챔프를 고른다. OCR이 아니라 아이콘 매칭인 이유: 텍스트는 폰트/스킨에 흔들리지만
 * 정사각 아이콘은 고정된 이미지라 훨씬 안정적으로 맞는다.
 */
import { cropFrame } from './capture'
import { toPixelRect, type RegionRect } from './calibration'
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
