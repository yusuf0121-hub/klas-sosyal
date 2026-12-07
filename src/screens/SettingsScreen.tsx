import { useState } from 'react';
import { Bell, LogOut, Moon, Save, Shield, UserRound, MapPin, Smartphone, Languages, BadgeCheck } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase, type Profile } from '@/lib/supabase';
import { useTheme } from '@/lib/ThemeProvider';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import Avatar from '@/components/Avatar';

type Props = { onClose: () => void; onLocationMap?: () => void; onModeration?: () => void; onStudio?: () => void };

export default function SettingsScreen({ onClose, onLocationMap, onModeration, onStudio }: Props) {
  const { user, profile, signOut, refreshProfile } = useAuth();
  const { isDark, reduceMotion, setReduceMotion, textColor, subtextColor, cardBg, cardBorder } = useTheme();
  const { permission, subscribing, requestPermission, enabled } = usePushNotifications();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [email, setEmail] = useState(profile?.email ?? user?.email ?? '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [language, setLanguage] = useState('tr');
  const [profilePrivate, setProfilePrivate] = useState(false);
  const [twoFactor, setTwoFactor] = useState(false);
  const [verifiedRequest, setVerifiedRequest] = useState(false);
  const [lowData, setLowData] = useState(false);
  const [autoCaptions, setAutoCaptions] = useState(true);
  const [translateContent, setTranslateContent] = useState(false);
  const [allowMessages, setAllowMessages] = useState(true);
  const [profileFrame, setProfileFrame] = useState<Profile['profile_frame']>(profile?.profile_frame ?? 'normal');
  const [profileAnimations, setProfileAnimations] = useState(profile?.profile_animations ?? true);

  async function exportData() {
    if (!user) return;
    const [{ data: profileData }, { data: postsData }, { data: messagesData }] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
      supabase.from('posts').select('*').eq('user_id', user.id),
      supabase.from('messages').select('*').eq('sender_id', user.id),
    ]);
    const blob = new Blob([JSON.stringify({ profile: profileData, posts: postsData ?? [], messages: messagesData ?? [] }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'klas-sosyal-verilerim.json'; link.click(); URL.revokeObjectURL(url);
  }

  async function saveProfileAppearance(nextFrame = profileFrame, nextAnimations = profileAnimations) {
    if (!user) return;
    const previousFrame = profileFrame;
    const previousAnimations = profileAnimations;
    setProfileFrame(nextFrame);
    setProfileAnimations(nextAnimations);
    setSaving(true);
    setMessage('');
    const { error } = await supabase.from('profiles').update({ profile_frame: nextFrame, profile_animations: nextAnimations }).eq('id', user.id);
    if (error) {
      setProfileFrame(previousFrame);
      setProfileAnimations(previousAnimations);
      setMessage('Profil görünümü kaydedilemedi. Yeniden deneyebilirsin.');
    } else {
      await refreshProfile();
      setMessage('Profil görünümü kaydedildi.');
    }
    setSaving(false);
  }

  async function saveProfile() {
    if (!user) return;
    setSaving(true); setMessage('');
    const { error } = await supabase.from('profiles').update({ display_name: name.trim(), bio: bio.trim() || null, email: email.trim().toLowerCase() }).eq('id', user.id);
    setMessage(error ? 'Ayarlar kaydedilemedi.' : 'Ayarlar kaydedildi.');
    if (!error) await refreshProfile();
    setSaving(false);
  }

  return <section className="mx-auto max-w-xl space-y-4 px-4 py-5" style={{ color: textColor }}>
    <div className="flex items-center gap-3"><button onClick={onClose} className="rounded-xl px-3 py-2" style={{ background: cardBg, border: `1px solid ${cardBorder}` }}>Geri</button><h1 className="text-xl font-bold">Ayarlar</h1></div>
    <div className="rounded-2xl p-4" style={{ background: cardBg, border: `1px solid ${cardBorder}` }}><h2 className="mb-4 flex items-center gap-2 font-semibold"><UserRound className="h-4 w-4" /> Profil</h2><div className="space-y-3">
      <label className="block"><span className="sr-only">Görünen ad</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Görünen ad" className="w-full rounded-xl border bg-transparent px-3 py-2" /></label>
      <label className="block"><span className="sr-only">Biyografi</span><textarea value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Bio" rows={3} className="w-full rounded-xl border bg-transparent px-3 py-2" /></label>
      <label className="block"><span className="sr-only">E-posta</span><input value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder="E-posta" className="w-full rounded-xl border bg-transparent px-3 py-2" /></label>
      <button onClick={saveProfile} disabled={saving} className="flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2 font-semibold text-white disabled:opacity-50"><Save className="h-4 w-4" />{saving ? 'Kaydediliyor...' : 'Kaydet'}</button>{message && <p className="text-sm" style={{ color: subtextColor }}>{message}</p>}</div></div>
    <div className="rounded-2xl p-4" style={{ background: cardBg, border: `1px solid ${cardBorder}` }}>
      <h2 className="mb-1 font-semibold">Profil Görünümü</h2>
      <p className="mb-4 text-xs" style={{ color: subtextColor }}>Seçimin hesabına kaydedilir ve profil avatarlarında gösterilir.</p>
      <div className="mb-4 flex items-center gap-4 rounded-xl border p-4" style={{ borderColor: cardBorder }}>
        <Avatar name={name.trim() || profile?.display_name || 'Profilin'} id={user?.id ?? 'profile-preview'} size="xl" profile={{ ...(profile ?? {}), profile_frame: profileFrame, profile_animations: profileAnimations }} />
        <div>
          <p className="font-semibold">Canlı önizleme</p>
          <p className="text-sm" style={{ color: subtextColor }}>Seçtiğin çerçeve ve animasyon avatarında böyle görünecek.</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {([
          ['normal', 'Normal', '#34383d'],
          ['gold', 'Gold Frame', '#C6A15B'],
          ['silver', 'Silver Frame', '#C0C0C0'],
          ['rose-gold', 'Rose Gold', '#bd8176'],
          ['midnight', 'Midnight', '#18253a'],
        ] as const).map(([value, label, color]) => (
          <button key={value} type="button" aria-pressed={profileFrame === value} onClick={() => void saveProfileAppearance(value, profileAnimations)} disabled={saving} className="flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm font-medium transition-colors disabled:opacity-50" style={{ borderColor: profileFrame === value ? '#C6A15B' : cardBorder, color: textColor, background: profileFrame === value ? 'rgba(198,161,91,.10)' : 'transparent' }}>
            <span aria-hidden="true" className="h-4 w-4 rounded-full ring-2 ring-offset-2" style={{ background: color, ['--tw-ring-color' as string]: color }} />{label}
          </button>
        ))}
      </div>
      <label className="mt-4 flex items-center justify-between gap-3 text-sm">
        <span>Profil animasyonları</span>
        <input type="checkbox" checked={profileAnimations} onChange={(event) => void saveProfileAppearance(profileFrame, event.target.checked)} disabled={saving} aria-label="Profil animasyonlarını aç veya kapat" />
      </label>
      {message && <p role="status" className="mt-3 text-sm" style={{ color: subtextColor }}>{message}</p>}
    </div>
    <div className="rounded-2xl p-4" style={{ background: cardBg, border: `1px solid ${cardBorder}` }}><h2 className="mb-3 font-semibold">İçerik üretici araçları</h2><button type="button" onClick={onStudio} className="rounded-xl bg-violet-500 px-4 py-2 text-sm font-semibold text-white">Üretici stüdyosunu aç</button></div><div className="rounded-2xl p-4" style={{ background: cardBg, border: `1px solid ${cardBorder}` }}><h2 className="mb-3 flex items-center gap-2 font-semibold"><Shield className="h-4 w-4" /> Güvenlik</h2><button type="button" onClick={onModeration} className="mb-3 rounded-xl border px-4 py-2 text-sm font-semibold" style={{ borderColor: cardBorder }}>Gizlilik ve moderasyon merkezini aç</button><p className="text-sm" style={{ color: subtextColor }}>Şifre değişikliği için giriş ekranındaki “Şifreni mi unuttun?” akışını kullanabilirsin.</p><button onClick={() => void signOut()} className="mt-3 flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-2 font-semibold text-rose-600"><LogOut className="h-4 w-4" /> Tüm oturumu kapat</button></div>
    <div className="rounded-2xl p-4" style={{ background: cardBg, border: `1px solid ${cardBorder}` }}><h2 className="mb-3 flex items-center gap-2 font-semibold"><Bell className="h-4 w-4" /> Bildirimler</h2><p className="text-sm" style={{ color: subtextColor }}>{permission === 'unsupported' ? 'Bu tarayıcı telefon bildirimlerini desteklemiyor.' : enabled ? 'Telefon bildirimleri açık.' : 'Telefon bildirimlerini açarak yeni mesaj ve etkileşimlerden haberdar ol.'}</p>{permission !== 'unsupported' && !enabled && <button type="button" onClick={() => void requestPermission()} disabled={subscribing} className="mt-3 rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{subscribing ? 'Açılıyor...' : 'Telefon bildirimlerini aç'}</button>}</div>
    <div className="rounded-2xl p-4" style={{ background: cardBg, border: `1px solid ${cardBorder}` }}><h2 className="mb-3 flex items-center gap-2 font-semibold"><MapPin className="h-4 w-4" /> Konum paylaşımı</h2><p className="text-sm" style={{ color: subtextColor }}>İzin verirsen yaklaşık konumunu yalnızca takipçilerin görebilir.</p><button type="button" onClick={onLocationMap} className="mt-3 rounded-xl bg-cyan-500 px-4 py-2 text-sm font-semibold text-white">Konum haritasını aç</button></div>
    <div className="rounded-2xl p-4" style={{ background: cardBg, border: `1px solid ${cardBorder}` }}><h2 className="mb-3 flex items-center gap-2 font-semibold"><Shield className="h-4 w-4" /> Veri ve hesap</h2><p className="text-sm" style={{ color: subtextColor }}>Klas Sosyal verilerinin bir kopyasını indirebilirsin.</p><button type="button" onClick={() => void exportData()} className="mt-3 rounded-xl border px-4 py-2 text-sm font-semibold" style={{ borderColor: cardBorder }}>Verilerimi indir</button></div>
    <div className="rounded-2xl p-4" style={{ background: cardBg, border: `1px solid ${cardBorder}` }}><h2 className="mb-3 flex items-center gap-2 font-semibold"><Languages className="h-4 w-4" /> Dil ve gizlilik</h2><div className="space-y-3 text-sm"><label className="flex items-center justify-between gap-3"><span>Dil</span><select value={language} onChange={(e) => setLanguage(e.target.value)} className="rounded-lg border bg-transparent px-2 py-1"><option value="tr">Türkçe</option><option value="en">English</option></select></label><label className="flex items-center justify-between gap-3"><span>Özel profil</span><input type="checkbox" checked={profilePrivate} onChange={(e) => setProfilePrivate(e.target.checked)} /></label><label className="flex items-center justify-between gap-3"><span>İki faktörlü doğrulama</span><input type="checkbox" checked={twoFactor} onChange={(e) => setTwoFactor(e.target.checked)} /></label></div></div>
    <div className="rounded-2xl p-4" style={{ background: cardBg, border: `1px solid ${cardBorder}` }}><h2 className="mb-3 flex items-center gap-2 font-semibold"><Smartphone className="h-4 w-4" /> Cihazlar ve hesap</h2><p className="text-sm" style={{ color: subtextColor }}>Bu cihaz: aktif oturum. Diğer oturumları güvenlik merkezinden kapatabilirsin.</p><button type="button" onClick={() => setMessage('Aktif cihaz listesi yakında yönetilebilir olacak.')} className="mt-3 rounded-xl border px-4 py-2 text-sm font-semibold" style={{ borderColor: cardBorder }}>Cihazları yönet</button></div>
    <div className="rounded-2xl p-4" style={{ background: cardBg, border: `1px solid ${cardBorder}` }}><h2 className="mb-3 flex items-center gap-2 font-semibold"><BadgeCheck className="h-4 w-4" /> Doğrulama</h2><p className="text-sm" style={{ color: subtextColor }}>Profil doğrulaması için başvuru gönderebilirsin.</p><button type="button" onClick={() => setVerifiedRequest(true)} className="mt-3 rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-white">{verifiedRequest ? 'Başvuru alındı' : 'Doğrulama başvurusu'}</button></div>
    <div className="rounded-2xl p-4" style={{ background: cardBg, border: `1px solid ${cardBorder}` }}><h2 className="mb-3 font-semibold">İçerik deneyimi</h2><div className="space-y-3 text-sm"><label className="flex items-center justify-between gap-3"><span>Düşük veri modu</span><input type="checkbox" checked={lowData} onChange={(event) => setLowData(event.target.checked)} /></label><label className="flex items-center justify-between gap-3"><span>Otomatik altyazı</span><input type="checkbox" checked={autoCaptions} onChange={(event) => setAutoCaptions(event.target.checked)} /></label><label className="flex items-center justify-between gap-3"><span>İçerikleri çevir</span><input type="checkbox" checked={translateContent} onChange={(event) => setTranslateContent(event.target.checked)} /></label><label className="flex items-center justify-between gap-3"><span>Mesaj kabul et</span><input type="checkbox" checked={allowMessages} onChange={(event) => setAllowMessages(event.target.checked)} /></label></div></div><div className="rounded-2xl p-4" style={{ background: cardBg, border: `1px solid ${cardBorder}` }}><h2 className="mb-3 flex items-center gap-2 font-semibold"><Moon className="h-4 w-4" /> Görünüm</h2><label className="flex items-center justify-between text-sm"><span>{isDark ? 'Koyu tema aktif' : 'Açık tema aktif'}</span><span className="text-xs" style={{ color: subtextColor }}>Profil temalarından değiştir</span></label><label className="mt-3 flex items-center justify-between text-sm"><span>Animasyonları azalt</span><input type="checkbox" checked={reduceMotion} onChange={(e) => setReduceMotion(e.target.checked)} /></label></div>
  </section>;
}
