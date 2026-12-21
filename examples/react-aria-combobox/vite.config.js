import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { loadBusinessPolicy } from '../../tests/acceptance/policy.ts'

const businessPolicy = loadBusinessPolicy()

function hizukePolicyPlugin() {
  const virtualId = 'virtual:hizuke-policy'
  const resolvedId = `\0${virtualId}`
  return {
    name: 'hizuke-policy',
    resolveId(id) {
      if (id === virtualId) return resolvedId
      return null
    },
    load(id) {
      if (id !== resolvedId) return null
      return `export const businessPolicy = ${JSON.stringify(businessPolicy)}`
    },
  }
}

export default defineConfig({
  plugins: [react(), hizukePolicyPlugin()],
  resolve: {
    conditions: ['@hizuke/source', 'module', 'browser', 'development|production'],
  },
  server: { host: '127.0.0.1', port: 5181 },
})
