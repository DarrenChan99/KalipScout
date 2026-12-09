import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { norcalCached } from './server/norcal.ts'

// In dev, serve /api/norcal the same way the Vercel function does in production.
const norcalApi: Plugin = {
  name: 'norcal-api',
  configureServer(server) {
    server.middlewares.use('/api/norcal', async (_req, res) => {
      try {
        const data = await norcalCached()
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify(data))
      } catch (e) {
        res.statusCode = 502
        res.end(JSON.stringify({ error: (e as Error).message }))
      }
    })
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), norcalApi],
})
