import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'demo-link-preview',
      apply: 'build',
      enforce: 'post',
      generateBundle(_, bundle) {
        const index = bundle['index.html']
        if (index?.type !== 'asset') this.error('Missing index.html for the demo preview')

        // Link crawlers read the initial HTML before React handles the public demo route.
        this.emitFile({
          type: 'asset',
          fileName: 'demo.html',
          source: String(index.source)
            .replace('content="https://portview.dev/"', 'content="https://portview.dev/demo"')
            .replaceAll('PortView | Portfolio Analytics', 'PortView | Interactive Portfolio Demo'),
        })
      },
    },
  ],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'zrender', test: /[\\/]node_modules[\\/]zrender[\\/]/ },
            { name: 'app', tags: ['$initial'] },
            { name: 'portfolio', test: /[\\/]src[\\/]/, minShareCount: 3 },
          ],
        },
      },
    },
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
    unstubGlobals: true,
  },
})
