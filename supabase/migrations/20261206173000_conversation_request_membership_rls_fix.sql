begin;
create or replace function public.can_start_conversation_request(p_conversation_id uuid, p_sender_id uuid, p_recipient_id uuid)
returns boolean language sql security definer set search_path = '' stable as $$
  select auth.uid() = p_sender_id and p_sender_id <> p_recipient_id
    and exists (select 1 from public.conversation_members cm where cm.conversation_id = p_conversation_id and cm.user_id = p_sender_id)
    and exists (select 1 from public.conversation_members cm where cm.conversation_id = p_conversation_id and cm.user_id = p_recipient_id);
$$;
revoke all on function public.can_start_conversation_request(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.can_start_conversation_request(uuid, uuid, uuid) to authenticated;
drop policy if exists conversation_requests_member_insert on public.conversation_requests;
create policy conversation_requests_member_insert on public.conversation_requests for insert to authenticated with check (public.can_start_conversation_request(conversation_id, sender_id, recipient_id));
revoke all on function public.notify_social_event() from public, anon, authenticated;
commit;
