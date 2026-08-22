/**
 * OCR로 읽은 텍스트를 알고 있는 문자열(챔피언명/등록된 닉네임)과 맞춰본다. 순수 로직이라
 * DOM 없이 테스트 가능 — 실제 OCR(`ocr.ts`)과 분리해둔 이유가 이거다.
 */

/** 레벤슈타인 거리 — 표준 DP. 짧은 문자열(챔피언명·닉네임)이라 O(n*m)도 충분히 빠르다. */
export function levenshteinDistance(a: string, b: string): number {
  const m = a.length
  const n = b.length
  if (m === 0) return n
  if (n === 0) return m
  const dp = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0))
  for (let i = 0; i <= m; i++) dp[i][0] = i
  for (let j = 0; j <= n; j++) dp[0][j] = j
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] =
        a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1])
    }
  }
  return dp[m][n]
}

/** 거리를 0~1 신뢰도로 — 긴 문자열 쪽 길이 기준으로 정규화(짧은 쪽이 기준이면 오탐이 쉬워진다). */
function distanceToConfidence(distance: number, a: string, b: string): number {
  const base = Math.max(a.length, b.length)
  if (base === 0) return 1
  return Math.max(0, 1 - distance / base)
}

const normalize = (s: string) => s.trim().toLowerCase()

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * 단순 `.includes()`는 짧은 챔피언명(Vi, Kai 등)이 다른 텍스트의 일부로 우연히
 * 포함될 때(예: 오타 "Vikt0r" 안의 "Vi") 오탐을 낸다 — 단어 경계(`\b`)로 감싸서
 * "독립된 단어로 들어있는지"만 본다.
 */
function containsWholeWord(text: string, word: string): boolean {
  if (!word) return false
  return new RegExp(`\\b${escapeRegExp(word)}\\b`).test(text)
}

export interface NameMatch {
  id: string
  name: string
  confidence: number
}

/**
 * 이 밑이면 자동 배정을 믿지 말고 사람이 드롭다운에서 확인해야 한다. 아이콘 매칭
 * 임계값(championMatch.ts의 0.8)보다 여유를 좀 더 준다 — OCR 오탈자 한두 글자는 흔하다.
 * 로딩화면·밴픽 캡쳐 둘 다(소환사명 텍스트 자동매칭을 쓰는 곳이면 어디든) 이 기준을 쓴다.
 */
export const NAME_MATCH_CONFIDENCE_THRESHOLD = 0.7

/**
 * OCR로 읽은 소환사명/닉네임을 등록된 후보 목록과 맞춘다. 실제 캡쳐에서 이 줄 앞뒤로
 * 다른 잡음(옆 칸 텍스트가 살짝 걸치는 등)이 섞이는 걸 실측으로 확인해서, 챔피언명
 * 매칭과 똑같이 먼저 "줄 안에 후보 이름이 독립된 단어로 통째로 들어있는지"부터 보고
 * (신뢰도 1), 없으면 그제서야 줄 전체와 후보 이름의 레벤슈타인 거리로 폴백한다 — 줄
 * 전체를 통째로 비교만 하면 앞뒤 잡음 때문에 실제로는 정확히 맞은 이름도 거리가
 * 크게 나와 억울하게 낮은 신뢰도를 받는다.
 */
export function bestNameMatch(ocrText: string, candidates: { id: string; name: string }[]): NameMatch | null {
  const query = normalize(ocrText)
  if (!query || candidates.length === 0) return null

  const byLongestName = [...candidates].sort((a, b) => b.name.length - a.name.length)
  for (const c of byLongestName) {
    if (containsWholeWord(query, normalize(c.name))) {
      return { id: c.id, name: c.name, confidence: 1 }
    }
  }

  let best: NameMatch | null = null
  for (const c of candidates) {
    const distance = levenshteinDistance(query, normalize(c.name))
    const confidence = distanceToConfidence(distance, query, normalize(c.name))
    if (!best || confidence > best.confidence) best = { id: c.id, name: c.name, confidence }
  }
  return best
}

export interface ChampionTextMatch {
  championId: string
  championName: string
  confidence: number
}

/**
 * 로딩 화면 등엔 챔피언 "기본명"이 아니라 스킨명이 나온다(예: "Coven Evelynn"). 끝
 * 단어만 잘라내는 파싱은 다단어 챔피언명(Miss Fortune, Dr. Mundo, Twisted Fate 등)에서
 * 깨지므로, 먼저 "이 텍스트 안에 챔피언명이 포함돼 있는지"를 통째로 검사한다(포함되면
 * 신뢰도 1) — 이게 실패할 때만 전체 문자열 레벤슈타인으로 폴백한다(OCR 오탈자 대응).
 * 이름이 짧은 챔피언(예: "Vi")이 다른 챔피언명 안에 우연히 포함되는 걸 막기 위해
 * 긴 이름부터 검사한다.
 */
export function matchChampionNameInText(
  ocrText: string,
  champions: { id: string; name: string }[],
): ChampionTextMatch | null {
  const query = normalize(ocrText)
  if (!query) return null

  const byLongestName = [...champions].sort((a, b) => b.name.length - a.name.length)
  for (const c of byLongestName) {
    if (containsWholeWord(query, normalize(c.name))) {
      return { championId: c.id, championName: c.name, confidence: 1 }
    }
  }

  let best: ChampionTextMatch | null = null
  for (const c of champions) {
    const distance = levenshteinDistance(query, normalize(c.name))
    const confidence = distanceToConfidence(distance, query, normalize(c.name))
    if (!best || confidence > best.confidence) {
      best = { championId: c.id, championName: c.name, confidence }
    }
  }
  return best
}

/**
 * OCR 한 크롭에서 챔피언명 줄과 소환사명 줄을 분리한다. 로딩 화면은 스킨명이 위,
 * 소환사명이 아래로 나온다 — 빈 줄(OCR 잡음)은 건너뛰고 처음 두 줄만 쓴다.
 *
 * 실측(실제 로딩화면 캡쳐)에서 드러난 문제 — 챔프명/소환사명 사이에 룬·숙련도 아이콘이
 * 끼어 있으면 그 줄들도 같이 OCR 잡음으로 끼어들어서 "처음 두 줄"이 실제로는 엉뚱한
 * 잡음 줄일 수 있다. 그래서 이 함수는 더 안 쓴다 — 대신 `matchChampionNameInLines`/
 * `bestNameMatchInLines`가 "몇 번째 줄인지"를 신경 안 쓰고 모든 줄 중 제일 잘 맞는
 * 줄을 고른다. 이 함수는 순수 로직이라 테스트가 남아있어서 지우지 않고 남겨둔다.
 */
export function splitNameLines(ocrText: string): { championLine: string; summonerLine: string } {
  const lines = ocrText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  return { championLine: lines[0] ?? '', summonerLine: lines[1] ?? '' }
}

function nonEmptyLines(ocrText: string): string[] {
  return ocrText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
}

/**
 * 여러 줄짜리 OCR 결과에서 "몇 번째 줄인지"를 가정하지 않고, 챔피언명이 제일 잘 맞는
 * 줄을 찾는다. 캘리브레이션 박스 안에 아이콘·장식 테두리가 같이 잡히면 그게 OCR
 * 잡음 줄로 끼어드는데, 실제 이름이 적힌 줄은 여전히 포함 매칭(신뢰도 1)으로 잡히고
 * 잡음 줄은 그보다 낮게 나온다 — 그래서 "제일 높은 신뢰도의 줄"이 곧 정답 줄이다.
 */
export function matchChampionNameInLines(
  ocrText: string,
  champions: { id: string; name: string }[],
): ChampionTextMatch | null {
  let best: ChampionTextMatch | null = null
  for (const line of nonEmptyLines(ocrText)) {
    const m = matchChampionNameInText(line, champions)
    if (m && (!best || m.confidence > best.confidence)) best = m
  }
  return best
}

/** 위와 같은 이유로, 소환사명도 줄 위치 대신 전체 줄 중 제일 잘 맞는 걸 고른다. */
export function bestNameMatchInLines(
  ocrText: string,
  candidates: { id: string; name: string }[],
): NameMatch | null {
  let best: NameMatch | null = null
  for (const line of nonEmptyLines(ocrText)) {
    const m = bestNameMatch(line, candidates)
    if (m && (!best || m.confidence > best.confidence)) best = m
  }
  return best
}
