export async function onRequest({ request, next }) {
  const response = await next()
  // Story, wiki, and resources share the root HTML at their legacy query URLs.
  if (!new URL(request.url).searchParams.has('view')) return response
  const headers = new Headers(response.headers)
  headers.set('X-Robots-Tag', 'noindex, follow')
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}
