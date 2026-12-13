import { useState } from 'react'
import { loadChampions } from '../../lib/champions'
import { uid } from '../../lib/storage'
import { fetchRiotSnapshot } from '../riot/riot'
import type { Player } from '../../types'
import { findDuplicate, playerFromRiotId } from './quickAdd'

interface Props {
  players: Player[]
  onAdd: (player: Player) => void
  onToast: (msg: string) => void
}

/** 멤버 화면 맨 위의 "롤 닉으로 추가" 한 줄. 여러 명을 쉼표/줄바꿈으로 한 번에 넣을 수도 있다. */
export default function QuickAddByRiotId({ players, onAdd, onToast }: Props) {
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit() {
    const entries = input.split(/[,\n]/).map((s) => s.trim()).filter(Boolean)
    if (entries.length === 0 || busy) return
    setBusy(true)
    const champs = await loadChampions().catch(() => [])
    const champName = (id: string) => champs.find((c) => c.id === id)?.name ?? id
    // 루프 안에서 추가한 사람도 중복 검사에 들어가야 한다.
    let roster = players
    const added: string[] = []
    const failed: string[] = []
    const leftover: string[] = []
    let noLookup = false
    for (const entry of entries) {
      const fail = (why: string) => {
        failed.push(`${entry}(${why})`)
        leftover.push(entry)
      }
      if (!playerFromRiotId(entry, '')) {
        fail('이름#태그 형식 아님')
        continue
      }
      const dup = findDuplicate(roster, entry)
      if (dup) {
        fail(`이미 있음: ${dup.name}`)
        continue
      }
      const res = await fetchRiotSnapshot(entry)
      if (!res.ok && res.status === 404) {
        fail('없는 계정')
        continue
      }
      // 키 미설정·한도 초과 등 — 계정 확인은 못 했지만 이름#태그만으로 일단 넣는다.
      if (!res.ok) noLookup = true
      const player = playerFromRiotId(entry, uid(), res.ok ? res.snapshot : undefined, champName)!
      roster = [...roster, player]
      onAdd(player)
      added.push(player.name)
    }
    setBusy(false)
    setInput(leftover.join(', '))
    const parts: string[] = []
    if (added.length) parts.push(`${added.join(', ')} 추가${noLookup ? ' (전적 조회 실패 — 티어는 직접 수정)' : ''}`)
    if (failed.length) parts.push(`실패: ${failed.join(', ')}`)
    onToast(parts.join(' · '))
  }

  return (
    <div className="quick-add">
      <div className="row-gap">
        <input
          className="quick-add-input"
          placeholder="롤 닉으로 추가 — 이름#태그 (여러 명은 쉼표로)"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          disabled={busy}
        />
        <button className="btn primary" onClick={submit} disabled={busy || !input.trim()}>
          {busy ? '불러오는 중…' : '추가'}
        </button>
      </div>
      <p className="muted">솔랭 티어·많이 간 라인·주챔을 자동으로 채웁니다. 상세 정보는 아래에서 수정.</p>
    </div>
  )
}
