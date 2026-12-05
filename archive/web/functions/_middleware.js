// Pages Functions do not inherit the static _headers file.
export async function onRequest({ request, next, env }) {
  const response = await next()
  const host = new URL(request.url).hostname
  if (host !== 'knowledge-drafts.barodaebi.pages.dev' && env.CF_PAGES_BRANCH !== 'knowledge-drafts') return response
  const headers = new Headers(response.headers)
  headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive')
  return new Response(response.body, {status:response.status, statusText:response.statusText, headers})
}
