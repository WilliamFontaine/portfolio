interface Env {
  ASSETS: { fetch: (request: Request) => Promise<Response> }
}

// Only misses reach this Worker: _headers would give a missing /_astro/* file a year-long immutable cache.
export default {
  async fetch(request: Request, env: Env) {
    const missing = await env.ASSETS.fetch(request)
    const response = new Response(missing.body, missing)
    response.headers.set('Cache-Control', 'no-store')
    return response
  },
}
