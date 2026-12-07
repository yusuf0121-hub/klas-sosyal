import { Fragment, useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import {
  Activity, Archive, ArrowUpRight, BadgeCheck, BookOpen, Bot, CalendarDays, Check,
  ChevronRight, Clapperboard, Code2, Compass, CreditCard, Crown, FileText, Flag,
  FlaskConical, Globe2, Grid2X2, Headphones, Heart, HelpCircle, Image, LayoutDashboard,
  LifeBuoy, Lightbulb, LockKeyhole, Mail, Megaphone, MessageCircle, MessageSquareHeart,
  Newspaper, Palette, PanelsTopLeft, Puzzle, Radio, ReceiptText, Search, Settings,
  ShieldCheck, ShoppingBag, Sparkles, Star, Telescope, Terminal, TicketPercent,
  UsersRound, Wand2, Wrench, type LucideIcon,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/ThemeProvider';
import { getLegacyKlasServiceAddress, type KlasService } from '@/types/klas-services';

type Props = {
  onClose: () => void;
  onOpenService: (service: KlasService) => void;
  initialServiceKey?: string;
};

type FavoriteRow = { service_key: string };

function normalizeSearchText(value: string) {
  return value.toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

const ICONS: Record<string, LucideIcon> = {
  home: Grid2X2,
  sparkles: Sparkles,
  settings: Settings,
  'layout-dashboard': LayoutDashboard,
  'sliders-horizontal': Settings,
  'grid-2x2': Grid2X2,
  'circle-user': UsersRound,
  'user-round': UsersRound,
  'settings-2': Settings,
  activity: Activity,
  globe: Globe2,
  earth: Globe2,
  'panels-top-left': PanelsTopLeft,
  'file-plus-2': FileText,
  files: FileText,
  send: ArrowUpRight,
  copy: FileText,
  palette: Palette,
  'layout-panel-left': PanelsTopLeft,
  compass: Compass,
  crown: Crown,
  'shopping-bag': ShoppingBag,
  'credit-card': CreditCard,
  'receipt-text': ReceiptText,
  'ticket-percent': TicketPercent,
  repeat: Activity,
  'repeat-2': Activity,
  package: Grid2X2,
  coins: CreditCard,
  gift: Heart,
  headset: Headphones,
  'circle-help': HelpCircle,
  'messages-square': MessageCircle,
  mail: Mail,
  'message-square-heart': MessageSquareHeart,
  bug: Wrench,
  'shield-check': ShieldCheck,
  'book-open-check': BookOpen,
  'clipboard-list': FileText,
  'life-buoy': LifeBuoy,
  clapperboard: Clapperboard,
  'message-circle': MessageCircle,
  'users-round': UsersRound,
  radio: Radio,
  'calendar-days': CalendarDays,
  'circle-play': Clapperboard,
  'contact-round': UsersRound,
  'user-round-plus': UsersRound,
  bot: Bot,
  'wand-sparkles': Wand2,
  brain: Sparkles,
  'notebook-pen': FileText,
  'pen-line': FileText,
  image: Image,
  images: Image,
  lightbulb: Lightbulb,
  wrench: Wrench,
  'flask-conical': FlaskConical,
  'code-xml': Code2,
  terminal: Terminal,
  braces: Code2,
  blocks: Grid2X2,
  puzzle: Puzzle,
  webhook: Code2,
  'test-tube': FlaskConical,
  boxes: Grid2X2,
  newspaper: Newspaper,
  megaphone: Megaphone,
  'mic-2': Megaphone,
  'refresh-cw': Activity,
  'git-branch': Code2,
  'book-text': BookOpen,
  'app-window': PanelsTopLeft,
  'calendar-range': CalendarDays,
  'calendar-check': CalendarDays,
  shield: ShieldCheck,
  flag: Flag,
  'lock-keyhole': LockKeyhole,
  'badge-check': BadgeCheck,
  fingerprint: LockKeyhole,
  'key-round': LockKeyhole,
  'shield-ellipsis': ShieldCheck,
  'shield-user': ShieldCheck,
  'scroll-text': FileText,
  'sparkle': Sparkles,
  'list-checks': Check,
  'file-check-2': FileText,
  'clipboard-pen': FileText,
  'briefcase-business': Archive,
  handshake: UsersRound,
  'chart-no-axes-combined': Activity,
  network: Grid2X2,
  bookmark: BookOpen,
  'chart-no-axes-column-increasing': Activity,
  'chart-pie': Activity,
  archive: Archive,
  telescope: Telescope,
  search: Search,
  star: Star,
};

function ServiceIcon({ service, size = 'size-5' }: { service: KlasService; size?: string }) {
  const Icon = ICONS[service.icon] ?? ICONS[service.category] ?? Globe2;
  return <Icon className={size} aria-hidden="true" />;
}

function ServiceCard({
  service,
  favorite,
  onFavorite,
  onSelect,
  onOpen,
  cardBg,
  cardBorder,
  textColor,
  subtextColor,
}: {
  service: KlasService;
  favorite: boolean;
  onFavorite: (service: KlasService) => void;
  onSelect: (service: KlasService) => void;
  onOpen: (service: KlasService) => void;
  cardBg: string;
  cardBorder: string;
  textColor: string;
  subtextColor: string;
}) {
  return (
    <article className="group flex min-h-40 flex-col rounded-2xl border p-4 transition duration-200 hover:-translate-y-0.5 hover:shadow-lg" style={{ background: cardBg, borderColor: cardBorder }}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-700"><ServiceIcon service={service} /></span>
          <span className="min-w-0 flex-1">
            <button type="button" onClick={() => onSelect(service)} className="block max-w-full truncate text-left text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500" style={{ color: textColor }}>{service.title}</button>
            <button type="button" onClick={() => onOpen(service)} aria-label={`${service.address} adresini aç`} className="mt-1 block max-w-full truncate text-left font-mono text-xs text-amber-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500">{service.address}</button>
          </span>
        </div>
        <button type="button" onClick={() => onFavorite(service)} aria-label={favorite ? `${service.title} favorilerden çıkar` : `${service.title} favorilere ekle`} aria-pressed={favorite} className="flex size-9 shrink-0 items-center justify-center rounded-lg transition hover:bg-amber-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500" style={{ color: favorite ? '#b7791f' : subtextColor }}>
          <Star className={`size-4 ${favorite ? 'fill-current' : ''}`} />
        </button>
      </div>
      <p className="mt-3 line-clamp-2 text-xs leading-relaxed" style={{ color: subtextColor }}>{service.description}</p>
      <div className="mt-auto flex items-center justify-between gap-2 pt-4">
        <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${service.status === 'available' ? 'text-emerald-700' : 'text-slate-500'}`}>
          <span className={`size-1.5 rounded-full ${service.status === 'available' ? 'bg-emerald-500' : 'bg-slate-400'}`} />
          {service.status === 'available' ? 'Aktif' : 'Geliştirme aşamasında'}
        </span>
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => onSelect(service)} className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-amber-700 hover:text-amber-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500">
            Ayrıntılar <ChevronRight className="size-3.5" />
          </button>
          {service.status === 'available' ? (
            <button type="button" onClick={() => onOpen(service)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2">
              Aç <ArrowUpRight className="size-3.5" />
            </button>
          ) : (
            <span className="text-[11px] font-medium text-slate-500">Yakında</span>
          )}
        </div>
      </div>
    </article>
  );
}

function ServiceDetails({
  service,
  favorite,
  onFavorite,
  onOpen,
  cardBg,
  cardBorder,
  textColor,
  subtextColor,
}: {
  service: KlasService;
  favorite: boolean;
  onFavorite: (service: KlasService) => void;
  onOpen: (service: KlasService) => void;
  cardBg: string;
  cardBorder: string;
  textColor: string;
  subtextColor: string;
}) {
  const Icon = ICONS[service.icon] ?? Globe2;
  return (
    <aside className="rounded-2xl border p-5" style={{ background: cardBg, borderColor: cardBorder }} aria-label={`${service.title} hizmet ayrıntıları`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-700"><Icon className="size-6" aria-hidden="true" /></span>
          <div className="min-w-0"><p className="text-xs font-medium" style={{ color: subtextColor }}>{service.category}</p><h2 className="truncate text-lg font-bold" style={{ color: textColor }}>{service.title}</h2></div>
        </div>
        <button type="button" onClick={() => onFavorite(service)} aria-label={favorite ? 'Favorilerden çıkar' : 'Favorilere ekle'} aria-pressed={favorite} className="flex size-10 shrink-0 items-center justify-center rounded-xl border" style={{ borderColor: cardBorder, color: favorite ? '#b7791f' : subtextColor }}><Star className={`size-4 ${favorite ? 'fill-current' : ''}`} /></button>
      </div>
      <p className="mt-4 text-sm leading-relaxed" style={{ color: subtextColor }}>{service.description}</p>
      <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5" style={{ borderColor: cardBorder }}>
        <span className="text-xs" style={{ color: subtextColor }}>Özel adres</span><button type="button" onClick={() => onOpen(service)} className="truncate font-mono text-sm font-semibold text-amber-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500">{service.address}</button>
      </div>
      <div className="mt-3 flex items-center gap-2 text-xs" style={{ color: subtextColor }}>
        {service.status === 'available' ? <Check className="size-4 text-emerald-600" /> : <Activity className="size-4" />}
        {service.status === 'available' ? 'Uygulama içinde açılabilir' : 'Henüz kullanıma açık değil'}
      </div>
      {service.status === 'available' ? (
        <button type="button" onClick={() => onOpen(service)} className="mt-5 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white transition hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2">
          Hizmeti aç <ArrowUpRight className="size-4" />
        </button>
      ) : (
        <p className="mt-5 rounded-xl bg-slate-100 px-3 py-3 text-xs leading-relaxed text-slate-600">Bu hizmet kataloğa kaydedildi ancak arayüzü veya arka uç işlemleri henüz kullanıma sunulmadı. Gerçek satın alma, DNS ya da ödeme işlemi yapılmaz.</p>
      )}
    </aside>
  );
}

export default function KlasServicesCenterScreen({ onClose, onOpenService, initialServiceKey }: Props) {
  const { user } = useAuth();
  const { cardBg, cardBorder, textColor, subtextColor } = useTheme();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('Tümü');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [favoriteNotice, setFavoriteNotice] = useState('');
  const [selectedKey, setSelectedKey] = useState(initialServiceKey ?? '');

  useEffect(() => {
    if (initialServiceKey) setSelectedKey(initialServiceKey);
  }, [initialServiceKey]);

  const { data, error, isLoading, mutate } = useSWR<{ services: KlasService[]; favorites: FavoriteRow[] }>(
    user ? ['klas-services', user.id] : null,
    async () => {
      const [servicesResult, favoritesResult] = await Promise.all([
        supabase.from('klas_services').select('service_key,address,title,description,category,icon,route_target,status,sort_order').order('sort_order'),
        supabase.from('klas_service_favorites').select('service_key').eq('user_id', user!.id),
      ]);
      if (servicesResult.error) throw servicesResult.error;
      if (favoritesResult.error) throw favoritesResult.error;
      return { services: (servicesResult.data ?? []) as KlasService[], favorites: (favoritesResult.data ?? []) as FavoriteRow[] };
    },
  );

  const services = useMemo(() => data?.services ?? [], [data?.services]);
  const favoriteKeys = useMemo(() => new Set((data?.favorites ?? []).map((item) => item.service_key)), [data?.favorites]);
  const categories = useMemo(() => ['Tümü', ...new Set(services.map((service) => service.category))], [services]);
  const filteredServices = useMemo(() => {
    const needle = normalizeSearchText(query.trim());
    return services.filter((service) => {
      const matchesCategory = category === 'Tümü' || service.category === category;
      const matchesFavorite = !favoritesOnly || favoriteKeys.has(service.service_key);
      const searchableText = normalizeSearchText(`${service.title} ${service.address} ${getLegacyKlasServiceAddress(service.address)} ${service.description} ${service.category}`);
      const matchesSearch = !needle || searchableText.includes(needle);
      return matchesCategory && matchesFavorite && matchesSearch;
    });
  }, [category, favoriteKeys, favoritesOnly, query, services]);
  const selectedService = services.find((service) => service.service_key === selectedKey) ?? null;

  async function toggleFavorite(service: KlasService) {
    if (!user) {
      setFavoriteNotice('Favorileri kullanmak için oturum açmalısın.');
      return;
    }
    const isFavorite = favoriteKeys.has(service.service_key);
    const result = isFavorite
      ? await supabase.from('klas_service_favorites').delete().eq('user_id', user.id).eq('service_key', service.service_key)
      : await supabase.from('klas_service_favorites').insert({ user_id: user.id, service_key: service.service_key });
    if (result.error) {
      setFavoriteNotice('Favori kaydedilemedi. Bağlantını kontrol edip tekrar dene.');
      return;
    }
    setFavoriteNotice('');
    await mutate();
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-28 pt-5 sm:px-6">
      <header className="mb-6 rounded-3xl border p-5 sm:p-7" style={{ background: cardBg, borderColor: cardBorder }}>
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-800"><Sparkles className="size-3.5" /> Resmî hizmet kataloğu</div>
            <div className="flex items-center gap-3">
              <img src="/klas-ai-logo.jpg" alt="" className="size-11 shrink-0 rounded-xl object-cover" />
              <h1 className="text-balance text-3xl font-bold tracking-tight sm:text-4xl" style={{ color: textColor }}>Klas Sosyal Hizmet Merkezi</h1>
            </div>
            <p className="mt-3 max-w-xl text-sm leading-relaxed sm:text-base" style={{ color: subtextColor }}>Klas&apos;ın bütün dijital hizmetleri tek yerde.</p>
          </div>
          <div className="flex shrink-0 items-center gap-2 rounded-2xl border px-4 py-3" style={{ borderColor: cardBorder }}>
            <Grid2X2 className="size-5 text-amber-600" />
            <div><p className="text-lg font-bold leading-none" style={{ color: textColor }}>{services.length || '—'}</p><p className="mt-1 text-[11px]" style={{ color: subtextColor }}>özel hizmet adresi</p></div>
          </div>
        </div>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row">
          <label className="relative flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-xl border px-3" style={{ background: cardBg, borderColor: cardBorder }}>
            <Search className="size-4 shrink-0" style={{ color: subtextColor }} />
            <span className="sr-only">Hizmet ara</span>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Hizmet veya .hizmet.kls adresi ara" className="min-w-0 flex-1 bg-transparent text-sm outline-none" style={{ color: textColor }} />
            {query && <button type="button" onClick={() => setQuery('')} className="rounded-lg px-2 py-1 text-xs" style={{ color: subtextColor }}>Temizle</button>}
          </label>
          <button type="button" onClick={() => setFavoritesOnly((value) => !value)} aria-pressed={favoritesOnly} className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold transition ${favoritesOnly ? 'border-amber-500 bg-amber-500/10 text-amber-800' : ''}`} style={favoritesOnly ? undefined : { borderColor: cardBorder, color: textColor }}>
            <Star className={`size-4 ${favoritesOnly ? 'fill-current' : ''}`} /> Favoriler <span className="font-mono text-xs">{favoriteKeys.size}</span>
          </button>
        </div>
        <p className="mt-3 text-xs leading-relaxed" style={{ color: subtextColor }}>Ana hizmet merkezi: <span className="font-mono font-semibold">merkez.hizmet.kls</span>. Hizmet adresleri uygulama içinde çözülür; gerçek DNS veya alan adı hizmeti değildir.</p>
      </header>

      {favoriteNotice && <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900" role="status">{favoriteNotice}</p>}

      <nav className="mb-5 flex gap-2 overflow-x-auto pb-1 no-scrollbar" aria-label="Hizmet kategorileri">
        {categories.map((item) => (
          <button key={item} type="button" onClick={() => { setCategory(item); setFavoritesOnly(false); }} aria-pressed={category === item && !favoritesOnly} className={`min-h-10 shrink-0 rounded-xl border px-3 text-xs font-semibold transition ${category === item && !favoritesOnly ? 'border-slate-900 bg-slate-900 text-white' : ''}`} style={category === item && !favoritesOnly ? undefined : { background: cardBg, borderColor: cardBorder, color: subtextColor }}>{item}</button>
        ))}
        <button type="button" onClick={() => { setFavoritesOnly(true); setCategory('Tümü'); }} aria-pressed={favoritesOnly} className={`min-h-10 shrink-0 rounded-xl border px-3 text-xs font-semibold transition ${favoritesOnly ? 'border-slate-900 bg-slate-900 text-white' : ''}`} style={favoritesOnly ? undefined : { background: cardBg, borderColor: cardBorder, color: subtextColor }}>Yıldızlılar</button>
      </nav>

      {error ? (
        <div className="rounded-2xl border p-6 text-sm" style={{ background: cardBg, borderColor: cardBorder, color: textColor }} role="alert">Hizmet kataloğu yüklenemedi. Bağlantını kontrol edip yeniden dene.<button type="button" onClick={() => void mutate()} className="ml-2 font-semibold text-amber-700 underline">Yenile</button></div>
      ) : isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><div className="h-40 animate-pulse rounded-2xl bg-slate-200/70" /><div className="h-40 animate-pulse rounded-2xl bg-slate-200/70" /><div className="h-40 animate-pulse rounded-2xl bg-slate-200/70" /></div>
      ) : filteredServices.length ? (
        <>
          <div className="mb-3 flex items-center justify-between gap-3"><p className="text-xs" style={{ color: subtextColor }}>{filteredServices.length} hizmet gösteriliyor</p><p className="hidden text-xs sm:block" style={{ color: subtextColor }}>Bir karta dokunarak ayrıntıları aç</p></div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredServices.map((service) => (
              <Fragment key={service.service_key}>
                <ServiceCard service={service} favorite={favoriteKeys.has(service.service_key)} onFavorite={toggleFavorite} onSelect={(item) => setSelectedKey(item.service_key)} onOpen={onOpenService} cardBg={cardBg} cardBorder={cardBorder} textColor={textColor} subtextColor={subtextColor} />
                {selectedService?.service_key === service.service_key && <div className="sm:col-span-2 lg:col-span-3" id="service-details"><ServiceDetails service={selectedService} favorite={favoriteKeys.has(selectedService.service_key)} onFavorite={toggleFavorite} onOpen={onOpenService} cardBg={cardBg} cardBorder={cardBorder} textColor={textColor} subtextColor={subtextColor} /></div>}
              </Fragment>
            ))}
          </div>
        </>
      ) : (
        <div className="rounded-2xl border px-5 py-12 text-center" style={{ background: cardBg, borderColor: cardBorder }}><Search className="mx-auto size-8" style={{ color: subtextColor }} /><h2 className="mt-3 font-semibold" style={{ color: textColor }}>Eşleşen hizmet bulunamadı</h2><p className="mt-1 text-sm" style={{ color: subtextColor }}>Arama kelimesini veya kategori seçimini değiştirebilirsin.</p></div>
      )}

      <footer className="mt-8 flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between" style={{ borderColor: cardBorder }}>
        <p className="text-xs leading-relaxed" style={{ color: subtextColor }}>Durum bilgisi yalnızca mevcut uygulama yönlendirmelerini gösterir. Planlanan hizmetler hazırmış gibi sunulmaz.</p>
        <button type="button" onClick={onClose} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border px-3 text-xs font-semibold" style={{ borderColor: cardBorder, color: textColor }}>Merkezden çık <ChevronRight className="size-4" /></button>
      </footer>
    </main>
  );
}
