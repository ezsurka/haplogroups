import assert from 'node:assert/strict'
import test from 'node:test'
import { feedURL, updateFeed } from './feed.mjs'

const first = { at: '2026-01-01T10:00:00Z', title: 'Data & methods', note: 'Samples with n < 50' }
const next = { ...first, at: '2026-01-01T10:01:00Z', note: 'More samples' }

function entries(xml) {
  return [...xml.matchAll(/<entry>\s*<id>([^<]+)<\/id>\s*<link rel="alternate" href="([^"]+)"/g)]
    .map(([, id, link]) => ({ id, link }))
}

test('one additional log entry creates one new, independently addressable post', () => {
  const before = updateFeed([first])
  const after = updateFeed([next, first])
  assert.equal(updateFeed([first]), before)
  assert.equal(entries(before).length, 1)
  assert.deepEqual(entries(after).slice(1), entries(before))
  assert.deepEqual(entries(updateFeed([{ ...first, title: 'Edited' }])), entries(before))
  for (const [i, { id, link }] of entries(after).entries()) {
    const url = new URL(link)
    assert.equal(url.origin, new URL(feedURL).origin)
    assert.equal(url.searchParams.get('update'), String(Date.parse([next, first][i].at)))
    assert.equal(id, link)
  }
})

test('the feed can carry special characters without introducing HTML or malformed XML', () => {
  const xml = updateFeed([first])
  assert.ok(xml.includes('<title>Data &amp; methods</title>'))
  assert.ok(xml.includes('<content type="text">Samples with n &lt; 50</content>'))
  assert.throws(() => updateFeed([{ ...first, note: 'Invalid\u0000' }]), /XML character/)
})
