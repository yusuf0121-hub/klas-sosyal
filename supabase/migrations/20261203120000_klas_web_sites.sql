begin;

alter table public.profiles
  add column if not exists is_vip boolean not null default false;

create table if not exists public.klas_web_sites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Yeni web sitesi',
  slug text not null,
  suffix text not null check (suffix in ('kls', 'site', 'game', 'blog', 'dev', 'tech')),
  document jsonb not null default '{"title":"Yeni web sitesi","theme":"minimal","blocks":[]}'::jsonb,
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint klas_web_sites_slug_check check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 2 and 48),
  constraint klas_web_sites_document_check check (jsonb_typeof(document) = 'object' and octet_length(document::text) <= 262144),
  constraint klas_web_sites_address_unique unique (slug, suffix)
);

create index if not exists klas_web_sites_published_updated_idx
  on public.klas_web_sites (published, updated_at desc);
create index if not exists klas_web_sites_owner_updated_idx
  on public.klas_web_sites (user_id, updated_at desc);

alter table public.klas_web_sites enable row level security;
revoke all on public.klas_web_sites from public, anon, authenticated;
grant select on public.klas_web_sites to anon, authenticated;

drop policy if exists klas_web_sites_select_visible on public.klas_web_sites;
create policy klas_web_sites_select_visible
  on public.klas_web_sites for select to authenticated
  using (auth.uid() = user_id or published = true);

drop policy if exists klas_web_sites_select_published_public on public.klas_web_sites;
create policy klas_web_sites_select_published_public
  on public.klas_web_sites for select to anon
  using (published = true);

create or replace function public.prevent_self_vip_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null
     and auth.uid() = old.id
     and new.is_vip is distinct from old.is_vip then
    raise exception 'VIP status cannot be changed by the profile owner';
  end if;
  return new;
end;
$$;

revoke all on function public.prevent_self_vip_change() from public, anon, authenticated;
drop trigger if exists profiles_prevent_self_vip_change on public.profiles;
create trigger profiles_prevent_self_vip_change
before update of is_vip on public.profiles
for each row execute function public.prevent_self_vip_change();

create or replace function public.save_klas_web_site(
  p_site_id uuid,
  p_title text,
  p_slug text,
  p_suffix text,
  p_document jsonb,
  p_published boolean
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_is_vip boolean := false;
  v_site public.klas_web_sites%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if p_title is null or char_length(btrim(p_title)) not between 1 and 64 then
    raise exception 'Site title must contain 1 to 64 characters';
  end if;
  if p_slug is null or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(p_slug) not between 2 and 48 then
    raise exception 'Invalid Klas Web alias';
  end if;
  if p_suffix is null or p_suffix not in ('kls', 'site', 'game', 'blog', 'dev', 'tech') then
    raise exception 'Unsupported Klas Web alias suffix';
  end if;
  if p_document is null or jsonb_typeof(p_document) <> 'object' or octet_length(p_document::text) > 262144 then
    raise exception 'Invalid or oversized site document';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user_id::text, 0));

  select coalesce(p.is_vip, false)
    into v_is_vip
    from public.profiles as p
    where p.id = v_user_id;

  if not v_is_vip and p_suffix not in ('kls', 'site') then
    if p_site_id is null or not exists (
      select 1 from public.klas_web_sites as s
      where s.id = p_site_id and s.user_id = v_user_id and s.suffix = p_suffix
    ) then
      raise exception 'VIP access is required for this Klas Web alias suffix';
    end if;
  end if;

  if p_site_id is null then
    if not v_is_vip and exists (
      select 1 from public.klas_web_sites as s where s.user_id = v_user_id
    ) then
      raise exception 'VIP access is required for additional Klas Web aliases';
    end if;
    insert into public.klas_web_sites (user_id, title, slug, suffix, document, published)
    values (v_user_id, btrim(p_title), p_slug, p_suffix, p_document, coalesce(p_published, false))
    returning * into v_site;
  else
    update public.klas_web_sites as s
      set title = btrim(p_title), slug = p_slug, suffix = p_suffix,
          document = p_document, published = coalesce(p_published, false), updated_at = now()
      where s.id = p_site_id and s.user_id = v_user_id
      returning * into v_site;
    if not found then
      raise exception 'Klas Web site not found';
    end if;
  end if;

  return jsonb_build_object(
    'id', v_site.id,
    'user_id', v_site.user_id,
    'title', v_site.title,
    'slug', v_site.slug,
    'suffix', v_site.suffix,
    'document', v_site.document,
    'published', v_site.published,
    'created_at', v_site.created_at,
    'updated_at', v_site.updated_at,
    'is_vip', v_is_vip
  );
end;
$$;

revoke all on function public.save_klas_web_site(uuid, text, text, text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.save_klas_web_site(uuid, text, text, text, jsonb, boolean) to authenticated;

create table if not exists public.klas_web_bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  url text not null check (char_length(url) between 1 and 2048),
  title text not null default 'Kaydedilen site' check (char_length(title) between 1 and 160),
  created_at timestamptz not null default now(),
  constraint klas_web_bookmarks_user_url_unique unique (user_id, url)
);
alter table public.klas_web_bookmarks enable row level security;
revoke all on public.klas_web_bookmarks from public, anon, authenticated;
grant select, insert, delete on public.klas_web_bookmarks to authenticated;
drop policy if exists klas_web_bookmarks_owner_all on public.klas_web_bookmarks;
create policy klas_web_bookmarks_owner_all
  on public.klas_web_bookmarks for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not exists public.klas_web_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  url text not null check (char_length(url) between 1 and 2048),
  title text not null default 'Ziyaret edilen site' check (char_length(title) between 1 and 160),
  visited_at timestamptz not null default now()
);
create index if not exists klas_web_history_owner_visited_idx
  on public.klas_web_history (user_id, visited_at desc);
alter table public.klas_web_history enable row level security;
revoke all on public.klas_web_history from public, anon, authenticated;
grant select, insert, delete on public.klas_web_history to authenticated;
drop policy if exists klas_web_history_owner_all on public.klas_web_history;
create policy klas_web_history_owner_all
  on public.klas_web_history for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

commit;
