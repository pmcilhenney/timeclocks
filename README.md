# Monthly Image Redirect Worker

This project now serves a single Cloudflare Worker endpoint at `/monthly-image`. It checks the current date against a fixed schedule and returns a `302` redirect to the currently active monthly image.

## Cloudflare deployment

Deploy it as a plain Cloudflare Worker using [wrangler.toml](/Users/patrickmcilhenney/Documents/Timeclock_Selector/wrangler.toml#L1).

Install dependencies and log into Cloudflare if needed:

```bash
npm install
npx wrangler login
```

Then deploy:

```bash
npm run deploy
```

## Endpoint

- `GET /monthly-image`

Example:

```text
https://your-worker-domain.example/monthly-image
```

The worker responds with a `302` redirect to one of these images based on the current UTC date:

- `2026-04-22` → `May.png`
- `2026-05-20` → `June.png`
- `2026-06-24` → `July.png`
- `2026-07-22` → `August.png`
- `2026-08-19` → `September.png`
- `2026-09-23` → `October.png`
- `2026-10-21` → `November.png`
- `2026-11-11` → `December.png`

## Run locally

```bash
npx wrangler dev
```

Then open `http://localhost:8787/monthly-image`.
