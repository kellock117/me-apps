-- 달리기 기록(apps/workout, #135). 근력 테이블(workout_sessions·workout_sets)과는 따로 둔다.
-- 서버(secret 키)로만 접근하므로 RLS는 켜고 정책은 두지 않는다.

create table workout_runs (
  id            uuid primary key default gen_random_uuid(),
  source        text not null check (source in ('import', 'manual')),
  date          date not null,                 -- 서울 기준, 새벽 5시 전 시작은 전날
  started_at    timestamptz not null,          -- 초 단위
  duration_sec  int not null check (duration_sec >= 0),  -- 일시정지를 뺀 시간
  distance_km   double precision check (distance_km >= 0),
  pace_sec      int check (pace_sec >= 0),     -- 1km당 초. 거리가 없으면 null
  details       jsonb not null default '{}'::jsonb,  -- 거리 샘플·일시정지·경로·고도·날씨·칼로리·실내 여부
  created_at    timestamptz not null default now()
);
comment on table workout_runs is '[workout] 달리기 기록';

-- 가져온 기록은 시작 시각이 같으면 같은 달리기다. 수기 기록은 같은 시각이어도 된다.
create unique index workout_runs_import_start_idx on workout_runs (started_at) where source = 'import';
create index workout_runs_date_idx on workout_runs (date desc, started_at desc);

alter table workout_runs enable row level security;
