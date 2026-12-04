alter table public.profiles
  add column if not exists profile_frame text not null default 'normal',
  add column if not exists profile_animations boolean not null default true,
  add column if not exists last_post_at timestamptz;

alter table public.profiles
  drop constraint if exists profiles_profile_frame_check;
alter table public.profiles
  add constraint profiles_profile_frame_check
  check (profile_frame in ('normal', 'gold', 'silver', 'rose-gold', 'midnight'));

update public.profiles as profile
set last_post_at = latest.created_at
from (
  select user_id, max(created_at) as created_at
  from public.posts
  group by user_id
) as latest
where latest.user_id = profile.id
  and profile.last_post_at is null;

create or replace function public.update_profile_last_post_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles
  set last_post_at = new.created_at
  where id = new.user_id;
  return new;
end;
$$;

drop trigger if exists posts_update_profile_last_post_at on public.posts;
create trigger posts_update_profile_last_post_at
  after insert on public.posts
  for each row execute function public.update_profile_last_post_at();
