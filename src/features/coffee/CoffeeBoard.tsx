import { useMemo, useState } from 'react'
import { loadMyId, saveMyId } from '../../lib/identity'
import { LANE_LABEL, type MatchRecord, type Player } from '../../types'
import {
  balancesFor, coffeeTransfers, inPeriod, laneKings, PERIOD_LABEL, personTotals, topRoutes, type CoffeePeriod,
} from './coffee'

interface Props {
  players: Player[]
  matches: MatchRecord[]
  // 로그인이 없어서 "내 장부"는 볼 사람을 직접 고른다(이 기기에 마지막 선택을 기억).
}

const PERIODS: CoffeePeriod[] = ['all', 'month', 'week', 'today']

export default function CoffeeBoard({ players, matches }: Props) {
  const [meId, setMeId] = useState<string>(() => loadMyId() ?? '')
  const [period, setPeriod] = useState<CoffeePeriod>('all')
  // 게스트는 매번 다른 사람일 수 있어 장부에서 기본 제외(게스트1이 누적되면 의미가 없다).
  const [withGuests, setWithGuests] = useState(false)

  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players])
  const name = (id: string) => byId.get(id)?.name ?? '(삭제된 멤버)'
  const isGuest = (id: string) => byId.get(id)?.origin === 'guest'

  const transfers = useMemo(
    () =>
      coffeeTransfers(matches).filter(
        (t) => inPeriod(t.at, period) && (withGuests || (!isGuest(t.from) && !isGuest(t.to))),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [matches, period, withGuests, byId],
  )

  const people = useMemo(() => personTotals(transfers), [transfers])
  const routes = useMemo(() => topRoutes(transfers).slice(0, 10), [transfers])
  const mine = useMemo(() => balancesFor(meId, transfers).filter((b) => b.net !== 0), [meId, transfers])
  const kings = useMemo(() => laneKings(transfers), [transfers])

  const rich = people[0]
  const poor = people.length > 0 ? [...people].sort((a, b) => a.net - b.net || b.given - a.given)[0] : undefined
  const maxRoute = routes[0]?.count ?? 1
  const maxAbsNet = Math.max(1, ...people.map((p) => Math.abs(p.net)))

  return (
    <div className="card">
      <div className="stage-head">
        <h2>☕ 커피 내기</h2>
        <div className="row-gap">
          <div className="seg">
            {PERIODS.map((p) => (
              <button key={p} className={period === p ? 'on' : ''} onClick={() => setPeriod(p)}>
                {PERIOD_LABEL[p]}
              </button>
            ))}
          </div>
          <label className="muted">
            <input type="checkbox" checked={withGuests} onChange={(e) => setWithGuests(e.target.checked)} /> 게스트 포함
          </label>
        </div>
      </div>
      <p className="note">
        판 기록할 때 <b>커피 내기</b>(단판 / 3판2선 / 5판3선)로 건 세트가 끝나면, 진 팀 각 라인이 이긴 팀 같은 라인에게
        1잔. 내기로 안 건 판과 중단한 세트는 계산에 안 들어갑니다.
      </p>

      {transfers.length === 0 ? (
        <p className="empty">{PERIOD_LABEL[period]} 기간에 오간 커피가 없습니다.</p>
      ) : (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <span className="kpi-label">☕ 오간 커피</span>
              <span className="kpi-value">{transfers.length}잔</span>
              <span className="kpi-sub">{new Set(transfers.map((t) => t.betId)).size}세트</span>
            </div>
            {rich && rich.net > 0 && (
              <div className="kpi-card">
                <span className="kpi-label">🤑 커피 부자</span>
                <span className="kpi-value up">{name(rich.playerId)}</span>
                <span className="kpi-sub">+{rich.net}잔 (받음 {rich.received} · 삼 {rich.given})</span>
              </div>
            )}
            {poor && poor.net < 0 && (
              <div className="kpi-card">
                <span className="kpi-label">🫗 커피 셔틀</span>
                <span className="kpi-value down">{name(poor.playerId)}</span>
                <span className="kpi-sub">{poor.net}잔 (삼 {poor.given} · 받음 {poor.received})</span>
              </div>
            )}
            {routes[0] && (
              <div className="kpi-card">
                <span className="kpi-label">🚚 최다 배달 루트</span>
                <span className="kpi-value">
                  {name(routes[0].from)} → {name(routes[0].to)}
                </span>
                <span className="kpi-sub">
                  {routes[0].count}잔{routes[0].back > 0 ? ` · 역으로 ${routes[0].back}잔` : ' · 한 번도 못 돌려받음'}
                </span>
              </div>
            )}
          </div>

          <div className="cf-cols">
            <section>
              <h3 className="sub">누가 누구에게 많이 샀나</h3>
              <ol className="cf-list">
                {routes.map((r) => (
                  <li key={`${r.from}-${r.to}`}>
                    <span className="cf-who">
                      {name(r.from)} <span className="muted">→</span> {name(r.to)}
                    </span>
                    <span className="cf-bar-wrap">
                      <span className="cf-bar" style={{ width: `${(r.count / maxRoute) * 100}%` }} />
                    </span>
                    <span className="cf-num">{r.count}잔</span>
                    <span className="muted cf-back" title="반대로 돌려받은 잔 수">{r.back > 0 ? `↩ ${r.back}` : ''}</span>
                  </li>
                ))}
              </ol>
            </section>

            <section>
              <h3 className="sub">개인 랭킹</h3>
              <table className="grid cf-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>이름</th>
                    <th>받음</th>
                    <th>삼</th>
                    <th>순</th>
                  </tr>
                </thead>
                <tbody>
                  {people.map((p, i) => (
                    <tr key={p.playerId} className={p.playerId === meId ? 'cf-me' : ''}>
                      <td className="muted">{i + 1}</td>
                      <td>{name(p.playerId)}</td>
                      <td>{p.received}</td>
                      <td>{p.given}</td>
                      <td>
                        <span className="cf-net">
                          <span
                            className={`cf-net-bar ${p.net >= 0 ? 'up' : 'down'}`}
                            style={{ width: `${(Math.abs(p.net) / maxAbsNet) * 100}%` }}
                          />
                          <span className={p.net > 0 ? 'up' : p.net < 0 ? 'down' : 'muted'}>
                            {p.net > 0 ? '+' : ''}
                            {p.net}
                          </span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>

          <div className="cf-cols">
            <section>
              <h3 className="sub">
                커피 장부{' '}
                <select
                  value={byId.has(meId) ? meId : ''}
                  onChange={(e) => { setMeId(e.target.value); saveMyId(e.target.value) }}
                >
                  <option value="">— 사람 선택 —</option>
                  {players
                    .filter((p) => withGuests || p.origin !== 'guest')
                    .map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                </select>
              </h3>
              {!byId.has(meId) ? (
                <p className="muted">누구 장부를 볼지 고르세요.</p>
              ) : mine.length === 0 ? (
                <p className="muted">주고받은 게 딱 맞거나 아직 없습니다.</p>
              ) : (
                <ul className="cf-ledger">
                  {mine.map((b) => (
                    <li key={b.otherId}>
                      {b.net > 0 ? (
                        <>
                          <b>{name(b.otherId)}</b> → {name(meId)} <b className="up">{b.net}잔</b> 빚
                        </>
                      ) : (
                        <>
                          {name(meId)} → <b>{name(b.otherId)}</b> <b className="down">{-b.net}잔</b> 빚
                        </>
                      )}
                      <span className="muted"> (받음 {b.iGot} · 삼 {b.iGave})</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section>
              <h3 className="sub">라인별 커피왕</h3>
              <div className="chips">
                {kings.map((k) => (
                  <span key={k.lane} className="chip">
                    {LANE_LABEL[k.lane]} 👑 {name(k.playerId)} {k.received}잔
                  </span>
                ))}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  )
}
