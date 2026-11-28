import { useEffect, useState } from 'react';
import { initials, avatarColor } from '@/lib/utils';
import type { Profile } from '@/lib/supabase';
import { useProfilePresence } from '@/lib/ProfilePresenceProvider';
import { useTheme } from '@/lib/ThemeProvider';

type Props = {
  name: string;
  id: string;
  url?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  profile?: Partial<Profile> | null;
  storyCount?: number;
  storySeen?: boolean;
};

const SIZES = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-14 h-14 text-lg',
  xl: 'w-24 h-24 text-3xl',
};

export default function Avatar({ name, id, url, size = 'md', profile, storyCount = 0, storySeen = false }: Props) {
  const { onlineUserIds, flashingPostUserId } = useProfilePresence();
  const { reduceMotion } = useTheme();
  const frame = profile?.profile_frame ?? 'normal';
  const animationsEnabled = profile?.profile_animations !== false && !reduceMotion;
  const isOnline = onlineUserIds.has(id);
  const postTime = profile?.last_post_at ? new Date(profile.last_post_at).getTime() : 0;
  const [showNewTag, setShowNewTag] = useState(() => postTime > 0 && postTime <= Date.now() && Date.now() - postTime < 24 * 60 * 60 * 1000);
  const isFlashing = flashingPostUserId === id;

  useEffect(() => {
    const expiresAt = postTime + 24 * 60 * 60 * 1000;
    const remaining = expiresAt - Date.now();
    const isRecent = postTime > 0 && postTime <= Date.now() && remaining > 0;
    setShowNewTag(isRecent);
    if (!isRecent) return;
    const timeoutId = window.setTimeout(() => setShowNewTag(false), remaining);
    return () => window.clearTimeout(timeoutId);
  }, [postTime]);
  const segments = Math.max(1, Math.min(storyCount, 8));
  const angle = 360 / segments;
  const storyGradient = Array.from({ length: segments }, (_, index) => {
    const start = index * angle;
    const end = start + angle - 3;
    const color = storySeen ? '#9a8967' : '#C6A15B';
    return `${color} ${start}deg ${end}deg, transparent ${end}deg ${start + angle}deg`;
  }).join(', ');

  return (
    <span className={`relative inline-flex shrink-0 rounded-full p-[2px] avatar-frame-${frame} ${storyCount > 0 ? `avatar-story-ring ${storySeen ? 'is-seen' : 'is-unseen'}` : ''} ${isFlashing && animationsEnabled ? 'avatar-new-post-flash' : ''} ${!animationsEnabled ? 'avatar-no-animation' : ''}`} style={storyCount > 0 ? { background: `conic-gradient(${storyGradient})` } : undefined}>
      <span className={`relative block overflow-hidden rounded-full bg-white p-[2px] ${SIZES[size].split(' ')[0]} ${SIZES[size].split(' ')[1]}`}>
        {url ? (
          <img src={url} alt={name} className="h-full w-full rounded-full object-cover" />
        ) : (
          <span className={`${avatarColor(id)} flex h-full w-full items-center justify-center rounded-full font-bold text-white ${SIZES[size].split(' ')[2]}`}>{initials(name)}</span>
        )}
        {isOnline && <>
          <span className="avatar-online-dot" aria-hidden="true" title="Çevrimiçi" />
          <span className="sr-only">Çevrimiçi</span>
        </>}
        {showNewTag && <span className="avatar-new-tag" role="img" aria-label="Son 24 saatte gönderi paylaştı">YENİ</span>}
      </span>
    </span>
  );
}
