import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

type ProfilePresenceValue = {
  onlineUserIds: ReadonlySet<string>;
  flashingPostUserId: string | null;
};

const ProfilePresenceContext = createContext<ProfilePresenceValue>({
  onlineUserIds: new Set(),
  flashingPostUserId: null,
});

export function ProfilePresenceProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [onlineUserIds, setOnlineUserIds] = useState<ReadonlySet<string>>(new Set());
  const [flashingPostUserId, setFlashingPostUserId] = useState<string | null>(null);
  const flashTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    if (!user) {
      setOnlineUserIds(new Set());
      return;
    }

    const channel = supabase.channel('profile-presence', { config: { presence: { key: user.id } } });
    let active = true;
    let subscribed = false;
    const updatePresence = () => {
      if (!active) return;
      const state = channel.presenceState<{ user_id?: string }>();
      const ids = new Set<string>();
      for (const entries of Object.values(state)) {
        for (const entry of entries) {
          if (entry.user_id) ids.add(entry.user_id);
        }
      }
      setOnlineUserIds(ids);
    };

    channel.on('presence', { event: 'sync' }, updatePresence);
    channel.on('presence', { event: 'join' }, updatePresence);
    channel.on('presence', { event: 'leave' }, updatePresence);
    channel.subscribe((status) => {
      if (!active) return;
      subscribed = status === 'SUBSCRIBED';
      if (subscribed && document.visibilityState === 'visible') {
        void channel.track({ user_id: user.id, online: true });
      } else if (!subscribed) {
        setOnlineUserIds(new Set());
      }
    });

    const handleVisibility = () => {
      if (!subscribed) return;
      if (document.visibilityState === 'visible') {
        void channel.track({ user_id: user.id, online: true });
      } else {
        void channel.untrack();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      active = false;
      subscribed = false;
      document.removeEventListener('visibilitychange', handleVisibility);
      void supabase.removeChannel(channel);
    };
  }, [user]);

  useEffect(() => {
    const handleNewPost = (event: Event) => {
      const userId = (event as CustomEvent<{ userId?: string }>).detail?.userId;
      if (!userId) return;
      if (flashTimeoutRef.current !== null) window.clearTimeout(flashTimeoutRef.current);
      setFlashingPostUserId(userId);
      flashTimeoutRef.current = window.setTimeout(() => {
        setFlashingPostUserId((current) => current === userId ? null : current);
        flashTimeoutRef.current = null;
      }, 1800);
    };
    window.addEventListener('profile:new-post', handleNewPost);
    return () => {
      window.removeEventListener('profile:new-post', handleNewPost);
      if (flashTimeoutRef.current !== null) window.clearTimeout(flashTimeoutRef.current);
    };
  }, []);

  const value = useMemo(() => ({ onlineUserIds, flashingPostUserId }), [onlineUserIds, flashingPostUserId]);
  return <ProfilePresenceContext.Provider value={value}>{children}</ProfilePresenceContext.Provider>;
}

// Context modules intentionally export their matching consumer hook.
// eslint-disable-next-line react-refresh/only-export-components
export function useProfilePresence() {
  return useContext(ProfilePresenceContext);
}
