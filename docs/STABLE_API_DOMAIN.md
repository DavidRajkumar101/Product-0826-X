# Stable API domain (Wave 4)

The laptop-hosted API is still fronted by an ephemeral Cloudflare quick tunnel
(`https://<random>.trycloudflare.com`) because no custom hostname is attached
yet. As an interim stable gateway, the existing `nego-web` Worker at
`https://nego-web.nego-market.workers.dev` now proxies `/api/v1/*` and
`/socket.io/*` to the current tunnel origin stored in KV namespace
`nego-api-origin` (binding `NEGO_API_ORIGIN`). Web and Android builds embed
that stable Worker origin.

`infrastructure/windows/start-tunnel.ps1` runs cloudflared forever, detects a
new quick-tunnel hostname after a restart, and POSTs it to the Worker's
auth-protected `/__nego/origin` route using the local
`C:\Users\aks\.nego\origin-sync-token.txt` secret (stored as Worker secret
`ORIGIN_SYNC_TOKEN`; never commit it). Thus a quick-tunnel hostname rotation no
longer needs a web/APK rebuild. This is a reliability stopgap, not a substitute
for a production-hosted API or named tunnel on a custom domain:

- `api.<your-domain>` → Cloudflare named tunnel → `localhost:3000` (or a hosted API)
- `media.<your-domain>` → R2 bucket public access for media once `MEDIA_DRIVER=r2`.

The cutover below remains the production path.

## Target topology

- `api.<your-domain>` → Cloudflare Tunnel (named tunnel, `cloudflared`) → `localhost:3000` (the `nego-api` scheduled task).
- `media.<your-domain>` → R2 bucket public access (or the bucket's `r2.dev` URL) for POD/profile photos once `MEDIA_DRIVER=r2`.
- Web stays on `nego-web.nego-market.workers.dev` (Workers static hosting) and points at the API via `VITE_API_BASE` at build time.

## Cutover steps (zero client breakage)

1. Add the domain to Cloudflare (zone) and create a named tunnel:
   `cloudflared tunnel create nego-api`, then route `api.<domain>` → `http://localhost:3000` in the tunnel config (`infrastructure/cloudflared/config.yml`), with `noTLSVerify` only if the local API is plain HTTP (it is).
2. Keep the old quick tunnel running. Verify `https://api.<domain>/api/v1/health` returns `{"ok":true,...}` from outside the machine.
3. Set `API_PUBLIC_BASE_URL=https://api.<domain>` on the API host (used for links in notifications/emails).
4. Rebuild and redeploy the web app with `VITE_API_BASE=https://api.<domain>` (`npx wrangler deploy`), then spot-check login + checkout through the new domain.
5. Rebuild the Android APK with the same `VITE_API_BASE` and publish a release; both URLs work during the overlap window, so old installs keep working.
6. Only after 48 h of clean traffic on the new domain, stop the quick tunnel.
7. When R2 credentials are provisioned: set `MEDIA_DRIVER=r2`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_BASE_URL=https://media.<domain>`, restart the API task. New uploads go to R2 and `GET /orders/:id/pod` 302-redirects to the CDN URL; legacy DB blobs keep serving from `media_files`.

## Config reference

| Env | Purpose |
| --- | --- |
| `API_PUBLIC_BASE_URL` | canonical API URL used in outbound links |
| `VITE_API_BASE` | build-time API base for web/Android |
| `MEDIA_DRIVER` | `db` (default, always works) or `r2` |
| `R2_*` / `R2_PUBLIC_BASE_URL` | bucket credentials + public CDN base |
| `EXPO_ACCESS_TOKEN` | enables real Expo push delivery (otherwise dev-logged) |
| `RATE_LIMIT_ENABLED` / `RATE_LIMIT_MAX_REQUESTS` / `RATE_LIMIT_WINDOW_SECONDS` | sliding-window limit on state-changing requests (default 120/min) |
