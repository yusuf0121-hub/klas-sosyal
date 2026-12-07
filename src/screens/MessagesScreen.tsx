import { useCallback, useEffect, useState } from 'react';
import { MessageCircle, Users, Plus, X, Edit3, Pin } from 'lucide-react';
import { supabase, type Conversation, type Message, type Profile } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { timeAgo } from '@/lib/utils';
import Avatar from '@/components/Avatar';
import ChatView from '@/components/ChatView';

type Props = {
  onChatOpenChange?: (open: boolean) => void;
};

export default function MessagesScreen({ onChatOpenChange }: Props) {
  const { user } = useAuth();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [filter, setFilter] = useState<'all' | 'unread' | 'requests'>('all');
  const [loading, setLoading] = useState(true);
  const [activeChat, setActiveChat] = useState<Conversation | null>(null);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [following, setFollowing] = useState<Profile[]>([]);
  const [groupName, setGroupName] = useState('');
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [showContactPicker, setShowContactPicker] = useState(false);

  const loadConversations = useCallback(async () => {
    if (!user) return;
    setLoading(true);

    const [{ data: pendingRequests }, { data: blockRows }] = await Promise.all([
      supabase.from('conversation_requests').select('conversation_id,sender_id').eq('recipient_id', user.id).eq('status', 'pending'),
      supabase.from('user_blocks').select('target_user_id').eq('user_id', user.id),
    ]);
    const requestMap = new Map((pendingRequests ?? []).map((request) => [request.conversation_id, request.sender_id]));
    const blockedIds = new Set((blockRows ?? []).map((row) => row.target_user_id));
    const { data: memberships } = await supabase
      .from('conversation_members')
      .select('conversation_id')
      .eq('user_id', user.id);

    const convIds = (memberships ?? []).map((m) => m.conversation_id);
    if (convIds.length === 0) {
      setConversations([]);
      setLoading(false);
      return;
    }

    const { data: convs } = await supabase
      .from('conversations')
      .select('*')
      .in('id', convIds)
      .order('created_at', { ascending: false });

    const { data: preferences } = await supabase.from('conversation_preferences').select('conversation_id,is_pinned').eq('user_id', user.id).in('conversation_id', convIds);
    const pinnedIds = new Set((preferences ?? []).filter((item) => item.is_pinned).map((item) => item.conversation_id));
    const enriched: Conversation[] = [];
    for (const c of convs ?? []) {
      const { data: members } = await supabase
        .from('conversation_members')
        .select('user_id, profile:profiles!conversation_members_user_id_fkey(*)')
        .eq('conversation_id', c.id);
      const memberProfiles = (members ?? []).flatMap((m) => m.profile ? [m.profile as unknown as Profile] : []);
      if (c.type === 'dm' && (memberProfiles.length < 2 || memberProfiles.some((member) => blockedIds.has(member.id)))) continue;

      const [{ data: lastMsg }, { count: unreadCount }] = await Promise.all([
        supabase.from('messages').select('*').eq('conversation_id', c.id).order('created_at', { ascending: false }).limit(1).maybeSingle(),
        supabase.from('messages').select('id', { count: 'exact', head: true }).eq('conversation_id', c.id).neq('sender_id', user.id).is('read_at', null),
      ]);

      enriched.push({
        ...c,
        members: memberProfiles,
        last_message: lastMsg ? { ...lastMsg, content: lastMsg.body } as Message : undefined,
        unread_count: unreadCount ?? 0,
        is_pinned: pinnedIds.has(c.id),
        is_request: requestMap.has(c.id),
        request_sender_id: requestMap.get(c.id),
      });
    }

    enriched.sort((a, b) => Number(Boolean(b.is_pinned)) - Number(Boolean(a.is_pinned)) || new Date(b.last_message?.created_at ?? b.created_at).getTime() - new Date(a.last_message?.created_at ?? a.created_at).getTime());

    setConversations(enriched);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    void loadConversations();
    const channel = supabase.channel(`user-conversations-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => { void loadConversations(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversation_requests', filter: `recipient_id=eq.${user.id}` }, () => { void loadConversations(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [loadConversations, user]);

  async function loadFollowing() {
    if (!user) return;
    const [{ data }, { data: blockRows }] = await Promise.all([
      supabase.from('follows').select('following_id, profile:profiles!follows_following_id_fkey(*)').eq('follower_id', user.id),
      supabase.from('user_blocks').select('target_user_id').eq('user_id', user.id),
    ]);
    const blockedIds = new Set((blockRows ?? []).map((row) => row.target_user_id));
    setFollowing((data ?? []).flatMap((item) => item.profile && !blockedIds.has(item.following_id) ? [item.profile as unknown as Profile] : []));
  }

  function getDMName(conv: Conversation): string {
    const other = conv.members?.find((m) => m.id !== user?.id);
    return other?.display_name ?? 'Sohbet';
  }

  function getDMMember(conv: Conversation): Profile | undefined {
    return conv.members?.find((m) => m.id !== user?.id);
  }

  function openChat(c: Conversation) {
    setActiveChat(c);
    onChatOpenChange?.(true);
  }

  async function togglePinned(conversation: Conversation) {
    if (!user) return;
    const nextPinned = !conversation.is_pinned;
    const { error } = await supabase.from('conversation_preferences').upsert({ user_id: user.id, conversation_id: conversation.id, is_pinned: nextPinned, updated_at: new Date().toISOString() }, { onConflict: 'user_id,conversation_id' });
    if (!error) setConversations((items) => items.map((item) => item.id === conversation.id ? { ...item, is_pinned: nextPinned } : item).sort((a, b) => Number(Boolean(b.is_pinned)) - Number(Boolean(a.is_pinned)) || new Date(b.last_message?.created_at ?? b.created_at).getTime() - new Date(a.last_message?.created_at ?? a.created_at).getTime()));
  }

  const visibleConversations = conversations.filter((conversation) => filter === 'requests' ? Boolean(conversation.is_request) : filter === 'unread' ? !conversation.is_request && Boolean(conversation.unread_count) : !conversation.is_request);

  async function respondToRequest(conversation: Conversation, response: 'accepted' | 'rejected') {
    const { error } = await supabase.from('conversation_requests').update({ status: response }).eq('conversation_id', conversation.id).eq('status', 'pending');
    if (error) return;
    if (response === 'accepted') {
      setConversations((items) => items.map((item) => item.id === conversation.id ? { ...item, is_request: false } : item));
      setFilter('all');
      openChat({ ...conversation, is_request: false });
    } else {
      setConversations((items) => items.filter((item) => item.id !== conversation.id));
    }
  }

  async function openDMWith(otherUser: Profile) {
    if (!user || otherUser.id === user.id) return;
    const { data: existingBlock } = await supabase.from('user_blocks').select('id').eq('user_id', user.id).eq('target_user_id', otherUser.id).maybeSingle();
    if (existingBlock) return;
    // Create a DM when needed, then send a request to its recipient.
    const { data: convId } = await supabase.rpc('ensure_dm', { p_other_user_id: otherUser.id });
    if (convId) {
      const alreadyLoaded = conversations.some((conversation) => conversation.id === convId);
      if (!alreadyLoaded) {
        await supabase.from('conversation_requests').insert({ conversation_id: convId, sender_id: user.id, recipient_id: otherUser.id });
      }
      const { data: conv } = await supabase.from('conversations').select('*').eq('id', convId).single();
      if (conv) {
        const { data: members } = await supabase
          .from('conversation_members')
          .select('user_id, profile:profiles!conversation_members_user_id_fkey(*)')
          .eq('conversation_id', convId);
        const newConv: Conversation = {
          ...conv,
          members: (members ?? []).map((m) => m.profile as unknown as Profile),
        };
        const exists = conversations.some((c) => c.id === convId);
        if (!exists) setConversations((prev) => [newConv, ...prev]);
        openChat(newConv);
      }
    }
    setShowContactPicker(false);
  }

  async function createGroup() {
    if (!user || !groupName.trim() || selectedMembers.length === 0) return;

    const { data: convId, error } = await supabase.rpc('create_group', {
      p_name: groupName.trim(),
      p_member_ids: selectedMembers,
    });

    if (error || !convId) return;

    const { data: conv } = await supabase.from('conversations').select('*').eq('id', convId).single();
    if (!conv) return;

    const { data: members } = await supabase
      .from('conversation_members')
      .select('user_id, profile:profiles!conversation_members_user_id_fkey(*)')
      .eq('conversation_id', convId);

    const newConv: Conversation = {
      ...conv,
      members: (members ?? []).map((m) => m.profile as unknown as Profile),
    };
    setConversations((prev) => [newConv, ...prev]);
    openChat(newConv);
    setShowNewGroup(false);
    setGroupName('');
    setSelectedMembers([]);
  }

  function toggleMember(id: string) {
    setSelectedMembers((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  if (activeChat) {
    return <ChatView conversation={activeChat} onBack={() => { setActiveChat(null); onChatOpenChange?.(false); loadConversations(); }} />;
  }

  return (
    <div className="max-w-xl mx-auto px-4 py-6 pb-24">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Mesajlar</h1>
        <div className="flex gap-2">
          <button
            onClick={() => { setShowContactPicker(true); loadFollowing(); }}
            className="p-2.5 bg-white rounded-xl border border-slate-100 shadow-sm text-slate-600 hover:text-sky-500 hover:border-sky-200 transition-all"
          >
            <Edit3 className="w-5 h-5" />
          </button>
          <button
            onClick={() => { setShowNewGroup(true); loadFollowing(); }}
            className="p-2.5 bg-white rounded-xl border border-slate-100 shadow-sm text-slate-600 hover:text-emerald-500 hover:border-emerald-200 transition-all"
          >
            <Users className="w-5 h-5" />
                </button>
          </div>
        </div>

      {!loading && conversations.length > 0 && <div className="mb-4 flex gap-2 overflow-x-auto" role="group" aria-label="Sohbet filtresi">
        <button type="button" onClick={() => setFilter('all')} aria-pressed={filter === 'all'} className={`shrink-0 rounded-xl px-3 py-2 text-sm font-semibold ${filter === 'all' ? 'bg-sky-500 text-white' : 'border border-slate-200 bg-white text-slate-600'}`}>Tümü</button>
        <button type="button" onClick={() => setFilter('unread')} aria-pressed={filter === 'unread'} className={`shrink-0 rounded-xl px-3 py-2 text-sm font-semibold ${filter === 'unread' ? 'bg-sky-500 text-white' : 'border border-slate-200 bg-white text-slate-600'}`}>Okunmamış</button>
        <button type="button" onClick={() => setFilter('requests')} aria-pressed={filter === 'requests'} className={`shrink-0 rounded-xl px-3 py-2 text-sm font-semibold ${filter === 'requests' ? 'bg-sky-500 text-white' : 'border border-slate-200 bg-white text-slate-600'}`}>İstekler{conversations.filter((item) => item.is_request).length ? ` · ${conversations.filter((item) => item.is_request).length}` : ''}</button>
      </div>}

      {loading ? <div className="flex flex-col gap-3">{[1, 2, 3].map((item) => <div key={item} className="h-16 animate-pulse rounded-xl border border-slate-100 bg-white" />)}</div> : conversations.length === 0 ? (
        <div className="py-20 text-center"><MessageCircle className="mx-auto mb-4 h-10 w-10 text-slate-400" /><h3 className="font-semibold text-slate-700">Henüz sohbet yok</h3><p className="mt-1 text-sm text-slate-400">Takip ettiklerinle yeni bir sohbet başlat.</p></div>
      ) : visibleConversations.length === 0 ? (
        <div className="rounded-2xl border border-slate-100 bg-white py-14 text-center text-sm text-slate-500">{filter === 'requests' ? 'Bekleyen mesaj isteği yok.' : filter === 'unread' ? 'Okunmamış sohbet yok.' : 'Sohbet bulunamadı.'}</div>
      ) : (
        <div className="flex flex-col gap-2">
          {visibleConversations.map((c) => {
            const isGroup = c.type === 'group';
            const name = isGroup ? c.name ?? 'Grup' : getDMName(c);
            const member = isGroup ? undefined : getDMMember(c);
            return <div key={c.id} className="rounded-xl border border-slate-100 bg-white p-1 shadow-sm">
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => openChat(c)} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-2 text-left transition-colors hover:bg-slate-50">
                  {isGroup ? <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-sky-400 to-emerald-400"><Users className="h-6 w-6 text-white" /></div> : <Avatar name={name} id={member?.id ?? ''} url={member?.avatar_url} profile={member} size="lg" />}
                  <span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-2"><span className="truncate text-sm font-semibold text-slate-900">{name}</span>{c.last_message && <span className="shrink-0 text-xs text-slate-400">{timeAgo(c.last_message.created_at)}</span>}</span><span className="mt-0.5 flex items-center justify-between gap-2"><span className="truncate text-xs text-slate-400">{c.last_message?.content || (c.last_message?.image_url ? 'Fotoğraf' : c.last_message?.video_url ? 'Video' : 'Henüz mesaj yok')}</span>{Boolean(c.unread_count) && <span className="shrink-0 rounded-full bg-sky-500 px-2 py-0.5 text-[10px] font-bold text-white">{c.unread_count}</span>}</span></span>
                </button>
                {!c.is_request && <button type="button" onClick={() => void togglePinned(c)} aria-pressed={Boolean(c.is_pinned)} aria-label={c.is_pinned ? `${name} sohbetini sabitlemeden çıkar` : `${name} sohbetini sabitle`} title={c.is_pinned ? 'Sabitlemeyi kaldır' : 'Sohbeti sabitle'} className={`rounded-lg p-2 ${c.is_pinned ? 'text-sky-600' : 'text-slate-400 hover:text-sky-600'}`}><Pin className="h-4 w-4" /></button>}
              </div>
              {c.is_request && <div className="flex items-center gap-2 border-t border-slate-100 px-3 py-2"><span className="mr-auto text-xs text-slate-500">Yeni mesaj isteği</span><button type="button" onClick={() => void respondToRequest(c, 'rejected')} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600">Reddet</button><button type="button" onClick={() => void respondToRequest(c, 'accepted')} className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-white">Kabul et</button></div>}
            </div>;
          })}
        </div>
      )}

      {/* Contact picker modal */}
      {showContactPicker && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setShowContactPicker(false)}>
          <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-6 max-h-[80vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900">Yeni Mesaj</h2>
              <button onClick={() => setShowContactPicker(false)} className="p-1.5 hover:bg-slate-100 rounded-lg">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            {following.length === 0 ? (
              <div className="text-center py-12">
                <p className="text-sm text-slate-400">Henüz kimseyi takip etmiyorsun.</p>
                <p className="text-xs text-slate-400 mt-1">Keşfet'ten kullanıcıları takip edebilirsin.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {following.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => openDMWith(f)}
                    className="w-full flex items-center gap-3 p-3 hover:bg-slate-50 rounded-xl transition-colors text-left"
                  >
                    <Avatar name={f.display_name} id={f.id} url={f.avatar_url} profile={f} size="md" />
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-slate-900 text-sm truncate">{f.display_name}</p>
                      {f.bio && <p className="text-xs text-slate-400 truncate">{f.bio}</p>}
                    </div>
                    <MessageCircle className="w-5 h-5 text-slate-400" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* New Group modal */}
      {showNewGroup && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setShowNewGroup(false)}>
          <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-6 max-h-[80vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900">Yeni Grup</h2>
              <button onClick={() => setShowNewGroup(false)} className="p-1.5 hover:bg-slate-100 rounded-lg">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <input
              type="text"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Grup adı"
              className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-emerald-400 focus:ring-1 focus:ring-emerald-400 mb-4"
            />
            <p className="text-sm text-slate-400 mb-3">Üye seç ({selectedMembers.length} seçildi)</p>
            {following.length === 0 ? (
              <div className="text-center py-12">
                <p className="text-sm text-slate-400">Gruba eklemek için önce kullanıcıları takip et.</p>
              </div>
            ) : (
              <div className="space-y-2 mb-4">
                {following.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => toggleMember(f.id)}
                    className={`w-full flex items-center gap-3 p-3 rounded-xl transition-colors text-left ${
                      selectedMembers.includes(f.id) ? 'bg-emerald-50 border border-emerald-200' : 'hover:bg-slate-50'
                    }`}
                  >
                    <Avatar name={f.display_name} id={f.id} url={f.avatar_url} profile={f} size="md" />
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-slate-900 text-sm truncate">{f.display_name}</p>
                    </div>
                    <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                      selectedMembers.includes(f.id) ? 'bg-emerald-500 border-emerald-500' : 'border-slate-300'
                    }`}>
                      {selectedMembers.includes(f.id) && <Plus className="w-3 h-3 text-white rotate-45" />}
                    </div>
                  </button>
                ))}
              </div>
            )}
            <button
              onClick={createGroup}
              disabled={!groupName.trim() || selectedMembers.length === 0}
              className="w-full py-3 bg-gradient-to-r from-emerald-500 to-sky-500 text-white font-medium rounded-xl disabled:opacity-40 transition-all"
            >
              Grubu Oluştur
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
