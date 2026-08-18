import { useEffect, useMemo, useState } from 'react'
import { loadChampions, type ChampionInfo } from '../lib/champions'

interface Props {
  value: string
  onChange: (value: string) => void
  placeholder?: string
}

/**
 * 초상화 + 검색이 되는 챔프 선택기. 실제 게임 챔피언 선택 화면처럼 검색해서 클릭한다.
 * API가 실패해도(오프라인 등) champions가 비어 있으면 직접 입력으로 폴백한다 —
 * 기능이 API에 종속되지 않는다.
 */
export default function ChampionPicker({ value, onChange, placeholder }: Props) {
  const [champions, setChampions] = useState<ChampionInfo[]>([])
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')

  useEffect(() => {
    let alive = true
    loadChampions().then((list) => {
      if (alive) setChampions(list)
    })
    return () => {
      alive = false
    }
  }, [])

  const selected = champions.find((c) => c.name === value)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return champions
    return champions.filter((c) => c.name.toLowerCase().includes(q))
  }, [champions, query])

  function pick(name: string) {
    onChange(name)
    setOpen(false)
    setQuery('')
  }

  return (
    <>
      <button type="button" className="champ-trigger" onClick={() => setOpen(true)}>
        {selected ? (
          <>
            <img src={selected.imageUrl} alt="" className="champ-thumb" />
            <span>{selected.name}</span>
          </>
        ) : (
          <span className="muted">{value || placeholder || '챔프 선택'}</span>
        )}
      </button>

      {open && (
        <div className="champ-modal-backdrop" onClick={() => setOpen(false)}>
          <div className="champ-modal" onClick={(e) => e.stopPropagation()}>
            <div className="champ-modal-head">
              <input
                autoFocus
                placeholder="챔프 이름 검색"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <button type="button" className="btn ghost" onClick={() => pick('')}>선택 안 함</button>
              <button type="button" className="btn ghost" onClick={() => setOpen(false)}>닫기</button>
            </div>

            {champions.length === 0 ? (
              <div className="row-gap">
                <input
                  autoFocus
                  placeholder="챔프 목록을 못 불러왔습니다 — 직접 입력"
                  value={value}
                  onChange={(e) => onChange(e.target.value)}
                />
                <button type="button" className="btn primary" onClick={() => setOpen(false)}>확인</button>
              </div>
            ) : (
              <div className="champ-grid">
                {filtered.map((c) => (
                  <button
                    type="button"
                    key={c.id}
                    className={`champ-cell ${c.name === value ? 'on' : ''}`}
                    onClick={() => pick(c.name)}
                  >
                    <img src={c.imageUrl} alt="" loading="lazy" />
                    <span>{c.name}</span>
                  </button>
                ))}
                {filtered.length === 0 && <p className="empty">검색 결과가 없습니다.</p>}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
