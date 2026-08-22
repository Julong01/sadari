/**
 * 로딩 화면 캡쳐 — 밴픽 완료 화면과 달리 아이콘 dHash 매칭을 안 쓴다. 로딩 화면의
 * 초상화는 챔피언 아이콘(Data Dragon 정사각 이미지)이 아니라 스킨별 일러스트(스플래시
 * 아트 크롭)라서 아이콘 사전과 픽셀 단위로 안 닮았다 — dHash를 돌려봐도 신뢰도가
 * 항상 낮게 나올 뿐이다. 대신 이 화면엔 챔피언명(스킨명)과 소환사명이 텍스트로 같이
 * 박혀 있어서, OCR(`ocr.ts`) + 텍스트 매칭(`textMatch.ts`)만으로 챔피언과 "이 칸이
 * 누구인지"를 한 번에 얻는다 — 밴픽 캡쳐(`championMatch.ts`)처럼 매번 드롭다운으로
 * 사람이 고를 필요가 없어진다(신뢰도가 낮을 때만 확인을 요구한다).
 */
import { cropFrame } from './capture'
import { toPixelRect, type Calibration, type RegionRect } from './calibration'
import { recognizeText } from './ocr'
import {
  bestNameMatchInLines,
  matchChampionNameInLines,
  NAME_MATCH_CONFIDENCE_THRESHOLD,
  type NameMatch,
} from './textMatch'

// 밴픽 캡쳐(championMatch.ts)도 같은 기준으로 소환사명 자동매칭을 쓰게 돼서 textMatch.ts로
// 옮겼다 — 이 파일에서 기존처럼 계속 import해서 쓸 수 있게 재수출해둔다.
export { NAME_MATCH_CONFIDENCE_THRESHOLD }

export interface LoadingScreenSlotMatch {
  slotId: string
  championName: string | null
  championConfidence: number
  /** 텍스트로 읽은 소환사명 원문 — 매칭 실패해도 사람이 참고할 수 있게 남긴다. */
  summonerNameRaw: string
  player: NameMatch | null
}

export async function matchLoadingScreenSlot(
  frame: HTMLCanvasElement,
  slotId: string,
  region: RegionRect,
  champions: { id: string; name: string }[],
  players: { id: string; name: string }[],
): Promise<LoadingScreenSlotMatch> {
  const crop = cropFrame(frame, toPixelRect(frame.width, frame.height, region))
  const text = await recognizeText(crop)

  // 실측(실제 로딩화면 캡쳐)에서 드러난 문제 — 박스 안에 룬·숙련도 아이콘이 챔프명/
  // 소환사명 사이에 끼어 있으면 그 줄들도 OCR 잡음으로 같이 섞여 나와서 "몇 번째
  // 줄인지"로 가정하면 잘못된 줄을 집는다. 그래서 줄 위치를 안 가정하고, 전체 줄 중
  // 각각 제일 잘 맞는 줄을 따로 찾는다(matchChampionNameInLines/bestNameMatchInLines).
  const championMatch = matchChampionNameInLines(text, champions)
  const player = bestNameMatchInLines(text, players)

  return {
    slotId,
    championName: championMatch?.championName ?? null,
    championConfidence: championMatch?.confidence ?? 0,
    summonerNameRaw: text,
    player,
  }
}

export async function matchLoadingScreenSlots(
  frame: HTMLCanvasElement,
  regions: Record<string, RegionRect>,
  champions: { id: string; name: string }[],
  players: { id: string; name: string }[],
): Promise<LoadingScreenSlotMatch[]> {
  // 텍스트 OCR은 아이콘 dHash보다 훨씬 무거워서(WASM 인식 1회당 수백ms) 10칸을 동시에
  // 돌리면 워커 하나를 두고 경쟁만 하고 실제로는 순서대로 처리된다 — 그냥 순차 처리로
  // 코드를 단순하게 둔다. 10칸이라 순차로도 몇 초 안에 끝난다.
  const results: LoadingScreenSlotMatch[] = []
  for (const [slotId, region] of Object.entries(regions)) {
    results.push(await matchLoadingScreenSlot(frame, slotId, region, champions, players))
  }
  return results
}

/** "챔프도 확실하고 소환사명도 확실한" 슬롯이 몇 %인지 — 캘리브레이션 재사용 가능 여부 점수. */
export function scoreLoadingMatches(matches: LoadingScreenSlotMatch[]): number {
  if (matches.length === 0) return 0
  const good = matches.filter(
    (m) => m.championConfidence >= 1 && (m.player?.confidence ?? 0) >= NAME_MATCH_CONFIDENCE_THRESHOLD,
  ).length
  return good / matches.length
}

/** 이 점수 이상이어야 저장분을 그대로 채택한다. */
export const CALIBRATION_REUSE_MIN_SCORE = 0.8

/**
 * 정확히 같은 해상도의 캘리브레이션이 없을 때, 저장해둔 다른 해상도용 후보들을 이
 * 프레임에 그대로 적용해보고 제일 잘 맞는 걸 찾는다(championMatch.ts의 같은 이름
 * 함수와 원리는 같고 대상만 다르다). OCR이 아이콘 매칭보다 훨씬 무거워서, 저장된
 * 후보가 많으면 이 확인 자체가 느려질 수 있다 — 보통 한 사람이 쓰는 해상도는
 * 한둘뿐이라 실사용에선 크게 안 느껴질 것으로 본다.
 */
export async function findBestCalibration(
  frame: HTMLCanvasElement,
  candidates: Calibration[],
  champions: { id: string; name: string }[],
  players: { id: string; name: string }[],
): Promise<{ calibration: Calibration; score: number } | null> {
  let best: { calibration: Calibration; score: number } | null = null
  for (const c of candidates) {
    const matches = await matchLoadingScreenSlots(frame, c.regions, champions, players)
    const score = scoreLoadingMatches(matches)
    if (!best || score > best.score) best = { calibration: c, score }
  }
  return best && best.score >= CALIBRATION_REUSE_MIN_SCORE ? best : null
}
