
const events = new Set(['bag-first-save', 'inventory-download'])

export function onRequestPost({ request, params, env }) {
  const url = new URL(request.url)
  if (!events.has(params.event) || url.search || request.headers.get('Origin') !== url.origin || request.body) {
    return new Response(null, { status: 400 })
  }
  if (env.BARODAEBI_METRICS) {
    env.BARODAEBI_METRICS.writeDataPoint({ indexes: [params.event], doubles: [1] })
  }
  return new Response(null, { status: 204 })
}
