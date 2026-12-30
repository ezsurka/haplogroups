import assert from 'node:assert/strict'
import test from 'node:test'
import { GET, HEAD } from './api/updates.mjs'
import { feedURL, updateFeed } from './feed.mjs'

const old = { at: '2026-12-27T17:49:03Z', title: 'Data & methods', note: 'Samples with n < 50' }
const first = { at: '2026-12-27T18:00:00Z', title: 'New regions', note: 'Added two counties.' }
const last = { at: '2026-12-27T23:59:59Z', title: 'Map change', note: 'Improved panning.' }
const next = { at: '2026-12-28T00:00:00Z', title: 'More studies', note: 'Added three papers.' }
const midnight = Date.parse(next.at)
const site = new URL('/', feedURL).href

function entries(xml) {
  return [...xml.matchAll(/<entry>\s*<id>([^<]+)<\/id>\s*<link rel="alternate" href="([^"]+)"/g)]
    .map(([, id, link]) => ({ id, link }))
}

test('switching to digests preserves individual posts, even on the first digest day', () => {
  const before = updateFeed([old], midnight - 1)
  const after = updateFeed([last, first, old], midnight)
  assert.equal(entries(before).length, 1)
  assert.equal(entries(before)[0].id, site + '?update=' + Date.parse(old.at))
  assert.equal(after.slice(after.lastIndexOf('<entry>')), before.slice(before.indexOf('<entry>')))
  assert.equal(after.split('Data &amp; methods').length, 2)
  assert.ok(after.includes('<content type="text">Samples with n &lt; 50</content>'))
})

test('polls between pushes see no partial digest, then one complete post at midnight UTC', () => {
  const before = updateFeed([old], midnight - 1)
  assert.equal(updateFeed([first, old], midnight - 10000), before)
  assert.equal(updateFeed([last, first, old], midnight - 1), before)
  const after = updateFeed([next, last, first, old], midnight)
  const url = site + '?digest=2026-12-27'
  assert.deepEqual(entries(after), [{ id: url, link: url }, ...entries(before)])
  assert.ok(after.includes('27 Dec 2026 · 2 updates'))
  assert.ok(after.includes('<updated>2026-12-28T00:00:00.000Z</updated>'))
  assert.ok(!after.includes(next.title))
  for (const { at, title, note } of [first, last]) {
    assert.ok(after.includes(site + '?update=' + Date.parse(at)))
    assert.ok(after.includes(at.slice(11, 16) + ' UTC'))
    assert.ok(after.includes(title) && after.includes(note))
  }
})

test('the next day gets its own ID, empty days and edits create no extra posts', () => {
  const log = [next, last, first, old]
  const monday = updateFeed(log, midnight)
  const tuesday = updateFeed(log, '2026-12-29T00:00:00Z')
  assert.equal(entries(tuesday)[0].id, site + '?digest=2026-12-28')
  assert.ok(tuesday.includes('28 Dec 2026 · 1 update<'))
  assert.deepEqual(entries(tuesday).slice(1), entries(monday))
  assert.equal(updateFeed(log, '2027-01-02T00:00:00Z'), tuesday)
  const corrected = [{ ...next, title: 'Revised' }, last, first, old]
  assert.deepEqual(entries(updateFeed(corrected, '2027-01-03T00:00:00Z')), entries(tuesday))
})

test('the feed and each daily digest identify the reply address with one link per day', () => {
  const address = 'eduard.zsurka@gmail.com'
  const [header, ...posts] = updateFeed([next, last, first, old], '2026-12-29T00:00:00Z').split('<entry>')
  const author = `<author><name>Haplogroup atlas</name><email>${address}</email></author>`
  assert.ok(header.includes(author))
  assert.equal(posts.length, 3)
  for (const post of posts.slice(0, 2)) {
    assert.ok(post.includes(author))
    assert.equal(post.match(/mailto:/g)?.length, 1)
    assert.ok(post.includes(`&lt;a href="mailto:${address}"&gt;${address}&lt;/a&gt;`))
  }
  assert.ok(!posts[2].includes(address))
})

test('digest text stays literal through XML and HTML decoding', () => {
  const xml = updateFeed([{ ...first, title: 'A & B', note: '<img> n < 50' }], midnight)
  assert.ok(xml.includes('<content type="html">&lt;p&gt;'))
  assert.ok(xml.includes('A &amp;amp; B'))
  assert.ok(xml.includes('&amp;lt;img&amp;gt; n &amp;lt; 50'))
  assert.throws(() => updateFeed([{ ...first, note: 'Invalid\u0000' }], midnight), /XML character/)
})

test('a running endpoint rolls over at midnight and revalidates the feed on each check', async t => {
  const clock = t.mock.method(Date, 'now', () => midnight - 1)
  const before = GET(new Request(feedURL))
  assert.equal(before.status, 200)
  assert.match(before.headers.get('content-type'), /^application\/atom\+xml/)
  const etag = before.headers.get('etag')
  assert.ok(etag)
  const poll = new Request(feedURL, { headers: { 'If-None-Match': etag } })
  assert.equal(GET(poll).status, 304)
  clock.mock.mockImplementation(() => midnight)
  const after = GET(poll)
  assert.equal(after.status, 200)
  assert.notEqual(after.headers.get('etag'), etag)
  assert.deepEqual(entries(await after.text()).slice(1), entries(await before.text()))
  const head = HEAD(new Request(feedURL, { method: 'HEAD' }))
  assert.equal(head.headers.get('etag'), after.headers.get('etag'))
  assert.equal(head.body, null)
})
