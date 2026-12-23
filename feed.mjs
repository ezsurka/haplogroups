// All readers, including offline copies and previews, subscribe to production.
const site = 'https://haplogroups.vercel.app/'
export const feedURL = site + 'updates.xml'

function xml(text) {
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/u.test(text)) {
    throw new Error('Unsupported XML character in update log')
  }
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

export function updateFeed(updates) {
  // The log already enforces unique UTC timestamps. Rebuilding or editing a
  // description must preserve the identity of every existing release.
  const entries = updates.map(({ at, title, note }) => {
    const url = site + '?update=' + Date.parse(at)
    const published = new Date(at).toISOString()
    return `  <entry>
    <id>${url}</id>
    <link rel="alternate" href="${url}"/>
    <title>${xml(title)}</title>
    <published>${published}</published>
    <updated>${published}</updated>
    <content type="text">${xml(note)}</content>
  </entry>`
  })
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en">
  <id>${feedURL}</id>
  <title>Haplogroup atlas</title>
  <subtitle>New samples, studies and changes to the interactive atlas</subtitle>
  <author><name>Haplogroup atlas</name></author>
  <link rel="self" type="application/atom+xml" href="${feedURL}"/>
  <link rel="alternate" href="${site}#update-log"/>
  <updated>${new Date(updates[0].at).toISOString()}</updated>
${entries.join('\n')}
</feed>
`
}
