import type { RiotSnapshot } from '../server/riot'

export const LANES = ['TOP', 'JUG', 'MID', 'ADC', 'SUP'] as const
export type Lane = (typeof LANES)[number]

export const LANE_LABEL: Record<Lane, string> = {
  TOP: '탑',
  JUG: '정글',
  MID: '미드',
  ADC: '원딜',
  SUP: '서폿',
}

export const TIERS = [
  'IRON',
  'BRONZE',
  'SILVER',
  'GOLD',
  'PLATINUM',
  'EMERALD',
  'DIAMOND',
  'MASTER',
  'GRANDMASTER',
  'CHALLENGER',
] as const
export type Tier = (typeof TIERS)[number]

export const TIER_LABEL: Record<Tier, string> = {
  IRON: '아이언',
  BRONZE: '브론즈',
  SILVER: '실버',
  GOLD: '골드',
  PLATINUM: '플래티넘',
  EMERALD: '에메랄드',
  DIAMOND: '다이아',
  MASTER: '마스터',
  GRANDMASTER: '그랜드마스터',
  CHALLENGER: '챌린저',
}

/** 마스터 이상은 디비전이 없다. */
export const TIERS_WITHOUT_DIVISION: Tier[] = ['MASTER', 'GRANDMASTER', 'CHALLENGER']

export type Division = 1 | 2 | 3 | 4

export interface Player {
  id: string
  name: string
  /**
   * 크루 고정 멤버('crew')인지, 그날 뜬 내전 상대('guest')인지. 사다리·밸런스·기록
   * 파이프라인은 이 값을 안 보고 그대로 돈다 — 명단 화면(MemberPool)에서 기본
   * 숨김 필터로만 쓰인다. 없던 필드라 로드 시 'crew'로 기본값 채운다(storage.ts).
   */
  origin: 'crew' | 'guest'
  tier: Tier
  division: Division
  /** 가능한 포지션들. 주/부 구분 없이 "이 라인은 설 수 있다"만 본다(이진 모델). */
  possibleLanes: Lane[]
  /** 주챔 최대 3개. 참고용 — 스코어링엔 안 쓴다. */
  mainChampions: string[]
  /** 수동 보정 점수. 티어로 안 잡히는 체감 실력을 손으로 밀어올리거나 내린다. */
  manualScore: number
  /** 명단에서 잠시 빼고 싶을 때. 삭제와 구분한다. */
  active: boolean
  memo?: string
  /** Riot ID("이름#태그"). 있으면 솔랭 티어·최근 전적을 불러올 수 있다. */
  riotId?: string
  /** 마지막으로 불러온 솔랭 스냅샷. 내전은 Riot API가 안 줘서 여기 없다. */
  riot?: RiotSnapshot
  /**
   * 계산된 보정 점수(내전 Elo + 솔랭 폼). 저장하지 않는 런타임 값 — 팀 편성 직전에
   * features/rating이 채워서 넘긴다. 없으면 0.
   */
  ratingAdj?: number
}

/** 저장된 멤버 조합. 매번 고르는 게 제일 귀찮아서 통째로 불러온다. */
export interface Preset {
  id: string
  name: string
  playerIds: string[]
  createdAt: number
}

/** 사다리 한 번 = 한 판. */
export interface DraftResult {
  id: string
  createdAt: number
  /** 슬롯 라벨(예: "A팀 TOP") 순서대로, 배정된 플레이어 id */
  assignments: { slot: string; team: string | null; lane: Lane | null; playerId: string }[]
  /** 리롤로 다시 돌린 결과면 true */
  rerolled: boolean
}

export type MatchOutcome = 'A' | 'B' | 'NONE'

/** 단판 / 3판2선 / 5판3선 */
export type BestOf = 1 | 3 | 5

export const BEST_OF_LABEL: Record<BestOf, string> = { 1: '단판', 3: '3판2선', 5: '5판3선' }

/**
 * 커피 내기 세트. 같은 id를 단 판들이 한 세트다. 세트가 끝나야(한 팀이 과반 승) 커피가
 * 오간다. 없으면 내기 아닌 판 — 이 기능 전에 기록된 판도 전부 여기 해당.
 */
export interface MatchBet {
  id: string
  bestOf: BestOf
}

/** 판 결과 기록. 스탬프·전적·포지션 분포의 원천. */
export interface MatchRecord {
  id: string
  draftId: string
  createdAt: number
  winner: MatchOutcome
  /** 이 판에서 각자 어떤 포지션이었는지 (분포 통계용) */
  lanes: { playerId: string; team: string | null; lane: Lane | null }[]
  /** 피어리스: 이 판에서 쓴 챔프. KDA는 옵션 — 안 적어도 기록 자체엔 지장 없다. */
  champions: {
    playerId: string
    champion: string
    kills?: number
    deaths?: number
    assists?: number
  }[]
  /** 커피 내기 세트 소속. 없으면 내기 아님. */
  bet?: MatchBet
}

export interface AppState {
  players: Player[]
  presets: Preset[]
  drafts: DraftResult[]
  matches: MatchRecord[]
  /** 리롤에 쓸 스탬프. 판을 기록할 때마다 쌓인다. */
  stamps: number
  /** 스탬프 몇 개로 리롤 1회인지 */
  stampsPerReroll: number
  /**
   * 날짜별 피어리스 초기화 시각. 그 날짜의 판 중 이 시각 이전 건 금지 목록에서 뺀다.
   * 세션(=하루)이 진행되는 도중 멤버가 바뀌는 등으로 "여기서부터 새 피어리스 풀"이
   * 필요할 때 버튼 하나로 갱신한다(판 기록 자체는 안 지움). 다른 날짜엔 영향 없다.
   */
  fearlessResets: Record<string, number>
  /** 팀 편성 점수에 얹을 보정(features/rating). 기기별 설정. */
  ratingOptions: { internal: boolean; riotForm: boolean }
}

export const EMPTY_STATE: AppState = {
  players: [],
  presets: [],
  drafts: [],
  matches: [],
  stamps: 0,
  fearlessResets: {},
  stampsPerReroll: 3,
  ratingOptions: { internal: true, riotForm: true },
}
