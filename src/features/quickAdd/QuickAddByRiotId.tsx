import { useState } from 'react'
import { loadChampions } from '../../lib/champions'
import { uid } from '../../lib/storage'
import { fetchRiotSnapshot, refreshPatch } from '../riot/riot'
import type { Player } from '../../types'
import { planQuickAdd, playerFromRiotId } from './quickAdd'

interface Props {
  players: Player[]
  onAdd: (player: Player) => void
  /** 기존 멤버에 Riot ID를 붙일 때 — 포지션·주챔은 손으로 넣은 값이라 안 건드린다. */
  onUpdate: (id: string, patch: Partial<Player>) => void
  onToast: (msg: string) => void
}

/** 멤버 화면 맨 위의 "롤 닉으로 추가" 한 줄. 여러 명을 쉼표/줄바꿈으로 한 번에 넣을 수도 있다. */
export default function QuickAddByRiotId({ players, onAdd, onUpdate, onToast }: Props) {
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
    const linked: string[] = []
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
      const plan = planQuickAdd(roster, entry)
      if (plan.kind === 'exists') {
        fail(`이미 있음: ${plan.player.name}`)
        continue
      }
      if (plan.kind === 'conflict') {
        fail(`${plan.player.name}에 다른 Riot ID가 이미 있음`)
        continue
      }
      const res = await fetchRiotSnapshot(entry)
      if (!res.ok && res.status === 404) {
        fail('없는 계정')
        continue
      }
      if (plan.kind === 'attach') {
        const riotId = res.ok ? res.snapshot.riotId : playerFromRiotId(entry, '')!.riotId!
        const patch = res.ok ? refreshPatch(plan.player, res.snapshot).patch : { riotId }
        if (!res.ok) noLookup = true
        roster = roster.map((p) => (p.id === plan.player.id ? { ...p, ...patch } : p))
        onUpdate(plan.player.id, patch)
        linked.push(plan.player.name)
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
    if (added.length) parts.push(`${added.join(', ')} 추가`)
    if (linked.length) parts.push(`${linked.join(', ')} Riot ID 연결`)
    if (noLookup && (added.length || linked.length)) parts.push('일부 전적 조회 실패 — 나중에 갱신')
    if (failed.length) parts.push(`실패: ${failed.join(', ')}`)
    onToast(parts.join(' · '))
  }

  return (
    <div className="quick-add">
      <div className="row-gap">
        <input
          className="quick-add-input"
          placeholder="롤 닉으로 추가 — 이름#태그 (여러 명은 쉼표로, 기존 멤버 이름이면 Riot ID 연결)"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          disabled={busy}
        />
        <button className="btn primary" onClick={submit} disabled={busy || !input.trim()}>
          {busy ? '불러오는 중…' : '추가'}
        </button>
      </div>
      <p className="muted">새 멤버는 솔랭 티어·많이 간 라인·주챔을 자동으로 채웁니다. 이미 있는 이름이면 그 멤버에 Riot ID·티어만 붙입니다.</p>
    </div>
  )
}
