import { useCallback, useEffect, useMemo, useState } from 'react';
import { AtSign, Bell, CheckCheck, Heart, Info, MessageCircle, UserPlus } from 'lucide-react';
import { supabase, type Notification } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/ThemeProvider';
import { timeAgo } from '@/lib/utils';
import Avatar from '@/components/Avatar';

type Props = {
  onProfileClick: (userId: string) => void;
  onUnreadChange?: (count: number) => void;
};

type Filter = 'all' | 'unread';

export default function NotificationsScreen({ onProfileClick, onUnreadChange }: Props) {
  const { user } = useAuth();
  const { cardBg, cardBorder, textColor, subtextColor } = useTheme();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('all');
  const unreadCount = useMemo(() => notifications.filter((item) => !item.read).length, [notifications]);

  const load = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from('notifications')
      .select('*, actor:profiles!notifications_actor_id_fkey(*), post:posts(*)')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(100);
    setNotifications((data ?? []) as Notification[]);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    void load();
    const channel = supabase.channel(`notifications-${user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` }, () => { void load(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [load, user]);

  useEffect(() => { onUnreadChange?.(unreadCount); }, [onUnreadChange, unreadCount]);

  async function markAllRead() {
    if (!user || unreadCount === 0) return;
    const { error } = await supabase.from('notifications').update({ read: true }).eq('user_id', user.id).eq('read', false);
    if (!error) setNotifications((items) => items.map((item) => ({ ...item, read: true })));
  }

  async function openNotification(notification: Notification) {
    if (!notification.read) {
      const { error } = await supabase.from('notifications').update({ read: true }).eq('id', notification.id).eq('user_id', user?.id);
      if (!error) setNotifications((items) => items.map((item) => item.id === notification.id ? { ...item, read: true } : item));
    }
    if (notification.actor_id) onProfileClick(notification.actor_id);
  }

  const iconFor = (type: Notification['type']) => {
    if (type === 'like') return <Heart className="h-4 w-4 text-rose-500 fill-current" />;
    if (type === 'comment') return <MessageCircle className="h-4 w-4 text-sky-500" />;
    if (type === 'message') return <MessageCircle className="h-4 w-4 text-violet-500" />;
    if (type === 'mention') return <AtSign className="h-4 w-4 text-amber-500" />;
    if (type === 'system') return <Info className="h-4 w-4 text-slate-500" />;
    return <UserPlus className="h-4 w-4 text-emerald-500" />;
  };

  const textFor = (type: Notification['type']) => {
    if (type === 'like') return 'gönderini beğendi.';
    if (type === 'comment') return 'gönderine yorum yaptı.';
    if (type === 'message') return 'sana mesaj gönderdi.';
    if (type === 'mention') return 'bir gönderide senden bahsetti.';
    if (type === 'system') return 'sistem bildirimi gönderdi.';
    return 'seni takip etmeye başladı.';
  };

  const visibleNotifications = notifications.filter((item) => filter === 'all' || !item.read);

  return (
    <div className="mx-auto max-w-xl px-4 py-6 pb-24">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold" style={{ color: textColor }}>Bildirimler</h1>
          <p className="mt-1 text-sm" style={{ color: subtextColor }}>{unreadCount ? `${unreadCount} okunmamış bildirim` : 'Hepsi güncel'}</p>
        </div>
        <button type="button" onClick={() => void markAllRead()} disabled={!unreadCount} className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium disabled:opacity-40" style={{ background: cardBg, borderColor: cardBorder, color: textColor }}>
          <CheckCheck className="h-4 w-4" /> Tümünü okundu yap
        </button>
      </div>

      <div className="mb-4 flex gap-2" role="tablist" aria-label="Bildirim filtresi">
        {([{ id: 'all', label: 'Tümü' }, { id: 'unread', label: `Okunmamış${unreadCount ? ` · ${unreadCount}` : ''}` }] as const).map((item) => (
          <button key={item.id} type="button" role="tab" aria-selected={filter === item.id} onClick={() => setFilter(item.id)} className={`rounded-xl px-4 py-2 text-sm font-semibold ${filter === item.id ? 'bg-sky-500 text-white' : 'border'}`} style={filter === item.id ? undefined : { background: cardBg, borderColor: cardBorder, color: subtextColor }}>{item.label}</button>
        ))}
      </div>

      {loading ? (
        <div className="flex flex-col gap-3" aria-label="Bildirimler yükleniyor">
          {[1, 2, 3, 4].map((item) => <div key={item} className="h-16 animate-pulse rounded-xl border" style={{ background: cardBg, borderColor: cardBorder }} />)}
        </div>
      ) : visibleNotifications.length === 0 ? (
        <div className="rounded-2xl border py-16 text-center" style={{ background: cardBg, borderColor: cardBorder }}>
          <Bell className="mx-auto mb-3 h-9 w-9" style={{ color: subtextColor }} />
          <h2 className="font-semibold" style={{ color: textColor }}>{filter === 'unread' ? 'Okunmamış bildirim yok' : 'Bildirim yok'}</h2>
          <p className="mt-1 text-sm" style={{ color: subtextColor }}>{filter === 'unread' ? 'Yeni etkileşimler burada görünecek.' : 'Etkileşimlerin burada görünecek.'}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {visibleNotifications.map((item) => (
            <button key={item.id} type="button" onClick={() => void openNotification(item)} className="flex w-full items-center gap-3 rounded-xl border p-3 text-left transition hover:border-sky-300" style={{ background: cardBg, borderColor: cardBorder }}>
              <span className="relative shrink-0">
                <Avatar name={item.actor?.display_name ?? '?'} id={item.actor_id} url={item.actor?.avatar_url} profile={item.actor} size="md" />
                <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-background shadow-sm">{iconFor(item.type)}</span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm" style={{ color: textColor }}><strong>{item.actor?.display_name ?? 'Klas Sosyal'}</strong>{' '}{textFor(item.type)}</span>
                {item.post?.content && <span className="mt-0.5 block truncate text-xs" style={{ color: subtextColor }}>{item.post.content}</span>}
                <span className="mt-1 block text-xs" style={{ color: subtextColor }}>{timeAgo(item.created_at)}</span>
              </span>
              {!item.read && <span aria-label="Okunmadı" className="h-2.5 w-2.5 shrink-0 rounded-full bg-sky-500" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
