begin;

alter table public.conversations add column if not exists type text not null default 'dm';
alter table public.conversations add column if not exists name text;
alter table public.conversations add column if not exists avatar_url text;
alter table public.conversations add column if not exists created_by uuid references public.profiles(id) on delete set null;
alter table public.messages add column if not exists image_url text;
alter table public.messages add column if not exists video_url text;

create table if not exists public.likes (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (post_id, user_id)
);
alter table public.likes enable row level security;
grant select, insert, delete on public.likes to authenticated;
drop policy if exists likes_read_authenticated on public.likes;
create policy likes_read_authenticated on public.likes for select to authenticated using (true);
drop policy if exists likes_insert_own on public.likes;
create policy likes_insert_own on public.likes for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists likes_delete_own on public.likes;
create policy likes_delete_own on public.likes for delete to authenticated using (auth.uid() = user_id);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in ('like','comment','follow','message','mention','system')),
  post_id uuid references public.posts(id) on delete cascade,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.notifications enable row level security;
grant select, update on public.notifications to authenticated;
drop policy if exists notifications_read_own on public.notifications;
create policy notifications_read_own on public.notifications for select to authenticated using (auth.uid() = user_id);
drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create or replace function public.notify_social_event()
returns trigger language plpgsql security definer set search_path = '' as $$
declare recipient uuid; actor uuid; related_post uuid; notification_type text;
begin
  if TG_TABLE_NAME = 'likes' then
    select p.user_id into recipient from public.posts p where p.id = NEW.post_id;
    actor := NEW.user_id; related_post := NEW.post_id; notification_type := 'like';
  elsif TG_TABLE_NAME = 'comments' then
    select p.user_id into recipient from public.posts p where p.id = NEW.post_id;
    actor := NEW.user_id; related_post := NEW.post_id; notification_type := 'comment';
  else
    recipient := NEW.following_id; actor := NEW.follower_id; notification_type := 'follow';
  end if;
  if recipient is not null and recipient <> actor then
    insert into public.notifications(user_id, actor_id, type, post_id) values (recipient, actor, notification_type, related_post);
  end if;
  return NEW;
end;
$$;
drop trigger if exists notify_like_event on public.likes;
create trigger notify_like_event after insert on public.likes for each row execute function public.notify_social_event();
drop trigger if exists notify_comment_event on public.comments;
create trigger notify_comment_event after insert on public.comments for each row execute function public.notify_social_event();
drop trigger if exists notify_follow_event on public.follows;
create trigger notify_follow_event after insert on public.follows for each row execute function public.notify_social_event();

create table if not exists public.saved_post_collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  created_at timestamptz not null default now(),
  unique (user_id, name)
);
create table if not exists public.saved_posts (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  collection_id uuid references public.saved_post_collections(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (post_id, user_id)
);
alter table public.saved_posts add column if not exists collection_id uuid references public.saved_post_collections(id) on delete set null;
alter table public.saved_post_collections enable row level security;
alter table public.saved_posts enable row level security;
grant select, insert, update, delete on public.saved_post_collections to authenticated;
grant select, insert, update, delete on public.saved_posts to authenticated;
drop policy if exists saved_collections_own on public.saved_post_collections;
create policy saved_collections_own on public.saved_post_collections for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists saved_posts_own on public.saved_posts;
create policy saved_posts_own on public.saved_posts for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.hidden_posts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
alter table public.hidden_posts enable row level security;
grant select, insert, delete on public.hidden_posts to authenticated;
drop policy if exists hidden_posts_own on public.hidden_posts;
create policy hidden_posts_own on public.hidden_posts for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.user_feed_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  following_only boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.user_feed_preferences enable row level security;
grant select, insert, update on public.user_feed_preferences to authenticated;
drop policy if exists user_feed_preferences_own on public.user_feed_preferences;
create policy user_feed_preferences_own on public.user_feed_preferences for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.conversation_preferences (
  user_id uuid not null references public.profiles(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  is_pinned boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, conversation_id)
);
alter table public.conversation_preferences enable row level security;
grant select, insert, update, delete on public.conversation_preferences to authenticated;
drop policy if exists conversation_preferences_own on public.conversation_preferences;
create policy conversation_preferences_own on public.conversation_preferences for all to authenticated using (auth.uid() = user_id and exists (select 1 from public.conversation_members cm where cm.conversation_id = conversation_id and cm.user_id = auth.uid())) with check (auth.uid() = user_id and exists (select 1 from public.conversation_members cm where cm.conversation_id = conversation_id and cm.user_id = auth.uid()));

grant update (read_at) on public.messages to authenticated;
drop policy if exists messages_mark_read on public.messages;
create policy messages_mark_read on public.messages for update to authenticated using (sender_id <> auth.uid() and exists (select 1 from public.conversation_members cm where cm.conversation_id = messages.conversation_id and cm.user_id = auth.uid())) with check (sender_id <> auth.uid() and exists (select 1 from public.conversation_members cm where cm.conversation_id = messages.conversation_id and cm.user_id = auth.uid()));

commit;
