import { useMemo, useState } from 'react'
import { dateKey } from '../lib/stats'
import type { MatchRecord } from '../types'

interface Props {
  matches: MatchRecord[]
  onSelectDate: (key: string) => void
}

const DOW = ['일', '월', '화', '수', '목', '금', '토']

function shiftMonth(c: { y: number; m: number }, delta: number) {
  const total = c.y * 12 + c.m + delta
  return { y: Math.floor(total / 12), m: ((total % 12) + 12) % 12 }
}

function thisMonth() {
  const d = new Date()
  return { y: d.getFullYear(), m: d.getMonth() }
}

export default function CalendarView({ matches, onSelectDate }: Props) {
  const [cursor, setCursor] = useState(thisMonth)

  const counts = useMemo(() => {
    const map = new Map<string, number>()
    for (const m of matches) {
      const k = dateKey(m.createdAt)
      map.set(k, (map.get(k) ?? 0) + 1)
    }
    return map
  }, [matches])

  const todayKey = dateKey(Date.now())
  const startWeekday = new Date(cursor.y, cursor.m, 1).getDay()
  const daysInMonth = new Date(cursor.y, cursor.m + 1, 0).getDate()

  const cells: (number | null)[] = [
    ...Array.from({ length: startWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ]

  function keyFor(day: number) {
    const mm = String(cursor.m + 1).padStart(2, '0')
    const dd = String(day).padStart(2, '0')
    return `${cursor.y}-${mm}-${dd}`
  }

  return (
    <div className="card">
      <div className="stage-head">
        <h2>{cursor.y}년 {cursor.m + 1}월</h2>
        <div className="row-gap">
          <button className="btn ghost" onClick={() => setCursor((c) => shiftMonth(c, -1))}>‹ 이전</button>
          <button className="btn ghost" onClick={() => setCursor(thisMonth())}>오늘</button>
          <button className="btn ghost" onClick={() => setCursor((c) => shiftMonth(c, 1))}>다음 ›</button>
        </div>
      </div>

      <div className="cal-grid">
        {DOW.map((w) => <div key={w} className="cal-dow">{w}</div>)}
        {cells.map((day, i) => {
          if (day === null) return <div key={`b${i}`} className="cal-cell blank" />
          const key = keyFor(day)
          const count = counts.get(key) ?? 0
          return (
            <button
              key={key}
              className={`cal-cell ${key === todayKey ? 'today' : ''} ${count > 0 ? 'has' : ''}`}
              onClick={() => onSelectDate(key)}
            >
              <span className="cal-day">{day}</span>
              {count > 0 && <span className="cal-count">{count}판</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}
