import { useEffect, useState } from 'react';
import useSWR from 'swr';
import { Search as SearchIcon, Users, Film, Video, FileText, TrendingUp, Hash, Globe2 } from 'lucide-react';
import PostCard from '@/components/PostCard';
import { supabase, type Profile, type Post } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import Avatar from '@/components/Avatar';
import YouTubeVideoCard from '@/components/YouTubeVideoCard';
import { klasWebAlias, klasWebSitePath, type KlasWebSite } from '@/types/klas-web';

type Props = {
  onProfileClick: (userId: string) => void;
  onOpenKlasWeb: (address?: string) => void;
};

type SearchMode = 'all' | 'reels' | 'posts' | 'users' | 'websites' | 'trends' | 'media';
type DateFilter = 'any' | 'day' | 'week' | 'month';
type YouTubeResult = { id: string; title: string; channelTitle: string; thumbnail: string };
type PublicSite = Pick<KlasWebSite, 'id' | 'user_id' | 'title' | 'slug' | 'suffix' | 'published' | 'updated_at'>;
type SearchResults = {
  users: Profile[];
  posts: Post[];
  reels: Post[];
  websites: PublicSite[];
  media: YouTubeResult[];
};
type Trend = { tag: string; count: number };

const EMPTY_RESULTS: SearchResults = { users: [], posts: [], reels: [], websites: [], media: [] };
const MODES: { id: SearchMode; label: string; icon: typeof SearchIcon }[] = [
  { id: 'all', label: 'Tümü', icon: SearchIcon },
  { id: 'reels', label: 'Reels', icon: Video },
  { id: 'posts', label: 'Gönderiler', icon: FileText },
  { id: 'users', label: 'Kullanıcılar', icon: Users },
  { id: 'websites', label: 'Web Siteleri', icon: Globe2 },
  { id: 'trends', label: 'Trendler', icon: TrendingUp },
  { id: 'media', label: 'Medya', icon: Film },
];

function literalTerm(value: string) {
  return value.trim().replace(/[%,_]/g, ' ').replace(/\s+/g, ' ');
}

async function searchWebsites(query: string, ownerIds: string[] = []) {
  const term = literalTerm(query);
  if (!term) {
    const { data, error } = await supabase.from('klas_web_sites').select('id,user_id,title,slug,suffix,published,updated_at').eq('published', true).order('updated_at', { ascending: false }).limit(18);
    if (error) throw error;
    return (data ?? []) as unknown as KlasWebSite[];
  }
  const tasks = [
    supabase.from('klas_web_sites').select('id,user_id,title,slug,suffix,published,updated_at').eq('published', true).ilike('title', `%${term}%`).limit(12),
    supabase.from('klas_web_sites').select('id,user_id,title,slug,suffix,published,updated_at').eq('published', true).ilike('slug', `%${term}%`).limit(12),
  ];
  if (ownerIds.length) tasks.push(supabase.from('klas_web_sites').select('id,user_id,title,slug,suffix,published,updated_at').eq('published', true).in('user_id', ownerIds).limit(12));
  const results = await Promise.all(tasks);
  const error = results.find((result) => result.error)?.error;
  if (error) throw error;
  return [...new Map(results.flatMap((result) => result.data ?? []).map((site) => [site.id, site])).values()] as PublicSite[];
}

export default function SearchScreen({ onProfileClick, onOpenKlasWeb }: Props) {
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [mode, setMode] = useState<SearchMode>('all');
  const [dateFilter, setDateFilter] = useState<DateFilter>('any');
  const [mediaOnly, setMediaOnly] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 220);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const normalized = query.trim().toLowerCase();
    window.dispatchEvent(new CustomEvent('klas-easter-egg', { detail: normalized === 'matrix' }));
  }, [query]);

  const { data: suggested = [] } = useSWR<Profile[]>(user ? ['search-suggested-users', user.id] : null, async () => {
    const { data, error } = await supabase.from('profiles').select('*').neq('id', user!.id).limit(10);
    if (error) throw error;
    return (data ?? []) as Profile[];
  });

  const { data: trends = [], isLoading: trendsLoading } = useSWR<Trend[]>(mode === 'trends' ? ['search-trends'] : null, async () => {
    const { data, error } = await supabase.from('posts').select('content').order('created_at', { ascending: false }).limit(200);
    if (error) throw error;
    const counts = new Map<string, number>();
    for (const post of data ?? []) {
      for (const tag of post.content.match(/#[\p{L}\p{N}_]+/gu) ?? []) {
        const normalizedTag = tag.toLowerCase();
        counts.set(normalizedTag, (counts.get(normalizedTag) ?? 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([tag, count]) => ({ tag, count }));
  });

  const shouldSearch = (debouncedQuery.length > 0 && mode !== 'trends') || mode === 'websites';
  const { data: results = EMPTY_RESULTS, isLoading: searching } = useSWR<SearchResults>(
    shouldSearch ? ['social-web-search', mode, debouncedQuery] : null,
    async ([, currentMode, currentQuery]) => {
      const q = String(currentQuery);
      const wildcard = `%${literalTerm(q)}%`;
      const profileQuery = () => supabase.from('profiles').select('*').ilike('display_name', wildcard).limit(12);
      const postQuery = () => supabase.from('posts').select('*, profile:profiles!posts_user_id_fkey(*)').eq('is_reel', false).ilike('content', wildcard).order('created_at', { ascending: false }).limit(12);
      const reelQuery = () => supabase.from('posts').select('*, profile:profiles!posts_user_id_fkey(*)').eq('is_reel', true).ilike('content', wildcard).order('created_at', { ascending: false }).limit(12);

      if (currentMode === 'users') {
        const { data, error } = await profileQuery();
        if (error) throw error;
        return { ...EMPTY_RESULTS, users: (data ?? []) as Profile[] };
      }
      if (currentMode === 'posts') {
        const { data, error } = await postQuery();
        if (error) throw error;
        return { ...EMPTY_RESULTS, posts: (data ?? []) as Post[] };
      }
      if (currentMode === 'reels') {
        const { data, error } = await reelQuery();
        if (error) throw error;
        return { ...EMPTY_RESULTS, reels: (data ?? []) as Post[] };
      }
      if (currentMode === 'websites') {
        const { data, error } = await supabase.from('profiles').select('id').ilike('display_name', wildcard).limit(20);
        if (error) throw error;
        const websites = await searchWebsites(q, (data ?? []).map((profile) => profile.id));
        return { ...EMPTY_RESULTS, websites };
      }
      if (currentMode === 'media') {
        const [localResponse, youtubeResponse] = await Promise.all([
          supabase.from('posts').select('*, profile:profiles!posts_user_id_fkey(*)').or(`content.ilike.${wildcard},video_url.ilike.${wildcard}`).order('created_at', { ascending: false }).limit(12),
          fetch(`/api/youtube?q=${encodeURIComponent(q)}`).then(async (response) => response.ok ? response.json() as Promise<{ results?: YouTubeResult[] }> : { results: [] }),
        ]);
        if (localResponse.error) throw localResponse.error;
        return { ...EMPTY_RESULTS, posts: (localResponse.data ?? []) as Post[], media: youtubeResponse.results ?? [] };
      }

      const [usersResponse, postsResponse, reelsResponse] = await Promise.all([profileQuery(), postQuery(), reelQuery()]);
      if (usersResponse.error) throw usersResponse.error;
      if (postsResponse.error) throw postsResponse.error;
      if (reelsResponse.error) throw reelsResponse.error;
      const userResults = (usersResponse.data ?? []) as Profile[];
      const websites = await searchWebsites(q, userResults.map((profile) => profile.id));
      return {
        ...EMPTY_RESULTS,
        users: userResults,
        posts: (postsResponse.data ?? []) as Post[],
        reels: (reelsResponse.data ?? []) as Post[],
        websites,
      };
    },
  );

  const cutoff = dateFilter === 'day' ? Date.now() - 86_400_000 : dateFilter === 'week' ? Date.now() - 7 * 86_400_000 : dateFilter === 'month' ? Date.now() - 30 * 86_400_000 : 0;
  const matchesFilters = (post: Post) => new Date(post.created_at).getTime() >= cutoff && (!mediaOnly || Boolean(post.image_url || post.video_url || post.gif_url || post.music_url));
  const filteredPosts = results.posts.filter(matchesFilters);
  const filteredReels = results.reels.filter(matchesFilters);

  async function submitSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const match = query.trim().match(/^([a-z0-9]+(?:-[a-z0-9]+)*)\.klas\.(kls|site|game|blog|dev|tech)$/i);
    if (!match) return;
    const { data, error } = await supabase.from('klas_web_sites').select('slug,suffix').eq('slug', match[1].toLowerCase()).eq('suffix', match[2].toLowerCase()).eq('published', true).maybeSingle();
    if (error || !data) {
      setNotice('Bu Klas Web takma adı yayında değil.');
      return;
    }
    setNotice('');
    onOpenKlasWeb(klasWebSitePath(data as Pick<KlasWebSite, 'slug' | 'suffix'>));
  }

  const siteCards = (sites: PublicSite[]) => sites.length ? <div className="grid gap-3 sm:grid-cols-2">{sites.map((site) => <button key={site.id} type="button" onClick={() => onOpenKlasWeb(klasWebSitePath(site))} className="rounded-2xl border bg-white p-4 text-left shadow-sm transition hover:border-sky-300"><span className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Globe2 className="size-4 text-sky-600" />{site.title}</span><span className="mt-2 block truncate text-xs text-slate-500">{klasWebAlias(site)}</span></button>)}</div> : <p className="py-4 text-sm text-slate-400">Yayınlanmış Klas Web sayfası bulunamadı.</p>;
  const userList = (people: Profile[]) => people.length ? <div className="flex flex-col gap-2">{people.map((person) => <button key={person.id} type="button" onClick={() => onProfileClick(person.id)} className="flex w-full items-center gap-3 rounded-xl border border-slate-100 bg-white p-3 text-left shadow-sm"><Avatar name={person.display_name} id={person.id} url={person.avatar_url} profile={person} size="lg" /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-900">{person.display_name}</span>{person.bio && <span className="mt-0.5 block truncate text-xs text-slate-400">{person.bio}</span>}</span></button>)}</div> : <p className="py-3 text-sm text-slate-400">Kullanıcı bulunamadı.</p>;

  return <div className="mx-auto max-w-3xl px-4 py-6 pb-24">
    <h1 className="mb-4 text-2xl font-bold text-slate-900">Keşfet</h1>
    <div className="mb-4 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Arama kategorileri">
      {MODES.map(({ id, label, icon: Icon }) => <button key={id} type="button" role="tab" aria-selected={mode === id} onClick={() => { setMode(id); setNotice(''); }} className={`inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 text-sm font-medium transition ${mode === id ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-100 bg-white text-slate-500 hover:text-slate-700'}`}><Icon className="size-4" />{label}</button>)}
    </div>

    <form onSubmit={submitSearch} className="relative mb-5">
      <SearchIcon className="absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-slate-400" />
      <label htmlFor="social-web-search" className="sr-only">Kullanıcı, gönderi, Reels veya Klas Web sitesi ara</label>
      <input id="social-web-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Kullanıcı, gönderi, Reels veya web sitesi ara…" className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-11 pr-4 text-sm shadow-sm transition focus:border-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-400" />
    </form>
    {(mode === 'all' || mode === 'posts' || mode === 'reels' || mode === 'media') && <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-slate-100 bg-white p-3">
      <label className="flex items-center gap-2 text-sm text-slate-600">Tarih<select value={dateFilter} onChange={(event) => setDateFilter(event.target.value as DateFilter)} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5"><option value="any">Her zaman</option><option value="day">Son 24 saat</option><option value="week">Son 7 gün</option><option value="month">Son 30 gün</option></select></label>
      <label className="ml-auto flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={mediaOnly} onChange={(event) => setMediaOnly(event.target.checked)} />Medya içerenler</label>
    </div>}
    {notice && <p role="status" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{notice}</p>}

    {searching ? <div className="flex items-center justify-center gap-2 py-14 text-sm text-slate-400"><span className="size-4 animate-spin rounded-full border-2 border-slate-300 border-t-sky-500" />Aranıyor…</div> : mode === 'all' ? (
      debouncedQuery ? <div className="flex flex-col gap-6">
        <section><h2 className="mb-3 text-sm font-semibold text-slate-700">Kullanıcılar</h2>{results.users.length ? userList(results.users) : <p className="text-sm text-slate-400">Kullanıcı bulunamadı.</p>}</section>
        <section><h2 className="mb-3 text-sm font-semibold text-slate-700">Gönderiler</h2>{filteredPosts.length ? <div className="flex flex-col gap-3">{filteredPosts.map((post) => <PostCard key={post.id} post={post} onProfileClick={onProfileClick} />)}</div> : <p className="text-sm text-slate-400">Gönderi bulunamadı.</p>}</section>
        <section><h2 className="mb-3 text-sm font-semibold text-slate-700">Reels</h2>{filteredReels.length ? <div className="grid grid-cols-2 gap-3">{filteredReels.map((post) => <button key={post.id} type="button" onClick={() => onProfileClick(post.user_id)} className="overflow-hidden rounded-xl bg-slate-900 text-left"><video src={post.video_url ?? undefined} muted playsInline className="h-36 w-full object-cover" /><span className="block truncate p-2 text-xs text-white">{post.content || 'Reels'}</span></button>)}</div> : <p className="text-sm text-slate-400">Reels bulunamadı.</p>}</section>
        <section><h2 className="mb-3 text-sm font-semibold text-slate-700">Web Siteleri</h2>{siteCards(results.websites)}</section>
      </div> : <div className="rounded-2xl border border-slate-100 bg-white p-6 text-center"><Globe2 className="mx-auto size-8 text-sky-600" /><p className="mt-3 text-sm font-medium text-slate-800">Klas Sosyal ve Klas Web’de ara</p><p className="mt-1 text-sm text-slate-500">Bir arama terimi yaz veya bir Klas takma adını gir.</p></div>
    ) : mode === 'users' ? (
      (query.trim() ? results.users : suggested).length ? userList(query.trim() ? results.users : suggested) : <p className="py-14 text-center text-sm text-slate-400">Sonuç bulunamadı.</p>
    ) : mode === 'websites' ? (
      debouncedQuery ? siteCards(results.websites) : <div className="rounded-2xl border border-slate-100 bg-white p-5"><h2 className="mb-3 text-sm font-semibold text-slate-700">Yayınlanmış Klas Web sayfaları</h2>{siteCards(results.websites)}</div>
    ) : mode === 'posts' ? (
      filteredPosts.length ? <div className="flex flex-col gap-3">{filteredPosts.map((post) => <PostCard key={post.id} post={post} onProfileClick={onProfileClick} />)}</div> : <div className="py-14 text-center"><FileText className="mx-auto mb-3 size-10 text-slate-300" /><p className="text-sm text-slate-400">{debouncedQuery ? 'Gönderi bulunamadı.' : 'Gönderi aramak için yazmaya başla.'}</p></div>
    ) : mode === 'reels' ? (
      filteredReels.length ? <div className="grid grid-cols-2 gap-3">{filteredReels.map((post) => <button key={post.id} type="button" onClick={() => onProfileClick(post.user_id)} className="overflow-hidden rounded-xl bg-slate-900 text-left"><video src={post.video_url ?? undefined} muted playsInline className="h-40 w-full object-cover" /><span className="block truncate p-2 text-xs text-white">{post.content || 'Reels'}</span></button>)}</div> : <div className="py-14 text-center"><Video className="mx-auto mb-3 size-10 text-slate-300" /><p className="text-sm text-slate-400">{debouncedQuery ? 'Reels bulunamadı.' : 'Reels aramak için yazmaya başla.'}</p></div>
    ) : mode === 'trends' ? (
      trendsLoading ? <p className="py-10 text-center text-sm text-slate-400">Trendler yükleniyor…</p> : <div className="grid gap-2">{trends.filter((trend) => !query.trim() || trend.tag.includes(query.trim().toLowerCase().replace(/^#/, ''))).map((trend, index) => <button type="button" key={trend.tag} onClick={() => { setMode('posts'); setQuery(trend.tag); }} className="flex items-center gap-3 rounded-xl border border-slate-100 bg-white p-3 text-left shadow-sm transition hover:border-sky-200"><span className="flex size-8 items-center justify-center rounded-full bg-sky-50 text-sm font-bold text-sky-600">{index + 1}</span><Hash className="size-4 text-sky-500" /><span className="flex-1 font-semibold text-slate-700">{trend.tag}</span><span className="text-xs text-slate-400">{trend.count} gönderi</span></button>)}{trends.length === 0 && <p className="py-16 text-center text-sm text-slate-400">Henüz trend hashtag yok.</p>}</div>
    ) : (
      <div className="flex flex-col gap-5"><section><h2 className="mb-2 text-sm font-semibold text-slate-700">Klas Sosyal videoları</h2>{filteredPosts.length ? <div className="flex flex-col gap-3">{filteredPosts.map((post) => <PostCard key={post.id} post={post} onProfileClick={onProfileClick} />)}</div> : <p className="text-sm text-slate-400">Yerel video bulunamadı.</p>}</section><section><h2 className="mb-2 text-sm font-semibold text-slate-700">YouTube videoları ve müzikler</h2>{results.media.length ? <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{results.media.map((item) => <YouTubeVideoCard key={item.id} id={item.id} title={item.title} channelTitle={item.channelTitle} thumbnail={item.thumbnail} />)}</div> : <p className="text-sm text-slate-400">YouTube sonucu bulunamadı.</p>}</section></div>
    )}
  </div>;
}
