# DB 설계 — 여러 명이 공유할 때

지금은 `localStorage` 하나로 충분히 돌아간다. 이 문서는 **여러 명이 같은 멤버 풀·전적을
공유해야 하는 시점**에만 필요하다. 그전까지는 참고만 하면 된다.

## 언제 필요한가

혼자 관리하고 결과만 공유(JSON 내보내기)하는 방식이면 서버가 필요 없다. 여러 명이 각자
기기에서 같은 멤버 풀·전적을 보고/기록해야 할 때만 아래로 넘어간다.

## 왜 Supabase인가

정적 사이트(Vite 빌드) 그대로 두고 클라이언트에서 바로 붙는다. Postgres + REST, 서버
운영 없음, 무료 티어가 친구 모임 규모엔 남아돈다.

## 인증 모델 — 무로그인 + 크루 코드

로그인 없이 간다. **크루(모임)의 `id`(UUID) 자체가 공유 코드다.** anon key는 클라이언트에
그대로 노출되므로, "이 UUID를 아는 것"이 곧 그 크루 데이터에 대한 권한이 된다 — 공유
링크형 보안과 같은 급이다. 코드가 새 나가면 그 크루 데이터는 누구나 읽고 쓸 수 있으니,
진짜 민감한 용도로는 안 맞고 친구끼리 내전 기록용으로만 충분하다.

RLS는 매 요청에 크루 UUID를 함께 실어 보내고, 정책은 그 값과 행의 `crew_id`가 일치하는지만
본다. 관리자 등록창의 비밀번호(클라이언트 UX 게이트, `docs` 아래 별항 없음)는 이 권한 모델과
무관하다 — 그건 "친구가 실수로 안 건드리게" 정도이고, 실제 쓰기 권한은 전적으로 크루 코드가
결정한다.

## 스키마

```sql
create table crew (
  id         uuid primary key default gen_random_uuid(),  -- 이 자체가 공유 코드
  name       text not null,
  created_at timestamptz not null default now()
);

create table player (
  id               uuid primary key default gen_random_uuid(),
  crew_id          uuid not null references crew(id) on delete cascade,
  name             text not null,
  tier             text not null,
  division         smallint,              -- 마스터 이상은 null
  possible_lanes   text[] not null,        -- 가능한 포지션들. 주/부 구분 없음(이진 모델)
  main_champions   text[] not null default '{}',  -- 주챔 최대 3개, 참고용(스코어링에 안 씀)
  manual_score     int not null default 0,
  active           bool not null default true,
  unique (crew_id, name)
);

create table match (
  id          uuid primary key default gen_random_uuid(),
  crew_id     uuid not null references crew(id) on delete cascade,
  session_key text not null,        -- 피어리스 묶음. 클라이언트가 날짜+임의값으로 생성
  played_at   timestamptz not null default now(),
  winner      text check (winner in ('A','B'))
);

-- 5v5 고정: 팀 + 라인 유니크로 정합성 자체를 DB가 보장한다.
create table match_slot (
  match_id  uuid not null references match(id) on delete cascade,
  player_id uuid not null references player(id),
  team      text not null check (team in ('A','B')),
  lane      text not null check (lane in ('TOP','JUG','MID','ADC','SUP')),
  champion  text,
  primary key (match_id, player_id),
  unique (match_id, team, lane)
);

create index on match_slot (player_id, lane);
create index on match (crew_id, played_at desc);
```

**왜 `match_slot` 한 장인가** — 라인 배정과 사용 챔프는 "이 판에서 이 사람이 무엇을 했나"라는
같은 사실의 두 측면이다. 챔프를 안 적어도 되니 `null`로 둔다.

**왜 `main_lane`/`sub_lane`을 안 쓰고 `possible_lanes`인가** — 등록을 "이 포지션들은 가능"
한 줄로 받는 대신 주/부 두 단계로 나누면 입력이 한 단계 늘어난다. 대신 라인 적합도를
가능/불가능 이진으로 단순화했다(`docs` 아래 스코어링 절 참고) — 대신 판정이 단순해진 만큼
주/부 3단계가 주던 미세 조정은 포기한다.

## 파생 통계 — 챔프별/포지션별 승률

로컬 버전은 이미 `match.champions`(어떤 챔프를 썼는지)와 `match.lanes`(어느 포지션·팀)를
전부 기록하고 있어서, 서버로 옮겨도 새 테이블이 필요 없다. 뷰로 충분하다.

```sql
create view v_player_lane_stats as
select ms.player_id, ms.lane,
       count(*) as games,
       count(*) filter (where ms.team = m.winner) as wins
from match_slot ms join match m on m.id = ms.match_id
where m.winner is not null
group by ms.player_id, ms.lane;

create view v_player_champ_stats as
select ms.player_id, ms.champion, ms.lane,
       count(*) as games,
       count(*) filter (where ms.team = m.winner) as wins
from match_slot ms join match m on m.id = ms.match_id
where m.winner is not null and ms.champion is not null and ms.champion <> ''
group by ms.player_id, ms.champion, ms.lane;
```

클라이언트 쪽에서는 같은 계산을 `src/lib/stats.ts`의 `champRecords()`가 이미 한다 —
로컬 모드에서도 챔프별 승률을 볼 수 있고, Supabase로 옮겨도 로직을 그대로 재사용한다.

## 스코어링에 반영할 것 / 안 할 것

챔프는 팀 배정(사다리) **이후**에 고르므로, 배정 시점의 밸런스 계산엔 넣을 수 없다.
- **포지션 승률**은 배정 전에 이미 알 수 있으니 `effectiveScore`에 보정치로 넣을 수 있다
  (10판 미만이면 기존 원칙대로 무시 — `stats.ts`의 쏠림 판정과 같은 기준).
- **챔프 승률**은 챔프 선택 화면에서 "이 유저 이 챔프 7승2패(78%)" 참고 정보로만 노출한다.

```
effectiveScore = max(0, 티어+수동점수) × 라인적합도 × 포지션승률보정
포지션승률보정 = games < 10 ? 1 : clamp(1 + (승률-0.5)×0.4, 0.85, 1.15)
```

이 보정은 아직 코드에 반영 전이다 — 실전 데이터가 쌓이기 전엔 상수만 있고 표본이 없어서
적용해도 항상 1이 나온다. 데이터가 쌓인 다음 넣어도 늦지 않다.

## 마이그레이션 경로

`src/lib/storage.ts`가 `loadState`/`saveState`로 캡슐화돼 있다. Supabase로 옮길 때 이
파일 내부만 Supabase 클라이언트 호출로 갈아끼우면 되고, `App.tsx`를 포함한 나머지 코드는
`AppState` 모양만 보고 그대로 동작한다.

## 필요한 것 (프로젝트 만드는 사람이 해야 할 일)

1. [supabase.com](https://supabase.com)에서 프로젝트 생성
2. 위 스키마 실행 (SQL Editor)
3. 크루 하나 만들고 그 `id`를 join_code로 공유
4. 프로젝트 URL + anon key를 `.env.local`의 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`로
