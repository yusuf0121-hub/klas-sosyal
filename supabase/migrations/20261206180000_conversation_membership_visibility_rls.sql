begin;
create or replace function public.can_read_conversation_members(p_conversation_id uuid)
returns boolean language sql security definer set search_path = '' stable as $$
  select exists (select 1 from public.conversation_members cm where cm.conversation_id = p_conversation_id and cm.user_id = auth.uid());
$$;
revoke all on function public.can_read_conversation_members(uuid) from public, anon, authenticated;
grant execute on function public.can_read_conversation_members(uuid) to authenticated;
create or replace function public.can_read_conversation(p_conversation_id uuid)
returns boolean language sql security definer set search_path = '' stable as $$
  select exists (select 1 from public.conversation_members cm where cm.conversation_id = p_conversation_id and cm.user_id = auth.uid());
$$;
revoke all on function public.can_read_conversation(uuid) from public, anon, authenticated;
grant execute on function public.can_read_conversation(uuid) to authenticated;
alter table public.conversations enable row level security;
grant select on public.conversations to authenticated;
drop policy if exists conversations_member_read on public.conversations;
create policy conversations_member_read on public.conversations for select to authenticated using (public.can_read_conversation(id));
grant select on public.conversation_members to authenticated;
drop policy if exists conversation_members_self on public.conversation_members;
create policy conversation_members_read_member_conversations on public.conversation_members for select to authenticated using (public.can_read_conversation_members(conversation_id));
commit;
