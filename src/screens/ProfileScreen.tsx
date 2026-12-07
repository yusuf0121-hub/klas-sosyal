import { useEffect, useRef, useState } from 'react';
import {
  Settings, UserPlus, UserCheck, ArrowLeft, Save, Award, BadgeCheck,
  X, Shield, Crown, Bookmark, Camera, Grid3x3, Gamepad2, Palette, Ban, Flag,
} from 'lucide-react';
import { supabase, type Profile, type Post, type SavedPostCollection } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { timeAgo } from '@/lib/utils';
import { uploadAvatar } from '@/lib/upload';
import Avatar from '@/components/Avatar';
import PostCard from '@/components/PostCard';
import BadgesScreen from '@/screens/BadgesScreen';
import GamesScreen from '@/screens/GamesScreen';
import ThemesScreen from '@/screens/ThemesScreen';
import { Coin } from '@/lib/customIcons';
import FollowListModal from '@/components/FollowListModal';

function safeProfileLinks(value: string | null) {
  return (value ?? '').split(/\r?\n/).map((link) => link.trim()).filter(Boolean).slice(0, 3).filter((link) => {
    try {
      const url = new URL(link);
      return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
    } catch {
      return false;
    }
  });
}

const COIN_PACKS = [
  { coins: 100, price: '₺9,99', desc: 'Başlangıç paketi' },
  { coins: 500, price: '₺39,99', desc: 'Popüler paket' },
  { coins: 1000, price: '₺69,99', desc: 'En iyi değer' },
  { coins: 5000, price: '₺299,99', desc: 'Premium paket' },
];

/**
 * Alt bar 3 sekmeye indirildiği için Oyun ve Tema alanları
 * profil sekmeleri olarak buraya gömüldü.
 */
type ProfileTab = 'posts' | 'saved' | 'games' | 'themes';

const PROFILE_TABS: { id: ProfileTab; label: string; icon: typeof Grid3x3 }[] = [
  { id: 'posts', label: 'Gönderiler', icon: Grid3x3 },
  { id: 'saved', label: 'Kaydedilenler', icon: Bookmark },
  { id: 'games', label: 'Oyunlar', icon: Gamepad2 },
  { id: 'themes', label: 'Temalar', icon: Palette },
];

type Props = {
  userId: string;
  onBack: () => void;
  onProfileClick: (id: string) => void;
  isAdmin?: boolean;
  onAdminClick?: () => void;
  onSettingsClick?: () => void;
  };

export default function ProfileScreen({ userId, onBack, onProfileClick, isAdmin, onAdminClick, onSettingsClick }: Props) {
  const { user, profile: myProfile, signOut, refreshProfile } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [savedPosts, setSavedPosts] = useState<Post[]>([]);
  const [savedCollections, setSavedCollections] = useState<SavedPostCollection[]>([]);
  const [savedCollectionIds, setSavedCollectionIds] = useState<Record<string, string | null>>({});
  const [collectionFilter, setCollectionFilter] = useState('all');
  const [newCollectionName, setNewCollectionName] = useState('');
  const [collectionError, setCollectionError] = useState('');
  const [loading, setLoading] = useState(true);
  const [isFollowing, setIsFollowing] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [showUserReport, setShowUserReport] = useState(false);
  const [userReportReason, setUserReportReason] = useState('');
  const [moderationFeedback, setModerationFeedback] = useState('');
  const [followerCount, setFollowerCount] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);
  const [followList, setFollowList] = useState<'followers' | 'following' | null>(null);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editInterests, setEditInterests] = useState('');
  const [editSocialLink, setEditSocialLink] = useState('');
  const [profileLinkError, setProfileLinkError] = useState('');
  const [saving, setSaving] = useState(false);
  const [showBadges, setShowBadges] = useState(false);
  const [badgeCount, setBadgeCount] = useState(0);
  const [showCoinStore, setShowCoinStore] = useState(false);
  const [postTab, setPostTab] = useState<ProfileTab>('posts');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isOwn = user?.id === userId;

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      const { data: p } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
      if (!active) return;
      setProfile(p as Profile | null);
      const { data: userPosts } = await supabase
        .from('posts')
        .select('*, profile:profiles!posts_user_id_fkey(*)')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (!active) return;
      setPosts((userPosts ?? []) as Post[]);

      if (isOwn) {
        const [{ data: saved }, { data: collections }] = await Promise.all([
          supabase.from('saved_posts').select('post_id,collection_id,post:posts(*, profile:profiles!posts_user_id_fkey(*))').eq('user_id', userId).order('created_at', { ascending: false }),
          supabase.from('saved_post_collections').select('*').eq('user_id', userId).order('created_at', { ascending: true }),
        ]);
        if (active) {
          setSavedPosts(((saved ?? []).map((row) => row.post as unknown as Post).filter(Boolean)));
          setSavedCollectionIds(Object.fromEntries((saved ?? []).map((row) => [row.post_id, row.collection_id])));
          setSavedCollections((collections ?? []) as SavedPostCollection[]);
        }
      }

      const { count: fc } = await supabase.from('follows').select('*', { count: 'exact', head: true }).eq('following_id', userId);
      if (active) setFollowerCount(fc ?? 0);
      const { count: fgc } = await supabase.from('follows').select('*', { count: 'exact', head: true }).eq('follower_id', userId);
      if (active) setFollowingCount(fgc ?? 0);
      const { count: bc } = await supabase.from('user_badges').select('*', { count: 'exact', head: true }).eq('user_id', userId);
      if (active) setBadgeCount(bc ?? 0);

      if (user && !isOwn) {
        const [{ data: f }, { data: block }] = await Promise.all([
          supabase.from('follows').select('id').eq('follower_id', user.id).eq('following_id', userId).maybeSingle(),
          supabase.from('user_blocks').select('id').eq('user_id', user.id).eq('target_user_id', userId).maybeSingle(),
        ]);
        if (active) {
          setIsFollowing(!!f);
          setIsBlocked(!!block);
        }
      }
      setLoading(false);
    }
    load();
    return () => { active = false; };
  }, [userId, user, isOwn]);

  async function toggleFollow() {
    if (!user || isOwn) return;
    if (isFollowing) {
      setIsFollowing(false);
      setFollowerCount((c) => c - 1);
      await supabase.from('follows').delete().eq('follower_id', user.id).eq('following_id', userId);
    } else {
      setIsFollowing(true);
      setFollowerCount((c) => c + 1);
      await supabase.from('follows').insert({ follower_id: user.id, following_id: userId });
    }
  }

  async function toggleBlock() {
    if (!user || isOwn) return;
    setModerationFeedback('');
    if (isBlocked) {
      const { error } = await supabase.from('user_blocks').delete().eq('user_id', user.id).eq('target_user_id', userId);
      if (error) {
        setModerationFeedback('Engel kaldırılamadı. Lütfen tekrar dene.');
        return;
      }
      setIsBlocked(false);
      setModerationFeedback('Engel kaldırıldı.');
      return;
    }
    const { error } = await supabase.from('user_blocks').upsert({ user_id: user.id, target_user_id: userId }, { onConflict: 'user_id,target_user_id', ignoreDuplicates: true });
    if (error) {
      setModerationFeedback('Hesap engellenemedi. Lütfen tekrar dene.');
      return;
    }
    if (isFollowing) {
      await Promise.all([
        supabase.from('follows').delete().eq('follower_id', user.id).eq('following_id', userId),
        supabase.from('follows').delete().eq('follower_id', userId).eq('following_id', user.id),
      ]);
      setIsFollowing(false);
      setFollowerCount((count) => Math.max(0, count - 1));
    }
    setIsBlocked(true);
    setModerationFeedback('Hesap engellendi. Mesaj ve içerikleri artık görünmeyecek.');
  }

  async function submitUserReport(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !userReportReason.trim()) return;
    const { error } = await supabase.from('reports').insert({
      reporter_id: user.id,
      reported_user_id: userId,
      reason: userReportReason.trim().slice(0, 2000),
    });
    setModerationFeedback(error ? 'Şikayet gönderilemedi. Lütfen tekrar dene.' : 'Şikayet kaydedildi.');
    if (!error) {
      setUserReportReason('');
      setShowUserReport(false);
    }
  }

  async function createSavedCollection(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !newCollectionName.trim()) return;
    const name = newCollectionName.trim().slice(0, 40);
    const { data, error } = await supabase.from('saved_post_collections').insert({ user_id: user.id, name }).select('*').single();
    if (error || !data) {
      setCollectionError(error?.code === '23505' ? 'Bu koleksiyon adı zaten kullanılıyor.' : 'Koleksiyon oluşturulamadı.');
      return;
    }
    setSavedCollections((items) => [...items, data as SavedPostCollection]);
    setNewCollectionName('');
    setCollectionError('');
  }

  async function moveSavedPost(postId: string, collectionId: string) {
    if (!user) return;
    const nextId = collectionId || null;
    const { error } = await supabase.from('saved_posts').update({ collection_id: nextId }).eq('user_id', user.id).eq('post_id', postId);
    if (!error) setSavedCollectionIds((items) => ({ ...items, [postId]: nextId }));
  }

  function startEdit() {
    setEditName(profile?.display_name ?? '');
    setEditBio(profile?.bio ?? '');
    setEditCity(profile?.city ?? '');
    setEditInterests(profile?.interests?.join(', ') ?? '');
    setEditSocialLink(profile?.social_link ?? '');
    setEditing(true);
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    const enteredLinks = editSocialLink.split(/\r?\n/).map((link) => link.trim()).filter(Boolean);
    const validatedLinks = safeProfileLinks(editSocialLink);
    if (enteredLinks.length > 3 || validatedLinks.length !== enteredLinks.length) {
      setProfileLinkError('En fazla 3 bağlantı ekle; her satırda http:// veya https:// adresi kullan.');
      return;
    }
    setProfileLinkError('');
    setSaving(true);
    const interests = editInterests.split(',').map((s) => s.trim()).filter(Boolean);
    await supabase.from('profiles').update({
      display_name: editName.trim(),
      bio: editBio.trim() || null,
      city: editCity.trim() || null,
      interests: interests.length > 0 ? interests : null,
      social_link: editSocialLink.trim() || null,
    }).eq('id', user.id);
    await refreshProfile();
    setProfile((prev) => prev ? { ...prev, display_name: editName.trim(), bio: editBio.trim() || null, city: editCity.trim() || null, interests: interests.length > 0 ? interests : null, social_link: editSocialLink.trim() || null } : prev);
    setEditing(false);
    setSaving(false);
  }

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setUploadingAvatar(true);
    const url = await uploadAvatar(user.id, file);
    if (url) {
      await supabase.from('profiles').update({ avatar_url: url }).eq('id', user.id);
      await refreshProfile();
      setProfile((prev) => prev ? { ...prev, avatar_url: url } : prev);
    }
    setUploadingAvatar(false);
  }

  if (showBadges) return <BadgesScreen onClose={() => setShowBadges(false)} />;
  if (followList) return <FollowListModal userId={userId} initialTab={followList} onClose={() => setFollowList(null)} onProfileClick={(id) => { setFollowList(null); onProfileClick(id); }} />;

  if (loading) {
    return (
      <div className="max-w-xl mx-auto px-4 py-6 pb-24">
        <div className="animate-pulse space-y-4">
          <div className="w-full h-32 bg-slate-100 rounded-2xl" />
          <div className="w-24 h-24 bg-slate-100 rounded-full -mt-12" />
          <div className="w-40 h-6 bg-slate-100 rounded" />
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="max-w-xl mx-auto px-4 py-6 pb-24 text-center">
        <p className="text-slate-400">Kullanıcı bulunamadı.</p>
        <button onClick={onBack} className="mt-4 text-sm text-sky-500 hover:underline">Geri dön</button>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto px-4 py-6 pb-24">
      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarChange} />
      <div className="flex items-center gap-3 mb-4">
        {!isOwn && (
          <button onClick={onBack} className="p-2 bg-white rounded-xl border border-slate-100 shadow-sm text-slate-600 hover:text-slate-900 transition-all">
            <ArrowLeft className="w-5 h-5" />
          </button>
        )}
        <h1 className="text-xl font-bold text-slate-900">Profil</h1>
      </div>

      {/* Banner */}
  <div className="profile-banner relative z-0 h-32 overflow-hidden rounded-t-2xl bg-gradient-to-br from-violet-500 via-sky-400 to-cyan-400">
  {profile.banner_url && <img src={profile.banner_url} alt="" className="w-full h-full object-cover" />}
  </div>

      {/* Profile header */}
      <div className="relative z-10 rounded-b-2xl border border-slate-100 border-t-0 bg-white px-6 pb-6 pt-0 shadow-sm">
        <div className="relative z-20 -mt-12 mb-4 inline-block">
          <Avatar name={profile.display_name} id={profile.id} url={profile.avatar_url} profile={profile} size="xl" />
          {isOwn && (
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingAvatar}
              className="absolute bottom-0 right-0 w-7 h-7 bg-sky-500 text-white rounded-full flex items-center justify-center shadow-lg hover:bg-sky-600 transition-colors disabled:opacity-50"
              title="Avatar değiştir"
            >
              <Camera className="w-3.5 h-3.5" />
            </button>
          )}
          {uploadingAvatar && (
            <div className="absolute inset-0 rounded-full bg-black/40 flex items-center justify-center">
              <div className="w-6 h-6 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            </div>
          )}
        </div>

        <div className="flex items-start justify-between mb-3">
          <div className="flex-1 min-w-0">
            {editing ? (
              <form onSubmit={saveEdit} className="space-y-3 mt-2">
                <input type="text" value={editName} onChange={(e) => setEditName(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-sky-400" placeholder="İsim" />
                <textarea value={editBio} onChange={(e) => setEditBio(e.target.value)} rows={2} maxLength={160} placeholder="Bio" className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-sky-400 resize-none" />
                <input type="text" value={editCity} onChange={(e) => setEditCity(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-sky-400" placeholder="Şehir" />
                <input type="text" value={editInterests} onChange={(e) => setEditInterests(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-sky-400" placeholder="İlgi alanları (virgülle ayır)" />
                <textarea value={editSocialLink} onChange={(e) => { setEditSocialLink(e.target.value); setProfileLinkError(''); }} rows={3} maxLength={600} className="w-full resize-none px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-sky-400" placeholder="En fazla 3 web veya sosyal medya bağlantısı (her satıra bir URL)" aria-label="Profil bağlantıları" />
                {profileLinkError && <p role="alert" className="text-xs text-rose-600">{profileLinkError}</p>}
                <div className="flex gap-2">
                  <button type="submit" disabled={saving} className="flex items-center gap-1.5 px-4 py-2 bg-sky-500 text-white text-sm font-medium rounded-lg hover:bg-sky-600 disabled:opacity-50">
                    <Save className="w-4 h-4" /> Kaydet
                  </button>
                  <button type="button" onClick={() => setEditing(false)} className="px-4 py-2 text-sm text-slate-500 rounded-lg hover:bg-slate-50">İptal</button>
                </div>
              </form>
            ) : (
              <>
                <div className="flex items-center gap-1.5">
                  <h2 className="text-xl font-bold text-slate-900">{profile.display_name}</h2>
                  {profile.verified && <BadgeCheck className="w-5 h-5 text-sky-500" />}
                  {profile.is_vip && (
                    <span className="flex items-center gap-0.5 px-1.5 py-0.5 bg-gradient-to-r from-amber-400 to-yellow-500 text-white text-[10px] font-bold rounded-full">
                      <Crown className="w-2.5 h-2.5" /> VIP
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-400">{timeAgo(profile.created_at)} önce katıldı</p>
                {profile.bio && <p className="text-sm text-slate-600 mt-2">{profile.bio}</p>}
                {profile.city && <p className="text-xs text-slate-400 mt-1">📍 {profile.city}</p>}
                {profile.interests && profile.interests.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {profile.interests.map((tag) => <span key={tag} className="px-2 py-0.5 bg-slate-100 text-slate-600 text-xs rounded-full">{tag}</span>)}
                  </div>
                )}
                {safeProfileLinks(profile.social_link).length > 0 && <div className="mt-2 flex flex-wrap gap-2">{safeProfileLinks(profile.social_link).map((link, index) => <a key={`${link}-${index}`} href={link} target="_blank" rel="noopener noreferrer" className="text-xs text-sky-500 hover:underline">{new URL(link).hostname}</a>)}</div>}
              </>
            )}
          </div>
        </div>

        {!editing && (
          <div className="flex gap-6 pt-4 border-t border-slate-50">
            <div><span className="text-lg font-bold text-slate-900">{posts.length}</span><span className="text-sm text-slate-400 ml-1">gönderi</span></div>
            <button onClick={() => setFollowList('followers')} className="text-left hover:opacity-70 transition-opacity"><span className="text-lg font-bold text-slate-900">{followerCount}</span><span className="text-sm text-slate-400 ml-1">takipçi</span></button>
            <button onClick={() => setFollowList('following')} className="text-left hover:opacity-70 transition-opacity"><span className="text-lg font-bold text-slate-900">{followingCount}</span><span className="text-sm text-slate-400 ml-1">takip</span></button>
          </div>
        )}

        {!editing && (
          <div className="flex gap-2 mt-4">
            <button onClick={() => setShowBadges(true)} className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-amber-50 text-amber-700 text-sm font-medium rounded-xl hover:bg-amber-100 transition-colors">
              <Award className="w-4 h-4" /> {badgeCount} Rozet
            </button>
            {isOwn && (
              <button onClick={() => setShowCoinStore(true)} className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-sky-50 text-sky-700 text-sm font-medium rounded-xl hover:bg-sky-100 transition-colors">
                <Coin className="w-4 h-4" /> {profile.coins} Coin
              </button>
            )}
          </div>
        )}

        {!editing && (
          <div className="flex gap-2 mt-3">
            {isOwn ? (
              <>
                <button onClick={startEdit} className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-slate-50 text-slate-700 text-sm font-medium rounded-xl hover:bg-slate-100 transition-colors">
                  <Settings className="w-4 h-4" /> Düzenle
                </button>
                <button onClick={onSettingsClick} className="rounded-xl bg-slate-50 px-3 py-2.5 text-slate-700" aria-label="Ayarlar"><Settings className="h-4 w-4" /></button>
                {isAdmin && (
                  <button onClick={onAdminClick} className="px-4 py-2.5 bg-gradient-to-r from-rose-500 to-orange-500 text-white text-sm font-medium rounded-xl hover:shadow-md transition-all flex items-center gap-1.5">
                    <Shield className="w-4 h-4" /> Yönetici
                  </button>
                )}
                <button onClick={signOut} className="px-4 py-2.5 bg-rose-50 text-rose-600 text-sm font-medium rounded-xl hover:bg-rose-100 transition-colors">Çıkış</button>
              </>
            ) : (
              <>
                <button onClick={toggleFollow} disabled={isBlocked} className={`flex-1 flex items-center justify-center gap-2 py-2.5 text-sm font-medium rounded-xl transition-all disabled:opacity-50 ${isFollowing ? 'bg-slate-100 text-slate-700 hover:bg-slate-200' : 'bg-gradient-to-r from-sky-500 to-emerald-500 text-white shadow-sm hover:shadow-md'}`}>
                  {isFollowing ? <><UserCheck className="w-4 h-4" /> Takip Ediliyor</> : <><UserPlus className="w-4 h-4" /> Takip Et</>}
                </button>
                <button type="button" onClick={() => void toggleBlock()} aria-pressed={isBlocked} className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors ${isBlocked ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-rose-100 bg-rose-50 text-rose-700 hover:bg-rose-100'}`}>
                  {isBlocked ? <><UserCheck className="h-4 w-4" /> Engeli kaldır</> : <><Ban className="h-4 w-4" /> Engelle</>}
                </button>
                <button type="button" onClick={() => { setModerationFeedback(''); setShowUserReport(true); }} aria-label="Kullanıcıyı şikayet et" className="rounded-xl border border-slate-200 px-3 py-2.5 text-slate-600 hover:bg-slate-50">
                  <Flag className="h-4 w-4" />
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Profil sekmeleri (Gönderiler / Kaydedilenler / Oyunlar / Temalar) */}
      {isOwn && (
        <div className="flex gap-1.5 mt-4 mb-3 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }} role="tablist">
          {PROFILE_TABS.map((t) => {
            const Icon = t.icon;
            const isActive = postTab === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                aria-selected={isActive}
                onClick={() => setPostTab(t.id)}
                className={`flex-1 shrink-0 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-medium whitespace-nowrap transition-all ${isActive ? 'bg-slate-900 text-white' : 'bg-white text-slate-500 border border-slate-100'}`}
              >
                <Icon className="w-4 h-4" /> {t.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Oyunlar sekmesi */}
      {isOwn && postTab === 'games' && (
        <div className="-mx-4">
          <GamesScreen onProfileClick={onProfileClick} />
        </div>
      )}

      {/* Temalar sekmesi */}
      {isOwn && postTab === 'themes' && (
        <div className="-mx-4">
          <ThemesScreen />
        </div>
      )}

      {/* Gönderiler / Kaydedilenler */}
      <div className={`mt-4 flex flex-col gap-4 ${isOwn && (postTab === 'games' || postTab === 'themes') ? 'hidden' : ''}`}>
        {postTab === 'saved' && isOwn ? (
          <>
            <form onSubmit={createSavedCollection} className="flex gap-2 rounded-2xl border border-slate-100 bg-white p-3 shadow-sm">
              <label className="sr-only" htmlFor="saved-collection-name">Yeni koleksiyon adı</label>
              <input id="saved-collection-name" value={newCollectionName} onChange={(event) => setNewCollectionName(event.target.value)} maxLength={40} placeholder="Yeni koleksiyon adı" className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-sky-400 focus:outline-none" />
              <button type="submit" disabled={!newCollectionName.trim()} className="rounded-xl bg-sky-500 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40">Oluştur</button>
            </form>
            {collectionError && <p role="alert" className="text-sm text-rose-600">{collectionError}</p>}
            <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Kaydedilen koleksiyonları">
              {[{ id: 'all', name: 'Tümü' }, { id: 'uncategorized', name: 'Koleksiyonsuz' }, ...savedCollections].map((collection) => (
                <button key={collection.id} type="button" aria-pressed={collectionFilter === collection.id} onClick={() => setCollectionFilter(collection.id)} className={`shrink-0 rounded-xl px-3 py-2 text-sm font-medium ${collectionFilter === collection.id ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-600'}`}>{collection.name}</button>
              ))}
            </div>
            {savedPosts.filter((post) => collectionFilter === 'all' || (collectionFilter === 'uncategorized' ? !savedCollectionIds[post.id] : savedCollectionIds[post.id] === collectionFilter)).length === 0 ? (
              <div className="rounded-2xl border border-slate-100 bg-white py-12 text-center">
                <Bookmark className="mx-auto mb-3 h-12 w-12 text-slate-200" />
                <p className="text-sm text-slate-400">Bu koleksiyonda kaydedilen gönderi yok.</p>
              </div>
            ) : savedPosts.filter((post) => collectionFilter === 'all' || (collectionFilter === 'uncategorized' ? !savedCollectionIds[post.id] : savedCollectionIds[post.id] === collectionFilter)).map((post) => (
              <div key={post.id} className="flex flex-col gap-2">
                <label className="flex items-center gap-2 self-end text-xs text-slate-500">Koleksiyon
                  <select aria-label={`${post.profile?.display_name ?? 'Gönderi'} koleksiyonu`} value={savedCollectionIds[post.id] ?? ''} onChange={(event) => void moveSavedPost(post.id, event.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-700">
                    <option value="">Koleksiyonsuz</option>
                    {savedCollections.map((collection) => <option key={collection.id} value={collection.id}>{collection.name}</option>)}
                  </select>
                </label>
                <PostCard post={{ ...post, saved_by_me: true, profile: post.profile ?? undefined }} onProfileClick={onProfileClick} onSaveChange={(isSaved) => { if (!isSaved) setSavedPosts((items) => items.filter((item) => item.id !== post.id)); }} />
              </div>
            ))}
          </>
        ) : posts.length === 0 ? (
          <div className="py-12 text-center"><p className="text-sm text-slate-400">Henüz gönderi yok.</p></div>
        ) : (
          posts.map((post) => (
            <PostCard key={post.id} post={{ ...post, profile: post.profile ?? (isOwn ? myProfile ?? undefined : undefined) }} onProfileClick={onProfileClick} onPostDeleted={() => setPosts((items) => items.filter((item) => item.id !== post.id))} />
          ))
        )}
      </div>

      {moderationFeedback && !showUserReport && <p role="status" className="mt-3 text-sm text-sky-700">{moderationFeedback}</p>}

      {showUserReport && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" onClick={() => setShowUserReport(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby="user-report-title" className="w-full rounded-t-3xl bg-white p-6 sm:max-w-md sm:rounded-3xl" onClick={(event) => event.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 id="user-report-title" className="text-lg font-bold text-slate-900">Kullanıcıyı şikayet et</h2>
              <button type="button" onClick={() => setShowUserReport(false)} aria-label="Kapat" className="rounded-lg p-1.5 hover:bg-slate-100"><X className="h-5 w-5 text-slate-500" /></button>
            </div>
            <form onSubmit={submitUserReport} className="flex flex-col gap-3">
              <label htmlFor="user-report-reason" className="text-sm text-slate-600">Sorunu kısaca açıklayın</label>
              <textarea id="user-report-reason" value={userReportReason} onChange={(event) => setUserReportReason(event.target.value)} rows={4} maxLength={2000} required className="w-full resize-none rounded-xl border border-slate-200 p-3 text-sm focus:border-sky-400 focus:outline-none" />
              <button type="submit" disabled={!userReportReason.trim()} className="rounded-xl bg-sky-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">Şikayeti gönder</button>
            </form>
          </div>
        </div>
      )}

      {/* Coin Store Modal */}
      {showCoinStore && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setShowCoinStore(false)}>
          <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Coin className="w-6 h-6 text-amber-500" />
                <h2 className="text-lg font-bold text-slate-900">Coin Mağazası</h2>
              </div>
              <button onClick={() => setShowCoinStore(false)} className="p-1.5 hover:bg-slate-100 rounded-lg">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="flex items-center gap-2 mb-4 p-3 bg-amber-50 rounded-xl">
              <Coin className="w-5 h-5 text-amber-500" />
              <span className="text-sm font-semibold text-amber-700">Mevcut: {profile.coins} coin</span>
            </div>
            <div className="space-y-3">
              {COIN_PACKS.map((pack) => (
                <div key={pack.coins} className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center">
                      <Coin className="w-5 h-5 text-white" />
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900 text-sm">{pack.coins} Coin</p>
                      <p className="text-xs text-slate-400">{pack.desc}</p>
                    </div>
                  </div>
                  <button className="px-4 py-2 bg-slate-900 text-white text-sm font-medium rounded-xl hover:bg-slate-800 transition-colors">{pack.price}</button>
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-400 mt-4 text-center">Coin satın almak için ödeme altyapısının yapılandırılması gerekir.</p>
          </div>
        </div>
      )}
    </div>
  );
}
