import { useEffect } from 'react';
import useSWR from 'swr';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import KlasWebSiteView from '@/components/KlasWebSiteView';
import type { KlasWebDocument, KlasWebSuffix } from '@/types/klas-web';

type Props = { slug: string; suffix: KlasWebSuffix };

type PublicSite = { title: string; slug: string; suffix: KlasWebSuffix; document: KlasWebDocument };

export default function KlasWebPublicSiteScreen({ slug, suffix }: Props) {
  const { data, error, isLoading } = useSWR<PublicSite | null>(['klas-web-public-site', slug, suffix], async () => {
    const { data: site, error: queryError } = await supabase
      .from('klas_web_sites')
      .select('title,slug,suffix,document,published')
      .eq('slug', slug)
      .eq('suffix', suffix)
      .eq('published', true)
      .maybeSingle();
    if (queryError) throw queryError;
    return site ? site as unknown as PublicSite : null;
  });

  useEffect(() => {
    if (data?.title) document.title = `${data.title} — Klas Web`;
    return () => { document.title = 'Klas Sosyal — Topluluk, Reels ve Klas Web'; };
  }, [data?.title]);

  if (isLoading) return <main className="flex min-h-screen items-center justify-center bg-white text-sm text-slate-500">Klas Web sayfası yükleniyor…</main>;
  if (error || !data) return <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-white px-6 text-center text-slate-600"><p className="text-lg font-semibold text-slate-900">Bu Klas Web sayfası bulunamadı.</p><p className="max-w-md text-sm leading-relaxed">Yayınlanmamış, kaldırılmış veya gerçek DNS alan adı olmayan bir Klas Web takma adı olabilir.</p><a href="/" className="mt-2 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white"><ArrowLeft className="size-4" /> Klas Sosyal&apos;e dön</a></main>;

  return <div className="min-h-screen bg-white">
    <header className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5 text-xs text-slate-500">
      <span className="truncate">{data.slug}.klas.{data.suffix}</span>
      <a href="/" className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-slate-700"><ExternalLink className="size-3.5" /> Klas Web</a>
    </header>
    <KlasWebSiteView document={data.document} />
  </div>;
}
