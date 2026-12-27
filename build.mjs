import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Script } from 'node:vm'
import { validate } from './validate.mjs'
import { digestDay, feedURL, updateFeed } from './feed.mjs'

const source = name => readFileSync(new URL('src/' + name, import.meta.url), 'utf8')
const output = fileURLToPath(new URL('public/', import.meta.url))
const template = source('layout.html')
const updates = JSON.parse(source('updates.json'))
const helix = source('helix.svg').trim()
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-5 -5 50 50">
  <circle cx="20" cy="20" r="24.5" fill="#fffefa" stroke="#bdd5cf"/>
  ${helix}
</svg>`

// Keep the published frequency precision and the original map coordinates intact.
const blocks = {
  HELIX: helix,
  ICON: 'data:image/svg+xml;base64,' + Buffer.from(icon).toString('base64'),
  FEED: feedURL,
  STYLES: source('atlas.css'),
  D3: '/*!\n' + source('geo/license') + '*/\n' + source('geo/d3.js'),
  DATA: source('dataset.json').replaceAll('<', '\\u003c'),
  UPDATES: JSON.stringify(updates.map(u => ({ ...u, digest: digestDay(u) }))).replaceAll('<', '\\u003c'),
  GEO: source('map.json').replaceAll('<', '\\u003c'),
  APP: source('atlas.js')
}

for (const name of Object.keys(blocks)) {
  if (template.split('/*' + name + '*/').length !== 2) {
    throw new Error('Expected exactly one template slot for ' + name)
  }
}
validate(JSON.parse(blocks.DATA), JSON.parse(blocks.GEO), updates)
// Validate pending content too, before it becomes visible at midnight.
updateFeed(updates, Date.parse(updates[0].at) + 86400000)
const html = template.replace(/\/\*([A-Z][A-Z0-9]*)\*\//g, (_, name) => {
  if (!Object.hasOwn(blocks, name)) throw new Error('Unknown template slot ' + name)
  return blocks[name]
})

// Parse the exact inline scripts without executing browser code on the build host.
for (const [, script] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
  new Script(script, { filename: 'index.html' })
}

mkdirSync(output, { recursive: true })
writeFileSync(output + 'index.html', html)
// A stale static file from an older build would shadow the feed function.
rmSync(output + 'updates.xml', { force: true })
writeFileSync(output + 'favicon.svg', icon)
for (const name of ['favicon.ico', 'apple-touch-icon.png']) {
  copyFileSync(new URL('src/' + name, import.meta.url), output + name)
}
console.log('Validated daily feed (' + updates.length + ' log entries)')
console.log('Built public/index.html (' + Buffer.byteLength(html) + ' bytes)')
