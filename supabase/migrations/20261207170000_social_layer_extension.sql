begin;

alter table public.stories
  add column if not exists privacy text not null default 'contacts',
  add column if not exists excluded_user_ids uuid[] not null default '{}',
  add column if not exists background_color text not null default '#17324d',
  add column if not exists font_family text not null default 'sans-serif',
  add column if not exists media_type text not null default 'text',
  add column if not exists video_duration_seconds integer;

alter table public.stories drop constraint if exists stories_privacy_check;
alter table public.stories add constraint stories_privacy_check check (privacy in ('everyone', 'contacts', 'exclude_selected'));
alter table public.stories drop constraint if exists stories_media_type_check;
alter table public.stories add constraint stories_media_type_check check (media_type in ('text', 'image', 'video'));
alter table public.stories drop constraint if exists stories_video_duration_check;
alter table public.stories add constraint stories_video_duration_check check (video_duration_seconds is null or video_duration_seconds between 1 and 30);

create table if not exists public.story_views (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.stories(id) on delete cascade,
  viewer_id uuid not null references auth.users(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  unique (story_id, viewer_id)
);
create table if not exists public.story_reactions (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.stories(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reaction text not null check (reaction in ('❤️', '👏', '😂', '🔥')),
  created_at timestamptz not null default now(),
  unique (story_id, user_id)
);
create table if not exists public.story_replies (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.stories(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 500),
  created_at timestamptz not null default now()
);
alter table public.story_views enable row level security;
alter table public.story_reactions enable row level security;
alter table public.story_replies enable row level security;
grant select, insert, delete on public.story_views to authenticated;
grant select, insert, update, delete on public.story_reactions to authenticated;
grant select, insert on public.story_replies to authenticated;

drop policy if exists stories_read_active on public.stories;
create policy stories_read_active on public.stories for select to authenticated using (
  expires_at > now() and (
    user_id = auth.uid()
    or privacy = 'everyone'
    or (privacy = 'contacts' and exists (
      select 1 from public.follows f where f.follower_id = auth.uid() and f.following_id = stories.user_id
    ))
    or (privacy = 'exclude_selected' and not (auth.uid() = any(excluded_user_ids)))
  )
);
drop policy if exists story_views_select_owner_or_viewer on public.story_views;
create policy story_views_select_owner_or_viewer on public.story_views for select to authenticated using (
  viewer_id = auth.uid() or exists (select 1 from public.stories s where s.id = story_id and s.user_id = auth.uid())
);
drop policy if exists story_views_insert_self on public.story_views;
create policy story_views_insert_self on public.story_views for insert to authenticated with check (
  viewer_id = auth.uid() and exists (select 1 from public.stories s where s.id = story_id and s.user_id <> auth.uid() and s.expires_at > now())
);
drop policy if exists story_views_delete_self on public.story_views;
create policy story_views_delete_self on public.story_views for delete to authenticated using (viewer_id = auth.uid());
drop policy if exists story_reactions_select_visible on public.story_reactions;
create policy story_reactions_select_visible on public.story_reactions for select to authenticated using (
  exists (select 1 from public.stories s where s.id = story_id and s.expires_at > now())
);
drop policy if exists story_reactions_insert_self on public.story_reactions;
create policy story_reactions_insert_self on public.story_reactions for insert to authenticated with check (
  user_id = auth.uid() and exists (select 1 from public.stories s where s.id = story_id and s.user_id <> auth.uid() and s.expires_at > now())
);
drop policy if exists story_reactions_update_self on public.story_reactions;
create policy story_reactions_update_self on public.story_reactions for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists story_reactions_delete_self on public.story_reactions;
create policy story_reactions_delete_self on public.story_reactions for delete to authenticated using (user_id = auth.uid());
drop policy if exists story_replies_select_author_or_owner on public.story_replies;
create policy story_replies_select_author_or_owner on public.story_replies for select to authenticated using (
  user_id = auth.uid() or exists (select 1 from public.stories s where s.id = story_id and s.user_id = auth.uid())
);
drop policy if exists story_replies_insert_self on public.story_replies;
create policy story_replies_insert_self on public.story_replies for insert to authenticated with check (
  user_id = auth.uid() and exists (select 1 from public.stories s where s.id = story_id and s.user_id <> auth.uid() and s.expires_at > now())
);

create table if not exists public.communities (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  description text not null default '' check (char_length(description) <= 500),
  rules text not null default '' check (char_length(rules) <= 3000),
  notifications_announcements_only boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.community_members (
  community_id uuid not null references public.communities(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  status text not null default 'pending' check (status in ('pending', 'approved')),
  joined_at timestamptz not null default now(),
  primary key (community_id, user_id)
);
create table if not exists public.community_groups (
  community_id uuid not null references public.communities(id) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  added_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (community_id, group_id)
);
create table if not exists public.community_announcements (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 2000),
  created_at timestamptz not null default now()
);
create table if not exists public.group_join_requests (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  unique (group_id, user_id)
);
create table if not exists public.community_notification_preferences (
  community_id uuid not null references public.communities(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  announcements_only boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (community_id, user_id)
);

alter table public.communities enable row level security;
alter table public.community_members enable row level security;
alter table public.community_groups enable row level security;
alter table public.community_announcements enable row level security;
alter table public.group_join_requests enable row level security;
alter table public.community_notification_preferences enable row level security;
grant select, insert, update, delete on public.communities, public.community_members to authenticated;
grant select, insert, delete on public.community_groups, public.community_announcements to authenticated;
grant select, insert, update, delete on public.group_join_requests, public.community_notification_preferences to authenticated;

 drop policy if exists communities_read_authenticated on public.communities;
create policy communities_read_authenticated on public.communities for select to authenticated using (true);
drop policy if exists communities_insert_owner on public.communities;
create policy communities_insert_owner on public.communities for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists communities_update_owner on public.communities;
create policy communities_update_owner on public.communities for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists communities_delete_owner on public.communities;
create policy communities_delete_owner on public.communities for delete to authenticated using (owner_id = auth.uid());
drop policy if exists community_members_read_members on public.community_members;
create policy community_members_read_members on public.community_members for select to authenticated using (
  user_id = auth.uid() or exists (select 1 from public.communities c where c.id = community_members.community_id and c.owner_id = auth.uid())
);
drop policy if exists community_members_request_self on public.community_members;
create policy community_members_request_self on public.community_members for insert to authenticated with check (
  user_id = auth.uid() and role = 'member' and status = 'pending'
);
drop policy if exists community_members_owner_manage on public.community_members;
create policy community_members_owner_manage on public.community_members for update to authenticated using (
  exists (select 1 from public.communities c where c.id = community_members.community_id and c.owner_id = auth.uid())
) with check (
  role = 'member' and exists (select 1 from public.communities c where c.id = community_members.community_id and c.owner_id = auth.uid())
);
drop policy if exists community_members_leave_or_owner_delete on public.community_members;
create policy community_members_leave_or_owner_delete on public.community_members for delete to authenticated using (
  user_id = auth.uid() or exists (select 1 from public.communities c where c.id = community_members.community_id and c.owner_id = auth.uid())
);
drop policy if exists community_groups_read_members on public.community_groups;
create policy community_groups_read_members on public.community_groups for select to authenticated using (
  exists (select 1 from public.community_members m where m.community_id = community_groups.community_id and m.user_id = auth.uid() and m.status = 'approved')
  or exists (select 1 from public.communities c where c.id = community_groups.community_id and c.owner_id = auth.uid())
);
drop policy if exists community_groups_owner_manage on public.community_groups;
create policy community_groups_owner_manage on public.community_groups for insert to authenticated with check (
  added_by = auth.uid() and exists (select 1 from public.communities c where c.id = community_groups.community_id and c.owner_id = auth.uid())
);
drop policy if exists community_groups_owner_delete on public.community_groups;
create policy community_groups_owner_delete on public.community_groups for delete to authenticated using (
  exists (select 1 from public.communities c where c.id = community_groups.community_id and c.owner_id = auth.uid())
);
drop policy if exists community_announcements_read_members on public.community_announcements;
create policy community_announcements_read_members on public.community_announcements for select to authenticated using (
  exists (select 1 from public.community_members m where m.community_id = community_announcements.community_id and m.user_id = auth.uid() and m.status = 'approved')
  or exists (select 1 from public.communities c where c.id = community_announcements.community_id and c.owner_id = auth.uid())
);
drop policy if exists community_announcements_insert_owner on public.community_announcements;
create policy community_announcements_insert_owner on public.community_announcements for insert to authenticated with check (
  author_id = auth.uid() and exists (select 1 from public.communities c where c.id = community_announcements.community_id and c.owner_id = auth.uid())
);
drop policy if exists community_announcements_delete_owner on public.community_announcements;
create policy community_announcements_delete_owner on public.community_announcements for delete to authenticated using (
  exists (select 1 from public.communities c where c.id = community_announcements.community_id and c.owner_id = auth.uid())
);
drop policy if exists group_join_requests_read_participants on public.group_join_requests;
create policy group_join_requests_read_participants on public.group_join_requests for select to authenticated using (
  user_id = auth.uid() or exists (select 1 from public.groups g where g.id = group_join_requests.group_id and g.owner_id = auth.uid())
);
drop policy if exists group_join_requests_insert_self on public.group_join_requests;
create policy group_join_requests_insert_self on public.group_join_requests for insert to authenticated with check (
  user_id = auth.uid() and status = 'pending' and exists (select 1 from public.groups g where g.id = group_join_requests.group_id and g.privacy = 'private')
);
drop policy if exists group_join_requests_owner_decide on public.group_join_requests;
create policy group_join_requests_owner_decide on public.group_join_requests for update to authenticated using (
  exists (select 1 from public.groups g where g.id = group_join_requests.group_id and g.owner_id = auth.uid())
) with check (
  status in ('approved', 'rejected') and exists (select 1 from public.groups g where g.id = group_join_requests.group_id and g.owner_id = auth.uid())
);
drop policy if exists group_join_requests_delete_participants on public.group_join_requests;
create policy group_join_requests_delete_participants on public.group_join_requests for delete to authenticated using (
  user_id = auth.uid() or exists (select 1 from public.groups g where g.id = group_join_requests.group_id and g.owner_id = auth.uid())
);
drop policy if exists community_notification_preferences_self on public.community_notification_preferences;
create policy community_notification_preferences_self on public.community_notification_preferences for all to authenticated using (
  user_id = auth.uid() and exists (
    select 1 from public.community_members m where m.community_id = community_notification_preferences.community_id and m.user_id = auth.uid() and m.status = 'approved'
  )
) with check (
  user_id = auth.uid() and exists (
    select 1 from public.community_members m where m.community_id = community_notification_preferences.community_id and m.user_id = auth.uid() and m.status = 'approved'
  )
);

drop policy if exists group_members_self on public.group_members;
drop policy if exists group_members_read_member_or_owner on public.group_members;
create policy group_members_read_member_or_owner on public.group_members for select to authenticated using (
  user_id = auth.uid() or exists (select 1 from public.groups g where g.id = group_members.group_id and g.owner_id = auth.uid())
);
drop policy if exists group_members_insert_member_or_owner on public.group_members;
create policy group_members_insert_member_or_owner on public.group_members for insert to authenticated with check (
  (user_id = auth.uid() and role = 'member' and exists (select 1 from public.groups g where g.id = group_members.group_id and g.privacy = 'open'))
  or (role = 'owner' and exists (select 1 from public.groups g where g.id = group_members.group_id and g.owner_id = auth.uid()))
);
drop policy if exists group_members_delete_self_or_owner on public.group_members;
create policy group_members_delete_self_or_owner on public.group_members for delete to authenticated using (
  user_id = auth.uid() or exists (select 1 from public.groups g where g.id = group_members.group_id and g.owner_id = auth.uid())
);

commit;
