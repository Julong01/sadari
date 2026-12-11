/**
 * AI 매치 분석 — 서버 전용(ANTHROPIC_API_KEY). Vercel 함수(api/ai.ts)와 로컬 vite
 * 미들웨어가 같이 쓴다.
 *
 * 입력은 클라이언트가 만든 "이번 판 컨텍스트"(팀·라인·챔프·내전 기록·솔랭 최근 전적)
 * 이고, 출력은 구조화된 JSON(structured outputs)이라 화면이 그대로 그린다. 자유 텍스트를
 * 파싱하지 않는다.
 */
import Anthropic from '@anthropic-ai/sdk'

export const AI_MODEL = 'claude-opus-5-5'

export interface AiPlayerContext {
  lane: string
  name: string
  tier: string
  /** 앱 실효 점수(티어+수동+보정) */
  score: number
  champion: string
  possibleLanes: string[]
  internal: {
    games: number
    wins: number
    /** 이번 라인으로 한 내전 판수/승 */
    laneGames: number
    laneWins: number
    /** 이번 챔프로 한 내전 판수/승 */
    champGames: number
    champWins: number
  }
  ranked?: {
    soloTier: string | null
    recentGames: number
    recentWins: number
    kda: number
    mainLanes: string[]
    /** 이번 챔프의 최근 솔랭 판수 */
    champGames: number
  }
}

export interface AiMatchInput {
  teams: { name: string; players: AiPlayerContext[] }[]
}

export interface AiMatchAnalysis {
  winProbabilityA: number
  headline: string
  keyFactors: string[]
  lanes: { lane: string; edge: 'A' | 'B' | 'even'; comment: string }[]
  tipsA: string
  tipsB: string
}

export type AiResult =
  | { ok: true; analysis: AiMatchAnalysis }
  | { ok: false; status: number; error: string }

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['winProbabilityA', 'headline', 'keyFactors', 'lanes', 'tipsA', 'tipsB'],
  properties: {
    winProbabilityA: { type: 'integer', description: 'A팀 승리 확률(0~100 정수)' },
    headline: { type: 'string', description: '한 줄 총평' },
    keyFactors: { type: 'array', items: { type: 'string' }, description: '승부를 가를 요인 3~5개' },
    lanes: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['lane', 'edge', 'comment'],
        properties: {
          lane: { type: 'string' },
          edge: { type: 'string', enum: ['A', 'B', 'even'] },
          comment: { type: 'string' },
        },
      },
    },
    tipsA: { type: 'string', description: 'A팀에게 주는 운영 팁 1~2문장' },
    tipsB: { type: 'string', description: 'B팀에게 주는 운영 팁 1~2문장' },
  },
} as const

const SYSTEM = `너는 리그 오브 레전드 친구들끼리 하는 5:5 내전을 분석하는 해설자다.
주어진 데이터(티어, 앱 점수, 내전 기록, 최근 솔로랭크 기록, 이번 판 챔프)만 근거로 판단한다.
- 표본이 적은 기록(5판 미만)은 참고만 하고 과신하지 않는다고 말한다.
- 챔프 조합(이니시, 후반 캐리력, 라인전 상성)과 각자의 숙련도(해당 챔프 판수)를 같이 본다.
- 생라인(가능 포지션이 아닌 라인)은 큰 감점 요인이다.
- 친구끼리 보는 거라 재밌게, 하지만 특정인을 비하하지 않는다.
- 모든 문장은 한국어, 짧고 구체적으로. 데이터에 없는 사실(패치 노트, 프로 경기 등)을 지어내지 않는다.
- winProbabilityA는 0~100 정수, lanes는 TOP/JUG/MID/ADC/SUP 순서로 5개.`

const MAX_BODY_CHARS = 20_000

/** 입력이 실제 5:5 구조인지 최소한만 검증한다 — 아무 텍스트나 프록시로 흘려보내지 않게. */
export function validateInput(input: unknown): input is AiMatchInput {
  const v = input as AiMatchInput
  return (
    !!v &&
    Array.isArray(v.teams) &&
    v.teams.length === 2 &&
    v.teams.every((t) => Array.isArray(t.players) && t.players.length >= 1 && t.players.length <= 5) &&
    JSON.stringify(v).length <= MAX_BODY_CHARS
  )
}

export async function analyzeMatch(
  input: unknown,
  apiKey: string | undefined,
  client?: Pick<Anthropic, 'beta'>,
): Promise<AiResult> {
  if (!apiKey && !client) return { ok: false, status: 503, error: 'ANTHROPIC_API_KEY가 서버에 설정돼 있지 않습니다' }
  if (!validateInput(input)) return { ok: false, status: 400, error: '분석할 팀 정보가 올바르지 않습니다' }

  const anthropic = client ?? new Anthropic({ apiKey })
  try {
    const response = await anthropic.beta.messages.create({
      model: AI_MODEL,
      max_tokens: 16000,
      // 안전 분류기가 거절하면 서버가 대체 모델로 자동 재시도한다.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: {
        effort: 'medium',
        format: { type: 'json_schema', schema: SCHEMA as unknown as Record<string, unknown> },
      },
      system: SYSTEM,
      messages: [
        {
          role: 'user',
          content: `이번 내전 데이터(JSON):\n${JSON.stringify(input)}\n\n이 판을 분석해줘.`,
        },
      ],
    })

    if (response.stop_reason === 'refusal') {
      return { ok: false, status: 422, error: 'AI가 이 요청을 분석하지 않았습니다' }
    }
    if (response.stop_reason === 'max_tokens') {
      return { ok: false, status: 502, error: 'AI 응답이 잘렸습니다 — 다시 시도해 주세요' }
    }
    const text = response.content.find((b) => b.type === 'text')
    if (!text || text.type !== 'text') return { ok: false, status: 502, error: 'AI 응답이 비어 있습니다' }
    const analysis = JSON.parse(text.text) as AiMatchAnalysis
    analysis.winProbabilityA = Math.min(100, Math.max(0, Math.round(analysis.winProbabilityA)))
    return { ok: true, analysis }
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return { ok: false, status: 503, error: 'ANTHROPIC_API_KEY가 잘못됐습니다' }
    if (e instanceof Anthropic.RateLimitError) return { ok: false, status: 429, error: 'AI 호출 한도 초과 — 잠시 후 다시 시도하세요' }
    if (e instanceof Anthropic.APIError) return { ok: false, status: 502, error: `AI 오류 (${e.status ?? '?'})` }
    if (e instanceof SyntaxError) return { ok: false, status: 502, error: 'AI 응답 형식이 올바르지 않습니다' }
    return { ok: false, status: 502, error: 'AI 서버에 연결하지 못했습니다' }
  }
}
