# DB 설계 — 여러 명이 공유할 때

`VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY`/`VITE_CREW_ID`가 `.env.local`에 채워지면
players/matches가 Supabase로 공유된다. 셋 중 하나라도 없으면 `localStorage`로 조용히
폴백한다 — `lib/supabase.ts`의 `isSupabaseConfigured()`가 그 스위치다.

## 왜 Supabase인가

정적 사이트(Vite 빌드) 그대로 두고 클라이언트에서 바로 붙는다. Postgres + REST, 서버
운영 없음, 무료 티어가 친구 모임 규모엔 남아돈다.

## 인증 모델 — 무로그인 + 닉네임

로그인은 없다. 닉네임을 치면 그게 나다 — 등록된 이름이면 그 사람으로 "로그인", 처음
보는 이름이면 그 자리에서 자가등록한다(`IdentityGate`). 관리자 승인 절차는 없다:
**닉네임 자체가 권한**이라는 게 이 앱의 트레이드오프다. 누구나 아무나의 티어·점수를
고칠 수 있다 — 친구끼리 신뢰로 쓰는 도구라 받아들인 것이고, 분쟁이 잦아지면 나중에
다시 잠글 수 있는 지점으로 남겨둔다.

크루(모임) 단위 격리는 별개 층이다: **크루의 `id`(UUID) 자체가 공유 코드**다. anon key는
클라이언트에 그대로 노출되므로, 코드를 아는 사람만 그 크루 데이터에 접근하게 하려면
RLS가 "클라이언트가 쿼리에 뭘 필터로 넣었는지"가 아니라 **매 요청에 실어 보내는 값
자체**를 확인해야 한다. 그래서 Supabase JS 클라이언트가 모든 요청에 `x-crew-id` 헤더를
싣고(`lib/supabase.ts`), RLS 정책이 PostgREST가 넘겨주는 `request.headers`에서 그 값을
꺼내 행의 `crew_id`와 대조한다(아래 `current_crew_id()`). 이렇게 안 하고 정책을
`using (true)`로 열어두면, 필터 없이 `select *`만 해도 anon key를 가진 아무나 **모든
크루의 데이터**를 통째로 읽어갈 수 있다 — 실제로 처음 설계할 때 이 실수를 했다가
적용 전에 잡았다.

## 스키마

```sql
create table crew (
  id              uuid primary key default gen_random_uuid(),  -- 이 자체가 공유 코드
  name            text not null,
  created_at      timestamptz not null default now(),
  -- 날짜별 피어리스 초기화. { "2026-08-18": "2026-08-18T10:00:00Z", ... }
  -- 그 날짜의 판 중 이 시각 이전 건 금지 목록에서 뺀다. 크루 공용값이라 새로고침하면
  -- 다른 사람 화면에도 반영된다(멤버가 바뀌는 등으로 "여기서부터 새 피어리스 풀" 필요할 때).
  fearless_resets jsonb not null default '{}'::jsonb
);

create table player (
  id               uuid primary key default gen_random_uuid(),
  crew_id          uuid not null references crew(id) on delete cascade,
  name             text not null,
  -- 'crew'(고정 멤버) | 'guest'(내전 상대). 기존 행엔 없던 컬럼이라 기본값으로 채운다.
  origin           text not null default 'crew' check (origin in ('crew','guest')),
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
  session_key text not null,        -- 이제 UI가 쓰진 않는다(날짜로 자동 묶음). 기록용으로 남김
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

**5v5 아닌 판은 안 올라간다** — `match_slot`의 team/lane이 not null이라, 인원수가 애매하거나
번호 모드로 돌린 캐주얼 판은 `lib/remoteSync.ts`의 `matchToRows()`가 슬롯 10개(2팀×5라인)가
안 채워지면 그냥 `null`을 반환해 로컬에만 남긴다. 억지로 채워 넣지 않는다.

## 게스트 — 불특정 상대와의 내전

크루 고정 10명이 아니라 그날 뜬 미등록 상대와 내전할 때는 `player.origin = 'guest'`로
남긴다. 사다리·팀 밸런스·`match`/`match_slot` 저장 — 전부 `Player`라는 같은 단위로
돌아가서, 이 필드가 없어도 코드가 다 그대로 동작한다(스코프는 딱 명단 화면 필터용).

- **이름을 안 물어본다.** `ParticipantPicker`의 "게스트 추가" 버튼이 "게스트1",
  "게스트2"... 순번으로 즉석 등록한다. 실명이 필요 없는 이유는 챔프를 밴픽
  화면인식(`CaptureBanPickPanel`)으로 슬롯째 매칭해서 고르기 때문 — 사람이 매칭할 때
  보는 라벨은 라인(TOP/JUG/...)이라 "게스트N"만으로 구분에 충분하다.
- **개인 식별·전적 추적 대상이 아니다.** 같은 크루 내 다음 내전에서도 "게스트1"
  이름을 그대로 재사용한다(실제 인물이 매번 다를 수 있어도 상관없음) — 그래서
  `unique(crew_id, name)` 제약과도 안 부딫힌다.
- **명단 화면(`MemberPool`)은 기본적으로 게스트를 숨긴다.** 크루의 "멤버 N명"이
  내전 상대로 부풀지 않게. 토글로 켜면 보이고, 필요하면 거기서 티어/라인도 고칠 수
  있다(게스트도 결국 `Player` row라 같은 폼을 그대로 씀).

## RLS

```sql
alter table crew enable row level security;
alter table player enable row level security;
alter table match enable row level security;
alter table match_slot enable row level security;

-- PostgREST가 넘겨주는 요청 헤더에서 x-crew-id를 꺼낸다.
create or replace function current_crew_id() returns text as $$
  select current_setting('request.headers', true)::json->>'x-crew-id'
$$ language sql stable;

-- crew: 새 크루 생성(가입 코드 발급)은 누구나. 기존 크루 조회/수정은 그 코드를 아는 사람만.
create policy "crew: create" on crew for insert with check (true);
create policy "crew: read own" on crew for select using (id::text = current_crew_id());
create policy "crew: update own" on crew for update using (id::text = current_crew_id());

create policy "player: scoped to crew" on player for all
  using (crew_id::text = current_crew_id())
  with check (crew_id::text = current_crew_id());

create policy "match: scoped to crew" on match for all
  using (crew_id::text = current_crew_id())
  with check (crew_id::text = current_crew_id());

-- match_slot엔 crew_id가 없어서 match를 조인해 확인한다.
create policy "match_slot: scoped to crew" on match_slot for all
  using (exists (
    select 1 from match m where m.id = match_slot.match_id and m.crew_id::text = current_crew_id()
  ))
  with check (exists (
    select 1 from match m where m.id = match_slot.match_id and m.crew_id::text = current_crew_id()
  ));
```

## 파생 통계 — 챔프별/포지션별 승률

`match.champions`(어떤 챔프를 썼는지)와 `match.lanes`(어느 포지션·팀)가 이미 다 있어서
뷰로 충분하다. 클라이언트 쪽 `src/lib/stats.ts`의 `champRecords()`가 로컬 모드에서도
같은 계산을 한다 — 로직을 두 번 안 짜도 된다.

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

## 스코어링에 반영할 것 / 안 할 것

챔프는 팀 배정(사다리) **이후**에 고르므로, 배정 시점의 밸런스 계산엔 넣을 수 없다.
- **포지션 승률**은 배정 전에 이미 알 수 있으니 `effectiveScore`에 보정치로 넣을 수 있다
  (10판 미만이면 기존 원칙대로 무시).
- **챔프 승률**은 챔프 선택 화면에서 참고 정보로만 노출한다(대시보드의 "주력 챔프" 컬럼).

```
effectiveScore = max(0, 티어+수동점수) × 라인적합도 × 포지션승률보정
포지션승률보정 = games < 10 ? 1 : clamp(1 + (승률-0.5)×0.4, 0.85, 1.15)
```

이 포지션 승률 보정은 아직 코드에 반영 전이다 — 데이터가 더 쌓인 다음 넣어도 늦지 않다.

### 실제로 들어간 보정: 내전 Elo + 솔랭 폼 (`src/features/rating`)

```
effectiveScore = max(0, 티어 + 수동점수 + ratingAdj) × 라인적합도
ratingAdj      = 내전 Elo(±400) + 솔랭 최근 폼(±150)
```

- **내전 Elo** — 결과가 기록된 판을 시간순으로 훑으며, 팀 1인 평균 점수 차로 기대 승률을
  잡고(평균 400점 차 ≈ 76%) K=60으로 갱신한다. 처음 5판은 K를 낮춰 한두 판에 휘청이지 않게.
- **솔랭 폼** — Riot에서 가져온 최근 솔로랭크 N판(기본 10). 5판 미만이면 0. 승률(±100)과
  KDA(±50)만 본다. 티어는 시즌 내내 늦게 움직이니 "요즘 폼"만 작게 얹는다.
- 둘 다 **저장하지 않고 매번 계산**한다. `ratingAdj`는 팀 편성 직전에 사본에만 채워지고
  state·Supabase엔 안 남는다. 멤버 화면 상단 체크박스로 각각 끌 수 있다(기기별 설정).

### Riot 전적 — 무엇을 가져오고 무엇을 못 가져오나

Riot match-v5는 **커스텀 게임(내전)을 주지 않는다**. 그래서 내전 기록은 지금처럼 앱이
직접 쌓고, Riot에서는 솔랭 티어/LP와 최근 솔랭 경기 요약만 가져온다. Riot API 키는
브라우저에 노출할 수 없고 CORS도 막혀 있어서 서버 프록시(`server/riot.ts`)를 거친다 —
배포는 Vercel 함수(`api/riot.ts`), 로컬은 vite 미들웨어가 같은 핸들러를 쓴다.

```sql
-- Riot 정보 공유용 컬럼 (안 돌려도 앱은 동작한다 — 그땐 Riot 정보가 기기 로컬에만 남음)
alter table player add column if not exists riot_id text;
alter table player add column if not exists riot_snapshot jsonb;
```

마이그레이션 전 DB에 upsert하면 PostgREST가 "없는 컬럼"(PGRST204)으로 거절하는데,
`pushPlayer`가 그걸 감지해 Riot 필드만 빼고 다시 보낸다. 원격에서 당겨올 때도 원격 행에
Riot 정보가 없으면 로컬에 있던 걸 유지한다.

### 커피 내기 세트

```sql
-- 판이 어느 커피 내기 세트(단판/3판2선/5판3선)에 속하는지. 없으면 내기 아닌 판.
alter table match add column if not exists bet_id uuid;
alter table match add column if not exists bet_best_of smallint check (bet_best_of in (1, 3, 5));
```

안 돌리면 `pushMatch`가 PGRST204를 감지해 내기 정보만 빼고 판을 올린다(내기는 그 기기 로컬에만 남음).
커피 장부는 저장하지 않고 판 기록에서 세트별로 묶어 계산한다(`features/coffee/series.ts`).

## 동기화되는 것 / 안 되는 것

| 데이터 | 저장 위치 | 이유 |
|---|---|---|
| players | Supabase(설정 시) + 로컬 캐시 | 여러 명이 같은 명단을 봐야 함 |
| matches | Supabase(설정 시, 5v5만) + 로컬 | 전적 공유의 핵심 |
| presets, drafts, stamps | 로컬 전용 | 개인 편의 기능. 기기 간 안 맞아도 문제없음 |

앱을 켤 때 Supabase가 설정돼 있으면 원격 players/matches로 로컬 상태를 덮어쓴다
(`App.tsx`의 `pullRemoteState`). 이후 멤버를 등록·수정·삭제하거나 판을 기록하면
그 즉시 Supabase로도 올라간다(`pushPlayer`/`removeRemotePlayer`/`pushMatch`) — 다만
지금은 실시간 구독이 아니라 "쓸 때마다 밀어넣기"라, 다른 사람이 같은 순간에 고친 걸
자동으로 받아보려면 새로고침이 필요하다.

## 챔프 목록

`src/lib/champions.ts`가 Riot Data Dragon(`ddragon.leagueoflegends.com`, 무료·키
불필요·CORS 전체 허용)에서 한국어 챔프 이름을 가져와 `datalist`로 자동완성해준다.
실패하면(오프라인 등) 그냥 자유 입력으로 폴백한다.

## 마이그레이션 경로

`src/lib/storage.ts`가 `loadState`/`saveState`로 로컬을 캡슐화하고, `remoteSync.ts`가
Supabase 쪽을 캡슐화한다. `App.tsx`를 포함한 나머지 코드는 `AppState`(players/matches
포함) 모양만 보고 그대로 동작한다.
