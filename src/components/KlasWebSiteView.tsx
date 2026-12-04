import type { CSSProperties } from 'react';
import type { KlasWebBlock, KlasWebDocument } from '@/types/klas-web';

const ALLOWED_FONTS = ['Geist', 'Arial', 'Georgia', 'ui-monospace'] as const;

function safeColor(value: string | undefined, fallback: string) {
  return value && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

function safeExternalUrl(value: string | undefined) {
  if (!value) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

function safeEmbed(block: KlasWebBlock) {
  const raw = block.url?.trim() ?? '';
  if (block.embedKind === 'map') {
    return raw ? `https://www.google.com/maps?q=${encodeURIComponent(raw)}&output=embed` : '';
  }
  try {
    const parsed = new URL(raw);
    let videoId = '';
    if (parsed.hostname === 'youtu.be') videoId = parsed.pathname.slice(1).split('/')[0];
    if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(parsed.hostname)) {
      videoId = parsed.searchParams.get('v') ?? parsed.pathname.match(/\/embed\/([a-zA-Z0-9_-]+)/)?.[1] ?? '';
    }
    return /^[a-zA-Z0-9_-]{6,20}$/.test(videoId) ? `https://www.youtube-nocookie.com/embed/${videoId}` : '';
  } catch {
    return '';
  }
}

function blockStyle(block: KlasWebBlock): CSSProperties {
  const style = block.style;
  const font = ALLOWED_FONTS.includes(style.fontFamily) ? style.fontFamily : 'Geist';
  const align = ['left', 'center', 'right'].includes(style.align) ? style.align : 'left';
  return {
    color: safeColor(style.textColor, '#172033'),
    backgroundColor: safeColor(style.background, '#ffffff'),
    fontSize: Math.min(90, Math.max(10, Number(style.fontSize) || 18)),
    padding: Math.min(120, Math.max(0, Number(style.padding) || 0)),
    textAlign: align,
    fontFamily: `${font}, Arial, sans-serif`,
  };
}

function PublishedBlock({ block }: { block: KlasWebBlock }) {
  const style = blockStyle(block);
  const text = typeof block.content === 'string' ? block.content : '';

  switch (block.type) {
    case 'heading':
      return <section className="px-6 py-12" style={style}><p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] opacity-70">{block.kicker || ' '}</p><h1 className="mx-auto max-w-4xl text-balance font-bold leading-tight" style={{ fontSize: Math.min(76, Math.max(24, Number(block.style.fontSize) || 42)) }}>{text}</h1></section>;
    case 'text':
      return <section className="px-6 py-6" style={style}><p className="mx-auto max-w-3xl whitespace-pre-wrap leading-relaxed">{text}</p></section>;
    case 'image': {
      const src = safeExternalUrl(block.url);
      return <section className="px-6 py-6" style={style}>{src ? <img src={src} alt={text || 'Sayfa görseli'} loading="lazy" className="mx-auto max-h-[640px] w-full max-w-5xl rounded-xl object-cover" /> : <p className="text-sm opacity-70">Görsel bağlantısı eklenmemiş.</p>}</section>;
    }
    case 'button': {
      const href = safeExternalUrl(block.href);
      return <section className="px-6 py-6" style={style}><div className="mx-auto max-w-4xl" style={{ textAlign: style.textAlign }}><a href={href || undefined} target={href ? '_blank' : undefined} rel={href ? 'noopener noreferrer' : undefined} aria-disabled={!href} className="inline-flex min-h-11 items-center justify-center rounded-lg px-5 py-3 font-semibold transition hover:opacity-90" style={{ backgroundColor: safeColor(block.style.background, '#3451ff'), color: safeColor(block.style.textColor, '#ffffff'), fontSize: Math.min(26, Math.max(12, Number(block.style.fontSize) || 14)) }}>{text || 'Daha fazla bilgi'}</a></div></section>;
    }
    case 'embed': {
      const src = safeEmbed(block);
      return <section className="px-6 py-6" style={style}>{src ? <div className="mx-auto aspect-video max-w-4xl overflow-hidden rounded-xl"><iframe title={block.embedKind === 'map' ? 'Harita' : 'YouTube videosu'} src={src} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-presentation" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen className="h-full w-full border-0" /></div> : <p className="text-sm opacity-70">Güvenli bir YouTube veya harita bağlantısı eklenmemiş.</p>}</section>;
    }
    case 'pricing':
      return <section className="px-6 py-8" style={style}><article className="mx-auto max-w-sm rounded-2xl border border-black/10 p-6 text-left shadow-sm"><h2 className="text-xl font-semibold">{text || 'Başlangıç'}</h2><p className="mt-3 text-3xl font-bold">{block.price || '₺0'}<span className="ml-1 text-sm font-normal opacity-60">/ ay</span></p><p className="mt-3 leading-relaxed opacity-75">{block.description || 'Paket ayrıntıları'}</p><ul className="mt-5 list-inside list-disc text-sm leading-7"><li>Kolay başlangıç</li><li>Temel özellikler</li></ul></article></section>;
    case 'contact':
      return <section className="px-6 py-8" style={style}><div className="mx-auto max-w-lg rounded-2xl border border-black/10 p-6"><h2 className="text-xl font-semibold">{text || 'Bize ulaşın'}</h2><p className="mt-2 text-sm opacity-70">İletişim formu bu önizlemede gönderim yapmaz.</p></div></section>;
    case 'divider':
      return <section className="px-6 py-4" style={style}><hr aria-hidden="true" className="mx-auto max-w-4xl border-t" style={{ borderColor: safeColor(block.style.textColor, '#e5e9f2') }} /></section>;
    default:
      return null;
  }
}

export default function KlasWebSiteView({ document }: { document: KlasWebDocument }) {
  const blocks = Array.isArray(document?.blocks) ? document.blocks.slice(0, 80).filter((block) => block && typeof block === 'object') : [];
  const theme = document?.theme;
  const isDark = theme === 'dark';
  const background = isDark ? '#172033' : '#ffffff';
  const text = isDark ? '#f4f6fb' : '#172033';

  return <main aria-label={document?.title || 'Klas Web sitesi'} className="min-h-full overflow-hidden" style={{ backgroundColor: background, color: text }}>
    {blocks.map((block) => <PublishedBlock key={block.id} block={block} />)}
  </main>;
}
