type ApiRequest = { method?: string; body?: unknown };
type ApiResponse = { status: (code: number) => ApiResponse; json: (body: unknown) => void };
type ChatHistoryItem = { role: 'user' | 'assistant'; text: string };

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!process.env.GROQ_API_KEY) return res.status(503).json({ error: 'GROQ_API_KEY is not configured' });
  const body = req.body && typeof req.body === 'object' ? req.body as Record<string, unknown> : {};
  const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';
  const attachment = body.attachment && typeof body.attachment === 'object' ? body.attachment as Record<string, unknown> : null;
  const message = rawMessage || (attachment ? 'Bu dosyayı incele, içeriğini özetle ve önemli noktaları açıkla.' : '');
  if (!message) return res.status(400).json({ error: 'Missing message' });
  const attachmentType = typeof attachment?.type === 'string' ? attachment.type : '';
  const attachmentDataUrl = typeof attachment?.dataUrl === 'string' ? attachment.dataUrl : '';
  const attachmentText = typeof attachment?.text === 'string' ? attachment.text : '';
  const isImage = Boolean(attachmentType.startsWith('image/') && attachmentDataUrl.startsWith('data:image/'));
  const attachmentContext = attachment ? `\n\nKullanıcı şu dosyayı ekledi: ${String(attachment.name || 'dosya')} (${attachmentType || 'bilinmeyen tür'}).${isImage ? ' Bu bir resim; resmi görsel olarak analiz et.' : attachmentText ? ` Dosya içeriği:\n${attachmentText.slice(0, 12000)}` : ' Dosya içeriği metin olarak okunamadı; bunu dürüstçe belirt.'}` : '';
  const userContent = isImage ? [{ type: 'text', text: `${message}${attachmentContext}` }, { type: 'image_url', image_url: { url: attachmentDataUrl } }] : `${message}${attachmentContext}`;
  const historyInput: unknown = body.history;
  const history = Array.isArray(historyInput) ? historyInput.slice(-20).filter((item): item is ChatHistoryItem => Boolean(item && typeof item === 'object' && (item as ChatHistoryItem).role && ((item as ChatHistoryItem).role === 'user' || (item as ChatHistoryItem).role === 'assistant') && typeof (item as ChatHistoryItem).text === 'string')).map((item) => ({ role: item.role, content: item.text.slice(0, 4000) })) : [];

  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.GROQ_API_KEY}` }, body: JSON.stringify({ model: isImage ? 'meta-llama/llama-4-scout-17b-16e-instruct' : 'openai/gpt-oss-20b', messages: [{ role: 'system', content: 'Sen Klas Sosyal uygulamasının Klas AI adlı gelişmiş genel amaçlı yapay zeka asistanısın. Gemini benzeri doğal, anlaşılır ve bağlama duyarlı cevaplar ver. Türkçe yanıtları tercih et; kullanıcı başka dilde yazarsa aynı dilde cevapla. Metin yazma, özetleme, çeviri, kodlama, analiz, fikir üretme ve eğitim konularında yardımcı ol. Kod istendiğinde çalışır, eksiksiz ve açıklamalı kod üret; kodu mutlaka uygun dil etiketiyle üçlü ters tırnak içinde ver ki kullanıcı indirebilsin. Gerektiğinde başlıklar ve madde işaretleri kullan, ancak gereksiz uzatma. Bilmediğin bilgileri uydurma; güncel bilgiye erişimin yoksa bunu açıkça belirt. Önceki konuşma bağlamını kullan.' }, ...history, { role: 'user', content: userContent }], temperature: 0.7, max_tokens: 500 }) });
  if (!response.ok) return res.status(502).json({ error: 'Groq request failed' });
  const data = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
  const text = data.choices?.[0]?.message?.content?.trim();
  return res.status(200).json({ text: text || 'Şu anda cevap oluşturamadım.' });
}
