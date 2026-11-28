revoke update on table public.profiles from authenticated;
grant update (profile_frame, profile_animations, display_name, username, avatar_url, cover_url) on table public.profiles to authenticated;
