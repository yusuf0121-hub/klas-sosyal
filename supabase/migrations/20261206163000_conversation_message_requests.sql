begin;
create table if not exists public.conversation_requests (
  conversation_id uuid primary key references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','rejected')),
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);
alter table public.conversation_requests enable row level security;
grant select, insert on public.conversation_requests to authenticated;
grant update (status) on public.conversation_requests to authenticated;
drop policy if exists conversation_requests_participant_read on public.conversation_requests;
create policy conversation_requests_participant_read on public.conversation_requests for select to authenticated using (auth.uid() = sender_id or auth.uid() = recipient_id);
drop policy if exists conversation_requests_member_insert on public.conversation_requests;
create policy conversation_requests_member_insert on public.conversation_requests for insert to authenticated with check (auth.uid() = sender_id and exists (select 1 from public.conversation_members cm where cm.conversation_id = conversation_requests.conversation_id and cm.user_id = sender_id) and exists (select 1 from public.conversation_members cm where cm.conversation_id = conversation_requests.conversation_id and cm.user_id = recipient_id));
drop policy if exists conversation_requests_recipient_update on public.conversation_requests;
create policy conversation_requests_recipient_update on public.conversation_requests for update to authenticated using (auth.uid() = recipient_id and status = 'pending') with check (auth.uid() = recipient_id and status in ('accepted','rejected'));
drop policy if exists messages_members on public.messages;
create policy messages_members on public.messages for select to authenticated using (exists (select 1 from public.conversation_members cm where cm.conversation_id = messages.conversation_id and cm.user_id = auth.uid()) and (scheduled_at is null or scheduled_at <= now()) and not exists (select 1 from public.conversation_requests cr where cr.conversation_id = messages.conversation_id and cr.status <> 'accepted' and cr.sender_id <> auth.uid()));
drop policy if exists messages_insert_self on public.messages;
create policy messages_insert_self on public.messages for insert to authenticated with check (auth.uid() = sender_id and exists (select 1 from public.conversation_members cm where cm.conversation_id = messages.conversation_id and cm.user_id = auth.uid()) and not exists (select 1 from public.conversation_requests cr where cr.conversation_id = messages.conversation_id and cr.status <> 'accepted' and cr.sender_id <> auth.uid()));
drop policy if exists messages_mark_read on public.messages;
create policy messages_mark_read on public.messages for update to authenticated using (sender_id <> auth.uid() and exists (select 1 from public.conversation_members cm where cm.conversation_id = messages.conversation_id and cm.user_id = auth.uid()) and not exists (select 1 from public.conversation_requests cr where cr.conversation_id = messages.conversation_id and cr.status <> 'accepted' and cr.sender_id <> auth.uid())) with check (sender_id <> auth.uid() and exists (select 1 from public.conversation_members cm where cm.conversation_id = messages.conversation_id and cm.user_id = auth.uid()) and not exists (select 1 from public.conversation_requests cr where cr.conversation_id = messages.conversation_id and cr.status <> 'accepted' and cr.sender_id <> auth.uid()));
commit;
