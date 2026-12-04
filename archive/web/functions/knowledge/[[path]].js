import { gonePage } from '../../../content/barodaebi/gone-page.mjs'
import retired from '../../../content/barodaebi/retired-knowledge.json' with { type: 'json' }

export function onRequest({ request, next }) {
  const url = new URL(request.url)
  const match = /^\/knowledge\/([a-z0-9-]+)(?:\/index\.html|\/)?$/.exec(url.pathname)
  if (!match || !Object.hasOwn(retired, match[1])) return next()
  const target = retired[match[1]]
  if (target) return Response.redirect(new URL(target + url.search, url), 301)
  return new Response(request.method === 'HEAD' ? null : gonePage, {
    status: 410,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex, follow' },
  })
}
