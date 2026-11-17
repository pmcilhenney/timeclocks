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
- `GET /directory`
- `GET /vehicle-status.json`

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

## Vehicle status email ingest

The Worker includes an Email Routing handler for logistics resource-list submissions. Route the SmarterMail-forwarded Aladtec form email to a Cloudflare Email Routing address, then configure that address to send mail to this Worker.

The handler parses station blocks like:

```text
Station 82-2
Schedules = BLS 13 Woodstown Road 82-2 (Zone 1)
Vehicle = AMB-002
Status = Out of Service
Issues = Scheduled P.M.
```

Parsed records are stored in the existing `STREETVIEW_CACHE` R2 bucket under `vehicle-status/records.json`. The station directory reads those records and shows read-only vehicle chips such as `AMB-002: Out of Service`; tapping a chip opens the station drawer with parsed issue details.

For Cloudflare setup:

1. In Cloudflare Email Routing, create a custom address for the logistics form forwarding target.
2. Set the destination/action for that address to the `timeclocks` Worker.
3. In SmarterMail, forward the completed Aladtec form email to that Cloudflare-routed address.
4. Submit one test form and verify the parsed result at `/vehicle-status.json`, then check `/directory` or the landing-page Station Directory iframe.

## EMS1 Academy assignment email ingest

The same Email Routing handler accepts forwarded EMS1 Academy assignment and reminder emails. It reads the assignment title, assignment link, start date, due date, and reminder text, then stores a single merged record per course in R2. Reminder emails update the existing course instead of creating duplicate cards.

Active assignments appear as compact sub-cards inside the main EMS1 Academy training card. Each sub-card includes the direct assignment button when a link is available. A course stays visible through the end of its Eastern-time due date and is automatically omitted afterward.

Back to the Basics titles are matched against the bundled catalog in `ems1-utils.mjs`. Matching records receive the catalog synopsis and a square course icon stored under `ems1/assets/` in the R2 bucket.

Useful diagnostics:

- `GET /ems1-assignments.json` — active assignments
- `GET /ems1-assignments.json?all=1` — all stored assignments, including expired records
- `GET /ems1-ingest-status.json` — result of the most recent recognized EMS1 email

To test, forward one EMS1 message to the Cloudflare Email Routing address whose action is the `timeclocks` Worker. Then confirm `status: "saved"` at `/ems1-ingest-status.json` and refresh the landing page.
