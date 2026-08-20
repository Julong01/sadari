import { describe, expect, it } from 'vitest'
import { dHashFromGrid, hammingDistance, hashToConfidence, HASH_BITS } from '../imageHash'

describe('dHashFromGrid', () => {
  it('전부 같은 밝기면 모든 비트가 0이다(왼쪽이 오른쪽보다 밝지 않음)', () => {
    const grid = Array.from({ length: 8 }, () => Array(9).fill(128))
    const hash = dHashFromGrid(grid)
    expect(hash).toBe('0'.repeat(HASH_BITS))
  })

  it('각 행이 왼쪽에서 오른쪽으로 계속 어두워지면 모든 비트가 1이다', () => {
    const grid = Array.from({ length: 8 }, () => [255, 200, 150, 100, 90, 80, 70, 60, 50])
    const hash = dHashFromGrid(grid)
    expect(hash).toBe('1'.repeat(HASH_BITS))
  })

  it('64비트(8행 x 8비교)를 만든다', () => {
    const grid = Array.from({ length: 8 }, () => Array(9).fill(0).map((_, i) => i))
    expect(dHashFromGrid(grid)).toHaveLength(HASH_BITS)
  })
})

describe('hammingDistance', () => {
  it('완전히 같으면 0', () => {
    expect(hammingDistance('1010', '1010')).toBe(0)
  })

  it('다른 비트 개수만큼 거리가 난다', () => {
    expect(hammingDistance('1010', '1111')).toBe(2)
  })

  it('길이가 다르면 그 차이도 거리에 더한다', () => {
    expect(hammingDistance('1010', '10100000')).toBe(4)
  })
})

describe('hashToConfidence', () => {
  it('거리 0 -> 신뢰도 1', () => {
    expect(hashToConfidence(0, 64)).toBe(1)
  })

  it('거리가 totalBits와 같으면 신뢰도 0', () => {
    expect(hashToConfidence(64, 64)).toBe(0)
  })

  it('절반 다르면 신뢰도 0.5', () => {
    expect(hashToConfidence(32, 64)).toBe(0.5)
  })

  it('totalBits가 0 이하면 0(0으로 나누기 방지)', () => {
    expect(hashToConfidence(0, 0)).toBe(0)
  })
})
