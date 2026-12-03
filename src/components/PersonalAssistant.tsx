import { useEffect, useMemo, useState } from 'react';
import { Paperclip, Send, X, Trash2, Globe2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import type { KlasWebDocument } from '@/types/klas-web';

type Props = { displayName?: string; onCreateWebsite?: (document: KlasWebDocument) => void };
type ChatMessage = { role: 'user' | 'assistant'; text: string; websiteDocument?: KlasWebDocument };
type Attachment = { name: string; type: string; text?: string; preview?: string; dataUrl?: string };

function extractCode(text: string) {
  const match = text.match(/```(?:[\w+#.-]+)?\s*\n?([\s\S]*?)```/);
  return match?.[1]?.trim() || null;
}

function codeExtension(text: string) {
  const language = text.match(/```([\w+#.-]+)/)?.[1]?.toLowerCase();
  const extensions: Record<string, string> = { html: 'html', css: 'css', javascript: 'js', js: 'js', typescript: 'ts', ts: 'ts', tsx: 'tsx', jsx: 'jsx', python: 'py', py: 'py', java: 'java', csharp: 'cs', cs: 'cs', cpp: 'cpp', c: 'c', sql: 'sql', json: 'json', php: 'php', go: 'go', rust: 'rs', bash: 'sh', sh: 'sh', yaml: 'yml', markdown: 'md', md: 'md' };
  return (language && extensions[language]) || 'txt';
}

function downloadCode(text: string, index: number) {
  const code = extractCode(text);
  if (!code) return;
  const requestedFilename = text.match(/(?:dosya adı|filename|file name|kaydet)\s*[:=]?\s*[`\"']?([\w.-]+\.[a-z0-9]+)[`\"']?/i)?.[1];
  const filename = requestedFilename || `klas-ai-kod-${index + 1}.${codeExtension(text)}`;
  const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

const demoReplies = [
  'Bugün profilini düzenleyebilir, yeni bir gönderi paylaşabilir veya keşfet akışına göz atabilirsin.',
  'Kişisel akışını daha iyi hale getirmek için ilgi alanlarına uygun içerikleri kaydetmeni öneririm.',
  'İstersen bunu küçük adımlara bölelim: hedefini yaz, sana uygulanabilir bir plan çıkarayım.',
];

const capabilities = ['Metin yazma', 'Özetleme', 'Çeviri', 'Kod yardımı', 'Web sitesi oluşturma'];

function isWebsiteCreationRequest(message: string) {
  return /(web sitesi|web sayfası|landing page|website|site)/i.test(message)
    && /(oluştur|yap|hazırla|tasarla|kur|create|build|make)/i.test(message);
}

const themeLabels: Record<KlasWebDocument['theme'], string> = {
  minimal: 'Minimal',
  dark: 'Koyu',
  corporate: 'Kurumsal',
  colorful: 'Renkli',
};

function WebsiteDraftPreview({ document, onCreate }: { document: KlasWebDocument; onCreate: () => void }) {
  const previewBlocks = document.blocks.filter((block) => block.type === 'heading' || block.type === 'text').slice(0, 3);

  return <section className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-700" aria-label="Oluşturulan Klas Web site taslağı">
    <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-3 py-2">
      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Klas Web taslağı</span>
      <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600">{themeLabels[document.theme]}</span>
    </div>
    <div className="p-3">
      <h3 className="font-semibold text-slate-900">{document.title}</h3>
      <p className="mt-1 text-[11px] text-slate-500">{document.blocks.length} içerik bloğu · Henüz kaydedilmedi</p>
      {previewBlocks.length > 0 && <div className="mt-3 flex flex-col gap-2">{previewBlocks.map((block) => <div key={block.id} className="rounded-lg bg-slate-50 px-2.5 py-2"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{block.type === 'heading' ? 'Başlık' : 'Metin'}</p><p className="mt-0.5 truncate text-xs text-slate-700">{block.content}</p></div>)}</div>}
      <button type="button" onClick={onCreate} className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white"><Globe2 className="size-4" />Taslağı oluştur ve düzenle</button>
    </div>
  </section>;
}

export default function PersonalAssistant({ displayName = 'arkadaşım', onCreateWebsite }: Props) {
  const { user } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([{ role: 'assistant', text: `${displayName}, ben Klas AI. Ne üzerinde çalışmak istersin?` }]);
  const [input, setInput] = useState('');
  const [attachment, setAttachment] = useState<Attachment | null>(null);

  useEffect(() => {
    if (!user) return;
    supabase.from('klas_ai_messages').select('role, body').eq('user_id', user.id).order('created_at', { ascending: true }).limit(100).then(({ data }) => {
      if (data?.length) setMessages(data.filter((message) => message.role === 'user' || message.role === 'assistant').map((message) => ({ role: message.role as 'user' | 'assistant', text: message.body })));
    });
  }, [user]);
  const [isSending, setIsSending] = useState(false);
  const [websiteGenerationPending, setWebsiteGenerationPending] = useState(false);
  const reply = useMemo(() => demoReplies[messages.length % demoReplies.length], [messages.length]);

  async function handleAttachment(file?: File) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return;
    const isText = file.type.startsWith('text/') || /\.(md|json|csv|ts|tsx|js|jsx|py|java|cs|cpp|c|sql|php|go|rs|sh|yml|yaml|xml|html|css)$/i.test(file.name);
    const text = isText ? (await file.text()).slice(0, 20000) : undefined;
    const preview = file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined;
    const dataUrl = file.type.startsWith('image/') ? await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(file); }) : undefined;
    setAttachment({ name: file.name, type: file.type || 'application/octet-stream', text, preview, dataUrl });
  }

  async function clearHistory() {
    if (!user || !window.confirm('Klas AI sohbet geçmişi silinsin mi?')) return;
    await supabase.from('klas_ai_messages').delete().eq('user_id', user.id);
    setMessages([{ role: 'assistant', text: `${displayName}, ben Klas AI. Ne üzerinde çalışmak istersin?` }]);
  }

  async function shareText() {
    const content = input.trim();
    if (!user || !content) return;
    if (!window.confirm('Bu metin senin adına paylaşım olarak yayınlansın mı?')) return;
    const { error } = await supabase.from('posts').insert({ user_id: user.id, content, image_url: null, video_url: null, is_reel: false });
    if (!error) setInput('');
  }

  async function improveText() {
    const text = input.trim();
    if (!text || isSending) return;
    setIsSending(true);
    try {
      const response = await fetch('/api/assistant', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message: `Bu metni Klas Sosyal için daha akıcı, samimi ve etkileyici hale getir. Sadece geliştirilmiş metni döndür, açıklama ekleme:\n\n${text}` }) });
      const data = await response.json() as { text?: string };
      if (response.ok && data.text) setInput(data.text.trim());
    } finally {
      setIsSending(false);
    }
  }

  async function sendMessage() {
    const text = input.trim();
    if (isSending || (!text && !attachment)) return;
    const shouldCreateWebsite = !attachment && isWebsiteCreationRequest(text);
    const messageText = attachment ? `${text}\n\nEk dosya: ${attachment.name}${attachment.text ? `\n\nDosya içeriği:\n${attachment.text}` : `\nDosya türü: ${attachment.type}`}`.trim() : text;
    setMessages((current) => [...current, { role: 'user', text: messageText }]);
    if (user) await supabase.from('klas_ai_messages').insert({ user_id: user.id, role: 'user', body: messageText });
    setInput('');
    setAttachment(null);
    setWebsiteGenerationPending(shouldCreateWebsite);
    setIsSending(true);
    try {
      if (shouldCreateWebsite) {
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData.session?.access_token;
        if (!token) throw new Error('Site oluşturmak için oturum açmalısın.');
        const response = await fetch('/api/klas-web/generate', {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
          body: JSON.stringify({ prompt: text.slice(0, 1400) }),
        });
        const data = await response.json() as { document?: KlasWebDocument; error?: string };
        if (!response.ok || !data.document) throw new Error(data.error ?? 'Site taslağı oluşturulamadı.');
        const assistantText = `Web sitesi taslağın hazır: “${data.document.title}”. Klas Web’de site olarak oluşturup düzenleyebilirsin.`;
        setMessages((current) => [...current, { role: 'assistant', text: assistantText, websiteDocument: data.document }]);
        if (user) await supabase.from('klas_ai_messages').insert({ user_id: user.id, role: 'assistant', body: assistantText });
        return;
      }
      const response = await fetch('/api/assistant', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message: text || (attachment?.dataUrl ? 'Bu resmi ayrıntılı olarak analiz et; gördüğün nesneleri, metinleri ve önemli bilgileri Türkçe açıkla.' : 'Bu dosyayı incele ve önemli noktalarını açıkla.'), attachment: attachment ? { name: attachment.name, type: attachment.type, text: attachment.text, dataUrl: attachment.dataUrl } : null, history: messages.slice(-20) }) });
      const data = await response.json() as { text?: string; error?: string; details?: string };
      if (!response.ok) throw new Error(data.error ?? 'Asistan yanıt veremedi');
      const assistantText = data.text?.trim() || reply;
      setMessages((current) => [...current, { role: 'assistant', text: assistantText }]);
      if (user) await supabase.from('klas_ai_messages').insert({ user_id: user.id, role: 'assistant', body: assistantText });
    } catch (error) {
      const errorText = shouldCreateWebsite && error instanceof Error ? `Site taslağı oluşturulamadı: ${error.message}` : reply;
      setMessages((current) => [...current, { role: 'assistant', text: errorText }]);
    } finally {
      setIsSending(false);
      setWebsiteGenerationPending(false);
    }
  }

  return <section className="mx-auto w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="Klas AI kişisel asistanı">
    <div className="mb-4 flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-2xl bg-white shadow-sm" aria-label="Klas AI logosu"><img src="/klas-ai-logo.jpg" alt="Klas AI" className="h-full w-full object-cover" /></div><div><div className="flex items-center gap-2"><h2 className="font-bold text-slate-900">Klas AI</h2><span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">Çevrimiçi</span></div><p className="text-xs text-slate-500">Günlük işlerden karmaşık problemlere kadar yardımcı olur</p></div><button type="button" onClick={() => void clearHistory()} disabled={!user || messages.length <= 1} className="ml-auto rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-rose-500 disabled:opacity-30" aria-label="Sohbet geçmişini sil"><Trash2 className="h-4 w-4" /></button></div>
    <div className="mb-4 flex flex-wrap gap-1.5">{capabilities.map((capability) => <span key={capability} className="rounded-full border border-slate-200 px-2.5 py-1 text-[11px] text-slate-500">{capability}</span>)}</div>
    <div className="mb-3 max-h-72 space-y-2 overflow-y-auto">{messages.map((message, index) => { const hasCode = message.role === 'assistant' && Boolean(extractCode(message.text)); return <div key={`${message.role}-${index}`} className={`max-w-[88%] rounded-2xl px-3 py-2 text-sm ${message.role === 'user' ? 'ml-auto bg-violet-600 text-white' : 'bg-violet-50 text-slate-700'}`}><div className="whitespace-pre-wrap">{message.text}</div>{hasCode && <button type="button" onClick={() => downloadCode(message.text, index)} className="mt-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700">Kodu indir</button>}{message.websiteDocument && onCreateWebsite && <WebsiteDraftPreview document={message.websiteDocument} onCreate={() => onCreateWebsite(message.websiteDocument!)} />}</div>})}</div>
    {isSending && <p role="status" aria-live="polite" className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-500">{websiteGenerationPending ? <><Globe2 className="size-4 animate-pulse" />Klas Web taslağı hazırlanıyor…</> : 'Klas AI yanıt hazırlıyor…'}</p>}
    {attachment && <div className="mb-2 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 text-xs text-slate-600">{attachment.preview && <img src={attachment.preview} alt="Ek dosya önizlemesi" className="h-10 w-10 rounded-lg object-cover" />}<span className="min-w-0 flex-1 truncate">{attachment.name}</span><button type="button" onClick={() => setAttachment(null)} aria-label="Dosyayı kaldır"><X className="h-4 w-4" /></button></div>}
    <div className="mb-2 flex flex-wrap gap-2"><label className="flex cursor-pointer items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600"><Paperclip className="h-4 w-4" /> Dosya ekle<input type="file" accept="image/*,.txt,.md,.json,.csv,.js,.jsx,.ts,.tsx,.py,.java,.cs,.cpp,.c,.sql,.php,.go,.rs,.sh,.yml,.yaml,.xml,.html,.css" className="sr-only" onChange={(event) => void handleAttachment(event.target.files?.[0])} /></label><button type="button" onClick={improveText} disabled={!input.trim() || isSending} className="rounded-xl border border-sky-200 px-3 py-2 text-xs font-semibold text-sky-700 disabled:opacity-40">Metni geliştir</button><button type="button" onClick={shareText} disabled={!input.trim() || !user} className="rounded-xl border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-700 disabled:opacity-40">Paylaş</button></div>
    <div className="flex gap-2"><input value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.keyCode !== 229) sendMessage(); }} placeholder="Asistana bir şey sor..." className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-violet-400" /><button type="button" onClick={sendMessage} disabled={isSending} className="rounded-xl bg-violet-600 px-3 text-white disabled:cursor-wait disabled:opacity-60" aria-label="Mesaj gönder">{isSending ? '...' : <Send className="h-4 w-4" />}</button></div>
    <p className="mt-2 text-[11px] text-slate-400">Gemini bağlantısı varsa yanıtlar kişiselleştirilir; bağlantı yoksa temel öneriler gösterilir.</p>
  </section>;
}
