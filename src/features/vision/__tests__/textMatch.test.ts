import { describe, expect, it } from 'vitest'
import {
  bestNameMatch,
  bestNameMatchInLines,
  levenshteinDistance,
  matchChampionNameInLines,
  matchChampionNameInText,
  splitNameLines,
} from '../textMatch'

describe('레벤슈타인 거리', () => {
  it('같은 문자열은 거리 0', () => {
    expect(levenshteinDistance('아리', '아리')).toBe(0)
  })

  it('한 글자 다르면 거리 1', () => {
    expect(levenshteinDistance('아리', '아리ㅁ')).toBe(1)
  })

  it('빈 문자열과의 거리는 상대 길이', () => {
    expect(levenshteinDistance('', '아리')).toBe(2)
    expect(levenshteinDistance('아리', '')).toBe(2)
  })
})

describe('소환사명 매칭(bestNameMatch)', () => {
  const players = [
    { id: 'p1', name: 'Tewtsmagewts' },
    { id: 'p2', name: 'BigDipper' },
    { id: 'p3', name: '김주영' },
  ]

  it('정확히 일치하면 신뢰도 1', () => {
    const m = bestNameMatch('Tewtsmagewts', players)
    expect(m).toMatchObject({ id: 'p1', confidence: 1 })
  })

  it('OCR 오탈자(한두 글자)여도 제일 가까운 후보를 찾는다', () => {
    const m = bestNameMatch('Tewtsmagewt5', players) // 마지막 글자 OCR 오인식
    expect(m?.id).toBe('p1')
    expect(m!.confidence).toBeGreaterThan(0.8)
  })

  it('후보가 없으면 null', () => {
    expect(bestNameMatch('아무개', [])).toBeNull()
  })

  it('빈 텍스트면 null', () => {
    expect(bestNameMatch('   ', players)).toBeNull()
  })
})

describe('챔피언명 텍스트 매칭(matchChampionNameInText)', () => {
  const champions = [
    { id: 'MissFortune', name: 'Miss Fortune' },
    { id: 'Sett', name: 'Sett' },
    { id: 'Viktor', name: 'Viktor' },
    { id: 'Vi', name: 'Vi' },
  ]

  it('스킨명 안에 챔피언 기본명이 포함돼 있으면 신뢰도 1로 찾는다', () => {
    expect(matchChampionNameInText('Pool Party Sett', champions)).toMatchObject({
      championId: 'Sett',
      confidence: 1,
    })
  })

  it('다단어 챔피언명도 스킨명 안에서 통째로 찾는다(끝 단어만 잘라내면 실패했을 케이스)', () => {
    expect(matchChampionNameInText('Gun Goddess Miss Fortune', champions)).toMatchObject({
      championId: 'MissFortune',
      confidence: 1,
    })
  })

  it('짧은 이름이 다른 챔피언명에 우연히 포함돼도 긴 이름을 먼저 본다', () => {
    // "Vi"가 "Viktor" 안에 포함되지만, 실제로 Viktor 스킨이면 Viktor로 잡혀야 한다.
    expect(matchChampionNameInText('Death Sworn Viktor', champions)).toMatchObject({
      championId: 'Viktor',
      confidence: 1,
    })
  })

  it('포함 매칭이 실패하면 레벤슈타인으로 폴백한다(OCR 오탈자)', () => {
    const m = matchChampionNameInText('Vikt0r', champions)
    expect(m?.championId).toBe('Viktor')
    expect(m!.confidence).toBeLessThan(1)
  })

  it('빈 텍스트면 null', () => {
    expect(matchChampionNameInText('', champions)).toBeNull()
  })
})

describe('실제 로딩화면 캡쳐에서 나온 잡음 섞인 OCR(회귀)', () => {
  // 실제 로딩 화면 이미지를 OCR 돌려봤을 때 나온 텍스트 그대로다(rune/숙련도 아이콘이
  // 챔프명·소환사명 사이에 있어서 그 줄들이 잡음으로 끼고, 옆 칸 텍스트가 살짝 걸쳐서
  // "Barack"까지 붙어 나왔다). "몇 번째 줄인지"로 가정했다간 잡음 줄을 집는다.
  const noisyOcrText = '-s I J hi\nCoven Evelynn\nA on\nNel ee\n| Tewtsmagewts Ps N Barack'
  const champions = [{ id: 'Evelynn', name: 'Evelynn' }, { id: 'Riven', name: 'Riven' }]
  const players = [{ id: 'p1', name: 'Tewtsmagewts' }, { id: 'p2', name: 'BigDipper' }]

  it('잡음 줄 사이에서도 챔피언명 줄을 정확히 찾는다', () => {
    expect(matchChampionNameInLines(noisyOcrText, champions)).toMatchObject({
      championId: 'Evelynn',
      confidence: 1,
    })
  })

  it('옆 칸 텍스트가 붙어 나온 줄에서도 소환사명을 정확히 찾는다', () => {
    expect(bestNameMatchInLines(noisyOcrText, players)).toMatchObject({ id: 'p1', confidence: 1 })
  })
})

describe('줄 분리(splitNameLines)', () => {
  it('첫 줄은 챔피언명, 둘째 줄은 소환사명으로 본다', () => {
    expect(splitNameLines('Coven Evelynn\nTewtsmagewts')).toEqual({
      championLine: 'Coven Evelynn',
      summonerLine: 'Tewtsmagewts',
    })
  })

  it('빈 줄(OCR 잡음)은 건너뛴다', () => {
    expect(splitNameLines('\n\nSentinel Riven\n\nTewtsmagewts\n')).toEqual({
      championLine: 'Sentinel Riven',
      summonerLine: 'Tewtsmagewts',
    })
  })

  it('한 줄뿐이면 소환사명은 빈 문자열', () => {
    expect(splitNameLines('Sett')).toEqual({ championLine: 'Sett', summonerLine: '' })
  })
})
