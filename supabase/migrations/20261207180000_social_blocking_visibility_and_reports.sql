begin;

create table if not exists public.user_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  target_user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, target_user_id),
  check (user_id <> target_user_id)
);
create table if not exists public.user_mutes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  target_user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, target_user_id),
  check (user_id <> target_user_id)
);
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid references public.posts(id) on delete set null,
  reported_user_id uuid references public.profiles(id) on delete set null,
  reason text not null check (char_length(btrim(reason)) between 1 and 2000),
  status text not null default 'pending' check (status in ('pending', 'reviewed', 'resolved', 'dismissed')),
  created_at timestamptz not null default now()
);

-- Older installations used target_user_id for user reports.
alter table public.reports add column if not exists reported_user_id uuid references public.profiles(id) on delete set null;
alter table public.reports drop constraint if exists reports_has_target;
alter table public.reports drop constraint if exists reports_check;
alter table public.user_blocks drop constraint if exists user_blocks_target_user_id_fkey;
alter table public.user_blocks add constraint user_blocks_target_user_id_fkey foreign key (target_user_id) references public.profiles(id) on delete cascade;
alter table public.user_mutes drop constraint if exists user_mutes_target_user_id_fkey;
alter table public.user_mutes add constraint user_mutes_target_user_id_fkey foreign key (target_user_id) references public.profiles(id) on delete cascade;

alter table public.user_blocks enable row level security;
alter table public.user_mutes enable row level security;
alter table public.reports enable row level security;
grant select, insert, delete on public.user_blocks, public.user_mutes to authenticated;
grant select, insert on public.reports to authenticated;

drop policy if exists "Users manage their blocks" on public.user_blocks;
drop policy if exists "Users manage their mutes" on public.user_mutes;
drop policy if exists user_blocks_self_manage on public.user_blocks;
create policy user_blocks_self_manage on public.user_blocks for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and target_user_id <> auth.uid());
drop policy if exists user_mutes_self_manage on public.user_mutes;
create policy user_mutes_self_manage on public.user_mutes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and target_user_id <> auth.uid());
drop policy if exists "Users create reports" on public.reports;
drop policy if exists insert_own_reports on public.reports;
drop policy if exists reports_insert_self on public.reports;
create policy reports_insert_self on public.reports for insert to authenticated
  with check (reporter_id = auth.uid() and char_length(btrim(reason)) between 1 and 2000);
drop policy if exists reports_read_own on public.reports;
create policy reports_read_own on public.reports for select to authenticated using (reporter_id = auth.uid());

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.is_user_blocked(p_other_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_other_user_id is not null
    and auth.uid() is not null
    and exists (
      select 1 from public.user_blocks b
      where (b.user_id = auth.uid() and b.target_user_id = p_other_user_id)
         or (b.user_id = p_other_user_id and b.target_user_id = auth.uid())
    );
$$;
revoke all on function private.is_user_blocked(uuid) from public, anon;
grant execute on function private.is_user_blocked(uuid) to authenticated;

create or replace function private.is_blocked_dm(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.conversations c
    join public.conversation_members self_member on self_member.conversation_id = c.id and self_member.user_id = auth.uid()
    join public.conversation_members other_member on other_member.conversation_id = c.id and other_member.user_id <> auth.uid()
    where c.id = p_conversation_id and c.type = 'dm'
      and private.is_user_blocked(other_member.user_id)
  );
$$;
revoke all on function private.is_blocked_dm(uuid) from public, anon;
grant execute on function private.is_blocked_dm(uuid) to authenticated;

-- Restrictive policies preserve existing access rules while enforcing blocks.
drop policy if exists profiles_block_visibility on public.profiles;
create policy profiles_block_visibility on public.profiles as restrictive for select to authenticated
  using (not private.is_user_blocked(id));
drop policy if exists posts_block_visibility on public.posts;
create policy posts_block_visibility on public.posts as restrictive for select to authenticated
  using (not private.is_user_blocked(user_id));
drop policy if exists comments_block_visibility on public.comments;
create policy comments_block_visibility on public.comments as restrictive for select to authenticated
  using (not private.is_user_blocked(user_id));
drop policy if exists stories_block_visibility on public.stories;
create policy stories_block_visibility on public.stories as restrictive for select to authenticated
  using (not private.is_user_blocked(user_id));
drop policy if exists notifications_block_visibility on public.notifications;
create policy notifications_block_visibility on public.notifications as restrictive for select to authenticated
  using (not private.is_user_blocked(actor_id));
drop policy if exists messages_block_visibility on public.messages;
create policy messages_block_visibility on public.messages as restrictive for select to authenticated
  using (not private.is_blocked_dm(conversation_id));
drop policy if exists messages_block_insert on public.messages;
create policy messages_block_insert on public.messages as restrictive for insert to authenticated
  with check (not private.is_blocked_dm(conversation_id));
drop policy if exists messages_block_update on public.messages;
create policy messages_block_update on public.messages as restrictive for update to authenticated
  using (not private.is_blocked_dm(conversation_id)) with check (not private.is_blocked_dm(conversation_id));
drop policy if exists conversation_requests_block_guard on public.conversation_requests;
create policy conversation_requests_block_guard on public.conversation_requests as restrictive for all to authenticated
  using (not private.is_blocked_dm(conversation_id)) with check (not private.is_blocked_dm(conversation_id));

create index if not exists user_blocks_target_user_idx on public.user_blocks(target_user_id, user_id);
create index if not exists user_mutes_target_user_idx on public.user_mutes(target_user_id, user_id);
create index if not exists reports_status_created_at_idx on public.reports(status, created_at desc);

commit;
