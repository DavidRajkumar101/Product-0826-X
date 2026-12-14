# Bridge + Samsung Android + Jio SIM Integration Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Establish end-to-end SMS functionality from a React/Node.js application through a Bridge API hosted on Windows/Docker, proxied via Cloudflare Workers, to a Samsung Android device using a Jio SIM.

**Architecture:** React/Node.js $\rightarrow$ Bridge API Worker $\rightarrow$ Quick Tunnel $\rightarrow$ Local Bridge API $\rightarrow$ Samsung Gateway $\rightarrow$ Jio SIM.

**Tech Stack:** React/Vite, NestJS (Node.js backend), PostgreSQL, Docker/Docker Compose, Cloudflare Workers, Cloudflare Quick Tunnels, Samsung Android.

**Spec:** C:\Users\aks\AppData\Local\Temp\opencode\uploads\30ce07bf-a8ce-4c2f-a913-bca98e650576\bridge_android_jio_cloudflare_setup.md

## Global Constraints

- Money is integer paise end-to-end.
- Timestamps are UTC.
- Business rules live in `packages/domain` and execute server-side only.
- No ORM: plain SQL through `pg`.
- Geospatial uses `cube` + `earthdistance` (no PostGIS on Windows).

## Review Focus

- Unconfirmed Bridge release/Docker Compose requirements.
- Temporary nature of Quick Tunnel URLs for production.
- Compatibility of Bridge (SSE, WebSockets, redirects) with Worker reverse proxies.
- Correct configuration of public URLs within the Bridge server based on Worker hostnames.
- Ensuring the Android Gateway configuration matches the public API Worker URL, not `localhost`.

---

### Task 1: Confirm Bridge Release & Local Setup (Phase A)

**Files:**
- Modify: (Depends on finding correct release assets/docs)
- Test: (Depends on local health endpoint tests)

**Interfaces:**
- Consumes: Bridge Release documentation (e.g., required ports, `.env.example` structure).
- Produces: `BRIDGE_API_LOCAL_URL`, `BRIDGE_DASHBOARD_LOCAL_URL`.

- [ ] **Step 1: Identify specific Bridge release and obtain its documentation.**
- [ ] **Step 2: Clone repository and copy `.env.example` to `.env`.**
- [ ] **Step 3: Configure `.env` based on release documentation (DB creds, ports, secrets).**
- [ ] **Step 4: Validate Docker Compose configuration.**
- [ ] **Step 5: Start Bridge services via `docker compose up -d`.**
- [ ] **Step 6: Verify local API health endpoint.**
- [ ] **Step 7: Verify local dashboard URL.**
- [ ] **Step 8: Record `BRIDGE_API_LOCAL_URL` and `BRIDGE_DASHBOARD_LOCAL_URL`.**
- [ ] **Step 9: Commit local setup.**

### Task 2: Cloudflare Quick Tunnels (Phase B)

**Files:**
- Modify: (Shell commands/Environment variables)

**Interfaces:**
- Consumes: `BRIDGE_API_LOCAL_URL` (Port), `BRIDGE_DASHBOARD_LOCAL_URL` (Port).
- Produces: `BRIDGE_API_QUICK_TUNNEL`, `BRIDGE_DASHBOARD_QUICK_TUNNEL`.

- [ ] **Step 1: Install Cloudflared on Windows.**
- [ ] **Step 2: Start API Quick Tunnel (PowerShell Window 1).**
- [ ] **Step 3: Record `BRIDGE_API_QUICK_TUNNEL`.**
- [ ] **Step 4: Test API health endpoint through Quick Tunnel URL.**
- [ ] **Step 5: Start dashboard Quick Tunnel (PowerShell Window 2).**
- [ ] **Step 6: Record `BRIDGE_DASHBOARD_QUICK_TUNNEL`.**
- [ ] **Step 7: Commit tunnel setup.**

### Task 3: Cloudflare Workers Proxy Setup (Phase C)

**Files:**
- Create: Worker code (JavaScript)
- Modify: Worker settings (Variables and Secrets)

**Interfaces:**
- Consumes: `BRIDGE_API_QUICK_TUNNEL`, `BRIDGE_DASHBOARD_QUICK_TUNNEL`.
- Produces: Final Worker Hostnames (`bridge-api.nego-market.workers.dev`, `bridge-dashboard.nego-market.workers.dev`).

- [ ] **Step 1: Confirm `nego-market` Workers subdomain exists in CF dashboard.**
- [ ] **Step 2: Create `bridge-api` Worker.**
- [ ] **Step 3: Deploy API Worker with provided proxy code.**
- [ ] **Step 4: Configure `UPSTREAM_URL` secret for API Worker.**
- [ ] **Step 5: Test API health endpoint through the Worker hostname.**
- [ ] **Step 6: Create `bridge-dashboard` Worker.**
- [ ] **Step 7: Deploy Dashboard Worker with provided proxy code.**
- [ ] **Step 8: Configure `UPSTREAM_URL` secret for Dashboard Worker.**
- [ ] **Step 9: Test dashboard asset loading/login via Worker hostname.**
- [ ] **Step 10: Update Bridge server public URLs (if supported by release).**
- [ ] **Step 11: Commit Worker setup.**

### Task 4: Android Gateway & Jio SIM (Phase D & E)

**Files:**
- Modify: (Samsung device settings)

**Interfaces:**
- Consumes: `bridge-api.nego-market.workers.dev` (Public API URL).
- Produces: Successful SMS transmission and pairing confirmation.

- [ ] **Step 1: Select and install compatible Bridge Android Gateway APK.**
- [ ] **Step 2: Configure Samsung battery/background usage settings.**
- [ ] **Step 3: Confirm Jio SIM active and SMS function.**
- [ ] **Step 4: Generate pairing QR code from dashboard.**
- [ ] **Step 5: Pair Samsung device using the QR code.**
- [ ] **Step 6: Verify device status in the dashboard.**
- [ ] **Step 7: Send and confirm a test SMS via the dashboard interface.**
- [ ] **Step 8: Commit Android/Jio setup.**

### Task 5: Application Integration (Phase E)

**Files:**
- Modify: Node.js backend code, React frontend configuration.

**Interfaces:**
- Consumes: `bridge-api.nego-market.workers.dev` (Public API URL) and a server-side API Key.
- Produces: Functioning application flow (React $\rightarrow$ Node $\rightarrow$ Bridge API).

- [ ] **Step 1: Create and securely store Bridge API Key on Node.js server.**
- [ ] **Step 2: Update Node.js backend to use `BRIDGE_API_BASE_URL`.**
- [ ] **Step 3: Implement authenticated API call using documented endpoint/payload.**
- [ ] **Step 4: Verify error handling and retry logic.**
- [ ] **Step 5: Ensure MSG91 integration remains available for compliant traffic.**
- [ ] **Step 6: Commit integration.**