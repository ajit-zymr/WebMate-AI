import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import * as esbuild from 'esbuild'
import { defineConfig, type Plugin } from 'vite'

const root = dirname(fileURLToPath(import.meta.url))

function rewriteAssetUrls(html: string): string {
  return html
    .replace(/\s+crossorigin(?:="[^"]*")?/g, '')
    .replace(/((?:src|href)=")(?:(?:\.\.\/|\.\/|\/)*)assets\//g, '$1./assets/')
}

function createManifest(version: string) {
  return {
    manifest_version: 3,
    name: 'WebMate AI',
    version,
    description: 'Ask questions about the page you are viewing. Uses your OpenRouter key and free models only.',
    minimum_chrome_version: '116',
    permissions: ['sidePanel', 'storage', 'activeTab', 'scripting'],
    optional_host_permissions: ['https://openrouter.ai/*', 'http://*/*', 'https://*/*'],
    background: {
      service_worker: 'background/service-worker.js',
      type: 'module',
    },
    action: {
      default_title: 'Open WebMate AI',
      default_icon: {
        '16': 'icons/icon16.png',
        '32': 'icons/icon32.png',
        '48': 'icons/icon48.png',
        '128': 'icons/icon128.png',
      },
    },
    side_panel: {
      default_path: 'sidepanel.html',
    },
    icons: {
      '16': 'icons/icon16.png',
      '32': 'icons/icon32.png',
      '48': 'icons/icon48.png',
      '128': 'icons/icon128.png',
    },
  }
}

function extensionAssets(production: boolean): Plugin {
  return {
    name: 'webmate-extension-assets',
    apply: 'build',
    async closeBundle() {
      const outDir = resolve(root, 'dist')
      const iconDir = resolve(root, 'public/icons')
      const nestedHtml = resolve(outDir, 'src/sidepanel/index.html')
      if (!existsSync(resolve(iconDir, 'icon128.png'))) {
        throw new Error('Missing icons. Run node scripts/generate-icons.mjs')
      }
      if (!existsSync(nestedHtml)) {
        throw new Error('Vite did not emit src/sidepanel/index.html')
      }
      writeFileSync(resolve(outDir, 'sidepanel.html'), rewriteAssetUrls(readFileSync(nestedHtml, 'utf8')))
      await esbuild.build({
        entryPoints: [resolve(root, 'src/background/service-worker.ts')],
        bundle: true,
        format: 'esm',
        outfile: resolve(outDir, 'background/service-worker.js'),
        target: 'chrome116',
        platform: 'browser',
        legalComments: 'none',
        minify: production,
      })
      await esbuild.build({
        entryPoints: [resolve(root, 'src/content/inject.ts')],
        bundle: true,
        format: 'iife',
        outfile: resolve(outDir, 'content/extract-page-content.js'),
        target: 'chrome116',
        platform: 'browser',
        legalComments: 'none',
        minify: production,
      })
      mkdirSync(resolve(outDir, 'icons'), { recursive: true })
      cpSync(iconDir, resolve(outDir, 'icons'), { recursive: true })
      rmSync(resolve(outDir, 'src'), { recursive: true, force: true })
      const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as { version: string }
      writeFileSync(resolve(outDir, 'manifest.json'), `${JSON.stringify(createManifest(pkg.version), null, 2)}\n`)
    },
  }
}

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), tailwindcss(), extensionAssets(mode === 'production')],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    modulePreload: false,
    sourcemap: false,
    minify: mode === 'production' ? 'esbuild' : false,
    cssCodeSplit: false,
    target: 'chrome116',
    rollupOptions: {
      input: resolve(root, 'src/sidepanel/index.html'),
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
}))
