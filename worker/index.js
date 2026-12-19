// Runs only for /assets/* (see run_worker_first in wrangler.jsonc); every other path goes
// straight to the static assets with the single-page-app fallback.
//
// Without it, a missing hashed file (an old chunk after a deploy) is answered with index.html,
// status 200 and the year-long immutable cache of /assets/*, so browsers and the Cloudflare
// edge would keep that HTML under the chunk's URL. A real 404 that is never cached instead
// lets the app's reload-on-stale-chunk logic work and the next deploy fill the URL.

export default {
  /**
   * @param {Request} request
   * @param {{ ASSETS: { fetch: (request: Request) => Promise<Response> } }} env
   */
  async fetch(request, env) {
    const response = await env.ASSETS.fetch(request);
    const type = response.headers.get('content-type') ?? '';
    if (type.startsWith('text/html')) {
      return new Response('Not found', {
        status: 404,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }
    return response;
  },
};
