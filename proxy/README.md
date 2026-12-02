# EMI Reminder Smart Import Proxy

Minimal Cloudflare Worker proxy for optional Smart import column mapping.

## Privacy & Security
- Holds `GEMINI_API_KEY` as a Wrangler secret (`wrangler secret put GEMINI_API_KEY`)—never in the mobile app bundle.
- Logs **no** request bodies.
- Enforces `sample_rows.length <= 5` and per-install daily rate limiting via `X-Install-Id` + Cloudflare KV.

## Deploy
```bash
cd proxy
npx wrangler secret put GEMINI_API_KEY
npx wrangler deploy
```
Set `EXPO_PUBLIC_SMART_IMPORT_PROXY_URL` to your deployed `https://...workers.dev` URL, or paste a personal API key in the app's Settings screen.
