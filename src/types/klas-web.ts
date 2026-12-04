export const KLAS_WEB_SUFFIXES = [
  { value: 'kls', label: 'kls', premium: false },
  { value: 'site', label: 'site', premium: false },
  { value: 'game', label: 'game', premium: true },
  { value: 'blog', label: 'blog', premium: true },
  { value: 'dev', label: 'dev', premium: true },
  { value: 'tech', label: 'tech', premium: true },
] as const;

export type KlasWebSuffix = (typeof KLAS_WEB_SUFFIXES)[number]['value'];
export type KlasWebInitialSection = 'discover' | 'sites' | 'create' | 'domains';
export type KlasWebTheme = 'minimal' | 'dark' | 'corporate' | 'colorful';
export type KlasWebBlockType = 'heading' | 'text' | 'image' | 'button' | 'embed' | 'pricing' | 'contact' | 'divider';

export type KlasWebBlock = {
  id: string;
  type: KlasWebBlockType;
  content: string;
  style: {
    textColor: string;
    background: string;
    fontSize: number;
    padding: number;
    align: 'left' | 'center' | 'right';
    fontFamily: 'Geist' | 'Arial' | 'Georgia' | 'ui-monospace';
  };
  kicker?: string;
  url?: string;
  href?: string;
  embedKind?: 'video' | 'map';
  price?: string;
  description?: string;
};

export type KlasWebDocument = {
  title: string;
  theme: KlasWebTheme;
  blocks: KlasWebBlock[];
};

export type KlasWebSite = {
  id: string;
  user_id: string;
  title: string;
  slug: string;
  suffix: KlasWebSuffix;
  document: KlasWebDocument;
  published: boolean;
  created_at: string;
  updated_at: string;
};

export type KlasWebBookmark = {
  id: string;
  user_id: string;
  url: string;
  title: string;
  created_at: string;
};

export type KlasWebHistoryEntry = {
  id: string;
  user_id: string;
  url: string;
  title: string;
  visited_at: string;
};

export function klasWebSitePath(site: Pick<KlasWebSite, 'slug' | 'suffix'>) {
  return `/web/${site.slug}.${site.suffix}`;
}

export function klasWebAlias(site: Pick<KlasWebSite, 'slug' | 'suffix'>) {
  return `${site.slug}.klas.${site.suffix}`;
}

export function parseKlasWebPath(pathname: string) {
  const match = pathname.match(/^\/web\/([a-z0-9]+(?:-[a-z0-9]+)*)\.(kls|site|game|blog|dev|tech)$/i);
  if (!match) return null;
  return { slug: match[1].toLowerCase(), suffix: match[2].toLowerCase() as KlasWebSuffix };
}
