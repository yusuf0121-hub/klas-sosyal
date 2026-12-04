import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { AuthProvider, useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { useBadgeChecker } from '@/hooks/useBadges';
import AuthScreen from '@/screens/AuthScreen';
import HomeScreen from '@/screens/HomeScreen';
import SearchScreen from '@/screens/SearchScreen';
import CreatePostScreen from '@/screens/CreatePostScreen';
import MessagesScreen from '@/screens/MessagesScreen';
import NotificationsScreen from '@/screens/NotificationsScreen';
import ProfileScreen from '@/screens/ProfileScreen';
import AdminScreen from '@/screens/AdminScreen';
import SettingsScreen from '@/screens/SettingsScreen';
import LocationMapScreen from '@/screens/LocationMapScreen';
import ModerationScreen from '@/screens/ModerationScreen';
import DiscoveryHubScreen from '@/screens/DiscoveryHubScreen';
import DailyTasksScreen from '@/screens/DailyTasksScreen';
import SocialHubScreen from '@/screens/SocialHubScreen';
import LiveRoomScreen from '@/screens/LiveRoomScreen';
import CreatorStudioScreen from '@/screens/CreatorStudioScreen';
import { parseKlasWebPath, type KlasWebDocument, type KlasWebInitialSection } from '@/types/klas-web';
import type { KlasService } from '@/types/klas-services';

const KlasWebScreen = lazy(() => import('@/screens/KlasWebScreen'));
const KlasWebPublicSiteScreen = lazy(() => import('@/screens/KlasWebPublicSiteScreen'));
const KlasServicesCenterScreen = lazy(() => import('@/screens/KlasServicesCenterScreen'));
import PersonalAssistant from '@/components/PersonalAssistant';
import BottomNav, { type Tab } from '@/components/BottomNav';
import AppHeader from '@/components/AppHeader';
import { ThemeProvider, useTheme } from '@/lib/ThemeProvider';
import { Sparkles, Bell, X, Heart, MessageCircle, UserPlus, ArrowLeft } from 'lucide-react';
import type { Notification } from '@/lib/supabase';
import { timeAgo } from '@/lib/utils';
import Avatar from '@/components/Avatar';
import NotificationPermissionCard from '@/components/NotificationPermissionCard';
import { ProfilePresenceProvider } from '@/lib/ProfilePresenceProvider';

/** Alt bardaki 3 sekmenin dışında kalan, tam ekran açılan alanlar. */
type Overlay = 'create' | 'messages' | 'notifications' | 'tasks' | 'assistant' | 'groups' | 'admin' | 'settings' | 'location-map' | 'moderation' | 'discover' | 'live' | 'studio' | 'web' | 'services' | null;

const OVERLAY_TITLES: Record<Exclude<Overlay, null>, string> = {
  create: 'Yeni Gönderi',
  messages: 'Mesajlar',
  notifications: 'Bildirimler',
  tasks: 'Günlük Görevler',
  assistant: 'Klas AI',
  groups: 'Gruplar',
  admin: 'Yönetici Paneli',
  settings: 'Ayarlar',
  'location-map': 'Konum Haritası',
  moderation: 'Gizlilik ve Moderasyon',
  discover: 'Keşfet Merkezi',
  live: 'Canlı Yayın',
  studio: 'İçerik Üretici Stüdyosu',
  web: 'Klas Web',
  services: 'Klas Merkezi',
};

function MainApp() {
  const { user, profile, loading } = useAuth();
  const [matrixMode, setMatrixMode] = useState(false);
  const { isDark, textColor, cardBg, cardBorder, subtextColor } = useTheme();
  const { checkAndAward } = useBadgeChecker();

  const [tab, setTab] = useState<Tab>('home');
  const [overlay, setOverlay] = useState<Overlay>(() => window.location.pathname === '/klas-merkezi' ? 'services' : null);
  const [serviceInitialKey, setServiceInitialKey] = useState<string | undefined>(() => new URLSearchParams(window.location.search).get('service') ?? undefined);
  const [webInitialAddress, setWebInitialAddress] = useState<string>();
  const [webInitialSection, setWebInitialSection] = useState<KlasWebInitialSection>();
  const [webInitialDocument, setWebInitialDocument] = useState<KlasWebDocument>();
  const [createInitialContent, setCreateInitialContent] = useState('');
  const [viewingProfile, setViewingProfile] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [chatOpen, setChatOpen] = useState(false);
  const [showNotifPanel, setShowNotifPanel] = useState(false);
  const [recentNotifs, setRecentNotifs] = useState<Notification[]>([]);
  const appHistoryReady = useRef(false);
  const navigationState = useRef({ chatOpen, overlay, showNotifPanel, tab, viewingProfile });
  navigationState.current = { chatOpen, overlay, showNotifPanel, tab, viewingProfile };

  useEffect(() => {
    if (appHistoryReady.current) return;
    appHistoryReady.current = true;
    window.history.pushState({ klasSosyal: true }, '', window.location.href);
    const handleBackButton = () => {
      const current = navigationState.current;
      if (current.showNotifPanel) setShowNotifPanel(false);
      else if (current.chatOpen) setChatOpen(false);
      else if (current.overlay) setOverlay(null);
      else if (current.viewingProfile) setViewingProfile(null);
      else if (current.tab !== 'home') setTab('home');
      window.history.pushState({ klasSosyal: true }, '', window.location.href);
    };
    window.addEventListener('popstate', handleBackButton);
    return () => window.removeEventListener('popstate', handleBackButton);
  }, []);

  useEffect(() => {
    if (user) checkAndAward();
  }, [user, checkAndAward]);

  useEffect(() => {
    const onEgg = (event: Event) => setMatrixMode((event as CustomEvent<boolean>).detail);
    window.addEventListener('klas-easter-egg', onEgg);
    return () => window.removeEventListener('klas-easter-egg', onEgg);
  }, []);

  useEffect(() => {
    if (user && profile) {
      supabase.from('profiles').update({ last_login_at: new Date().toISOString() }).eq('id', user.id);
    }
  }, [user, profile]);

  useEffect(() => {
    if (!user) return;
    let active = true;

    async function checkUnread() {
      const { count } = await supabase
        .from('notifications')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', user!.id)
        .eq('read', false);
      if (active) setUnreadCount(count ?? 0);
    }
    checkUnread();

    async function loadRecentNotifs() {
      const { data } = await supabase
        .from('notifications')
        .select('*, actor:profiles!notifications_actor_id_fkey(*)')
        .eq('user_id', user!.id)
        .order('created_at', { ascending: false })
        .limit(10);
      if (active) setRecentNotifs((data ?? []) as unknown as Notification[]);
    }
    loadRecentNotifs();

    const channel = supabase
      .channel('notifications')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
        () => {
          if (active) {
            setUnreadCount((c) => c + 1);
            loadRecentNotifs();
            setShowNotifPanel(true);
          }
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [user]);

  // Mesaj rozeti: mesaj alanı kapalıyken gelen yeni mesajları sayar.
  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel('inbox-badge')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (payload) => {
        const senderId = (payload.new as { sender_id?: string })?.sender_id;
        if (senderId && senderId !== user.id) setUnreadMessages((c) => c + 1);
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [user]);

  const openOverlay = useCallback((next: Exclude<Overlay, null>) => {
    setViewingProfile(null);
    if (window.location.pathname === '/klas-merkezi') window.history.replaceState({ klasSosyal: true }, '', '/');
    if (next === 'notifications') {
      setUnreadCount(0);
      setShowNotifPanel(false);
    }
    if (next === 'messages') setUnreadMessages(0);
    setOverlay(next);
  }, []);

  const openKlasWeb = useCallback((address?: string, initialSection?: KlasWebInitialSection) => {
    setWebInitialDocument(undefined);
    setWebInitialAddress(address);
    setWebInitialSection(initialSection);
    openOverlay('web');
  }, [openOverlay]);

  const openKlasWebWithDocument = useCallback((document: KlasWebDocument) => {
    setWebInitialAddress(undefined);
    setWebInitialSection(undefined);
    setWebInitialDocument(document);
    openOverlay('web');
  }, [openOverlay]);

  const openServicesCenter = useCallback((initialServiceKey?: string) => {
    setServiceInitialKey(initialServiceKey);
    const nextPath = initialServiceKey ? `/klas-merkezi?service=${encodeURIComponent(initialServiceKey)}` : '/klas-merkezi';
    if (window.location.pathname === '/klas-merkezi') window.history.replaceState({ klasSosyal: true, view: 'services' }, '', nextPath);
    else window.history.pushState({ klasSosyal: true, view: 'services' }, '', nextPath);
    setViewingProfile(null);
    setChatOpen(false);
    setOverlay('services');
  }, []);

  const closeOverlay = useCallback(() => {
    setOverlay(null);
    if (overlay === 'services' && window.location.pathname === '/klas-merkezi') window.history.replaceState({ klasSosyal: true }, '', '/');
    setChatOpen(false);
    setCreateInitialContent('');
    setWebInitialAddress(undefined);
    setWebInitialSection(undefined);
    setWebInitialDocument(undefined);
  }, [overlay]);

  const createWithPrompt = useCallback((prompt: string) => {
    setCreateInitialContent(prompt);
    openOverlay('create');
  }, [openOverlay]);

  const handleTabChange = useCallback((next: Tab) => {
    setOverlay(null);
    if (window.location.pathname === '/klas-merkezi') window.history.replaceState({ klasSosyal: true }, '', '/');
    setChatOpen(false);
    setViewingProfile(null);
    setTab(next);
  }, []);

  const openProfile = useCallback((id: string) => {
    setOverlay(null);
    if (window.location.pathname === '/klas-merkezi') window.history.replaceState({ klasSosyal: true }, '', '/');
    setChatOpen(false);
    setViewingProfile(id);
  }, []);

  const openKlasService = useCallback((service: KlasService) => {
    if (service.status !== 'available' || service.route_target === 'planned') {
      openServicesCenter(service.service_key);
      return;
    }
    switch (service.route_target) {
      case 'home': handleTabChange('home'); break;
      case 'search': handleTabChange('search'); break;
      case 'profile': openProfile(user!.id); break;
      case 'settings': openOverlay('settings'); break;
      case 'messages': openOverlay('messages'); break;
      case 'groups': openOverlay('groups'); break;
      case 'live': openOverlay('live'); break;
      case 'assistant': openOverlay('assistant'); break;
      case 'create': openOverlay('create'); break;
      case 'moderation': openOverlay('moderation'); break;
      case 'web': {
        const section: KlasWebInitialSection = service.service_key === 'siteolustur' ? 'create' : service.service_key === 'sitelerim' ? 'sites' : service.service_key === 'yayinla' ? 'domains' : 'discover';
        openKlasWeb(undefined, section);
        break;
      }
      case 'services-center': openServicesCenter(service.service_key); break;
      default: openServicesCenter(service.service_key);
    }
  }, [handleTabChange, openKlasWeb, openOverlay, openProfile, openServicesCenter, user]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: isDark ? '#0f172a' : '#f8fafc' }}>
        <div className="flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-400 to-emerald-400 flex items-center justify-center animate-pulse">
            <Sparkles className="w-6 h-6 text-white" />
          </div>
          <p className="text-sm font-semibold" style={{ color: subtextColor }}>Klas Sosyal yükleniyor...</p>
        </div>
      </div>
    );
  }

  if (!user) return <AuthScreen />;

  const showChrome = !chatOpen && overlay !== 'web';
  const currentUserId = user.id;

  /** Alt bar + üst header her zaman aynı yerde durur, sadece içerik değişir. */
  function renderContent() {
    if (overlay) {
      return (
        <>
          {overlay !== 'messages' && overlay !== 'web' && (
            <div className="max-w-xl mx-auto flex items-center gap-3 px-4 pt-4">
              <button
                onClick={closeOverlay}
                className="p-2 rounded-xl shadow-sm transition-all hover:scale-105"
                style={{ background: cardBg, border: `1px solid ${cardBorder}`, color: subtextColor }}
                aria-label="Geri"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h1 className="text-xl font-bold" style={{ color: textColor }}>{OVERLAY_TITLES[overlay]}</h1>
            </div>
          )}
          {overlay === 'create' && <CreatePostScreen initialContent={createInitialContent} onPosted={() => { closeOverlay(); setTab('home'); }} />}
          {overlay === 'messages' && <MessagesScreen onChatOpenChange={setChatOpen} />}
          {overlay === 'notifications' && <NotificationsScreen onProfileClick={openProfile} />}
          {overlay === 'tasks' && <DailyTasksScreen onClose={closeOverlay} />}
          {overlay === 'assistant' && <PersonalAssistant displayName={profile?.display_name ?? undefined} onCreateWebsite={openKlasWebWithDocument} />}
          {overlay === 'groups' && <SocialHubScreen />}
          {overlay === 'admin' && profile?.is_admin && <AdminScreen onBack={closeOverlay} />}
          {overlay === 'settings' && <SettingsScreen onClose={closeOverlay} onLocationMap={() => openOverlay('location-map')} onModeration={() => openOverlay('moderation')} onStudio={() => openOverlay('studio')} />}
          {overlay === 'location-map' && <LocationMapScreen onBack={closeOverlay} />}
          {overlay === 'moderation' && <ModerationScreen onClose={closeOverlay} />}
          {overlay === 'discover' && <DiscoveryHubScreen onClose={closeOverlay} onTasksClick={() => openOverlay('tasks')} />}
          {overlay === 'live' && <LiveRoomScreen onClose={closeOverlay} />}
          {overlay === 'studio' && <CreatorStudioScreen onClose={closeOverlay} />}
          {overlay === 'web' && <Suspense fallback={<div className="px-4 py-10 text-center text-sm" style={{ color: subtextColor }}>Klas Web açılıyor…</div>}><KlasWebScreen key={`${webInitialSection ?? 'default'}-${webInitialAddress ?? ''}`} onClose={closeOverlay} onResolveService={openKlasService} initialAddress={webInitialAddress} initialSection={webInitialSection} initialDocument={webInitialDocument} /></Suspense>}
          {overlay === 'services' && <Suspense fallback={<div className="px-4 py-10 text-center text-sm" style={{ color: subtextColor }}>Klas Merkezi açılıyor…</div>}><KlasServicesCenterScreen onClose={closeOverlay} onOpenService={openKlasService} initialServiceKey={serviceInitialKey} /></Suspense>}
        </>
      );
    }

    if (viewingProfile) {
      return (
        <ProfileScreen
          userId={viewingProfile}
          onBack={() => setViewingProfile(null)}
          onProfileClick={openProfile}
        />
      );
    }

    if (tab === 'home') return <><NotificationPermissionCard /><HomeScreen onProfileClick={openProfile} onCreateClick={() => openOverlay('create')} onCreateWithPrompt={createWithPrompt} onDiscoverClick={() => handleTabChange('search')} onLiveClick={() => openOverlay('live')} /></>;
    if (tab === 'search') return <SearchScreen onProfileClick={openProfile} onOpenKlasWeb={openKlasWeb} />;
    return (
      <ProfileScreen
        userId={currentUserId}
        onBack={() => setTab('home')}
        onProfileClick={openProfile}
        isAdmin={profile?.is_admin ?? false}
        onAdminClick={() => openOverlay('admin')}
        onSettingsClick={() => openOverlay('settings')}
      />
    );
  }

  return (
    <div className={`min-h-screen ${matrixMode ? 'matrix-mode' : ''}`}>
      {showChrome && (
        <AppHeader
          unreadMessages={unreadMessages}
          unreadNotifications={unreadCount}
          onMessagesClick={() => (overlay === 'messages' ? closeOverlay() : openOverlay('messages'))}
          onNotificationsClick={() => (overlay === 'notifications' ? closeOverlay() : openOverlay('notifications'))}
          onTasksClick={() => (overlay === 'tasks' ? closeOverlay() : openOverlay('tasks'))}
          onAssistantClick={() => (overlay === 'assistant' ? closeOverlay() : openOverlay('assistant'))}
          onGroupsClick={() => (overlay === 'groups' ? closeOverlay() : openOverlay('groups'))}
          onWebClick={() => openKlasWeb()}
          onServicesClick={() => openServicesCenter()}
        />
      )}

      {/* Anlık bildirim açılır kutusu */}
      {showNotifPanel && overlay !== 'notifications' && (
        <div className="fixed top-16 right-3 z-50 w-80 max-w-[calc(100vw-1.5rem)]" style={{ maxHeight: '70vh' }}>
          <div className="rounded-2xl shadow-2xl overflow-hidden" style={{ background: cardBg, border: `1px solid ${cardBorder}` }}>
            <div className="flex items-center justify-between px-4 py-3 border-b" style={{ borderColor: cardBorder }}>
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-sky-500" />
                <span className="text-sm font-semibold" style={{ color: textColor }}>Bildirimler</span>
                {unreadCount > 0 && <span className="px-1.5 py-0.5 bg-rose-500 text-white text-[10px] rounded-full">{unreadCount}</span>}
              </div>
              <button onClick={() => setShowNotifPanel(false)} className="p-1 rounded-lg hover:bg-black/5" aria-label="Kapat">
                <X className="w-4 h-4" style={{ color: subtextColor }} />
              </button>
            </div>
            <div className="overflow-y-auto" style={{ maxHeight: '50vh' }}>
              {recentNotifs.length === 0 ? (
                <p className="text-center text-sm py-8" style={{ color: subtextColor }}>Bildirim yok</p>
              ) : (
                recentNotifs.map((n) => (
                  <button
                    key={n.id}
                    onClick={() => openOverlay('notifications')}
                    className="w-full flex items-center gap-3 px-4 py-3 hover:bg-black/5 transition-colors text-left"
                    style={{ borderBottom: `1px solid ${cardBorder}` }}
                  >
                    <Avatar name={n.actor?.display_name ?? '?'} id={n.actor_id} url={n.actor?.avatar_url} profile={n.actor} size="sm" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm truncate" style={{ color: textColor }}>
                        <span className="font-medium">{n.actor?.display_name}</span>{' '}
                        {n.type === 'like' && 'gönderini beğendi'}
                        {n.type === 'comment' && 'gönderine yorum yaptı'}
                        {n.type === 'follow' && 'seni takip etti'}
                      </p>
                      <p className="text-xs" style={{ color: subtextColor }}>{timeAgo(n.created_at)}</p>
                    </div>
                    {n.type === 'like' && <Heart className="w-4 h-4 text-rose-400 shrink-0" />}
                    {n.type === 'comment' && <MessageCircle className="w-4 h-4 text-sky-400 shrink-0" />}
                    {n.type === 'follow' && <UserPlus className="w-4 h-4 text-emerald-400 shrink-0" />}
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {renderContent()}

      {showChrome && tab === 'home' && !overlay && !viewingProfile && <button type="button" onClick={() => openOverlay('create')} className="fixed bottom-20 right-5 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-sky-500 to-emerald-500 text-white shadow-xl shadow-sky-500/30 transition hover:scale-105" aria-label="Video veya reels paylaş"><img src="https://hebbkx1anhila5yf.public.blob.vercel-storage.com/image-OTzNTsYYiW0eTD6Pm4ME6sUB961RFi.png" alt="" className="h-7 w-7 rounded-full object-cover [filter:invert(1)] [mix-blend-mode:screen]" /></button>}
      {showChrome && <BottomNav active={tab} onChange={handleTabChange} />}
    </div>
  );
}

export default function App() {
  const publicSite = parseKlasWebPath(window.location.pathname);
  if (publicSite) return <Suspense fallback={<main className="flex min-h-screen items-center justify-center bg-white text-sm text-slate-500">Klas Web sayfası yükleniyor…</main>}><KlasWebPublicSiteScreen slug={publicSite.slug} suffix={publicSite.suffix} /></Suspense>;

  return (
    <AuthProvider>
      <ThemeProvider>
        <ProfilePresenceProvider>
          <MainApp />
        </ProfilePresenceProvider>
      </ThemeProvider>
    </AuthProvider>
  );
}
