# GCEMS Academy Timeclock Selector

This project provides a Cloudflare Worker plus static-assets landing page for managed iPads. Users choose whether they are at `EMS Academy: Clayton` or `Offsite`, the Worker updates Jamf mobile device extension attribute `#20`, waits for the expected Jamf smart-group state and optional configuration profile state, and then redirects to the GCEMS timeclock kiosk.

## Cloudflare deployment

This should not be deployed as an assets-only project. The Jamf secret must stay server-side, so deploy it as a Worker with static assets using [wrangler.toml](/Users/patrickmcilhenney/Documents/Timeclock_Selector/wrangler.toml#L1).

Install dependencies and log into Cloudflare if needed:

```bash
npm install
npx wrangler login
```

Set the Jamf secret as a Worker secret:

```bash
npx wrangler secret put JAMF_CLIENT_SECRET
```

If your Jamf tenant rejects the Classic mobile-device `PUT` when using client credentials, set a Jamf service account instead and the app will use that token flow for all Jamf calls:

```bash
npx wrangler secret put JAMF_USERNAME
npx wrangler secret put JAMF_PASSWORD
```

Then deploy:

```bash
npm run deploy
```

You can also set `JAMF_BASE_URL` as either a Worker secret or a normal variable in Cloudflare. The published logo now lives in [public/logo.png](/Users/patrickmcilhenney/Documents/Timeclock_Selector/public/logo.png).

## Environment variables

Copy [`.env.example`](/Users/patrickmcilhenney/Documents/Timeclock_Selector/.env.example) into local development if you want to keep using the Node server, or mirror the same values into Cloudflare Worker vars/secrets:

- `JAMF_CLIENT_SECRET`: the Jamf API client secret for client ID `ca51239e-a181-437d-b0ca-1f402eb939c7`
- `JAMF_USERNAME` / `JAMF_PASSWORD`: optional Jamf service-account credentials; if set, the app uses user-token auth instead of client credentials
- `JAMF_BASE_URL`: your Jamf Pro URL, for example `https://your-instance.jamfcloud.com`
- `JAMF_CLAYTON_SMART_GROUP_NAME`: defaults to `Academy iPads`
- `JAMF_OFFSITE_SMART_GROUP_NAME`: defaults to `No_Kronos`

Optional overrides:

- `JAMF_REQUIRED_PROFILE_NAMES_CLAYTON` / `JAMF_REQUIRED_PROFILE_NAMES_OFFSITE`: comma-separated configuration profile names to verify after the smart-group change if you want an extra installed-profile check
- `JAMF_REQUIRED_PROFILE_IDENTIFIERS_CLAYTON` / `JAMF_REQUIRED_PROFILE_IDENTIFIERS_OFFSITE`: comma-separated payload/profile identifiers if you prefer matching by identifier instead of display name
- `TIMECLOCK_URL`: defaults to `https://kiosk-secure4.aladtec.com/gcems/kiosk`
- `JAMF_EXTENSION_ATTRIBUTE_ID`: defaults to `20`
- `JAMF_PROFILE_POLL_TIMEOUT_MS`: defaults to `180000`
- `JAMF_PROFILE_POLL_INTERVAL_MS`: defaults to `5000`

## How the web clip should launch

The app expects the iPad serial number to be present in the launch URL. Supported query-string examples:

- `https://your-host.example/?sn=C39ABCDE123`
- `https://your-host.example/?serialNumber=C39ABCDE123`

The client also tries to detect a serial number from the last path segment if Jamf injects it there instead.

## Run locally

```bash
JAMF_BASE_URL=https://your-instance.jamfcloud.com \
JAMF_CLIENT_SECRET=your-secret \
node server.js
```

Then open [http://localhost:3000](http://localhost:3000).
