import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      hizuke: fileURLToPath(new URL('../../packages/hizuke/src/index.ts', import.meta.url)),
      '@hizuke/locale-ja': fileURLToPath(new URL('../../packages/locale-ja/src/index.ts', import.meta.url)),
    },
  },
  server: { host: '127.0.0.1', port: 5182, strictPort: true },
})
