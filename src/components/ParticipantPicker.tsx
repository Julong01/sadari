import type { Player } from '../types'

interface Props {
  players: Player[]
  pickedIds: string[]
  onChange: (ids: string[]) => void
  /** 불특정 상대 내전용 — 이름 입력 없이 "게스트N"을 즉석 생성/재사용해서 바로 뽑는다. */
  onAddGuest?: () => void
}

/**
 * 드래그로 옮기거나(느낌 좋게) 그냥 클릭해도(확실하게) 된다 — 드래그만 되면
 * 터치 기기나 실수로 놓쳤을 때 답이 없어서 클릭을 항상 같이 열어둔다.
 */
export default function ParticipantPicker({ players, pickedIds, onChange, onAddGuest }: Props) {
  const picked = players.filter((p) => pickedIds.includes(p.id))
  const rest = players.filter((p) => !pickedIds.includes(p.id))

  function add(id: string) {
    if (id && !pickedIds.includes(id)) onChange([...pickedIds, id])
  }
  function remove(id: string) {
    onChange(pickedIds.filter((x) => x !== id))
  }

  return (
    <div className="card">
      <div className="stage-head">
        <h2>참가자 뽑기</h2>
        <div className="row-gap">
          {onAddGuest && (
            // 미등록 상대 내전용. 이름을 안 물어보는 이유: 챔프는 밴픽 화면인식으로
            // 슬롯째 매칭하니 실명이 필요 없다 — "게스트1"만으로 구분 충분하다.
            <button type="button" className="btn ghost" onClick={onAddGuest}>+ 게스트 추가</button>
          )}
          <span className="muted">{picked.length}/10 · 드래그하거나 클릭</span>
        </div>
      </div>

      <div className="picker-cols">
        <div
          className="picker-col"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => remove(e.dataTransfer.getData('text/plain'))}
        >
          <h3 className="sub">전체 멤버 ({rest.length})</h3>
          <div className="chips">
            {rest.map((p) => (
              <button
                key={p.id}
                type="button"
                className="chip drag"
                draggable
                onDragStart={(e) => e.dataTransfer.setData('text/plain', p.id)}
                onClick={() => add(p.id)}
              >
                {p.name}
              </button>
            ))}
            {rest.length === 0 && <span className="muted">전부 뽑혔습니다</span>}
          </div>
        </div>

        <div
          className="picker-col"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => add(e.dataTransfer.getData('text/plain'))}
        >
          <h3 className="sub">참가자 ({picked.length})</h3>
          <div className="chips">
            {picked.map((p) => (
              <button
                key={p.id}
                type="button"
                className="chip drag on"
                draggable
                onDragStart={(e) => e.dataTransfer.setData('text/plain', p.id)}
                onClick={() => remove(p.id)}
              >
                {p.name}
              </button>
            ))}
            {picked.length === 0 && <span className="muted">여기로 드래그하거나 왼쪽에서 클릭</span>}
          </div>
        </div>
      </div>
    </div>
  )
}
