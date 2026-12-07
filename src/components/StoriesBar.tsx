import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { ChevronLeft, ChevronRight, Eye, Pause, Play, Plus, Send, Trash2, X } from 'lucide-react';
import { uploadStory } from '@/lib/upload';
import { supabase, type Profile } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import Avatar from '@/components/Avatar';

type Story = {
  id: string;
  user_id: string;
  content: string;
  media_url: string | null;
  media_type: 'text' | 'image' | 'video';
  background_color: string;
  font_family: string;
  privacy: 'everyone' | 'contacts' | 'exclude_selected';
  excluded_user_ids: string[];
  created_at: string;
  expires_at: string;
  music_video_id?: string | null;
  music_title?: string | null;
  music_channel?: string | null;
  profile?: Profile;
};

type StoryPrivacy = Story['privacy'];
const STORY_BACKGROUNDS = ['#17324d', '#214d43', '#65432d', '#59334f'];
const STORY_FONTS = [
  { label: 'Düz', value: 'sans-serif' },
  { label: 'Kitap', value: 'serif' },
  { label: 'Daktilo', value: 'monospace' },
];
const STORY_DURATION_MS = 5000;

export default function StoriesBar() {
  const { user } = useAuth();
  const [stories, setStories] = useState<Story[]>([]);
  const [viewedStoryIds, setViewedStoryIds] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState(false);
  const [content, setContent] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<Story['media_type']>('text');
  const [videoDuration, setVideoDuration] = useState<number | null>(null);
  const [backgroundColor, setBackgroundColor] = useState(STORY_BACKGROUNDS[0]);
  const [fontFamily, setFontFamily] = useState('sans-serif');
  const [privacy, setPrivacy] = useState<StoryPrivacy>('contacts');
  const [excludedUserIds, setExcludedUserIds] = useState<string[]>([]);
  const [contacts, setContacts] = useState<Profile[]>([]);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [selected, setSelected] = useState<Story | null>(null);
  const [paused, setPaused] = useState(false);
  const [reaction, setReaction] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [viewerProfiles, setViewerProfiles] = useState<Profile[]>([]);
  const [showViewers, setShowViewers] = useState(false);
  const [musicQuery, setMusicQuery] = useState('');
  const [musicResults, setMusicResults] = useState<Array<{ id: string; title: string; channelTitle: string }>>([]);
  const [music, setMusic] = useState<{ id: string; title: string; channelTitle: string } | null>(null);

  const loadStories = useCallback(async () => {
    const now = new Date().toISOString();
    if (user) await supabase.from('stories').delete().eq('user_id', user.id).lte('expires_at', now);
    const { data } = await supabase.from('stories')
      .select('*, profile:profiles!stories_user_id_fkey(*)')
      .gt('expires_at', now)
      .order('created_at', { ascending: false });
    const nextStories = (data ?? []) as Story[];
    setStories(nextStories);
    if (user && nextStories.length) {
      const { data: views } = await supabase.from('story_views').select('story_id').eq('viewer_id', user.id).in('story_id', nextStories.map((story) => story.id));
      setViewedStoryIds(new Set((views ?? []).map((view) => view.story_id)));
    } else {
      setViewedStoryIds(new Set());
    }
  }, [user]);

  useEffect(() => {
    void loadStories();
    const refreshTimer = window.setInterval(() => void loadStories(), 60_000);
    return () => window.clearInterval(refreshTimer);
  }, [loadStories]);

  useEffect(() => {
    if (!user || !open) return;
    let active = true;
    void (async () => {
      const { data: follows } = await supabase.from('follows').select('following_id').eq('follower_id', user.id);
      const contactIds = (follows ?? []).map((follow) => follow.following_id);
      if (!contactIds.length) { if (active) setContacts([]); return; }
      const { data } = await supabase.from('profiles').select('*').in('id', contactIds).order('display_name');
      if (active) setContacts((data ?? []) as Profile[]);
    })();
    return () => { active = false; };
  }, [user, open]);

  const storyGroups = useMemo(() => Array.from(new Map(stories.map((story) => [story.user_id, {
    userId: story.user_id,
    profile: story.profile,
    stories: stories.filter((item) => item.user_id === story.user_id),
  }])).values()), [stories]);
  const activeGroup = selected ? storyGroups.find((group) => group.userId === selected.user_id) : null;
  const activeIndex = activeGroup?.stories.findIndex((story) => story.id === selected?.id) ?? -1;

  const closeViewer = useCallback(() => {
    setSelected(null);
    setPaused(false);
    setShowViewers(false);
  }, []);

  const advanceStory = useCallback((step: number) => {
    if (!activeGroup || activeIndex < 0) return closeViewer();
    const nextIndex = activeIndex + step;
    if (nextIndex < 0) {
      setSelected(activeGroup.stories[0]);
      return;
    }
    if (nextIndex >= activeGroup.stories.length) return closeViewer();
    setSelected(activeGroup.stories[nextIndex]);
    setShowViewers(false);
    setPaused(false);
    setReaction(null);
    setReply('');
  }, [activeGroup, activeIndex, closeViewer]);

  useEffect(() => {
    if (!selected || paused || showViewers) return;
    const timer = window.setTimeout(() => advanceStory(1), STORY_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [selected, paused, showViewers, advanceStory]);

  useEffect(() => {
    if (!selected) return;
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') closeViewer();
      if (event.key === 'ArrowRight') advanceStory(1);
      if (event.key === 'ArrowLeft') advanceStory(-1);
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [selected, closeViewer, advanceStory]);

  async function openStory(story: Story) {
    setSelected(story);
    setPaused(false);
    setReaction(null);
    setReply('');
    setShowViewers(false);
    if (user && story.user_id !== user.id) {
      const { error } = await supabase.from('story_views').upsert({ story_id: story.id, viewer_id: user.id }, { onConflict: 'story_id,viewer_id' });
      if (!error) setViewedStoryIds((current) => new Set(current).add(story.id));
    }
  }

  async function loadViewers(story: Story) {
    if (!user || story.user_id !== user.id) return;
    const { data } = await supabase.from('story_views')
      .select('viewer_id')
      .eq('story_id', story.id)
      .order('viewed_at', { ascending: false });
    const viewerIds = [...new Set((data ?? []).map((row) => row.viewer_id))];
    if (!viewerIds.length) { setViewerProfiles([]); setShowViewers(true); setPaused(true); return; }
    const { data: profiles } = await supabase.from('profiles').select('*').in('id', viewerIds);
    const byId = new Map((profiles ?? []).map((profile) => [profile.id, profile as Profile]));
    setViewerProfiles(viewerIds.map((id) => byId.get(id)).filter((profile): profile is Profile => Boolean(profile)));
    setShowViewers(true);
    setPaused(true);
  }

  async function reactToStory(value: string) {
    if (!selected || !user || selected.user_id === user.id) return;
    setReaction(value);
    await supabase.from('story_reactions').upsert({ story_id: selected.id, user_id: user.id, reaction: value }, { onConflict: 'story_id,user_id' });
  }

  async function sendStoryReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reply.trim() || !selected || !user || selected.user_id === user.id) return;
    const { error } = await supabase.from('story_replies').insert({ story_id: selected.id, user_id: user.id, content: reply.trim().slice(0, 500) });
    if (!error) setReply('');
  }

  async function publishStory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || (!content.trim() && !mediaUrl)) return;
    setSaving(true);
    const { data, error } = await supabase.from('stories').insert({
      user_id: user.id,
      content: content.trim(),
      media_url: mediaUrl || null,
      media_type: mediaUrl ? mediaType : 'text',
      video_duration_seconds: mediaType === 'video' ? videoDuration : null,
      background_color: backgroundColor,
      font_family: fontFamily,
      privacy,
      excluded_user_ids: privacy === 'exclude_selected' ? excludedUserIds : [],
      music_video_id: music?.id ?? null,
      music_title: music?.title ?? null,
      music_channel: music?.channelTitle ?? null,
    }).select('*, profile:profiles!stories_user_id_fkey(*)').single();
    if (data && !error) setStories((current) => [data as Story, ...current]);
    setContent('');
    setMediaUrl('');
    setMediaType('text');
    setVideoDuration(null);
    setMusic(null);
    setMusicResults([]);
    setOpen(false);
    setSaving(false);
  }

  async function handleMedia(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file || !user) return;
    if (file.type.startsWith('video/')) {
      const objectUrl = URL.createObjectURL(file);
      const duration = await new Promise<number>((resolve) => {
        const video = document.createElement('video');
        video.preload = 'metadata';
        video.onloadedmetadata = () => { URL.revokeObjectURL(objectUrl); resolve(video.duration); };
        video.onerror = () => { URL.revokeObjectURL(objectUrl); resolve(Number.POSITIVE_INFINITY); };
        video.src = objectUrl;
      });
      if (!Number.isFinite(duration) || duration > 30) {
        event.target.value = '';
        return;
      }
      setVideoDuration(Math.max(1, Math.ceil(duration)));
      setMediaType('video');
    } else if (file.type.startsWith('image/')) {
      setVideoDuration(null);
      setMediaType('image');
    } else {
      event.target.value = '';
      return;
    }
    setUploading(true);
    const url = await uploadStory(user.id, file);
    if (url) setMediaUrl(url);
    setUploading(false);
  }

  async function deleteStory(story: Story) {
    if (!user || story.user_id !== user.id) return;
    const { error } = await supabase.from('stories').delete().eq('id', story.id).eq('user_id', user.id);
    if (!error) {
      setStories((current) => current.filter((item) => item.id !== story.id));
      closeViewer();
    }
  }

  const newGroups = storyGroups.filter((group) => group.userId === user?.id || group.stories.some((story) => !viewedStoryIds.has(story.id)));
  const viewedGroups = storyGroups.filter((group) => group.userId !== user?.id && group.stories.every((story) => viewedStoryIds.has(story.id)));
  const renderGroups = (groups: typeof storyGroups) => groups.map((group) => {
    const firstStory = group.stories.find((story) => !viewedStoryIds.has(story.id)) ?? group.stories[0];
    const seen = group.userId !== user?.id && group.stories.every((story) => viewedStoryIds.has(story.id));
    return <button key={group.userId} type="button" onClick={() => void openStory(firstStory)} className="flex w-16 flex-col items-center gap-1.5">
      <Avatar name={group.profile?.display_name ?? 'Kullanıcı'} id={group.userId} url={group.profile?.avatar_url} profile={group.profile} size="lg" storyCount={group.stories.length} storySeen={seen} />
      <span className="max-w-16 truncate text-xs text-slate-500">{group.userId === user?.id ? 'Hikâyen' : group.profile?.display_name ?? 'Kullanıcı'}</span>
    </button>;
  });

  return <>
    <section className="mb-5 space-y-3" aria-label="Hikâyeler">
      <div className="overflow-x-auto"><div className="flex min-w-max gap-3 pb-1">
        <button type="button" onClick={() => setOpen(true)} className="flex w-16 flex-col items-center gap-1.5">
          <span className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-dashed border-sky-400 bg-white text-sky-500 shadow-sm"><Plus className="h-5 w-5" /></span>
          <span className="max-w-16 truncate text-xs text-slate-500">Hikâye ekle</span>
        </button>
        {renderGroups(newGroups)}
      </div></div>
      {viewedGroups.length > 0 && <details className="rounded-xl bg-slate-50 px-3 py-2">
        <summary className="cursor-pointer text-xs font-semibold text-slate-500">Görülenler ({viewedGroups.length})</summary>
        <div className="mt-2 flex gap-3 overflow-x-auto">{renderGroups(viewedGroups)}</div>
      </details>}
    </section>

    {open && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setOpen(false)}>
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl" onClick={(event) => event.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold text-slate-900">Yeni hikâye</h2><button type="button" onClick={() => setOpen(false)} aria-label="Kapat"><X className="h-5 w-5 text-slate-500" /></button></div>
        <form onSubmit={(event) => void publishStory(event)} className="space-y-3">
          <textarea value={content} onChange={(event) => setContent(event.target.value)} rows={4} maxLength={500} placeholder="Bugün ne paylaşmak istiyorsun?" style={{ backgroundColor: mediaUrl ? undefined : backgroundColor, color: mediaUrl ? undefined : '#ffffff', fontFamily }} className="w-full resize-none rounded-xl border border-slate-200 px-3 py-3 text-center text-base outline-none focus:border-sky-400" />
          <div className="flex items-center gap-2"><span className="text-xs font-medium text-slate-500">Renk</span>{STORY_BACKGROUNDS.map((color) => <button key={color} type="button" aria-label={`Arka plan ${color}`} aria-pressed={backgroundColor === color} onClick={() => setBackgroundColor(color)} className={`h-7 w-7 rounded-full border-2 ${backgroundColor === color ? 'border-slate-900' : 'border-white'}`} style={{ backgroundColor: color }} />)}
            <select aria-label="Yazı tipi" value={fontFamily} onChange={(event) => setFontFamily(event.target.value)} className="ml-auto rounded-lg border border-slate-200 px-2 py-1 text-xs">{STORY_FONTS.map((font) => <option key={font.value} value={font.value}>{font.label}</option>)}</select>
          </div>
          <label className="block text-xs font-semibold text-slate-500">Kimler görebilir?
            <select value={privacy} onChange={(event) => setPrivacy(event.target.value as StoryPrivacy)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-700">
              <option value="everyone">Herkes</option><option value="contacts">Takip ettiklerim</option><option value="exclude_selected">Herkes, seçtiklerim hariç</option>
            </select>
          </label>
          {privacy === 'exclude_selected' && <fieldset className="max-h-28 overflow-y-auto rounded-xl border border-slate-200 p-2"><legend className="px-1 text-xs text-slate-500">Gizlenecek kişiler</legend>{contacts.map((contact) => <label key={contact.id} className="flex items-center gap-2 py-1 text-sm text-slate-700"><input type="checkbox" checked={excludedUserIds.includes(contact.id)} onChange={(event) => setExcludedUserIds((ids) => event.target.checked ? [...ids, contact.id] : ids.filter((id) => id !== contact.id))} />{contact.display_name}</label>)}{contacts.length === 0 && <p className="text-xs text-slate-500">Takip ettiğin kişi yok.</p>}</fieldset>}
          <label className="flex h-11 cursor-pointer items-center justify-center rounded-xl border border-dashed border-sky-300 bg-sky-50 text-sm font-semibold text-sky-700">{uploading ? 'Medya yükleniyor...' : mediaUrl ? 'Medya eklendi' : 'Fotoğraf veya 30 sn video ekle'}<input type="file" accept="image/*,video/*" onChange={(event) => void handleMedia(event)} className="sr-only" /></label>
          {mediaUrl && (mediaType === 'video' ? <video src={mediaUrl} controls playsInline className="max-h-48 w-full rounded-xl object-cover" /> : <img src={mediaUrl} alt="Hikâye önizlemesi" className="max-h-48 w-full rounded-xl object-cover" />)}
          <div className="rounded-xl border border-violet-200 bg-violet-50 p-3"><div className="mb-2 text-sm font-semibold text-violet-800">Müzik ekle</div><div className="flex gap-2"><input value={musicQuery} onChange={(event) => setMusicQuery(event.target.value)} placeholder="Şarkı veya sanatçı ara" className="min-w-0 flex-1 rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm" /><button type="button" onClick={async () => { const response = await fetch(`/api/youtube?q=${encodeURIComponent(`${musicQuery} official audio`)}`); const data = await response.json(); setMusicResults((data.results ?? []).slice(0, 4)); }} className="rounded-lg bg-violet-500 px-3 text-sm font-semibold text-white">Ara</button></div>{musicResults.map((item) => <button type="button" key={item.id} onClick={() => { setMusic(item); setMusicResults([]); }} className="mt-1 block w-full truncate rounded-lg bg-white px-2 py-1.5 text-left text-xs">{item.title} · {item.channelTitle}</button>)}{music && <p className="mt-2 truncate text-xs text-violet-700">Seçildi: {music.title}</p>}</div>
          <button type="submit" disabled={saving || uploading || (!content.trim() && !mediaUrl)} className="h-10 w-full rounded-xl bg-slate-900 text-sm font-semibold text-white disabled:opacity-40">{saving ? 'Paylaşılıyor...' : 'Hikâyeyi paylaş'}</button>
        </form>
      </div>
    </div>}

    {selected && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black text-white" role="dialog" aria-modal="true" aria-label="Hikâye görüntüleyici">
      <div className="relative flex h-full w-full max-w-lg flex-col overflow-hidden sm:h-[min(90vh,52rem)] sm:rounded-2xl" style={{ backgroundColor: selected.media_url ? '#050505' : selected.background_color }}>
        <div className="absolute left-3 right-3 top-3 z-20 flex gap-1" aria-hidden="true">{activeGroup?.stories.map((story, index) => <div key={story.id} className="h-1 flex-1 overflow-hidden rounded-full bg-white/35"><div key={`${selected.id}-${index}`} className="h-full bg-white" style={{ width: index < activeIndex ? '100%' : index === activeIndex ? undefined : '0%', animation: index === activeIndex && !paused && !showViewers ? `story-progress ${STORY_DURATION_MS}ms linear forwards` : 'none', animationPlayState: paused || showViewers ? 'paused' : 'running' }} /></div>)}</div>
        <div className="absolute left-3 right-3 top-7 z-20 flex items-center gap-2"><Avatar name={selected.profile?.display_name ?? 'Kullanıcı'} id={selected.user_id} url={selected.profile?.avatar_url} profile={selected.profile} size="sm" /><span className="min-w-0 flex-1 truncate text-sm font-semibold">{selected.profile?.display_name ?? 'Kullanıcı'}</span>{selected.user_id === user?.id && <button type="button" onClick={() => void loadViewers(selected)} className="flex items-center gap-1 rounded-lg bg-black/40 px-2 py-1 text-xs" aria-label="Görüntüleyenleri gör"><Eye className="h-4 w-4" /><span>Görüntüleyenler</span></button>}<button type="button" onClick={() => setPaused((value) => !value)} className="rounded-lg bg-black/40 p-2" aria-label={paused ? 'Devam et' : 'Duraklat'}>{paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}</button><button type="button" onClick={closeViewer} aria-label="Kapat" className="rounded-lg bg-black/40 p-2"><X className="h-5 w-5" /></button></div>
        <button type="button" onClick={() => advanceStory(-1)} aria-label="Önceki hikâye" className="absolute bottom-24 left-0 top-16 z-10 w-1/4"><ChevronLeft className="ml-2 h-7 w-7 opacity-70" /></button>
        <button type="button" onClick={() => advanceStory(1)} aria-label="Sonraki hikâye" className="absolute bottom-24 right-0 top-16 z-10 flex w-1/4 justify-end"><ChevronRight className="mr-2 h-7 w-7 opacity-70" /></button>
        <div onClick={() => setPaused((value) => !value)} className="flex min-h-0 flex-1 items-center justify-center px-8 pb-24 pt-16 text-center" style={{ fontFamily: selected.font_family }}>
          {selected.media_url && selected.media_type === 'video' && <video src={selected.media_url} autoPlay muted playsInline className="max-h-full max-w-full object-contain" />}
          {selected.media_url && selected.media_type === 'image' && <img src={selected.media_url} alt="Hikâye içeriği" className="max-h-full max-w-full object-contain" />}
          {selected.content && <p className="relative z-10 whitespace-pre-wrap break-words text-xl leading-relaxed">{selected.content}</p>}
        </div>
        {selected.user_id === user?.id ? <div className="absolute bottom-4 left-4 right-4 z-20 flex items-center justify-between"><span className="text-xs text-white/75">24 saatte sona erer</span><button type="button" onClick={() => void deleteStory(selected)} className="flex items-center gap-1 rounded-lg bg-white/15 px-3 py-2 text-sm" aria-label="Hikâyeyi sil"><Trash2 className="h-4 w-4" />Sil</button></div> : <div className="absolute bottom-4 left-4 right-4 z-20 flex items-center gap-2">
          {showViewers ? <div className="max-h-36 w-full overflow-y-auto rounded-xl bg-black/65 p-3"><div className="mb-2 flex items-center justify-between text-xs font-semibold"><span>Görüntüleyenler ({viewerProfiles.length})</span><button type="button" onClick={() => { setShowViewers(false); setPaused(false); }} aria-label="Görüntüleyenler listesini kapat"><X className="h-4 w-4" /></button></div>{viewerProfiles.map((profile) => <p key={profile.id} className="py-1 text-sm">{profile.display_name}</p>)}</div> : <><div className="flex gap-1">{['❤️', '👏', '😂', '🔥'].map((item) => <button type="button" key={item} onClick={() => void reactToStory(item)} aria-label={`Tepki ${item}`} aria-pressed={reaction === item} className={`rounded-full border px-2 py-2 text-lg ${reaction === item ? 'border-white bg-white/20' : 'border-white/40 bg-black/30'}`}>{item}</button>)}</div><form onSubmit={(event) => void sendStoryReply(event)} className="flex min-w-0 flex-1 gap-2"><input value={reply} onChange={(event) => setReply(event.target.value)} maxLength={500} placeholder="Kısa yanıt gönder" className="min-w-0 flex-1 rounded-full border border-white/50 bg-black/35 px-3 py-2 text-sm text-white placeholder:text-white/70" /><button type="submit" className="rounded-full bg-white px-3 text-slate-900" aria-label="Yanıt gönder"><Send className="h-4 w-4" /></button></form></>}
        </div>}
      </div>
      <style>{`@keyframes story-progress { from { width: 0; } to { width: 100%; } }`}</style>
    </div>}
  </>;
}
