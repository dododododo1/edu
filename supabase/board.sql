-- ============================================================================
-- 수업모아 · 소통 게시판  (public.board_posts / public.board_comments)
-- 프로젝트: suupmoa (yffxswfnyjfboimsjgzg) · Supabase SQL Editor 1회 실행
-- 멱등(idempotent): 재실행해도 기존 데이터 · 기존 테이블 변경 없음
--
-- 보안
--   · 두 테이블 모두 RLS 활성화 + 정책 0개 (anon/authenticated 전면 거부)
--   · anon/authenticated 테이블 권한 회수 → 모든 읽기·쓰기는 /api/board
--     (Vercel Serverless Function, service_role 키) 경유
--   · 개인정보(author_id UUID·이메일 등)는 API 응답에 포함하지 않음
-- ============================================================================

-- 0) updated_at 자동 갱신 (제목·본문·태그·고정 여부·삭제 여부가 실제로 바뀔 때만)
create or replace function public.board_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  if new.title is distinct from old.title
     or new.body is distinct from old.body
     or new.tag is distinct from old.tag
     or new.is_notice is distinct from old.is_notice
     or new.is_deleted is distinct from old.is_deleted then
    new.updated_at = now();
  end if;
  return new;
end;
$$;

-- 1) 게시글
create table if not exists public.board_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid null references auth.users(id) on delete set null,
  author_nickname text not null check (char_length(author_nickname) between 1 and 20),
  is_admin boolean not null default false,
  tag text not null check (tag in ('notice', 'qna', 'sub', 'free')),
  is_notice boolean not null default false,
  title text not null check (char_length(title) between 1 and 80),
  body text not null check (char_length(body) between 1 and 2000),
  views integer not null default 0 check (views >= 0),
  comments_count integer not null default 0 check (comments_count >= 0),
  is_deleted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2) 댓글
create table if not exists public.board_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.board_posts(id) on delete cascade,
  author_id uuid null references auth.users(id) on delete set null,
  author_nickname text not null check (char_length(author_nickname) between 1 and 20),
  is_admin boolean not null default false,
  body text not null check (char_length(body) between 1 and 500),
  is_deleted boolean not null default false,
  created_at timestamptz not null default now()
);

-- 3) 인덱스 (목록: 고정공지 우선 → 최신순 / 상세: 댓글 오래된순)
create index if not exists idx_board_posts_feed
  on public.board_posts (is_deleted, is_notice desc, created_at desc);
create index if not exists idx_board_posts_tag_feed
  on public.board_posts (tag, is_deleted, is_notice desc, created_at desc);
create index if not exists idx_board_posts_author_created
  on public.board_posts (author_id, created_at desc);
create index if not exists idx_board_comments_post_created
  on public.board_comments (post_id, is_deleted, created_at asc);
create index if not exists idx_board_comments_author_created
  on public.board_comments (author_id, created_at desc);

-- 4) RLS: 공개 접근 전면 차단 (정책 없음 = 모두 거부) + 권한 회수
alter table public.board_posts enable row level security;
alter table public.board_comments enable row level security;

revoke all on table public.board_posts from public, anon, authenticated;
revoke all on table public.board_comments from public, anon, authenticated;
grant all on table public.board_posts to service_role;
grant all on table public.board_comments to service_role;

-- 5) 트리거: 게시글 updated_at
drop trigger if exists board_posts_touch_updated_at on public.board_posts;
create trigger board_posts_touch_updated_at
  before update on public.board_posts
  for each row execute function public.board_touch_updated_at();

-- 6) 트리거: 댓글 추가/복구 시 +1, 삭제 시 -1 → comments_count 원자적 유지
create or replace function public.board_sync_comments_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.is_deleted = false then
      update public.board_posts
         set comments_count = comments_count + 1
       where id = new.post_id;
    end if;
  elsif tg_op = 'UPDATE' then
    if old.is_deleted = false and new.is_deleted = true then
      update public.board_posts
         set comments_count = greatest(0, comments_count - 1)
       where id = new.post_id;
    elsif old.is_deleted = true and new.is_deleted = false then
      update public.board_posts
         set comments_count = comments_count + 1
       where id = new.post_id;
    end if;
  elsif tg_op = 'DELETE' then
    if old.is_deleted = false then
      update public.board_posts
         set comments_count = greatest(0, comments_count - 1)
       where id = old.post_id;
    end if;
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists board_comments_sync_count on public.board_comments;
create trigger board_comments_sync_count
  after insert or update of is_deleted or delete on public.board_comments
  for each row execute function public.board_sync_comments_count();

-- 7) 조회수 +1 RPC (원자적 · service_role 전용)
create or replace function public.board_increment_views(p_post_id uuid)
returns integer
language sql
volatile
security definer
set search_path = public
as $$
  update public.board_posts
     set views = views + 1
   where id = p_post_id
     and is_deleted = false
  returning views;
$$;

revoke all on function public.board_increment_views(uuid) from public, anon, authenticated;
grant execute on function public.board_increment_views(uuid) to service_role;
revoke all on function public.board_sync_comments_count() from public, anon, authenticated;
revoke all on function public.board_touch_updated_at() from public, anon, authenticated;

-- 8) 초기 고정 관리자 공지 1건 (이미 있으면 건너뜀 — 백필/재실행 안전)
insert into public.board_posts (author_id, author_nickname, is_admin, tag, is_notice, title, body)
select
  null,
  '관리자',
  true,
  'notice',
  true,
  '2027학년도 공고 업데이트 · 소통 게시판 열었어요',
  E'수업모아 소통 게시판을 열었어요.\n\n• 공지 — 수업모아 업데이트와 운영 안내\n• 질문·정보 — 궁금한 점, 강사 활동에 도움이 되는 정보\n• 대강·양도 — 대강 구함, 수업 양도·인수\n• 자유 — 편하게 나누는 이야기\n\n서로 존중하는 말로 소통해 주세요. 개인정보(연락처·실명·계좌 등)는 글에 남기지 마세요.'
where not exists (
  select 1
    from public.board_posts
   where tag = 'notice'
     and is_notice = true
     and is_admin = true
     and title = '2027학년도 공고 업데이트 · 소통 게시판 열었어요'
);

-- 9) 관리자 표시 이름 변경 백필 (2026-12-27: '도도' → '관리자')
--    이미 있던 관리자 글·댓글만 바꾼다. 일반 회원 행은 건드리지 않음(멱등).
update public.board_posts
   set author_nickname = '관리자'
 where is_admin = true
   and author_nickname = '도도';
update public.board_comments
   set author_nickname = '관리자'
 where is_admin = true
   and author_nickname = '도도';

-- 검증용(선택): 실행 후 아래를 따로 조회해 확인
-- select count(*) from public.board_posts;                 -- 1 (초기 공지)
-- select relname, relrowsecurity from pg_class where relname in ('board_posts','board_comments');  -- 둘 다 true
-- select tablename, policyname from pg_policies where tablename in ('board_posts','board_comments'); -- 0건
-- select indexname from pg_indexes where tablename in ('board_posts','board_comments');
-- select tgname from pg_trigger where tgrelid in ('public.board_posts'::regclass, 'public.board_comments'::regclass) and not tgisinternal;
