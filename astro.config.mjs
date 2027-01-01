import { defineConfig } from 'astro/config'
import vue from '@astrojs/vue'
import { fileURLToPath } from 'node:url'
import { loadSite } from './src/lib/publication.ts'
import { audit } from './scripts/audit.ts'

const { demo, site, domain } = loadSite(process.env)
const checkOutput = {
  name: 'tidetrace-publication',
  hooks: {
    'astro:build:done': async ({ dir }) => {
      if (!demo) await audit(fileURLToPath(dir))
    },
  },
}

export default defineConfig({
  site,
  output: 'static',
  integrations: [vue(), checkOutput],
  devToolbar: { enabled: false },
  build: {
    format: 'directory',
    inlineStylesheets: 'never',
    assetsPrefix: demo ? undefined : 'https://static.' + domain,
  },
  vite: { build: { sourcemap: false } },
})
