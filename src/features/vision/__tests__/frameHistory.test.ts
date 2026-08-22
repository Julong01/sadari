import { describe, expect, it } from 'vitest'
import { HISTORY_MAX_SIZE, pushToHistory, relativeTimeLabel, type FrameHistoryEntry } from '../frameHistory'

// 실제 캔버스가 필요 없다 — pushToHistory는 배열 길이만 신경 쓴다.
const entry = (capturedAt: number): FrameHistoryEntry => ({
  canvas: {} as HTMLCanvasElement,
  previewUrl: `data:${capturedAt}`,
  capturedAt,
})

describe('회전 버퍼(pushToHistory)', () => {
  it('최대 크기 전엔 그냥 쌓인다', () => {
    let history: FrameHistoryEntry[] = []
    for (let i = 0; i < HISTORY_MAX_SIZE; i++) history = pushToHistory(history, entry(i))
    expect(history).toHaveLength(HISTORY_MAX_SIZE)
    expect(history[0].capturedAt).toBe(0)
  })

  it('최대 크기를 넘으면 제일 오래된 것부터 버린다', () => {
    let history: FrameHistoryEntry[] = []
    for (let i = 0; i < HISTORY_MAX_SIZE + 3; i++) history = pushToHistory(history, entry(i))
    expect(history).toHaveLength(HISTORY_MAX_SIZE)
    // 0,1,2가 버려지고 3부터 남아야 한다.
    expect(history.map((h) => h.capturedAt)).toEqual([3, 4, 5, 6, 7])
  })

  it('원본 배열을 변형하지 않는다', () => {
    const original: FrameHistoryEntry[] = [entry(1)]
    const next = pushToHistory(original, entry(2))
    expect(original).toHaveLength(1)
    expect(next).toHaveLength(2)
  })

  it('maxSize를 다르게 줄 수 있다', () => {
    let history: FrameHistoryEntry[] = []
    for (let i = 0; i < 5; i++) history = pushToHistory(history, entry(i), 2)
    expect(history.map((h) => h.capturedAt)).toEqual([3, 4])
  })
})

describe('상대 시간 라벨(relativeTimeLabel)', () => {
  it('방금 찍은 건 "지금"', () => {
    expect(relativeTimeLabel(1000, 1000)).toBe('지금')
    expect(relativeTimeLabel(1000, 1400)).toBe('지금') // 반올림하면 0초
  })

  it('N초 전으로 반올림해서 보여준다', () => {
    expect(relativeTimeLabel(1000, 3000)).toBe('2초 전')
    expect(relativeTimeLabel(1000, 3600)).toBe('3초 전') // 2.6초 → 반올림 3
  })
})
