-- VTP Memories – lược đồ dữ liệu
-- Quy ước: thời điểm tạo/sửa/xóa do máy khách ghi (mili-giây), "seq" và "rev" do máy chủ cấp để đồng bộ.
create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

create sequence if not exists public.vtp_seq;

create table public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Chuyện nhà mình',
  created_at timestamptz not null default now()
);
create table public.members (
  family_id uuid not null references public.families on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null check (role in ('owner','editor','family')),
  display_name text not null default '',
  email text not null default '',
  created_at timestamptz not null default now(),
  primary key (family_id, user_id)
);
create unique index members_one_family on public.members (user_id);
create table public.invites (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families on delete cascade,
  email text not null check (email = lower(email)),
  role text not null check (role in ('editor','family')),
  created_at timestamptz not null default now(),
  unique (family_id, email)
);
create table public.sync_ticks (
  family_id uuid primary key references public.families on delete cascade,
  seq bigint not null default 0,
  at timestamptz not null default now()
);

create table private.base (
  id text primary key,
  family_id uuid not null,
  created_by uuid,
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  rev integer not null default 1,
  seq bigint not null default 0
);

create table public.people (like private.base including all, name text not null, relation text, avatar_photo_id text);
create table public.children (like private.base including all, name text not null, nickname text, birth_date text not null default '', birth_time text, avatar_photo_id text);
create table public.events (like private.base including all, title text not null default '', confirmed boolean not null default false, start_at text not null default '', end_at text not null default '', place text, note text);
create table public.photos (like private.base including all,
  sha256 text not null, phash text not null default '', w integer not null, h integer not null, mime text not null, kind text not null check (kind in ('image','video')),
  bytes bigint not null, taken_at text not null default '', taken_source text not null default 'unknown', taken_guessed boolean not null default true, tz_offset integer,
  favorite boolean not null default false, focal_x real not null default 0.5, focal_y real not null default 0.42, focal_set boolean,
  event_id text, place text, caption text, people_ids text[] not null default '{}', tags text[] not null default '{}', duration_sec real, variants text[] not null default '{}');
-- Dữ liệu nhạy cảm (GPS, tên file, máy ảnh) nằm riêng, không đi kèm bản chia sẻ.
create table public.photo_meta (like private.base including all, file_name text not null default '', folder_path text not null default '', file_mtime bigint, camera text, lens text, lat double precision, lng double precision);
create table public.albums (like private.base including all,
  title text not null, parent_id text, kind text not null default 'album', cover_photo_id text, start_date text, end_date text, place text, participants text,
  description text, intro text, journal text, outro text, template_id text not null default 'little-family',
  privacy text not null default 'private' check (privacy in ('private','family','link','link_pin','public')),
  "order" double precision not null default 0, status text not null default 'draft' check (status in ('draft','published')),
  favorite boolean not null default false, hidden boolean not null default false, sort_mode text not null default 'time', child_id text, tags text[] not null default '{}');
create table public.album_photos (like private.base including all, album_id text not null, photo_id text not null, "order" double precision not null default 0);
create table public.milestones (like private.base including all, child_id text not null, title text not null, date text not null, note text, photo_id text);
create table public.letters (like private.base including all, child_id text, "from" text not null default '', "to" text not null default '', title text not null default '', body text not null default '', written_at text not null default '', open_at text, photo_ids text[] not null default '{}');
create table public.drafts (like private.base including all, target_kind text not null, target_id text, field text not null default '', text text not null default '', tone text not null default '', source text not null default 'template', status text not null default 'draft');
create table public.board_items (like private.base including all, board text not null default '', kind text not null, title text not null default '', url text, template_id text, photo_id text, note text);
create table public.books (like private.base including all, album_id text not null, title text not null default '', template_id text not null, pages jsonb not null default '[]');
create table public.user_templates (like private.base including all, name text not null, page jsonb not null);

create index on public.album_photos (album_id);
create index on public.album_photos (photo_id);
create index on public.photos (family_id, sha256);
create index on public.photos (event_id);
create index on public.books (album_id);

create table public.share_links (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  label text not null default '',
  album_ids text[] not null default '{}',
  has_pin boolean not null default false,
  expires_at timestamptz,
  revoked_at timestamptz,
  allow_download boolean not null default false,
  allow_comments boolean not null default false,
  allow_reactions boolean not null default true,
  allow_upload boolean not null default false,
  created_at timestamptz not null default now()
);
-- Không có policy nào: chỉ hàm phía máy chủ đọc được.
create table public.share_secrets (link_id uuid primary key references public.share_links on delete cascade, pin_hash text not null);
create table public.pin_attempts (id bigserial primary key, link_id uuid not null references public.share_links on delete cascade, who text not null, ok boolean not null, at timestamptz not null default now());
create index on public.pin_attempts (link_id, at);

create table public.comments (
  id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families on delete cascade,
  album_id text not null, photo_id text, link_id uuid references public.share_links on delete set null, user_id uuid,
  author text not null check (length(author) between 1 and 60), body text not null check (length(body) between 1 and 1000), created_at timestamptz not null default now());
create table public.reactions (
  family_id uuid not null references public.families on delete cascade, photo_id text not null, visitor text not null check (length(visitor) between 8 and 64),
  created_at timestamptz not null default now(), primary key (photo_id, visitor));
create table public.contributions (
  id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families on delete cascade, link_id uuid references public.share_links on delete set null,
  album_id text not null, path text not null unique, file_name text not null, author text not null default '', status text not null default 'pending' check (status in ('pending','approved','rejected')), created_at timestamptz not null default now());
create table public.tv_sessions (
  id uuid primary key default gen_random_uuid(), code text not null, secret_hash text not null, channel text not null default encode(extensions.gen_random_bytes(16), 'hex'),
  link_id uuid references public.share_links on delete cascade, expires_at timestamptz not null default now() + interval '10 minutes', created_at timestamptz not null default now());
create index on public.tv_sessions (code);
create table public.rate_hits (key text not null, at timestamptz not null default now());
create index on public.rate_hits (key, at);
