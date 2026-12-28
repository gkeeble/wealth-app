import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import preact from '@preact/preset-vite'
import { defineConfig, type Plugin } from 'vite'

const { version } = JSON.parse(readFileSync('./package.json', 'utf8'))
const PUBLIC_FILES = ['manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable.png']

/** Writes sw.js with the exact list of files in this build, so the app opens offline. */
function serviceWorker(): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = ['./', ...PUBLIC_FILES, ...Object.keys(bundle).filter((f) => f !== 'index.html')]
      const hash = createHash('sha256')
      for (const [name, item] of Object.entries(bundle)) hash.update(name).update(item.type === 'chunk' ? item.code : item.source)
      const source = readFileSync('./src/sw.js', 'utf8')
        .replace('__CACHE__', JSON.stringify(`wealth-${version}-${hash.digest('hex').slice(0, 8)}`))
        .replace('__FILES__', JSON.stringify(files))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}

export default defineConfig({
  base: './',
  define: { __VERSION__: JSON.stringify(version) },
  build: { assetsInlineLimit: 0 }, // the page's security policy does not allow inlined fonts
  plugins: [preact(), serviceWorker()],
})
