import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { updateFeed } from '../feed.mjs'

const updates = JSON.parse(readFileSync(new URL('../src/updates.json', import.meta.url), 'utf8'))

export function GET(request) {
  // Evaluate the cutoff on every poll, even if the same deployment stays
  // live across midnight or the function instance is reused.
  const body = updateFeed(updates)
  const etag = '"' + createHash('sha256').update(body).digest('hex') + '"'
  const headers = {
    'Content-Type': 'application/atom+xml; charset=utf-8',
    'Cache-Control': 'public, max-age=0, must-revalidate',
    'Access-Control-Allow-Origin': '*',
    ETag: etag
  }
  if (request.headers.get('if-none-match') === etag) {
    return new Response(null, { status: 304, headers })
  }
  return new Response(request.method === 'HEAD' ? null : body, { headers })
}

export const HEAD = GET
