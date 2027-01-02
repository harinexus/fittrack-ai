/**
 * Cloudflare Worker entrypoint for FitTrack AI.
 *
 * Serves the React + Vite Single Page Application via Workers Static Assets and
 * forwards `/api/*` traffic to the configured backend:
 * 1. `env.BACKEND_URL` if an external public HTTPS backend is set, otherwise
 * 2. `env.BACKEND_VPC` (Workers VPC binding through Cloudflare Tunnel to FastAPI).
 */

function stripHopByHopHeaders(headers) {
  const cleaned = new Headers(headers);
  cleaned.delete("host");
  cleaned.delete("cf-connecting-ip");
  cleaned.delete("cf-ipcountry");
  cleaned.delete("cf-ray");
  cleaned.delete("cf-visitor");
  return cleaned;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      const configuredUrl = typeof env.BACKEND_URL === "string" ? env.BACKEND_URL.trim() : "";

      if (configuredUrl) {
        const base = configuredUrl.replace(/\/+$/, "");
        const upstreamUrl = `${base}${url.pathname}${url.search}`;
        try {
          const response = await fetch(upstreamUrl, {
            method: request.method,
            headers: stripHopByHopHeaders(request.headers),
            body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
          });
          return response;
        } catch (err) {
          return Response.json(
            {
              detail: "Unable to reach configured backend service.",
              error: err instanceof Error ? err.message : String(err),
            },
            { status: 502 },
          );
        }
      }

      if (env.BACKEND_VPC) {
        const targetUrl = new URL(`http://127.0.0.1:8000${url.pathname}${url.search}`);
        try {
          const proxyRequest = new Request(targetUrl, {
            method: request.method,
            headers: stripHopByHopHeaders(request.headers),
            body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
          });
          return await env.BACKEND_VPC.fetch(proxyRequest);
        } catch (err) {
          return Response.json(
            {
              detail:
                "FitTrack AI backend tunnel is offline. Run start-fittrack-cloudflare.ps1 on your host machine or set BACKEND_URL in Worker variables.",
              error: err instanceof Error ? err.message : String(err),
            },
            { status: 503 },
          );
        }
      }

      return Response.json(
        {
          detail:
            "Backend service is not configured. Attach BACKEND_VPC or set BACKEND_URL in Cloudflare Worker settings.",
        },
        { status: 503 },
      );
    }

    return env.ASSETS.fetch(request);
  },
};
