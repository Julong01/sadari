import { useState } from 'react'
import { uid } from '../lib/storage'
import type { Player } from '../types'
import PlayerFields from './PlayerFields'

interface Props {
  players: Player[]
  onLogin: (playerId: string) => void
  onRegister: (player: Player) => void
}

const BLANK: Omit<Player, 'id' | 'name' | 'active'> = {
  origin: 'crew',
  tier: 'GOLD',
  division: 4,
  possibleLanes: ['MID'],
  mainChampions: [],
  manualScore: 0,
}

/**
 * 로그인이 없다 — 닉네임을 치면 그게 나다. 이미 등록된 이름이면 그 사람으로,
 * 처음 보는 이름이면 바로 자가등록으로 넘어간다. 관리자 승인 같은 건 없다:
 * 닉네임 자체가 권한이라는 게 이 앱의 트레이드오프다.
 */
export default function IdentityGate({ players, onLogin, onRegister }: Props) {
  const [name, setName] = useState('')
  const [registering, setRegistering] = useState(false)
  const [fields, setFields] = useState(BLANK)

  function submitName() {
    const trimmed = name.trim()
    if (!trimmed) return
    const found = players.find((p) => p.name.toLowerCase() === trimmed.toLowerCase())
    if (found) {
      onLogin(found.id)
    } else {
      setRegistering(true)
    }
  }

  function submitRegister() {
    const trimmed = name.trim()
    if (!trimmed) return
    onRegister({
      id: uid(),
      name: trimmed,
      active: true,
      ...fields,
      mainChampions: fields.mainChampions.map((c) => c.trim()).filter(Boolean),
    })
  }

  return (
    <div className="app">
      <div className="card identity-card">
        <h2>닉네임을 입력하세요</h2>
        <p className="muted">이미 등록된 이름이면 그대로 들어가고, 처음이면 바로 등록합니다.</p>

        <div className="row-gap">
          <input
            placeholder="닉네임"
            value={name}
            onChange={(e) => { setName(e.target.value); setRegistering(false) }}
            onKeyDown={(e) => e.key === 'Enter' && !registering && submitName()}
            autoFocus
          />
          {!registering && (
            <button className="btn primary" onClick={submitName}>확인</button>
          )}
        </div>

        {registering && (
          <div className="member-form">
            <p className="muted">"{name.trim()}"는 처음 보는 이름입니다. 내 정보를 입력하세요.</p>
            <PlayerFields draft={fields} onChange={setFields} />
            <div className="row-gap">
              <button className="btn primary" onClick={submitRegister}>등록하고 시작</button>
              <button className="btn ghost" onClick={() => setRegistering(false)}>취소</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
