// All readers, including offline copies and previews, subscribe to production.
const site = 'https://haplogroups.vercel.app/'
export const feedURL = site + 'updates.xml'
const replyEmail = 'eduard.zsurka@gmail.com'
const author = `<author><name>Haplogroup atlas</name><email>${replyEmail}</email></author>`

// Keep every post published before the switch intact, including earlier
// releases on the first digest day. Repackaging them would resend old news.
const lastIndividual = Date.parse('2026-12-27T17:49:03Z')
const updateURL = at => site + '?update=' + Date.parse(at)
const dayLabel = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
})

export function digestDay({ at }) {
  return Date.parse(at) > lastIndividual ? at.slice(0, 10) : undefined
}

function xml(text) {
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/u.test(text)) {
    throw new Error('Unsupported XML character in update log')
  }
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function digest([day, items]) {
  const date = new Date(day + 'T00:00:00Z')
  const count = items.length
  // Escape the text inside each HTML paragraph here. The Atom serializer
  // then escapes the entire HTML fragment as XML character data.
  const paragraphs = items.map(({ at, title, note }) =>
    `<p><strong><a href="${updateURL(at)}">${xml(title)}</a></strong> · ${at.slice(11, 16)} UTC<br>${xml(note)}</p>`
  )
  // Feedrabbit sets the message headers. Keep a direct reply link in the digest.
  paragraphs.push(`<p>Reply to this digest at <a href="mailto:${replyEmail}">${replyEmail}</a>.</p>`)
  return {
    url: site + '?digest=' + day,
    title: `Atlas digest · ${dayLabel.format(date)} · ${count} ${count === 1 ? 'update' : 'updates'}`,
    published: new Date(date.getTime() + 86400000).toISOString(),
    type: 'html',
    content: paragraphs.join('\n')
  }
}

function entry({ url, title, published, type, content }) {
  return `  <entry>
    <id>${url}</id>
    <link rel="alternate" href="${url}"/>
    <title>${xml(title)}</title>
    <published>${published}</published>
    <updated>${published}</updated>${type === 'html' ? '\n    ' + author : ''}
    <content type="${type}">${xml(content)}</content>
  </entry>`
}

export function updateFeed(updates, now = Date.now()) {
  const today = new Date(now).toISOString().slice(0, 10)
  const days = new Map()
  const previous = []
  // The log is validated newest first. Wait until a UTC day ends so that
  // even a reader polling between deployments receives the complete digest.
  for (const update of updates) {
    const day = digestDay(update)
    if (!day) {
      const { at, title, note } = update
      previous.push({
        url: updateURL(at), title, published: new Date(at).toISOString(),
        type: 'text', content: note
      })
    } else if (day < today) {
      if (!days.has(day)) days.set(day, [])
      days.get(day).push(update)
    }
  }
  const posts = [...days].map(digest).concat(previous)
  const latest = posts[0]?.published ?? new Date(lastIndividual).toISOString()
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en">
  <id>${feedURL}</id>
  <title>Haplogroup atlas</title>
  <subtitle>New samples, studies and changes to the interactive atlas</subtitle>
  ${author}
  <link rel="self" type="application/atom+xml" href="${feedURL}"/>
  <link rel="alternate" href="${site}#update-log"/>
  <updated>${latest}</updated>
${posts.map(entry).join('\n')}
</feed>
`
}
