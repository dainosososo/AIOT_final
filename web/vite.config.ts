import type { IncomingMessage, ServerResponse } from 'node:http'
import { defineConfig, loadEnv, type Plugin, type ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * 本機開發用：讓 `npm run dev` 也能使用 /api/agent（正式環境由 Vercel Function 提供）。
 * 金鑰從 web/.env 讀入 process.env，只在 Node 端使用，不會打包進前端。
 */
function localApiPlugin(): Plugin {
  return {
    name: 'labsteward-local-api',
    configureServer(server: ViteDevServer) {
      server.middlewares.use('/api/agent', async (req: IncomingMessage, res: ServerResponse) => {
        try {
          const chunks: Buffer[] = []
          for await (const chunk of req) chunks.push(chunk as Buffer)
          const mod = await server.ssrLoadModule('/api/agent.ts')
          if (req.method !== 'POST') {
            res.statusCode = 405
            res.end()
            return
          }
          const response: Response = await mod.POST(
            new Request('http://localhost/api/agent', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: Buffer.concat(chunks).toString('utf8'),
            })
          )
          res.statusCode = response.status
          res.setHeader('content-type', response.headers.get('content-type') ?? 'application/json')
          res.end(await response.text())
        } catch (err) {
          server.config.logger.error(String(err))
          res.statusCode = 500
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify({ error: 'DEV_SERVER', message: String(err) }))
        }
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  // 載入 .env 中非 VITE_ 開頭的變數（GEMINI_API_KEY、ANTHROPIC_API_KEY…）給本機 API 使用
  const env = loadEnv(mode, process.cwd(), '')
  for (const key of ['GEMINI_API_KEY', 'GEMINI_MODEL', 'GEMINI_FALLBACK_MODELS', 'GEMINI_THINKING_LEVEL', 'LLM_PROVIDER', 'ANTHROPIC_API_KEY', 'LLM_MODEL', 'LLM_EFFORT']) {
    if (env[key] && !process.env[key]) process.env[key] = env[key]
  }
  return {
    plugins: [react(), localApiPlugin()],
  }
})
