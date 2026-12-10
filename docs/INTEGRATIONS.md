# Open-source integrations

## Real OTP — SMS Gateway for Android

The API uses [SMS Gateway for Android](https://github.com/capcom6/android-sms-gateway) (Apache-2.0) for real SMS delivery. No paid SMS provider is required.

### Configure

Set these environment variables on the API process:

```bash
SMS_GATEWAY_URL="http://<android-phone-ip>:8080/message"
SMS_GATEWAY_USERNAME="<username from the app>"
SMS_GATEWAY_PASSWORD="<password from the app>"
```

- **Local mode:** install the app on an Android phone with a SIM, enable **Local Server**, and use the shown device IP/credentials. The API host must be able to reach that IP.
- **Cloud mode:** enable **Cloud Server** in the app and use `https://api.sms-gate.app/3rdparty/v1/message` with the displayed credentials.
- Leave `SMS_GATEWAY_URL` empty to keep the development OTP fallback (`123456`).
- For the `nego-api` scheduled task, put these values in the repo-root **`.env`** (gitignored) and set `OTP_DEV_MODE="false"`. `infrastructure/windows/start-api.ps1` imports that file on every start. Example:

  ```bash
  OTP_DEV_MODE="false"
  SMS_GATEWAY_URL="https://api.sms-gate.app/3rdparty/v1/message"
  SMS_GATEWAY_USERNAME="your-gateway-username"
  SMS_GATEWAY_PASSWORD="your-gateway-password"
  ```

### Behavior

- When configured, the API sends a 6-digit OTP using the gateway's `textMessage` + `phoneNumbers` JSON payload with basic auth, and does **not** return `devCode`.
- The OTP is sent before inserting the request, so a failed dispatch cannot leave an unusable OTP request behind.
- Dispatch failures return `502 sms_dispatch_failed`.
- Verification, hashing, expiry, attempt limits, and token rotation are unchanged.

Verified against a mock gateway: recipient, code payload, and basic-auth header are correct; `devCode` is hidden when configured. A separate startup test using `.env` + `infrastructure/windows/start-api.ps1` also dispatched a real OTP through the configured gateway. Actual handset delivery requires the user's configured gateway/SIM.

## Live maps — Leaflet + OpenStreetMap

`apps/web/src/components/OrderMap.tsx` renders shop, delivery address, and rider markers using **Leaflet** and the public **OpenStreetMap** tile service (attribution included). Rider markers update from realtime location events.

- No API key is required for the current map.
- For production routed ETA/distance, use **OSRM** (open-source) or another routing engine; current distance remains straight-line earthdistance.

## Container release prep

- `Dockerfile` + `infrastructure/docker/start-api.sh` package the NestJS API and PostgreSQL in one self-contained image.
- `infrastructure/containers/api/worker.ts` proxies public traffic to the container.
- `wrangler.api.jsonc` defines the Cloudflare Container and Durable Object binding.

Docker Desktop is installed; deployment happens after its daemon finishes starting.
