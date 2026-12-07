import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import {
  ArrowLeft, ArrowRight, Bookmark, Check, Clock3, Compass, ExternalLink, Globe2,
  History, LockKeyhole, Plus, RefreshCw, Search, ShieldCheck, Sparkles, Wand2,
} from 'lucide-react';
import { getFreshAccessToken, supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/ThemeProvider';
import KlasWebSiteView from '@/components/KlasWebSiteView';
import {
  KLAS_WEB_SUFFIXES, klasWebAlias, klasWebSitePath, parseKlasWebPath,
  type KlasWebBookmark, type KlasWebDocument, type KlasWebHistoryEntry,
  type KlasWebSite, type KlasWebSuffix, type KlasWebTheme, type KlasWebInitialSection,
} from '@/types/klas-web';
import { parseKlasServiceAddress, type KlasService } from '@/types/klas-services';

type Section = 'discover' | 'sites' | 'create' | 'domains' | 'bookmarks' | 'history' | 'browser' | 'editor';
type PublicSite = Pick<KlasWebSite, 'id' | 'title' | 'slug' | 'suffix' | 'published' | 'updated_at'>;

const SITE_SELECT = 'id,user_id,title,slug,suffix,document,published,created_at,updated_at';
const BLOCK_TYPES = ['heading', 'text', 'image', 'button', 'embed', 'pricing', 'contact', 'divider'] as const;
const THEMES: KlasWebTheme[] = ['minimal', 'dark', 'corporate', 'colorful'];
const NAV_ITEMS: { id: Section; label: string; icon: typeof Compass }[] = [
  { id: 'discover', label: 'Web’de ara', icon: Search },
  { id: 'sites', label: 'Sitelerim', icon: Globe2 },
  { id: 'create', label: 'Yeni site', icon: Plus },
  { id: 'domains', label: 'Alan adlarım', icon: LockKeyhole },
  { id: 'bookmarks', label: 'Kaydedilenler', icon: Bookmark },
  { id: 'history', label: 'Geçmiş', icon: History },
];

function titleToSlug(value: string) {
  return value.trim().toLowerCase()
    .replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
}

function makeDocument(title: string, template: 'minimal' | 'portfolio' | 'studio'): KlasWebDocument {
  const palette = template === 'studio'
    ? { ink: '#172033', surface: '#ffffff', accent: '#3451ff' }
    : template === 'portfolio'
      ? { ink: '#172033', surface: '#f4f6fb', accent: '#3451ff' }
      : { ink: '#172033', surface: '#ffffff', accent: '#3451ff' };
  const style = (fontSize: number, padding: number, align: 'left' | 'center' | 'right' = 'left') => ({
    textColor: palette.ink,
    background: palette.surface,
    fontSize,
    padding,
    align,
    fontFamily: 'Geist' as const,
  });
  const blocks: KlasWebDocument['blocks'] = [
    { id: 'hero-1', type: 'heading', content: template === 'studio' ? 'Fikirlerini hayata geçir.' : title, kicker: template === 'portfolio' ? 'PORTFOLYO' : template === 'studio' ? 'KLAS STUDIO' : 'MERHABA', style: style(45, 62, 'center') },
    { id: 'intro-1', type: 'text', content: template === 'portfolio' ? 'Çalışmalarımı, yaklaşımımı ve birlikte üretebileceklerimizi keşfet.' : template === 'studio' ? 'Markanı anlatan, hızlı ve mobil uyumlu bir web deneyimi.' : 'Kendi hikâyeni anlatacağın web sayfasını buradan düzenle.', style: { ...style(16, 24, 'center'), textColor: '#697386' } },
    { id: 'button-1', type: 'button', content: 'İletişime geç', href: 'https://example.com', style: { ...style(14, 16, 'center'), textColor: '#ffffff', background: palette.accent } },
  ];
  return { title, theme: template === 'studio' ? 'corporate' : 'minimal', blocks };
}

function normalizeBuilderDocument(value: unknown): KlasWebDocument | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<KlasWebDocument>;
  if (!Array.isArray(candidate.blocks) || candidate.blocks.length > 80) return null;
  const blocks = candidate.blocks.flatMap((item, index) => {
    if (!item || typeof item !== 'object') return [];
    const block = item as KlasWebDocument['blocks'][number];
    if (!BLOCK_TYPES.includes(block.type)) return [];
    const style = block.style && typeof block.style === 'object' ? block.style : undefined;
    return [{
      ...block,
      id: String(block.id || `block-${index + 1}`).slice(0, 96),
      content: String(block.content ?? '').slice(0, 700),
      style: {
        textColor: /^#[0-9a-f]{6}$/i.test(style?.textColor ?? '') ? style!.textColor : '#172033',
        background: /^#[0-9a-f]{6}$/i.test(style?.background ?? '') ? style!.background : '#ffffff',
        fontSize: Math.min(90, Math.max(10, Number(style?.fontSize) || 18)),
        padding: Math.min(120, Math.max(0, Number(style?.padding) || 0)),
        align: ['left', 'center', 'right'].includes(style?.align ?? '') ? style!.align : 'left',
        fontFamily: ['Geist', 'Arial', 'Georgia', 'ui-monospace'].includes(style?.fontFamily ?? '') ? style!.fontFamily : 'Geist',
      },
    }];
  });
  return {
    title: String(candidate.title || 'Yeni web sitesi').slice(0, 48),
    theme: THEMES.includes(candidate.theme as KlasWebTheme) ? candidate.theme as KlasWebTheme : 'minimal',
    blocks,
  };
}

async function saveKlasSite(site: Omit<Pick<KlasWebSite, 'title' | 'slug' | 'suffix' | 'document' | 'published'>, 'id'> & { id: string | null }) {
  const { data, error } = await supabase.rpc('save_klas_web_site', {
    p_site_id: site.id,
    p_title: site.title,
    p_slug: site.slug,
    p_suffix: site.suffix,
    p_document: site.document,
    p_published: site.published,
  });
  if (error) throw error;
  return data as unknown as KlasWebSite;
}

function safeHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

function KlasSiteCard({ site, onOpen, onEdit, onOpenEditor, onPublish, cardBg, cardBorder, textColor, subtextColor }: {
  site: PublicSite;
  onOpen: (site: PublicSite) => void;
  onEdit?: (site: KlasWebSite) => void;
  onOpenEditor?: (site: KlasWebSite) => void;
  onPublish?: (site: KlasWebSite) => void;
  cardBg: string;
  cardBorder: string;
  textColor: string;
  subtextColor: string;
}) {
  const isOwner = typeof onEdit === 'function';
  const fullSite = site as KlasWebSite;
  return <article className="flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center" style={{ background: cardBg, borderColor: cardBorder }}>
    <div className="flex min-w-0 flex-1 items-start gap-3">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700"><Globe2 className="size-5" /></span>
      <div className="min-w-0 flex-1">
        <h3 className="truncate font-semibold" style={{ color: textColor }}>{site.title}</h3>
        <p className="mt-0.5 truncate text-xs" style={{ color: subtextColor }}>{klasWebAlias(site)}</p>
        <p className="mt-1 text-[11px]" style={{ color: subtextColor }}>{site.published ? 'Yayında · uygulama içi bağlantı kullanılabilir' : 'Taslak · henüz yayınlanmadı'}</p>
      </div>
    </div>
    <div className="flex flex-wrap gap-2 sm:justify-end">
      {site.published && <button type="button" onClick={() => onOpen(site)} className="inline-flex min-h-10 items-center gap-2 rounded-xl border px-3 text-sm font-semibold" style={{ borderColor: cardBorder, color: textColor }}><ExternalLink className="size-4" /> Aç</button>}
      {isOwner && onOpenEditor && <button type="button" onClick={() => onOpenEditor(fullSite)} className="min-h-10 rounded-xl border px-3 text-sm font-semibold" style={{ borderColor: cardBorder, color: textColor }}>İçeriği düzenle</button>}
      {isOwner && onEdit && <button type="button" onClick={() => onEdit(fullSite)} className="min-h-10 rounded-xl border px-3 text-sm font-semibold" style={{ borderColor: cardBorder, color: textColor }}>Takma adı düzenle</button>}
      {isOwner && onPublish && <button type="button" onClick={() => onPublish(fullSite)} className="min-h-10 rounded-xl bg-slate-900 px-3 text-sm font-semibold text-white">{site.published ? 'Yayından al' : 'Yayınla'}</button>}
    </div>
  </article>;
}

export default function KlasWebScreen({ onClose, onResolveService, initialAddress, initialSection, initialDocument }: { onClose: () => void; onResolveService: (service: KlasService) => void; initialAddress?: string; initialSection?: KlasWebInitialSection; initialDocument?: KlasWebDocument }) {
  const { user, profile } = useAuth();
  const { cardBg, cardBorder, textColor, subtextColor } = useTheme();
  const isVip = profile?.is_vip === true;
  const [section, setSection] = useState<Section>(initialDocument ? 'create' : initialAddress ? 'browser' : initialSection ?? 'discover');
  const [pendingInitialDocument, setPendingInitialDocument] = useState<KlasWebDocument | null>(initialDocument ?? null);
  const [selectedSite, setSelectedSite] = useState<KlasWebSite | null>(null);
  const selectedSiteRef = useRef<KlasWebSite | null>(null);
  const builderRef = useRef<HTMLIFrameElement>(null);
  const saveTimerRef = useRef<number | null>(null);
  const [saveStatus, setSaveStatus] = useState('Değişiklik yok');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [filterQuery, setFilterQuery] = useState('');
  const initialBrowserUrl = initialAddress ? new URL(initialAddress, window.location.origin).href : '';
  const [address, setAddress] = useState(initialBrowserUrl);
  const [currentUrl, setCurrentUrl] = useState(initialBrowserUrl);
  const [currentTitle, setCurrentTitle] = useState(initialAddress ? 'Klas Web sayfası' : '');
  const [browserStack, setBrowserStack] = useState<string[]>(initialBrowserUrl ? [initialBrowserUrl] : []);
  const [browserIndex, setBrowserIndex] = useState(initialBrowserUrl ? 0 : -1);
  const [reloadKey, setReloadKey] = useState(0);
  const [siteTitle, setSiteTitle] = useState(() => initialDocument?.title ?? 'Yeni web sitesi');
  const [siteSlug, setSiteSlug] = useState(() => titleToSlug(initialDocument?.title ?? 'Yeni web sitesi'));
  const [siteSuffix, setSiteSuffix] = useState<KlasWebSuffix>('kls');
  const [template, setTemplate] = useState<'minimal' | 'portfolio' | 'studio'>('minimal');
  const [editingSite, setEditingSite] = useState<KlasWebSite | null>(null);

  const { data: mySites = [], error: sitesError, mutate: mutateSites } = useSWR<KlasWebSite[]>(
    user ? ['klas-web-sites', user.id] : null,
    async () => {
      const { data, error } = await supabase.from('klas_web_sites').select(SITE_SELECT).eq('user_id', user!.id).order('updated_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as KlasWebSite[];
    },
  );
  const { data: bookmarks = [], mutate: mutateBookmarks } = useSWR<KlasWebBookmark[]>(
    user ? ['klas-web-bookmarks', user.id] : null,
    async () => {
      const { data, error } = await supabase.from('klas_web_bookmarks').select('id,user_id,url,title,created_at').eq('user_id', user!.id).order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as KlasWebBookmark[];
    },
  );
  const { data: historyEntries = [], mutate: mutateHistory } = useSWR<KlasWebHistoryEntry[]>(
    user ? ['klas-web-history', user.id] : null,
    async () => {
      const { data, error } = await supabase.from('klas_web_history').select('id,user_id,url,title,visited_at').eq('user_id', user!.id).order('visited_at', { ascending: false }).limit(100);
      if (error) throw error;
      return (data ?? []) as KlasWebHistoryEntry[];
    },
  );
  const normalizedSearch = filterQuery.trim();
  const { data: discoveredSites = [], isLoading: discovering } = useSWR<PublicSite[]>(
    ['klas-web-discover', normalizedSearch],
    async () => {
      const query = supabase.from('klas_web_sites').select('id,title,slug,suffix,published,updated_at').eq('published', true).order('updated_at', { ascending: false }).limit(18);
      if (normalizedSearch) {
        const literal = normalizedSearch.replace(/[%,_]/g, ' ').trim();
        if (!literal) return [];
        const [{ data: byTitle, error: titleError }, { data: byAlias, error: aliasError }] = await Promise.all([
          supabase.from('klas_web_sites').select('id,title,slug,suffix,published,updated_at').eq('published', true).ilike('title', `%${literal}%`).limit(18),
          supabase.from('klas_web_sites').select('id,title,slug,suffix,published,updated_at').eq('published', true).ilike('slug', `%${literal}%`).limit(18),
        ]);
        if (titleError) throw titleError;
        if (aliasError) throw aliasError;
        return [...new Map([...(byTitle ?? []), ...(byAlias ?? [])].map((site) => [site.id, site])).values()] as PublicSite[];
      }
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as PublicSite[];
    },
  );

  useEffect(() => { selectedSiteRef.current = selectedSite; }, [selectedSite]);

  const currentInternalSite = useMemo(() => {
    if (!currentUrl) return null;
    try {
      const parsed = new URL(currentUrl, window.location.origin);
      if (parsed.origin !== window.location.origin) return null;
      return parseKlasWebPath(parsed.pathname);
    } catch {
      return null;
    }
  }, [currentUrl]);
  const { data: currentSite } = useSWR<KlasWebSite | null>(
    currentInternalSite ? ['klas-web-open-site', currentInternalSite.slug, currentInternalSite.suffix] : null,
    async () => {
      const { data, error } = await supabase.from('klas_web_sites').select(SITE_SELECT).eq('slug', currentInternalSite!.slug).eq('suffix', currentInternalSite!.suffix).eq('published', true).maybeSingle();
      if (error) throw error;
      return data as unknown as KlasWebSite | null;
    },
  );

  const sendBuilderDocument = useCallback((document: KlasWebDocument) => {
    builderRef.current?.contentWindow?.postMessage({ type: 'KLAS_BUILDER_LOAD', document }, '*');
  }, []);

  useEffect(() => {
    const handleBuilderMessage = (event: MessageEvent) => {
      if (event.source !== builderRef.current?.contentWindow) return;
      const message = event.data as { type?: string; document?: unknown } | null;
      if (message?.type === 'KLAS_BUILDER_READY') {
        const site = selectedSiteRef.current;
        if (site) {
          sendBuilderDocument(site.document);
          setSaveStatus('Supabase ile bağlı');
        }
        return;
      }
      if (message?.type !== 'KLAS_BUILDER_CHANGE') return;
      const document = normalizeBuilderDocument(message.document);
      const current = selectedSiteRef.current;
      if (!document || !current) return;
      const draft: KlasWebSite = { ...current, title: document.title, document };
      selectedSiteRef.current = draft;
      setSelectedSite(draft);
      setSaveStatus('Kaydediliyor…');
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(async () => {
        const latest = selectedSiteRef.current;
        if (!latest) return;
        try {
          const saved = await saveKlasSite(latest);
          selectedSiteRef.current = saved;
          setSelectedSite(saved);
          setSaveStatus('Supabase’e kaydedildi');
          builderRef.current?.contentWindow?.postMessage({ type: 'KLAS_BUILDER_SAVE_STATUS', status: 'Supabase’e kaydedildi' }, '*');
          void mutateSites();
        } catch {
          setSaveStatus('Kaydedilemedi — tekrar dene');
          builderRef.current?.contentWindow?.postMessage({ type: 'KLAS_BUILDER_SAVE_STATUS', status: 'Kaydedilemedi' }, '*');
        }
      }, 750);
    };
    window.addEventListener('message', handleBuilderMessage);
    return () => {
      window.removeEventListener('message', handleBuilderMessage);
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        const pending = selectedSiteRef.current;
        if (pending && section === 'editor') void saveKlasSite(pending).catch(() => undefined);
      }
    };
  }, [mutateSites, section, sendBuilderDocument]);

  const navigateTo = useCallback((url: string, title?: string) => {
    const safeUrl = safeHttpUrl(url);
    if (!safeUrl) {
      setNotice('Yalnızca http ve https adresleri açılabilir.');
      return;
    }
    const nextStack = [...browserStack.slice(0, browserIndex + 1), safeUrl];
    setBrowserStack(nextStack);
    setBrowserIndex(nextStack.length - 1);
    setCurrentUrl(safeUrl);
    setAddress(safeUrl);
    setCurrentTitle(title || new URL(safeUrl).hostname);
    setSection('browser');
    setNotice('');
    if (user) {
      void supabase.from('klas_web_history').insert({ user_id: user.id, url: safeUrl, title: title || new URL(safeUrl).hostname });
      void mutateHistory();
    }
  }, [browserIndex, browserStack, mutateHistory, user]);

  const openServiceAddress = useCallback(async (raw: string) => {
    const address = parseKlasServiceAddress(raw);
    if (!address) return false;
    const { data, error } = await supabase
      .from('klas_services')
      .select('service_key,address,title,description,category,icon,route_target,status,sort_order')
      .eq('address', address)
      .maybeSingle();
    if (error || !data) {
      setNotice('Bu hizmet adresi Klas hizmet kayıtlarında bulunamadı.');
      return true;
    }
    onResolveService(data as KlasService);
    return true;
  }, [onResolveService]);

  const openAlias = useCallback(async (raw: string) => {
    const match = raw.trim().match(/^([a-z0-9]+(?:-[a-z0-9]+)*)\.klas\.(kls|site|game|blog|dev|tech)$/i);
    if (!match) return false;
    const slug = match[1].toLowerCase();
    const suffix = match[2].toLowerCase() as KlasWebSuffix;
    const { data, error } = await supabase.from('klas_web_sites').select('id,title,slug,suffix,published,updated_at').eq('slug', slug).eq('suffix', suffix).eq('published', true).maybeSingle();
    if (error || !data) {
      setNotice('Bu Klas Web takma adı henüz yayında değil.');
      return true;
    }
    navigateTo(`${window.location.origin}${klasWebSitePath(data as PublicSite)}`, data.title);
    return true;
  }, [navigateTo]);

  const goToAddress = useCallback(async (raw = address) => {
    const input = raw.trim();
    if (!input) return;
    if (await openServiceAddress(input)) return;
    if (await openAlias(input)) return;
    if (input.startsWith('/web/')) {
      const path = parseKlasWebPath(input.split('?')[0]);
      if (!path) { setNotice('Klas Web adresi geçerli değil.'); return; }
      const { data, error } = await supabase.from('klas_web_sites').select('id,title,slug,suffix,published,updated_at').eq('slug', path.slug).eq('suffix', path.suffix).eq('published', true).maybeSingle();
      if (error || !data) { setNotice('Bu Klas Web sayfası bulunamadı.'); return; }
      navigateTo(`${window.location.origin}${klasWebSitePath(data as PublicSite)}`, data.title);
      return;
    }
    const candidate = /^(https?:\/\/)/i.test(input) ? input : /^[\w-]+\.[a-z]{2,}(\/.*)?$/i.test(input) ? `https://${input}` : `https://duckduckgo.com/?q=${encodeURIComponent(input)}`;
    const safeUrl = safeHttpUrl(candidate);
    if (!safeUrl) { setNotice('Geçerli bir http veya https adresi gir.'); return; }
    navigateTo(safeUrl);
  }, [address, navigateTo, openAlias, openServiceAddress]);

  function goBack() {
    if (browserIndex <= 0) return;
    const nextIndex = browserIndex - 1;
    setBrowserIndex(nextIndex);
    setCurrentUrl(browserStack[nextIndex]);
    setAddress(browserStack[nextIndex]);
    setReloadKey((value) => value + 1);
  }

  function goForward() {
    if (browserIndex >= browserStack.length - 1) return;
    const nextIndex = browserIndex + 1;
    setBrowserIndex(nextIndex);
    setCurrentUrl(browserStack[nextIndex]);
    setAddress(browserStack[nextIndex]);
    setReloadKey((value) => value + 1);
  }

  function startNewSite() {
    setPendingInitialDocument(null);
    setEditingSite(null);
    setSiteTitle('Yeni web sitesi');
    setSiteSlug('yeni-web-sitesi');
    setSiteSuffix('kls');
    setTemplate('minimal');
    setFormError('');
    setSection('create');
  }

  function editAlias(site: KlasWebSite) {
    setEditingSite(site);
    setSiteTitle(site.title);
    setSiteSlug(site.slug);
    setSiteSuffix(site.suffix);
    setFormError('');
    setSection('create');
  }

  async function submitSite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    const safeSlug = titleToSlug(siteSlug);
    if (siteTitle.trim().length < 2 || !safeSlug) {
      setFormError('Site adı ve takma ad en az 2 karakter olmalı.');
      return;
    }
    setFormBusy(true);
    setFormError('');
    const document = editingSite?.document ?? pendingInitialDocument ?? makeDocument(siteTitle.trim(), template);
    document.title = siteTitle.trim().slice(0, 48);
    try {
      const saved = await saveKlasSite({
        id: editingSite?.id ?? null,
        title: siteTitle.trim().slice(0, 64),
        slug: safeSlug,
        suffix: siteSuffix,
        document,
        published: editingSite?.published ?? false,
      });
      await mutateSites();
      setPendingInitialDocument(null);
      if (editingSite) {
        setSection('domains');
      } else {
        selectedSiteRef.current = saved;
        setSelectedSite(saved);
        setSaveStatus('Klas Web’e kaydedildi');
        setSection('editor');
      }
    } catch (error) {
      const message = error instanceof Error ? error.message.toLowerCase() : '';
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
      if (message.includes('vip access')) {
        setFormError('Bu uzantı veya ek takma ad için VIP gerekir.');
      } else if (message.includes('unique') || message.includes('duplicate') || code === '23505') {
        setFormError('Bu Klas Web takma adı kullanımda. Başka bir ad dene.');
      } else if (message.includes('authentication required') || message.includes('jwt') || code === 'PGRST301') {
        setFormError('Oturumun sona ermiş olabilir. Yeniden giriş yapıp tekrar dene.');
      } else if (message.includes('invalid klas web alias') || message.includes('unsupported klas web alias suffix')) {
        setFormError('Takma ad veya uzantı geçersiz. Alanları kontrol edip tekrar dene.');
      } else if (message.includes('site title must contain')) {
        setFormError('Site adı 1–64 karakter arasında olmalı.');
      } else if (message.includes('invalid or oversized site document')) {
        setFormError('Site içeriği çok büyük veya geçersiz. İçeriği kısaltıp tekrar dene.');
      } else if (message.includes('permission denied') || code === '42501') {
        setFormError('Kayıt izni alınamadı. Oturumu yenileyip tekrar dene.');
      } else if (message.includes('could not find the function') || code === 'PGRST202') {
        setFormError('Kayıt servisi güncelleniyor. Biraz bekleyip tekrar dene.');
      } else {
        setFormError('Site kaydedilemedi. İnternet bağlantını kontrol edip tekrar dene. Sorun sürerse yeniden giriş yap.');
      }
    } finally {
      setFormBusy(false);
    }
  }

  async function togglePublish(site: KlasWebSite) {
    try {
      const saved = await saveKlasSite({ ...site, published: !site.published });
      if (selectedSite?.id === saved.id) {
        selectedSiteRef.current = saved;
        setSelectedSite(saved);
      }
      await mutateSites();
      setNotice(saved.published ? 'Sayfan yayınlandı.' : 'Sayfan yayından alındı.');
    } catch {
      setNotice('Yayın durumu değiştirilemedi.');
    }
  }

  async function generateWithAi(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedSite || !aiPrompt.trim() || aiBusy) return;
    setAiBusy(true);
    setNotice('');
    try {
      const token = await getFreshAccessToken();
      if (!token) throw new Error('Oturum bulunamadı.');
      const response = await fetch('/api/klas-web/generate', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ prompt: aiPrompt.trim() }),
      });
      const result = await response.json() as { document?: KlasWebDocument; error?: string };
      if (!response.ok || !result.document) throw new Error(result.error || 'Site taslağı oluşturulamadı.');
      const document = normalizeBuilderDocument(result.document);
      if (!document) throw new Error('AI çıktısı geçersiz.');
      const updated = { ...selectedSite, title: document.title, document };
      selectedSiteRef.current = updated;
      setSelectedSite(updated);
      setSaveStatus('AI taslağı yükleniyor…');
      sendBuilderDocument(document);
      const saved = await saveKlasSite(updated);
      selectedSiteRef.current = saved;
      setSelectedSite(saved);
      setSaveStatus('AI taslağı Supabase’e kaydedildi');
      setAiPrompt('');
      void mutateSites();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'AI site taslağı oluşturulamadı.');
    } finally {
      setAiBusy(false);
    }
  }

  async function addBookmark() {
    if (!user || !currentUrl) return;
    const { error } = await supabase.from('klas_web_bookmarks').insert({ user_id: user.id, url: currentUrl, title: currentTitle || currentUrl });
    if (error && error.code !== '23505') {
      setNotice('Yer imi kaydedilemedi.');
      return;
    }
    await mutateBookmarks();
    setNotice(error?.code === '23505' ? 'Bu sayfa zaten kaydedilmiş.' : 'Sayfa kaydedilenlere eklendi.');
  }

  async function removeBookmark(bookmarkId: string) {
    if (!user) return;
    await supabase.from('klas_web_bookmarks').delete().eq('id', bookmarkId).eq('user_id', user.id);
    await mutateBookmarks();
  }

  async function clearHistory() {
    if (!user) return;
    await supabase.from('klas_web_history').delete().eq('user_id', user.id);
    await mutateHistory();
  }

  const openSite = useCallback((site: PublicSite) => {
    navigateTo(`${window.location.origin}${klasWebSitePath(site)}`, site.title);
  }, [navigateTo]);

  function renderSiteList(sites: PublicSite[], owner = false) {
    if (!sites.length) return <div className="rounded-2xl border p-8 text-center" style={{ borderColor: cardBorder, background: cardBg }}><Globe2 className="mx-auto size-8 opacity-40" style={{ color: subtextColor }} /><p className="mt-3 text-sm font-medium" style={{ color: textColor }}>{owner ? 'Henüz siten yok.' : 'Yayınlanmış Klas Web sitesi bulunamadı.'}</p>{owner && <button type="button" onClick={startNewSite} className="mt-4 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white">İlk siteni oluştur</button>}</div>;
    return <div className="flex flex-col gap-3">{sites.map((site) => <KlasSiteCard key={site.id} site={site} onOpen={openSite} onEdit={owner ? editAlias : undefined} onOpenEditor={owner ? (item) => { selectedSiteRef.current = item; setSelectedSite(item); setSection('editor'); setSaveStatus('Supabase ile bağlı'); } : undefined} onPublish={owner ? togglePublish : undefined} cardBg={cardBg} cardBorder={cardBorder} textColor={textColor} subtextColor={subtextColor} />)}</div>;
  }

  function renderBrowser() {
    const currentInternal = currentInternalSite;
    return <div className="overflow-hidden rounded-2xl border" style={{ background: cardBg, borderColor: cardBorder }}>
      <div className="flex flex-wrap items-center gap-2 border-b p-3" style={{ borderColor: cardBorder }}>
        <button type="button" onClick={goBack} disabled={browserIndex <= 0} className="rounded-lg border p-2 disabled:opacity-40" style={{ borderColor: cardBorder, color: textColor }} aria-label="Geri"><ArrowLeft className="size-4" /></button>
        <button type="button" onClick={goForward} disabled={browserIndex >= browserStack.length - 1} className="rounded-lg border p-2 disabled:opacity-40" style={{ borderColor: cardBorder, color: textColor }} aria-label="İleri"><ArrowRight className="size-4" /></button>
        <button type="button" onClick={() => setReloadKey((value) => value + 1)} disabled={!currentUrl} className="rounded-lg border p-2 disabled:opacity-40" style={{ borderColor: cardBorder, color: textColor }} aria-label="Yenile"><RefreshCw className="size-4" /></button>
        <form onSubmit={(event) => { event.preventDefault(); void goToAddress(); }} className="flex min-w-[220px] flex-1 gap-2">
          <label className="sr-only" htmlFor="klas-web-address">Web adresi veya arama</label>
          <input id="klas-web-address" value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Adres, .kls veya web’de ara" className="min-w-0 flex-1 rounded-xl border bg-transparent px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-sky-500" style={{ borderColor: cardBorder, color: textColor }} />
          <button type="submit" className="rounded-xl bg-slate-900 px-3 text-sm font-semibold text-white">Git</button>
        </form>
        <button type="button" onClick={() => void addBookmark()} disabled={!currentUrl} className="rounded-lg border p-2 disabled:opacity-40" style={{ borderColor: cardBorder, color: textColor }} aria-label="Kaydet"><Bookmark className="size-4" /></button>
        {currentUrl && <a href={currentUrl} target="_blank" rel="noopener noreferrer" className="rounded-lg border p-2" style={{ borderColor: cardBorder, color: textColor }} aria-label="Yeni sekmede aç"><ExternalLink className="size-4" /></a>}
      </div>
      <div className="flex items-center justify-between gap-3 border-b px-4 py-2 text-xs" style={{ borderColor: cardBorder, color: subtextColor }}>
        <span className="truncate">{currentTitle || 'Klas Web tarayıcısı'}</span>
        <span className="shrink-0">Harici siteler iframe’i engelleyebilir</span>
      </div>
      {notice && <p className="px-4 py-2 text-sm" style={{ color: textColor }} role="status">{notice}</p>}
      {!currentUrl ? <div className="flex min-h-[55vh] flex-col items-center justify-center px-6 text-center"><Globe2 className="size-10 text-slate-400" /><h2 className="mt-4 text-lg font-semibold" style={{ color: textColor }}>Klas Web’de gezin</h2><p className="mt-2 max-w-md text-sm leading-relaxed" style={{ color: subtextColor }}>Bir adres gir, web’de ara veya yayınlanmış Klas Web sayfalarını keşfet. Bir site gömülmeyi engellerse yeni sekmede açabilirsin.</p></div>
        : currentInternal ? (currentSite ? <div key={`${currentUrl}-${reloadKey}`} className="max-h-[70vh] overflow-auto"><KlasWebSiteView document={currentSite.document} /></div> : <div className="flex min-h-[55vh] items-center justify-center px-6 text-sm" style={{ color: subtextColor }}>Klas Web sayfası yükleniyor veya yayında değil.</div>)
          : <iframe key={`${currentUrl}-${reloadKey}`} title={currentTitle || 'Harici web sitesi'} src={currentUrl} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-forms allow-popups allow-presentation" className="h-[65vh] min-h-[420px] w-full border-0 bg-white" />}
    </div>;
  }

  const suffixOptions = useMemo(() => KLAS_WEB_SUFFIXES, []);
  const canCreateAnother = isVip || mySites.length === 0;

  return <main className="mx-auto w-full max-w-6xl px-4 pb-8 pt-3 sm:px-6">
    <div className="mb-5 flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <button type="button" onClick={section === 'editor' ? () => setSection('sites') : onClose} className="flex size-10 shrink-0 items-center justify-center rounded-xl border" style={{ background: cardBg, borderColor: cardBorder, color: subtextColor }} aria-label="Klas Web’den çık"><ArrowLeft className="size-5" /></button>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-sky-600">Klas Sosyal</p>
          <h1 className="truncate text-xl font-bold sm:text-2xl" style={{ color: textColor }}>{section === 'editor' ? selectedSite?.title || 'Klas Studio' : 'Klas Web'}</h1>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {isVip ? <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800"><ShieldCheck className="size-3.5" /> VIP</span> : <span className="rounded-full border px-2.5 py-1 text-xs" style={{ borderColor: cardBorder, color: subtextColor }}>Ücretsiz</span>}
        {section !== 'editor' && <button type="button" onClick={startNewSite} disabled={!canCreateAnother} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-slate-900 px-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"><Plus className="size-4" /><span className="hidden sm:inline">Yeni site</span></button>}
      </div>
    </div>

    {section !== 'editor' && <nav className="mb-5 flex gap-2 overflow-x-auto pb-1" aria-label="Klas Web bölümleri">
      {NAV_ITEMS.map(({ id, label, icon: Icon }) => <button key={id} type="button" onClick={() => id === 'create' ? startNewSite() : setSection(id)} aria-current={section === id ? 'page' : undefined} className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl border px-3 text-sm font-medium transition ${section === id ? 'bg-slate-900 text-white' : ''}`} style={section === id ? undefined : { background: cardBg, borderColor: cardBorder, color: subtextColor }}><Icon className="size-4" />{label}</button>)}
      <button type="button" onClick={() => setSection('browser')} className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl border px-3 text-sm font-medium transition ${section === 'browser' ? 'bg-slate-900 text-white' : ''}`} style={section === 'browser' ? undefined : { background: cardBg, borderColor: cardBorder, color: subtextColor }}><Globe2 className="size-4" />Tarayıcı</button>
    </nav>}

    {notice && section !== 'browser' && <p className="mb-4 rounded-xl border px-4 py-3 text-sm" style={{ background: cardBg, borderColor: cardBorder, color: textColor }} role="status">{notice}</p>}

    {section === 'discover' && <section aria-label="Klas Web sitelerini keşfet">
      <div className="mb-5">
        <p className="text-sm font-semibold text-sky-600">Klas topluluğunun açık sayfa alanı</p>
        <h2 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl" style={{ color: textColor }}>Kendi köşeni oluştur, topluluğu keşfet.</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed" style={{ color: subtextColor }}>İlgi alanlarını ve çalışmalarını anlatan kişisel sayfanı birkaç adımda hazırla. Yayınla, Klas adresini paylaş ve diğer üyelerin sayfalarına göz at.</p>
      </div>
      <div className="mb-5 rounded-2xl border p-4 sm:p-5" style={{ background: cardBg, borderColor: cardBorder }}>
        <div className="flex items-center gap-2"><Compass className="size-5 text-sky-600" /><h3 className="font-semibold" style={{ color: textColor }}>Topluluk sayfalarında keşfet</h3></div>
        <div className="mt-3 flex gap-2"><label htmlFor="klas-web-search" className="sr-only">Yayınlanmış Klas Web sayfalarında ara</label><input id="klas-web-search" value={filterQuery} onChange={(event) => setFilterQuery(event.target.value)} placeholder="Sayfa adı veya takma ad" className="min-w-0 flex-1 rounded-xl border bg-transparent px-3 py-3 text-sm outline-none focus:ring-2 focus:ring-sky-500" style={{ borderColor: cardBorder, color: textColor }} /><button type="button" onClick={() => setSection('browser')} className="rounded-xl border px-3 text-sm font-semibold" style={{ borderColor: cardBorder, color: textColor }}>Web’de ara</button></div>
        <p className="mt-2 text-xs leading-relaxed" style={{ color: subtextColor }}>Yalnızca yayınladığın sayfalar herkese görünür. Klas adresleri uygulama içinde çalışır; özel alan adı veya DNS kurulumu içermez.</p>
      </div>
      {discovering ? <p className="py-8 text-center text-sm" style={{ color: subtextColor }}>Yayınlanmış sayfalar aranıyor…</p> : renderSiteList(discoveredSites)}
    </section>}

    {section === 'sites' && <section aria-label="Sitelerim">
      <div className="mb-4 flex items-end justify-between gap-3"><div><h2 className="text-lg font-semibold" style={{ color: textColor }}>Sitelerim</h2><p className="mt-1 text-sm" style={{ color: subtextColor }}>{isVip ? 'VIP hesabında birden fazla Klas Web takma adı oluşturabilirsin.' : 'Ücretsiz hesapta bir Klas Web takma adı bulunur.'}</p></div></div>
      {sitesError ? <p className="rounded-xl border p-4 text-sm text-red-700">Siteler yüklenemedi. Tekrar dene.</p> : renderSiteList(mySites, true)}
      {!canCreateAnother && <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Ek takma ad oluşturmak için VIP gerekir. Mevcut siten ve adresin korunur.</p>}
    </section>}

    {section === 'create' && <section className="mx-auto max-w-2xl rounded-2xl border p-4 sm:p-6" style={{ background: cardBg, borderColor: cardBorder }}>
      <div className="mb-5"><h2 className="text-lg font-semibold" style={{ color: textColor }}>{editingSite ? 'Takma adı düzenle' : 'Yeni Klas Web sitesi'}</h2><p className="mt-1 text-sm leading-relaxed" style={{ color: subtextColor }}>Site verileri Supabase’te hesabına özel saklanır. Yayınlanan sayfalar herkese açık olur.</p></div>
      <form onSubmit={submitSite} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5 text-sm font-medium" style={{ color: textColor }}>Site adı<input required maxLength={48} value={siteTitle} onChange={(event) => { setSiteTitle(event.target.value); if (!editingSite) setSiteSlug(titleToSlug(event.target.value)); }} className="rounded-xl border bg-transparent px-3 py-2.5 outline-none focus:ring-2 focus:ring-sky-500" style={{ borderColor: cardBorder }} /></label>
        <label className="flex flex-col gap-1.5 text-sm font-medium" style={{ color: textColor }}>Takma ad<input required minLength={2} maxLength={48} value={siteSlug} onChange={(event) => setSiteSlug(titleToSlug(event.target.value))} className="rounded-xl border bg-transparent px-3 py-2.5 outline-none focus:ring-2 focus:ring-sky-500" style={{ borderColor: cardBorder }} /><span className="text-xs font-normal" style={{ color: subtextColor }}>Önizleme: {siteSlug || 'siteadi'}.klas.{siteSuffix}</span></label>
        <fieldset className="flex flex-col gap-2"><legend className="text-sm font-medium" style={{ color: textColor }}>Klas uzantısı</legend><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{suffixOptions.map((option) => <button key={option.value} type="button" disabled={option.premium && !isVip} onClick={() => setSiteSuffix(option.value)} aria-pressed={siteSuffix === option.value} className={`flex min-h-11 items-center justify-between gap-2 rounded-xl border px-3 text-sm ${siteSuffix === option.value ? 'border-slate-900 bg-slate-900 text-white' : ''} disabled:cursor-not-allowed disabled:opacity-40`} style={siteSuffix === option.value ? undefined : { borderColor: cardBorder, color: subtextColor }}><span>.{option.value}</span>{option.premium && <span className="text-[10px] font-semibold">VIP</span>}</button>)}</div><p className="text-xs leading-relaxed" style={{ color: subtextColor }}>Takma adlar Klas Web içinde ayrılmıştır; DNS, gerçek alan adı kaydı veya ödeme işlemi yapılmaz.</p></fieldset>
        {!editingSite && !pendingInitialDocument && <fieldset className="flex flex-col gap-2"><legend className="text-sm font-medium" style={{ color: textColor }}>Başlangıç tasarımı</legend><div className="grid gap-2 sm:grid-cols-3">{([{ value: 'minimal', title: 'Minimal', vip: false }, { value: 'portfolio', title: 'Portfolyo', vip: false }, { value: 'studio', title: 'Studio', vip: true }] as const).map((item) => <button key={item.value} type="button" disabled={item.vip && !isVip} onClick={() => setTemplate(item.value)} aria-pressed={template === item.value} className={`min-h-16 rounded-xl border px-3 text-left ${template === item.value ? 'border-slate-900 bg-slate-900 text-white' : ''} disabled:cursor-not-allowed disabled:opacity-40`} style={template === item.value ? undefined : { borderColor: cardBorder, color: textColor }}><span className="block text-sm font-semibold">{item.title}</span>{item.vip && <span className="mt-1 block text-[10px] font-semibold">VIP şablonu</span>}</button>)}</div></fieldset>}
        {formError && <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">{formError}</p>}
        <button type="submit" disabled={formBusy || (!editingSite && !canCreateAnother)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white disabled:opacity-50">{formBusy ? 'Kaydediliyor…' : editingSite ? 'Takma adı kaydet' : 'Site oluştur'}</button>
      </form>
    </section>}

    {section === 'domains' && <section aria-label="Alan adlarım"><div className="mb-4"><h2 className="text-lg font-semibold" style={{ color: textColor }}>Klas Web takma adları</h2><p className="mt-1 text-sm leading-relaxed" style={{ color: subtextColor }}>Bu adresler uygulama içi rezervasyonlardır; alan adı sağlayıcısı veya DNS kurulumu yapılmadı.</p></div>{renderSiteList(mySites, true)}</section>}

    {section === 'bookmarks' && <section aria-label="Kaydedilen web sayfaları"><div className="mb-4"><h2 className="text-lg font-semibold" style={{ color: textColor }}>Kaydedilenler</h2><p className="mt-1 text-sm" style={{ color: subtextColor }}>Yer imleri hesabına özel saklanır.</p></div>{bookmarks.length ? <div className="flex flex-col gap-2">{bookmarks.map((bookmark) => <div key={bookmark.id} className="flex items-center gap-3 rounded-xl border p-3" style={{ background: cardBg, borderColor: cardBorder }}><Bookmark className="size-4 shrink-0" style={{ color: subtextColor }} /><button type="button" onClick={() => { setAddress(bookmark.url); void goToAddress(bookmark.url); }} className="min-w-0 flex-1 text-left"><span className="block truncate text-sm font-medium" style={{ color: textColor }}>{bookmark.title}</span><span className="block truncate text-xs" style={{ color: subtextColor }}>{bookmark.url}</span></button><button type="button" onClick={() => void removeBookmark(bookmark.id)} className="rounded-lg border px-2.5 py-2 text-xs" style={{ borderColor: cardBorder, color: subtextColor }}>Kaldır</button></div>)}</div> : <p className="rounded-xl border p-6 text-center text-sm" style={{ borderColor: cardBorder, color: subtextColor }}>Henüz kaydedilmiş sayfa yok.</p>}</section>}

    {section === 'history' && <section aria-label="Tarayıcı geçmişi"><div className="mb-4 flex items-end justify-between gap-3"><div><h2 className="text-lg font-semibold" style={{ color: textColor }}>Geçmiş</h2><p className="mt-1 text-sm" style={{ color: subtextColor }}>Gezinme geçmişin özel hesabında tutulur.</p></div>{historyEntries.length > 0 && <button type="button" onClick={() => void clearHistory()} className="rounded-xl border px-3 py-2 text-xs font-medium" style={{ borderColor: cardBorder, color: subtextColor }}>Geçmişi temizle</button>}</div>{historyEntries.length ? <div className="flex flex-col gap-2">{historyEntries.map((entry) => <button key={entry.id} type="button" onClick={() => { setAddress(entry.url); void goToAddress(entry.url); }} className="flex items-center gap-3 rounded-xl border p-3 text-left" style={{ background: cardBg, borderColor: cardBorder }}><Clock3 className="size-4 shrink-0" style={{ color: subtextColor }} /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium" style={{ color: textColor }}>{entry.title}</span><span className="block truncate text-xs" style={{ color: subtextColor }}>{entry.url}</span></span><time className="hidden shrink-0 text-[11px] sm:block" style={{ color: subtextColor }}>{new Date(entry.visited_at).toLocaleString()}</time></button>)}</div> : <p className="rounded-xl border p-6 text-center text-sm" style={{ borderColor: cardBorder, color: subtextColor }}>Henüz ziyaret geçmişi yok.</p>}</section>}

    {section === 'browser' && <section aria-label="Klas Web mini tarayıcısı">{renderBrowser()}</section>}

    {section === 'editor' && selectedSite && <section className="flex flex-col gap-3" aria-label="Klas Studio site düzenleyicisi">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border p-3" style={{ background: cardBg, borderColor: cardBorder }}>
        <div className="flex items-center gap-2 text-sm" style={{ color: subtextColor }}><span className={`size-2 rounded-full ${saveStatus.includes('kaydedilemedi') || saveStatus.includes('Kaydedilemedi') ? 'bg-red-500' : 'bg-emerald-500'}`} /><span role="status" aria-live="polite">{saveStatus}</span></div>
        <div className="flex flex-wrap gap-2"><button type="button" onClick={() => void togglePublish(selectedSite)} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-slate-900 px-3 text-sm font-semibold text-white">{selectedSite.published ? <Check className="size-4" /> : <ExternalLink className="size-4" />}{selectedSite.published ? 'Yayında' : 'Yayınla'}</button>{selectedSite.published && <button type="button" onClick={() => openSite(selectedSite)} className="inline-flex min-h-10 items-center gap-2 rounded-xl border px-3 text-sm font-semibold" style={{ borderColor: cardBorder, color: textColor }}>Sayfayı aç</button>}</div>
      </div>
      <form onSubmit={generateWithAi} className="rounded-2xl border p-3 sm:p-4" style={{ background: cardBg, borderColor: cardBorder }}>
        <div className="mb-2 flex items-center gap-2"><Wand2 className="size-4 text-sky-600" /><label htmlFor="klas-web-ai" className="text-sm font-semibold" style={{ color: textColor }}>Klas AI ile sayfayı tasarla</label><span className="ml-auto inline-flex items-center gap-1 text-[11px]" style={{ color: subtextColor }}><Sparkles className="size-3" />{isVip ? 'Gelişmiş · 12 bloğa kadar' : 'Temel · 5 bloğa kadar'}</span></div>
        <div className="flex flex-col gap-2 sm:flex-row"><input id="klas-web-ai" maxLength={1400} minLength={8} value={aiPrompt} onChange={(event) => setAiPrompt(event.target.value)} placeholder="Örn. sürdürülebilir tasarım stüdyom için sade bir tanıtım sitesi" className="min-w-0 flex-1 rounded-xl border bg-transparent px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-sky-500" style={{ borderColor: cardBorder, color: textColor }} /><button type="submit" disabled={aiBusy || aiPrompt.trim().length < 8} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white disabled:opacity-50">{aiBusy ? 'Tasarlanıyor…' : <><Wand2 className="size-4" /> Bloklara uygula</>}</button></div>
        <p className="mt-2 text-xs leading-relaxed" style={{ color: subtextColor }}>AI, düzenleyicide açılabilen başlık, metin, görsel, buton ve diğer blokları üretir; kod çalıştırmaz. Oluşan taslak mevcut içeriğin yerine geçer.</p>
      </form>
      {notice && <p className="rounded-xl border p-3 text-sm" style={{ borderColor: cardBorder, color: textColor }} role="status">{notice}</p>}
      <iframe ref={builderRef} title="Klas Studio Page Builder" src="/klas-web/builder.html" sandbox="allow-scripts allow-forms allow-popups allow-presentation allow-downloads" className="w-full rounded-2xl border bg-white" style={{ height: 'calc(100dvh - 255px)', minHeight: '610px', borderColor: cardBorder }} />
    </section>}

    <div className="mt-5 flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs leading-relaxed" style={{ background: cardBg, borderColor: cardBorder, color: subtextColor }}><LockKeyhole className="mt-0.5 size-3.5 shrink-0" /><p>Site taslakları, yer imleri ve geçmiş RLS ile hesabına özel. Yayınlanan sayfalar herkese görünür. Klas takma adları şu anda DNS alan adı değildir.</p></div>
  </main>;
}
