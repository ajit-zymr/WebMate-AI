import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

export function verifyDist(distDir = resolve(root, 'dist')) {
  const required = [
    'manifest.json',
    'sidepanel.html',
    'background/service-worker.js',
    'content/extract-page-content.js',
    'icons/icon16.png',
    'icons/icon32.png',
    'icons/icon48.png',
    'icons/icon128.png',
  ]
  for (const file of required) {
    const path = join(distDir, file)
    if (!existsSync(path)) throw new Error(`Missing build file: ${file}`)
  }

  const manifest = JSON.parse(readFileSync(join(distDir, 'manifest.json'), 'utf8'))
  const permissions = manifest.permissions ?? []
  const allowedPermissions = new Set(['sidePanel', 'storage', 'activeTab', 'scripting'])
  for (const permission of permissions) {
    if (!allowedPermissions.has(permission)) throw new Error(`Unexpected permission: ${permission}`)
  }
  if ((manifest.host_permissions ?? []).length > 0) {
    throw new Error('Required host permissions should stay empty. Use optional_host_permissions.')
  }
  if (manifest.content_scripts) throw new Error('Do not register global content scripts')
  for (const file of [manifest.side_panel?.default_path, manifest.background?.service_worker]) {
    if (!file || !existsSync(join(distDir, file))) throw new Error(`Manifest references a missing file: ${file}`)
  }
  for (const icon of Object.values(manifest.icons ?? {})) {
    if (!existsSync(join(distDir, icon))) throw new Error(`Manifest icon is missing: ${icon}`)
  }

  const html = readFileSync(join(distDir, 'sidepanel.html'), 'utf8')
  if (/src="https?:/i.test(html) || /href="https?:/i.test(html)) {
    throw new Error('Side panel must not load remote scripts or styles')
  }
  const assetRefs = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((match) => match[1])
  if (assetRefs.length === 0) throw new Error('sidepanel.html does not reference local assets')
  for (const asset of assetRefs) {
    const relative = asset.replace(/^\.\//, '')
    if (!existsSync(join(distDir, relative))) throw new Error(`sidepanel.html references a missing asset: ${asset}`)
  }

  const content = readFileSync(join(distDir, 'content/extract-page-content.js'), 'utf8')
  if (/\beval\s*\(|\bnew Function\s*\(/.test(content)) throw new Error('Content script contains eval')
  if (/^\s*import\s/m.test(content)) throw new Error('Content script must be a classic IIFE, not a module')

  const script = walkJs(distDir)
  if (!script.includes('content/extract-page-content.js')) {
    throw new Error('Side panel bundle does not reference the extractor path')
  }
  if (!script.includes('https://openrouter.ai/api/v1/chat/completions')) {
    throw new Error('Side panel bundle does not reference the OpenRouter chat completions URL')
  }
  if (!script.includes('openrouter/free')) throw new Error('Side panel bundle does not reference openrouter/free')
  if (/sk-or-v1-[A-Za-z0-9]{10,}/.test(script) || /sk-or-v1-[A-Za-z0-9]{10,}/.test(html)) {
    throw new Error('Build output contains what looks like an API key')
  }
}

function walkJs(dir) {
  let combined = ''
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) combined += walkJs(path)
    else if (entry.endsWith('.js') || entry.endsWith('.html')) combined += readFileSync(path, 'utf8')
  }
  return combined
}

verifyDist()
console.log('Verified dist/ as a loadable WebMate AI extension.')
