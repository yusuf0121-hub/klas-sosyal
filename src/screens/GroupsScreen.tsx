import { useEffect, useState } from 'react';
import { Bell, Check, Plus, ShieldCheck, Users, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';

type Group = { id: string; name: string; description: string; privacy: string; tags: string[]; owner_id: string; created_at: string };
type Community = { id: string; owner_id: string; name: string; description: string; rules: string; notifications_announcements_only: boolean; created_at: string };
type CommunityMember = { user_id: string; role: string; status: 'pending' | 'approved' };
type CommunityGroup = { community_id: string; group_id: string; group?: Group };
type Announcement = { id: string; community_id: string; author_id: string; content: string; created_at: string };
type Props = { onClose: () => void };
type Tab = 'groups' | 'communities';

export default function GroupsScreen({ onClose }: Props) {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('communities');
  const [groups, setGroups] = useState<Group[]>([]);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<Group | null>(null);
  const [selectedCommunity, setSelectedCommunity] = useState<Community | null>(null);
  const [communityMembers, setCommunityMembers] = useState<CommunityMember[]>([]);
  const [communityGroups, setCommunityGroups] = useState<CommunityGroup[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [myMembership, setMyMembership] = useState<CommunityMember | null>(null);
  const [announcementOnly, setAnnouncementOnly] = useState(true);
  const [announcementText, setAnnouncementText] = useState('');
  const [groupSearch, setGroupSearch] = useState('');
  const [communitySearch, setCommunitySearch] = useState('');
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [showCreateCommunity, setShowCreateCommunity] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDescription, setGroupDescription] = useState('');
  const [communityName, setCommunityName] = useState('');
  const [communityDescription, setCommunityDescription] = useState('');
  const [communityRules, setCommunityRules] = useState('');
  const [privacy, setPrivacy] = useState<'open' | 'private'>('open');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  async function loadGroups() {
    const { data, error: loadError } = await supabase.from('groups').select('*').order('created_at', { ascending: false });
    if (loadError) setError('Gruplar yüklenemedi.');
    setGroups((data ?? []) as Group[]);
  }

  async function loadCommunities() {
    const { data, error: loadError } = await supabase.from('communities').select('*').order('created_at', { ascending: false });
    if (loadError) setError('Topluluklar yüklenemedi.');
    setCommunities((data ?? []) as Community[]);
  }

  useEffect(() => {
    let active = true;
    void Promise.all([loadGroups(), loadCommunities()]).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function createGroup() {
    if (!user) return setError('Grup oluşturmak için giriş yapmalısın.');
    const name = groupName.trim();
    if (name.length < 2) return setError('Grup adı en az 2 karakter olmalı.');
    const { data, error: createError } = await supabase.from('groups').insert({ owner_id: user.id, name, description: groupDescription.trim(), privacy, tags: [] }).select('*').single();
    if (createError || !data) return setError('Grup oluşturulamadı.');
    const { error: memberError } = await supabase.from('group_members').insert({ group_id: data.id, user_id: user.id, role: 'owner' });
    if (memberError) return setError('Grup oluşturuldu ancak sahiplik kaydedilemedi.');
    setGroupName(''); setGroupDescription(''); setPrivacy('open'); setShowCreateGroup(false); setSelectedGroup(data as Group); await loadGroups();
  }

  async function joinGroup(group: Group) {
    if (!user) return;
    if (group.privacy === 'private') {
      const { error: requestError } = await supabase.from('group_join_requests').insert({ group_id: group.id, user_id: user.id, status: 'pending' });
      if (requestError) setError('Katılma isteği gönderilemedi.');
      else setError('Katılma isteğin grup yöneticisine iletildi.');
      return;
    }
    const { error: joinError } = await supabase.from('group_members').upsert({ group_id: group.id, user_id: user.id, role: 'member' });
    if (joinError) setError('Gruba katılınamadı.');
    else { setError(''); setSelectedGroup(group); }
  }

  async function createCommunity() {
    if (!user) return setError('Topluluk oluşturmak için giriş yapmalısın.');
    const name = communityName.trim();
    if (name.length < 2) return setError('Topluluk adı en az 2 karakter olmalı.');
    const { data, error: createError } = await supabase.from('communities').insert({
      owner_id: user.id,
      name,
      description: communityDescription.trim(),
      rules: communityRules.trim(),
    }).select('*').single();
    if (createError || !data) return setError('Topluluk oluşturulamadı.');
    setCommunities((current) => [data as Community, ...current]);
    setCommunityName(''); setCommunityDescription(''); setCommunityRules(''); setShowCreateCommunity(false);
    await openCommunity(data as Community);
  }

  async function openCommunity(community: Community) {
    setSelectedCommunity(community);
    setError('');
    const [membersRes, linksRes, announcementsRes, mineRes, preferencesRes] = await Promise.all([
      supabase.from('community_members').select('user_id,role,status').eq('community_id', community.id),
      supabase.from('community_groups').select('community_id,group_id').eq('community_id', community.id),
      supabase.from('community_announcements').select('*').eq('community_id', community.id).order('created_at', { ascending: false }),
      user ? supabase.from('community_members').select('user_id,role,status').eq('community_id', community.id).eq('user_id', user.id).maybeSingle() : Promise.resolve({ data: null }),
      user ? supabase.from('community_notification_preferences').select('announcements_only').eq('community_id', community.id).eq('user_id', user.id).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    const members = (membersRes.data ?? []) as CommunityMember[];
    setCommunityMembers(members);
    setCommunityGroups((linksRes.data ?? []) as CommunityGroup[]);
    setAnnouncements((announcementsRes.data ?? []) as Announcement[]);
    setMyMembership((mineRes.data ?? null) as CommunityMember | null);
    setAnnouncementOnly(preferencesRes.data?.announcements_only ?? true);
    if (linksRes.data?.length) {
      const ids = linksRes.data.map((row) => row.group_id);
      const { data: linkedGroups } = await supabase.from('groups').select('*').in('id', ids);
      const groupMap = new Map((linkedGroups ?? []).map((group) => [group.id, group as Group]));
      setCommunityGroups((linksRes.data as CommunityGroup[]).map((row) => ({ ...row, group: groupMap.get(row.group_id) })));
    }
  }

  async function requestCommunityJoin(community: Community) {
    if (!user) return;
    const { error: joinError } = await supabase.from('community_members').insert({ community_id: community.id, user_id: user.id, role: 'member', status: 'pending' });
    if (joinError) setError('Katılma isteği gönderilemedi.');
    else { setMyMembership({ user_id: user.id, role: 'member', status: 'pending' }); setError('Katılma isteğin yönetici onayına gönderildi.'); }
  }

  async function approveMember(member: CommunityMember) {
    if (!selectedCommunity) return;
    const { error: approveError } = await supabase.from('community_members').update({ status: 'approved' }).eq('community_id', selectedCommunity.id).eq('user_id', member.user_id);
    if (!approveError) await openCommunity(selectedCommunity);
    else setError('Üyelik onaylanamadı.');
  }

  async function addGroupToCommunity(group: Group) {
    if (!selectedCommunity || !user) return;
    const { error: addError } = await supabase.from('community_groups').insert({ community_id: selectedCommunity.id, group_id: group.id, added_by: user.id });
    if (addError) setError('Grup topluluğa eklenemedi.');
    else await openCommunity(selectedCommunity);
  }

  async function removeGroupFromCommunity(groupId: string) {
    if (!selectedCommunity) return;
    const { error: removeError } = await supabase.from('community_groups').delete().eq('community_id', selectedCommunity.id).eq('group_id', groupId);
    if (removeError) setError('Grup kaldırılamadı.');
    else setCommunityGroups((current) => current.filter((link) => link.group_id !== groupId));
  }

  async function joinLinkedGroup(group: Group) {
    if (!user) return;
    if (group.privacy === 'private') {
      const { error: requestError } = await supabase.from('group_join_requests').insert({ group_id: group.id, user_id: user.id, status: 'pending' });
      if (requestError) setError('Gruba katılma isteği gönderilemedi.');
      else setError('Grup yöneticisine katılma isteği gönderildi.');
      return;
    }
    const { error: joinError } = await supabase.from('group_members').upsert({ group_id: group.id, user_id: user.id, role: 'member' });
    if (joinError) setError('Gruba katılınamadı.');
    else setError('Gruba katıldın.');
  }

  async function postAnnouncement(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedCommunity || !user || !announcementText.trim()) return;
    const { data, error: postError } = await supabase.from('community_announcements').insert({ community_id: selectedCommunity.id, author_id: user.id, content: announcementText.trim().slice(0, 2000) }).select('*').single();
    if (postError) setError('Duyuru gönderilemedi.');
    else { setAnnouncements((current) => [data as Announcement, ...current]); setAnnouncementText(''); }
  }

  async function toggleAnnouncementPreference(enabled: boolean) {
    if (!selectedCommunity || !user || myMembership?.status !== 'approved') return;
    setAnnouncementOnly(enabled);
    const { error: preferenceError } = await supabase.from('community_notification_preferences').upsert({ community_id: selectedCommunity.id, user_id: user.id, announcements_only: enabled, updated_at: new Date().toISOString() }, { onConflict: 'community_id,user_id' });
    if (preferenceError) setError('Bildirim ayarı kaydedilemedi.');
  }

  const isCommunityOwner = selectedCommunity?.owner_id === user?.id;
  const isCommunityMember = isCommunityOwner || myMembership?.status === 'approved';

  return <main className="mx-auto min-h-full max-w-3xl p-4" aria-label="Gruplar ve topluluklar">
    <header className="mb-5 flex items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.2em] text-violet-500">Sosyal alan</p><h1 className="text-2xl font-bold text-slate-900">Topluluklar</h1><p className="text-sm text-slate-500">Birden fazla grubu tek yerde buluştur.</p></div><button type="button" onClick={onClose} className="rounded-xl border border-slate-200 p-2" aria-label="Kapat"><X className="h-5 w-5" /></button></header>
    <div className="mb-4 flex gap-2 rounded-xl border border-slate-100 bg-white p-1"><button type="button" onClick={() => setTab('communities')} aria-pressed={tab === 'communities'} className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold ${tab === 'communities' ? 'bg-violet-600 text-white' : 'text-slate-500'}`}>Topluluklar</button><button type="button" onClick={() => setTab('groups')} aria-pressed={tab === 'groups'} className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold ${tab === 'groups' ? 'bg-violet-600 text-white' : 'text-slate-500'}`}>Gruplar</button></div>
    {error && <div role="status" className="mb-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{error}<button type="button" onClick={() => setError('')} className="ml-3 font-semibold underline">Kapat</button></div>}

    {tab === 'communities' && <>
      <div className="mb-4 flex gap-2"><input value={communitySearch} onChange={(event) => setCommunitySearch(event.target.value)} aria-label="Topluluk ara" placeholder="Topluluklarda ara..." className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" /><button type="button" onClick={() => setShowCreateCommunity((value) => !value)} className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-3 py-2 text-sm font-semibold text-white"><Plus className="h-4 w-4" />Oluştur</button></div>
      {showCreateCommunity && <section className="mb-4 space-y-2 rounded-2xl border border-violet-100 bg-violet-50 p-4"><h2 className="font-semibold text-slate-900">Yeni topluluk</h2><input value={communityName} onChange={(event) => setCommunityName(event.target.value)} maxLength={80} placeholder="Topluluk adı" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" /><textarea value={communityDescription} onChange={(event) => setCommunityDescription(event.target.value)} maxLength={500} placeholder="Açıklama" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" /><textarea value={communityRules} onChange={(event) => setCommunityRules(event.target.value)} maxLength={3000} placeholder="Topluluk kuralları" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" /><button type="button" onClick={() => void createCommunity()} className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white">Topluluğu oluştur</button></section>}
      {loading ? <p className="py-10 text-center text-sm text-slate-500">Topluluklar yükleniyor...</p> : <div className="grid gap-3 sm:grid-cols-2">{communities.filter((community) => !communitySearch.trim() || `${community.name} ${community.description}`.toLocaleLowerCase('tr-TR').includes(communitySearch.toLocaleLowerCase('tr-TR'))).map((community) => <article key={community.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className="mb-3 flex items-center justify-between"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-50 text-violet-600"><Users className="h-5 w-5" /></div>{community.owner_id === user?.id && <ShieldCheck className="h-5 w-5 text-violet-600" aria-label="Topluluk yöneticisi" />}</div><h2 className="font-bold text-slate-900">{community.name}</h2><p className="mt-1 line-clamp-2 text-sm text-slate-500">{community.description || 'Açıklama eklenmemiş.'}</p><button type="button" onClick={() => void openCommunity(community)} className="mt-4 w-full rounded-xl border border-violet-200 px-3 py-2 text-sm font-semibold text-violet-700">Topluluğu aç</button></article>)}</div>}
      {!loading && communities.length === 0 && <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">Henüz topluluk yok. İlk topluluğu sen oluştur.</div>}
    </>}

    {tab === 'groups' && <>
      <div className="mb-4 flex gap-2"><input value={groupSearch} onChange={(event) => setGroupSearch(event.target.value)} aria-label="Grup ara" placeholder="Gruplarda ara..." className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" /><button type="button" onClick={() => setShowCreateGroup((value) => !value)} className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-3 py-2 text-sm font-semibold text-white"><Plus className="h-4 w-4" />Grup oluştur</button></div>
      {showCreateGroup && <section className="mb-4 space-y-2 rounded-2xl border border-violet-100 bg-violet-50 p-4"><h2 className="font-semibold text-slate-900">Yeni grup</h2><input value={groupName} onChange={(event) => setGroupName(event.target.value)} maxLength={80} placeholder="Grup adı" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" /><textarea value={groupDescription} onChange={(event) => setGroupDescription(event.target.value)} maxLength={300} placeholder="Grup ne hakkında?" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" /><select value={privacy} onChange={(event) => setPrivacy(event.target.value as 'open' | 'private')} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"><option value="open">Herkese açık</option><option value="private">Özel grup</option></select><button type="button" onClick={() => void createGroup()} className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white">Oluştur</button></section>}
      {loading ? <p className="py-10 text-center text-sm text-slate-500">Gruplar yükleniyor...</p> : <div className="grid gap-3 sm:grid-cols-2">{groups.filter((group) => !groupSearch.trim() || `${group.name} ${group.description} ${group.tags.join(' ')}`.toLocaleLowerCase('tr-TR').includes(groupSearch.toLocaleLowerCase('tr-TR'))).map((group) => <article key={group.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="font-bold text-slate-900">{group.name}</h2><p className="mt-1 text-sm text-slate-500">{group.description || 'Açıklama eklenmemiş.'}</p><button type="button" onClick={() => void joinGroup(group)} className="mt-4 w-full rounded-xl border border-violet-200 px-3 py-2 text-sm font-semibold text-violet-700">{group.privacy === 'private' ? 'Katılma isteği gönder' : 'Gruba katıl'}</button></article>)}</div>}
    </>}

    {selectedCommunity && <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4" onClick={() => setSelectedCommunity(null)}><section className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl" onClick={(event) => event.stopPropagation()}>
      <div className="flex items-center justify-between"><div><p className="text-xs font-semibold uppercase tracking-wider text-violet-600">Topluluk</p><h2 className="text-xl font-bold text-slate-900">{selectedCommunity.name}</h2></div><button type="button" onClick={() => setSelectedCommunity(null)} aria-label="Kapat"><X className="h-5 w-5" /></button></div>
      <p className="mt-2 text-sm text-slate-600">{selectedCommunity.description}</p>
      {selectedCommunity.rules && <details className="mt-3 rounded-xl bg-slate-50 p-3"><summary className="cursor-pointer text-sm font-semibold text-slate-800">Topluluk kuralları</summary><p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">{selectedCommunity.rules}</p></details>}
      {!isCommunityMember && <button type="button" onClick={() => void requestCommunityJoin(selectedCommunity)} disabled={myMembership?.status === 'pending'} className="mt-4 w-full rounded-xl bg-violet-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60">{myMembership?.status === 'pending' ? 'Onay bekleniyor' : 'Topluluğa katılma isteği gönder'}</button>}
      {isCommunityMember && <>
        {!isCommunityOwner && <label className="mt-4 flex items-center gap-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-700"><Bell className="h-4 w-4" /><input type="checkbox" checked={announcementOnly} onChange={(event) => void toggleAnnouncementPreference(event.target.checked)} />Yalnızca duyurularda bildirim al</label>}
        {isCommunityOwner && <>
          <div className="mt-4 rounded-xl border border-violet-100 bg-violet-50 p-3"><h3 className="mb-2 text-sm font-semibold text-slate-900">Yönetici duyurusu</h3><form onSubmit={(event) => void postAnnouncement(event)} className="flex gap-2"><input value={announcementText} onChange={(event) => setAnnouncementText(event.target.value)} maxLength={2000} aria-label="Duyuru metni" placeholder="Duyuru yaz..." className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" /><button type="submit" disabled={!announcementText.trim()} className="rounded-lg bg-violet-600 px-3 text-sm font-semibold text-white disabled:opacity-40">Yayınla</button></form></div>
          <section className="mt-4"><h3 className="mb-2 text-sm font-semibold text-slate-900">Bekleyen katılım istekleri</h3>{communityMembers.filter((member) => member.status === 'pending').map((member) => <div key={member.user_id} className="flex items-center justify-between border-b border-slate-100 py-2 text-sm"><span className="truncate">{member.user_id}</span><button type="button" onClick={() => void approveMember(member)} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"><Check className="h-3.5 w-3.5" />Onayla</button></div>)}{communityMembers.every((member) => member.status !== 'pending') && <p className="text-xs text-slate-500">Bekleyen istek yok.</p>}</section>
          <section className="mt-4"><h3 className="mb-2 text-sm font-semibold text-slate-900">Topluluğa grup ekle</h3><div className="flex flex-wrap gap-2">{groups.filter((group) => !communityGroups.some((link) => link.group_id === group.id)).map((group) => <button type="button" key={group.id} onClick={() => void addGroupToCommunity(group)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700">+ {group.name}</button>)}{groups.every((group) => communityGroups.some((link) => link.group_id === group.id)) && <p className="text-xs text-slate-500">Eklenecek başka grup yok.</p>}</div></section>
        </>}
        <section className="mt-4"><h3 className="mb-2 text-sm font-semibold text-slate-900">Bağlı gruplar</h3>{communityGroups.length === 0 ? <p className="text-sm text-slate-500">Henüz grup eklenmemiş.</p> : <div className="space-y-2">{communityGroups.map((link) => link.group && <div key={link.group_id} className="flex items-center gap-2 rounded-xl border border-slate-100 p-3"><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-800">{link.group.name}</p><p className="text-xs text-slate-500">{link.group.privacy === 'private' ? 'Özel grup' : 'Açık grup'}</p></div><button type="button" onClick={() => void joinLinkedGroup(link.group!)} className="rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white">Katıl</button>{isCommunityOwner && <button type="button" onClick={() => void removeGroupFromCommunity(link.group_id)} aria-label={`${link.group.name} grubunu kaldır`} className="rounded-lg border border-slate-200 p-2"><X className="h-4 w-4" /></button>}</div>)}</div>}</section>
        <section className="mt-4"><h3 className="mb-2 text-sm font-semibold text-slate-900">Duyurular</h3>{announcements.length === 0 ? <p className="text-sm text-slate-500">Henüz duyuru yok.</p> : <div className="space-y-2">{announcements.map((announcement) => <article key={announcement.id} className="rounded-xl bg-slate-50 p-3"><p className="whitespace-pre-wrap break-words text-sm text-slate-800">{announcement.content}</p><time className="mt-2 block text-xs text-slate-500">{new Date(announcement.created_at).toLocaleString('tr-TR')}</time></article>)}</div>}</section>
      </>}
    </section></div>}

    {selectedGroup && <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-950/40 p-4 sm:items-center"><section className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl"><div className="flex items-center justify-between"><h2 className="text-lg font-bold text-slate-900">{selectedGroup.name}</h2><button type="button" onClick={() => setSelectedGroup(null)} aria-label="Kapat"><X className="h-5 w-5" /></button></div><p className="mt-2 text-sm text-slate-500">Gruba katıldın. Grup akışı ve paylaşımlar burada görünecek.</p></section></div>}
  </main>;
}
