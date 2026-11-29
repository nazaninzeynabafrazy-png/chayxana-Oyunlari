// Çayxana Oyunları - "play" worker.
// Serves the game files (index.html, sw.js, ...) and forwards the small
// activity/clan requests to the separate "parlour-counter" worker.
const COUNTER_PATHS = /^\/(ping|count|ref|refs|version)$/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (COUNTER_PATHS.test(url.pathname) || url.pathname.startsWith('/clan/')) {
      try {
        return await env.COUNTER.fetch(request);
      } catch (e) {
        return new Response(JSON.stringify({ error: 'counter unavailable' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
        });
      }
    }
    return env.ASSETS.fetch(request);
  }
};
