import { describe, expect, it } from 'vitest'
import { initStability, pushFrameHash, STABLE_STREAK } from '../frameStability'

describe('안정 프레임 판정(pushFrameHash)', () => {
  it(`같은 해시가 ${STABLE_STREAK}번 연속돼야 인식을 실행한다`, () => {
    let state = initStability()
    for (let i = 1; i < STABLE_STREAK; i++) {
      const r = pushFrameHash(state, 'a')
      expect(r.shouldRecognize).toBe(false)
      state = r.next
    }
    const last = pushFrameHash(state, 'a')
    expect(last.shouldRecognize).toBe(true)
  })

  it('화면이 계속 바뀌는 동안(해시가 매번 다름)은 절대 안정 판정이 안 난다', () => {
    let state = initStability()
    for (let i = 0; i < 10; i++) {
      const r = pushFrameHash(state, `frame-${i}`)
      expect(r.shouldRecognize).toBe(false)
      state = r.next
    }
  })

  it('안정 상태가 유지되는 동안 재실행하지 않는다(한 번만 true)', () => {
    let state = initStability()
    for (let i = 0; i < STABLE_STREAK; i++) state = pushFrameHash(state, 'a').next
    // 이미 안정 판정을 한 번 받은 상태. 계속 같은 해시가 들어와도 다시 true가 되면 안 된다.
    for (let i = 0; i < 5; i++) {
      const r = pushFrameHash(state, 'a')
      expect(r.shouldRecognize).toBe(false)
      state = r.next
    }
  })

  it('안정 상태에서 화면이 바뀌었다가 다시 안정되면 재실행한다', () => {
    let state = initStability()
    for (let i = 0; i < STABLE_STREAK; i++) state = pushFrameHash(state, 'a').next
    state = pushFrameHash(state, 'b').next // 화면이 바뀜(예: 다음 로딩 단계로 전환), streak 1부터 다시

    // streak이 몇 번째 틱에 임계값을 넘는지는 이미 쌓인 streak에 따라 달라질 수 있어서,
    // "이 구간 안에서 한 번은 true가 나왔는지"만 본다 — 그 정확한 시점 자체는 구현 세부사항.
    let firedAgain = false
    for (let i = 0; i < STABLE_STREAK; i++) {
      const r = pushFrameHash(state, 'b')
      state = r.next
      if (r.shouldRecognize) firedAgain = true
    }
    expect(firedAgain).toBe(true)
  })

  it('streak 임계값을 다르게 줄 수 있다', () => {
    let state = initStability()
    state = pushFrameHash(state, 'a', 2).next
    const r = pushFrameHash(state, 'a', 2)
    expect(r.shouldRecognize).toBe(true)
  })
})
