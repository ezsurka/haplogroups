import assert from 'node:assert/strict'

// Run before writing the page so failed builds leave the published atlas in place.
export function validate({ data, sources, tiles, levels, groups, roots, parents }, geography, updates) {
  for (const layer of ['adm0', 'adm1', 'lakes', 'towns']) {
    assert(geography[layer]?.length, 'Missing geography layer ' + layer)
  }
  assert(data.length && tiles.length, 'Empty atlas')
  const known = {}
  for (const lineage of ['y', 'm']) {
    known[lineage] = new Set(groups[lineage].flatMap(([, rows]) => rows.map(([key]) => key)))
    for (const branch of Object.keys(parents[lineage])) {
      const path = new Set()
      let key = branch
      while (parents[lineage][key]) {
        assert(!path.has(key) && known[lineage].has(key), 'Invalid branch path for ' + branch)
        path.add(key)
        key = parents[lineage][key]
      }
      assert(roots[lineage].includes(key), 'Unknown root for ' + branch)
    }
  }
  const refs = new Set()
  for (const { ref, source, tile, level, p, n, count, mix, parts } of data) {
    const lineage = source[0]
    assert(ref && !refs.has(ref), 'Missing or duplicate sample ID ' + ref)
    refs.add(ref)
    assert(sources[source]?.url, 'Missing source for ' + ref)
    assert(tiles[tile]?.rings?.length, 'Missing mapped area for ' + ref)
    assert(levels[level], 'Unknown geographic level for ' + ref)
    assert(Number.isInteger(n) && n > 0, 'Invalid sample size for ' + ref)
    assert(Object.keys(p).length, 'No frequencies for ' + ref)
    for (const [group, rate] of Object.entries(p)) {
      assert(known[lineage].has(group), 'Unknown group for ' + ref + ' / ' + group)
      assert(Number.isFinite(rate) && rate >= 0 && rate <= 100,
        'Invalid percentage for ' + ref + ' / ' + group)
      // Some rates sum several six-decimal bins. Check counted panels separately
      // from studies that only publish rounded percentages.
      if (count) {
        const people = Math.round(rate * n / 100)
        assert(Math.abs(rate - 100 * people / n) < 0.00001,
          'Frequency inconsistent with sample size for ' + ref + ' / ' + group)
        const parent = parents[lineage][group]
        if (parent && Object.hasOwn(p, parent)) {
          assert(people <= Math.round(p[parent] * n / 100),
            'Branch exceeds parent count for ' + ref + ' / ' + group)
        }
      }
    }
    // Single-marker panels have no composition. Only disjoint bins enter the pie.
    if (!mix) continue
    let total = 0
    for (const [root, rate] of Object.entries(mix)) {
      assert(root === 'other' || roots[lineage].includes(root), 'Unknown pie category for ' + ref)
      assert(Number.isFinite(rate) && rate >= 0, 'Invalid pie slice for ' + ref)
      total += rate
    }
    assert(Math.abs(total - 100) < 0.0001, 'Composition does not sum to 100 for ' + ref)
    for (const [root, slices] of Object.entries(parts || {})) {
      let subtotal = 0
      for (const [branch, rate] of slices) {
        let key = branch
        while (parents[lineage][key]) key = parents[lineage][key]
        assert(key === root, 'Wrong branch parent for ' + ref + ' / ' + branch)
        assert(Number.isFinite(rate) && rate >= 0, 'Invalid branch slice for ' + ref)
        subtotal += rate
      }
      assert(Math.abs(subtotal - mix[root]) < 0.0001, 'Inconsistent branch shares for ' + ref)
    }
  }

  // Group tables by source URL for the update log.
  const citations = new Set(Object.values(sources).map(s => s.url))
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
  assert.deepEqual(listed, citations, 'Check source coverage in the update log')
  console.log('Validated', data.length, 'samples from', citations.size, 'sources')
}
