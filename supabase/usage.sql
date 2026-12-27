-- ============================================================================
-- 수업모아 · 방문·사용시간 집계  (public.usage_sessions)
-- 프로젝트: suupmoa (yffxswfnyjfboimsjgzg) · Supabase SQL Editor 1회 실행
-- 멱등(idempotent): 재실행해도 기존 데이터·기존 테이블 변경 없음
--
-- 설계
--   · 1세션(앱 진입 1회) = usage_sessions 1행. session_id(uuid)를 프론트가 만들어
--     start → ping(주기) → end 를 보내면 /api/usage(Vercel Function, service_role)가
--     RPC usage_session_apply 로 원자적 upsert 한다.
--   · duration_sec: 단일 세션 최대 4시간(14,400초) 상한, 이벤트 1회 증분 최대 120초,
--     직전 이벤트 이후 실제 경과 시간 + 5초를 넘는 증분은 인정하지 않는다.
--   · tab_counts(탭별 진입 횟수)·tab_durations(탭별 체류 초)는 jsonb { 탭: 값 }.
--     탭 전환(직전 탭과 다름) 때만 views +1. 같은 탭의 이어진 ping 은 views 를 늘리지 않음.
--   · date_kst: 세션이 시작된 한국 날짜(YYYY-MM-DD). 일별 집계 기준.
--   · user_id: 로그인 회원만 기록(익명 세션은 null). auth.users(id) ON DELETE SET NULL.
--
-- 보안
--   · RLS 활성화 + 정책 0개 (anon/authenticated 전면 거부)
--   · anon/authenticated 테이블·함수 권한 회수 → 모든 읽기·쓰기는 service_role 경유
--     (/api/usage 기록, /api/admin-summary 집계)
--   · device_id·user_id 원문은 관리자 응답에 넣지 않는다(집계 숫자만)
-- ============================================================================

-- 1) 세션 테이블
create table if not exists public.usage_sessions (
  session_id uuid primary key,
  user_id uuid null references auth.users(id) on delete set null,
  device_id text not null default '' check (char_length(device_id) <= 128),
  started_at timestamptz not null default now(),
  last_ping_at timestamptz not null default now(),
  ended_at timestamptz null,
  duration_sec integer not null default 0 check (duration_sec >= 0 and duration_sec <= 14400),
  tab_counts jsonb not null default '{}'::jsonb check (jsonb_typeof(tab_counts) = 'object'),
  tab_durations jsonb not null default '{}'::jsonb check (jsonb_typeof(tab_durations) = 'object'),
  last_tab text not null default 'other'
    check (last_tab in ('home', 'recommend', 'postings', 'calendar', 'saved', 'board', 'settings', 'other')),
  is_standalone boolean not null default false,
  platform text not null default 'unknown'
    check (platform in ('android', 'ios', 'desktop', 'unknown')),
  date_kst text not null default to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD')
    check (date_kst ~ '^\d{4}-\d{2}-\d{2}$')
);

-- 2) 인덱스
create index if not exists idx_usage_sessions_date_kst on public.usage_sessions (date_kst);
create index if not exists idx_usage_sessions_user_id on public.usage_sessions (user_id);
create index if not exists idx_usage_sessions_started_at on public.usage_sessions (started_at desc);

-- 3) RLS: 공개 접근 전면 차단 (정책 없음 = 모두 거부) + 권한 회수
alter table public.usage_sessions enable row level security;

revoke all on table public.usage_sessions from public, anon, authenticated;
grant all on table public.usage_sessions to service_role;

-- 4) 원자적 세션 반영 RPC (service_role 전용)
--    p_event: 'start' | 'ping' | 'end'
--    · start    : 행이 없으면 새 세션(시간 0, p_tab 또는 'other' views 1). 이미 있으면 재전송으로 보고
--                 user_id·device_id 빈칸만 채우고 기존 시간을 그대로 돌려준다.
--    · ping/end : 행이 없으면(시작 이벤트 유실) 새 세션으로 만들고 증분 반영. end 는 ended_at 기록.
--    반환      : 반영 후 세션 누적 duration_sec(정수)
create or replace function public.usage_session_apply(
  p_session_id uuid,
  p_event text,
  p_tab text default null,
  p_delta integer default 0,
  p_user_id uuid default null,
  p_device_id text default '',
  p_is_standalone boolean default false,
  p_platform text default 'unknown'
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  c_max_duration constant integer := 14400;  -- 세션 최대 4시간
  c_max_delta    constant integer := 120;    -- 이벤트 1회 최대 증분 120초
  c_grace_sec    constant integer := 5;      -- 경과 시간 대비 허용 여유
  v_now      timestamptz := now();
  v_event    text := lower(btrim(coalesce(p_event, 'ping')));
  v_tab      text := nullif(lower(btrim(coalesce(p_tab, ''))), '');
  v_delta    integer;
  v_device   text := left(btrim(coalesce(p_device_id, '')), 128);
  v_platform text;
  v_row      public.usage_sessions%rowtype;
  v_eff_tab  text;
  v_elapsed  integer;
  v_duration integer;
begin
  if p_session_id is null then
    raise exception 'session_id is required' using errcode = '22004';
  end if;
  if v_event not in ('start', 'ping', 'end') then
    raise exception 'invalid event' using errcode = '22023';
  end if;

  -- 탭 화이트리스트 밖은 'other' (앱 내부 저장 탭 id 'scraps' → 'saved')
  if v_tab = 'scraps' then
    v_tab := 'saved';
  end if;
  if v_tab is not null and v_tab not in ('home', 'recommend', 'postings', 'calendar', 'saved', 'board', 'settings', 'other') then
    v_tab := 'other';
  end if;

  v_platform := lower(btrim(coalesce(p_platform, '')));
  if v_platform not in ('android', 'ios', 'desktop') then
    v_platform := 'unknown';
  end if;

  v_delta := greatest(0, least(coalesce(p_delta, 0), c_max_delta));

  select * into v_row
    from public.usage_sessions
   where session_id = p_session_id
     for update;

  -- (a) 새 세션: start 이거나 start 없이 도착한 ping/end
  if not found then
    v_eff_tab := coalesce(v_tab, 'other');
    v_duration := case when v_event = 'start' then 0 else least(v_delta, c_max_duration) end;

    insert into public.usage_sessions (
      session_id, user_id, device_id, started_at, last_ping_at, ended_at,
      duration_sec, tab_counts, tab_durations, last_tab, is_standalone, platform, date_kst
    ) values (
      p_session_id,
      p_user_id,
      v_device,
      v_now,
      v_now,
      case when v_event = 'end' then v_now else null end,
      v_duration,
      jsonb_build_object(v_eff_tab, 1),
      jsonb_build_object(v_eff_tab, v_duration),
      v_eff_tab,
      coalesce(p_is_standalone, false),
      v_platform,
      to_char(v_now at time zone 'Asia/Seoul', 'YYYY-MM-DD')
    );
    return v_duration;
  end if;

  -- (b) 재전송된 start: 시간·탭은 그대로, 빈 신원 정보만 채운다
  if v_event = 'start' then
    update public.usage_sessions
       set user_id = coalesce(user_id, p_user_id),
           device_id = case when device_id = '' then v_device else device_id end
     where session_id = p_session_id;
    return v_row.duration_sec;
  end if;

  -- (c) ping / end: 증분 반영
  --     실제 경과 시간(+5초 여유)보다 큰 증분은 인정하지 않는다.
  v_elapsed := greatest(0, floor(extract(epoch from (v_now - v_row.last_ping_at)))::integer);
  v_delta := least(v_delta, v_elapsed + c_grace_sec);
  v_duration := least(c_max_duration, v_row.duration_sec + v_delta);

  -- 탭을 생략하면 직전 탭으로 시간을 귀속
  v_eff_tab := coalesce(v_tab, v_row.last_tab, 'other');
  if v_eff_tab not in ('home', 'recommend', 'postings', 'calendar', 'saved', 'board', 'settings', 'other') then
    v_eff_tab := 'other';
  end if;

  update public.usage_sessions
     set duration_sec = v_duration,
         last_ping_at = greatest(v_row.last_ping_at, v_now),
         ended_at = case when v_event = 'end' then coalesce(ended_at, v_now) else ended_at end,
         user_id = coalesce(v_row.user_id, p_user_id),
         device_id = case when device_id = '' then v_device else device_id end,
         tab_counts = case
           when v_tab is not null and v_tab is distinct from v_row.last_tab
             then jsonb_set(
                    coalesce(v_row.tab_counts, '{}'::jsonb),
                    array[v_tab],
                    to_jsonb(coalesce((v_row.tab_counts ->> v_tab)::integer, 0) + 1),
                    true
                  )
           else coalesce(v_row.tab_counts, '{}'::jsonb)
         end,
         tab_durations = jsonb_set(
                    coalesce(v_row.tab_durations, '{}'::jsonb),
                    array[v_eff_tab],
                    to_jsonb(coalesce((v_row.tab_durations ->> v_eff_tab)::integer, 0) + v_delta),
                    true
                  ),
         last_tab = v_eff_tab
   where session_id = p_session_id;

  return v_duration;
end;
$$;

revoke all on function public.usage_session_apply(uuid, text, text, integer, uuid, text, boolean, text) from public, anon, authenticated;
grant execute on function public.usage_session_apply(uuid, text, text, integer, uuid, text, boolean, text) to service_role;

-- 검증용(선택): 실행 후 아래를 따로 조회해 확인
-- select count(*) from public.usage_sessions;                                  -- 0 (신규 생성 직후)
-- select relname, relrowsecurity from pg_class where relname = 'usage_sessions'; -- t
-- select tablename, policyname from pg_policies where tablename = 'usage_sessions'; -- 0건
-- select indexname from pg_indexes where tablename = 'usage_sessions';
-- select p.proname, p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--   where n.nspname = 'public' and p.proname = 'usage_session_apply';           -- usage_session_apply | t
-- select has_function_privilege('anon', 'public.usage_session_apply(uuid,text,text,integer,uuid,text,boolean,text)', 'execute'); -- f
