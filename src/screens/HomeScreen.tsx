import { useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import { Home as HomeIcon, Film, Music2, Radio, RefreshCw, Send, Users } from 'lucide-react';
import { useFeed } from '@/hooks/useFeed';
import PostCard from '@/components/PostCard';
import StoriesBar from '@/components/StoriesBar';
import CommunityLeaderboard from '@/components/CommunityLeaderboard';
import AccountSuggestions from '@/components/AccountSuggestions';
import YouTubeReelsFeed from '@/components/YouTubeReelsFeed';
import DailyPromptCard from '@/components/DailyPromptCard';
import FirstWeekGuide from '@/components/FirstWeekGuide';
import InviteFriendsCard from '@/components/InviteFriendsCard';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';

type Props = {
  onProfileClick: (userId: string) => void;
  onCreateClick?: () => void;
  onCreateWithPrompt?: (prompt: string) => void;
  onDiscoverClick?: () => void;
  onLiveClick?: () => void;
};

type FeedMode = 'all' | 'reels' | 'music';

export default function HomeScreen({ onProfileClick, onCreateClick, onCreateWithPrompt, onDiscoverClick, onLiveClick }: Props) {
  const { user } = useAuth();
  const { data: followingOnly = false, mutate: mutateFollowingOnly } = useSWR<boolean>(user ? ['feed-preference', user.id] : null, async () => {
    const { data, error } = await supabase.from('user_feed_preferences').select('following_only').eq('user_id', user!.id).maybeSingle();
    if (error) throw error;
    return data?.following_only ?? false;
  });
  const { posts, loading, loadingMore, hasMore, error, reload, loadMore } = useFeed(followingOnly);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<FeedMode>('all');
  const [feedSearch, setFeedSearch] = useState('');

  const isReelsMode = () => mode === 'reels';
  const isMediaMode = () => mode !== 'all';

  useEffect(() => {
    const target = loadMoreRef.current;
    if (!target || !hasMore || loading || loadingMore || mode !== 'all') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) loadMore();
    }, { rootMargin: '400px' });
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, loading, loadingMore, loadMore, mode]);

  async function changeFeedScope(next: boolean) {
    if (!user) return;
    const previous = followingOnly;
    await mutateFollowingOnly(next, { revalidate: false });
    const { error: saveError } = await supabase.from('user_feed_preferences').upsert({ user_id: user.id, following_only: next, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    if (saveError) await mutateFollowingOnly(previous, { revalidate: false });
  }

  return (
    <div className={isReelsMode() ? 'fixed inset-0 z-30 overflow-hidden bg-black' : 'mx-auto max-w-xl px-4 py-6 pb-24'}>
      <div className={isReelsMode() ? 'absolute left-4 right-4 top-4 z-20' : 'mb-4 flex items-center justify-between'}>
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Akış</h1>
          <p className="text-sm text-slate-400">Son gönderiler</p>
        </div>
        <button
          onClick={reload}
          className="p-2.5 bg-white rounded-xl border border-slate-100 shadow-sm text-slate-500 hover:text-sky-500 hover:border-sky-200 transition-all"
        >
          <RefreshCw className="w-5 h-5" />
        </button>
      </div>

      {mode === 'all' && <><div className="mb-4 flex gap-2"><button type="button" onClick={onLiveClick} className="flex items-center gap-2 rounded-xl bg-rose-500 px-4 py-2 text-sm font-semibold text-white"><Radio className="h-4 w-4" />Canlı yayın aç</button></div><div className="mb-4 relative"><input value={feedSearch} onChange={(event) => setFeedSearch(event.target.value)} placeholder="Kullanıcı, video veya içerik ara..." className="w-full rounded-2xl border border-slate-100 bg-white px-4 py-3 text-sm shadow-sm outline-none focus:border-sky-300" aria-label="Ana akışta ara" /></div>      <div className="mb-4 flex gap-2" role="group" aria-label="Akış kapsamı">
        <button type="button" onClick={() => void changeFeedScope(false)} aria-pressed={!followingOnly} className={`rounded-xl px-3 py-2 text-sm font-semibold ${!followingOnly ? 'bg-sky-500 text-white' : 'border border-slate-200 bg-white text-slate-600'}`}>Herkes</button>
        <button type="button" onClick={() => void changeFeedScope(true)} aria-pressed={followingOnly} className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold ${followingOnly ? 'bg-sky-500 text-white' : 'border border-slate-200 bg-white text-slate-600'}`}><Users className="h-4 w-4" />Takip ettiklerim</button>
      </div>
      <StoriesBar />
      <FirstWeekGuide
        onCreate={() => onCreateClick?.()}
        onDiscover={() => onDiscoverClick?.()}
        onInvite={() => document.getElementById('invite-friends-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
      />
      <DailyPromptCard onCreate={(prompt) => onCreateWithPrompt?.(prompt)} />
      <InviteFriendsCard id="invite-friends-card" />
      <AccountSuggestions onProfileClick={onProfileClick} />
      <button type="button" onClick={onCreateClick} className="mb-4 flex w-full items-center gap-3 rounded-2xl border border-slate-100 bg-white p-3 text-left shadow-sm transition hover:border-sky-200 hover:shadow-md"><div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-cyan-400 to-teal-500 text-white shadow-md shadow-cyan-500/25"><img src="https://hebbkx1anhila5yf.public.blob.vercel-storage.com/image-OTzNTsYYiW0eTD6Pm4ME6sUB961RFi.png" alt="" className="h-6 w-6 rounded-full object-cover [filter:invert(1)] [mix-blend-mode:screen]" /></div><div><p className="text-sm font-semibold text-slate-700">Video veya reels paylaş</p><p className="text-xs text-slate-400">Fotoğraf, video, GIF veya müzik ekle</p></div><Send className="ml-auto h-4 w-4 text-slate-400" /></button>
      <CommunityLeaderboard />
      <div className="mb-5 flex gap-2 rounded-xl border border-slate-100 bg-white p-1 shadow-sm">
        <button type="button" onClick={() => setMode('all')} className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-sm font-medium transition-all ${mode === 'all' ? 'bg-slate-900 text-white' : 'text-slate-500 hover:text-slate-700'}`}><HomeIcon className="w-4 h-4" />Tümü</button>
        <button type="button" onClick={() => setMode('reels')} className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-sm font-medium text-slate-500 hover:text-slate-700"><Film className="w-4 h-4" />Reels</button>
        <button type="button" onClick={() => setMode('music')} className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-sm font-medium text-slate-500 hover:text-slate-700"><Music2 className="w-4 h-4" />Müzikler</button>
      </div>
      <YouTubeReelsFeed mode="feed" searchQuery={feedSearch} />
      </>}



      {isMediaMode() ? (
        <YouTubeReelsFeed mode={mode === 'music' ? 'music' : 'reels'} onBack={() => setMode('all')} />
      ) : loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="bg-white rounded-2xl border border-slate-100 p-4 animate-pulse">
              <div className="flex gap-3">
                <div className="w-10 h-10 bg-slate-100 rounded-full" />
                <div className="flex-1 space-y-2">
                  <div className="w-32 h-4 bg-slate-100 rounded" />
                  <div className="w-48 h-3 bg-slate-100 rounded" />
                </div>
              </div>
              <div className="mt-3 w-full h-32 bg-slate-100 rounded-xl" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="bg-rose-50 border border-rose-100 rounded-2xl p-6 text-center">
          <p className="text-rose-600 text-sm">{error}</p>
          <button onClick={reload} className="mt-3 text-sm font-medium text-rose-600 hover:underline">
            Tekrar dene
          </button>
        </div>
      ) : posts.length === 0 ? (
        <div className="text-center py-20">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-slate-100 mb-4">
            <HomeIcon className="w-8 h-8 text-slate-400" />
          </div>
          <h3 className="font-semibold text-slate-700">Henüz gönderi yok</h3>
          <p className="text-sm text-slate-400 mt-1">İlk gönderiyi sen paylaş!</p>
          {hasMore && <div ref={loadMoreRef} aria-live="polite" className="py-5 text-center text-sm text-slate-400">{loadingMore ? 'Daha fazla gönderi yükleniyor...' : 'Akış yüklenmeye devam ediyor'}</div>}
        </div>
      ) : (
        <div className="space-y-4">
          {posts.filter((p) => !feedSearch.trim() || `${p.content ?? ''} ${p.profile?.display_name ?? ''}`.toLocaleLowerCase('tr-TR').includes(feedSearch.toLocaleLowerCase('tr-TR'))).map((p) => (
            <PostCard key={p.id} post={p} onProfileClick={onProfileClick} onPostDeleted={reload} onPostHidden={reload} />
          ))}
          {hasMore && <div ref={loadMoreRef} aria-live="polite" className="py-5 text-center text-sm text-slate-400">{loadingMore ? 'Daha fazla gönderi yükleniyor...' : 'Akış yüklenmeye devam ediyor'}</div>}
        </div>
      )}
    </div>
  );
}
