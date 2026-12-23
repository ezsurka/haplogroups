import assert from 'node:assert/strict'

// Run before writing the page so failed builds leave the published atlas in place.
export function validate({ data, sources, tiles }, geography, updates) {
  for (const layer of ['adm0', 'adm1', 'lakes', 'towns']) {
    assert(geography[layer]?.length, 'Missing geography layer ' + layer)
  }
  assert(data.length && tiles.length, 'Empty atlas')
  const refs = new Set()
  for (const { ref, source, tile, p, n } of data) {
    assert(ref && !refs.has(ref), 'Missing or duplicate sample ID ' + ref)
    refs.add(ref)
    assert(sources[source]?.url, 'Missing source for ' + ref)
    assert(tiles[tile]?.rings?.length, 'Missing mapped area for ' + ref)
    assert(Number.isInteger(n) && n > 0, 'Invalid sample size for ' + ref)
    assert(Object.keys(p).length, 'No frequencies for ' + ref)
    for (const [group, rate] of Object.entries(p)) {
      assert(Number.isFinite(rate) && rate >= 0 && rate <= 100,
        'Invalid percentage for ' + ref + ' / ' + group)
    }
  }

  // Some papers provide several tables. Match by article URL, not table ID.
  const papers = new Set(Object.values(sources).map(s => s.url))
  const listed = new Set()
  let previous = Infinity
  for (const { at, title, note, papers: keys = [] } of updates) {
    const time = Date.parse(at)
    assert(title && note && at.endsWith('Z') && time < previous,
      'Expected dated updates in descending UTC order at ' + at)
    previous = time
    for (const key of keys) {
      const url = sources[key]?.url
      assert(url && !listed.has(url), 'Missing or repeated update reference ' + key)
      listed.add(url)
    }
  }
  assert.deepEqual(listed, papers, 'Check paper coverage in the update log')
  console.log('Validated', data.length, 'samples from', papers.size, 'papers')
}
