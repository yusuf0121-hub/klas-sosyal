import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { handleKlasWebGeneration } from './src/server/klas-web-generation'

function tenorApi(): Plugin {
  return {
    name: 'tenor-api',
    configureServer(server) {
      server.middlewares.use('/api/tenor', async (req, res) => {
        const url = new URL(req.url ?? '', 'http://localhost')
        const query = url.searchParams.get('q')?.trim()
        const apiKey = process.env.GIPHY_API_KEY
        if (!query) { res.statusCode = 400; res.end(JSON.stringify({ error: 'Missing query' })); return }
        if (!apiKey) { res.statusCode = 503; res.end(JSON.stringify({ error: 'GIPHY_API_KEY is not configured' })); return }
        const params = new URLSearchParams({ api_key: apiKey, q: query, limit: '12', rating: 'pg-13', lang: 'tr' })
        const response = await fetch(`https://api.giphy.com/v1/gifs/search?${params}`)
        const data = await response.json() as { data?: Array<{ id: string; title?: string; images?: { original?: { url?: string }; fixed_width?: { url?: string } } }> }
        res.statusCode = response.ok ? 200 : 502
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify({ results: (data.data ?? []).map((item) => ({ id: item.id, title: item.title ?? 'GIF', url: item.images?.original?.url ?? item.images?.fixed_width?.url })).filter((item) => item.url) }))
      })
    },
  }
}

function assistantApi(): Plugin {
  return {
    name: 'assistant-api',
    configureServer(server) {
      server.middlewares.use('/api/assistant', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          res.end(JSON.stringify({ error: 'Method not allowed' }))
          return
        }
        let body = ''
        for await (const chunk of req) body += chunk
        const { message } = JSON.parse(body || '{}') as { message?: string }
        const apiKey = process.env.GROQ_API_KEY
        if (!apiKey) {
          res.statusCode = 503
          res.end(JSON.stringify({ error: 'GROQ_API_KEY is not configured' }))
          return
        }
        const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({ model: 'openai/gpt-oss-20b', messages: [{ role: 'system', content: 'Sen Klas Sosyal uygulamasının kişisel asistanısın. Türkçe, kısa, yararlı ve güvenli cevaplar ver.' }, { role: 'user', content: message?.trim() ?? '' }], temperature: 0.7, max_tokens: 500 }),
        })
        res.statusCode = response.ok ? 200 : 502
        res.setHeader('content-type', 'application/json')
        const payload = await response.text()
        res.end(JSON.stringify(response.ok ? { text: (JSON.parse(payload) as { choices?: Array<{ message?: { content?: string } }> }).choices?.[0]?.message?.content ?? '' } : { error: `Groq request failed (${response.status})`, details: payload.slice(0, 240) }))
      })
    },
  }
}

function klasWebApi(): Plugin {
  return {
    name: 'klas-web-api',
    configureServer(server) {
      server.middlewares.use('/api/klas-web/generate', async (req, res) => {
        res.setHeader('content-type', 'application/json')
        res.setHeader('cache-control', 'no-store')
        if (req.method !== 'POST') {
          res.statusCode = 405
          res.setHeader('allow', 'POST')
          res.end(JSON.stringify({ error: 'Method not allowed' }))
          return
        }
        let body = ''
        for await (const chunk of req) {
          body += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8')
          if (body.length > 12000) {
            res.statusCode = 413
            res.end(JSON.stringify({ error: 'İstek çok büyük.' }))
            return
          }
        }
        try {
          const result = await handleKlasWebGeneration(req.headers.authorization, body)
          res.statusCode = result.status
          res.end(JSON.stringify(result.body))
        } catch {
          res.statusCode = 500
          res.end(JSON.stringify({ error: 'Klas Web servisi şu anda kullanılamıyor.' }))
        }
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), ''))
  return { define: { 'import.meta.env.NEXT_PUBLIC_SUPABASE_URL': JSON.stringify(process.env.NEXT_PUBLIC_SUPABASE_URL), 'import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY': JSON.stringify(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) }, server: { allowedHosts: true }, plugins: [react(), tenorApi(), assistantApi(), klasWebApi(), VitePWA({ registerType: 'autoUpdate', injectRegister: 'auto', includeAssets: ['favicon-16.png', 'favicon-32.png', 'apple-touch-icon.png'], manifest: { name: 'Klas Sosyal', short_name: 'Klas Sosyal', description: 'Klas Sosyal topluluk uygulaması', theme_color: '#0ea5e9', background_color: '#f8fafc', display: 'standalone', start_url: '/', scope: '/', lang: 'tr', icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] } })], resolve: { alias: { '@': '/src' } } }
})
