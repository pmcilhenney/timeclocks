# GCEMS Aladtec landing page

The `timeclocks` Worker serves the staff landing page at `/` and `/landing`.

## Monthly CEU classes

Update `monthly-training.mjs` and the matching JPEGs in `training-assets/monthly-training/`
when dates or artwork change. The landing page shows all remaining classes in the next
scheduled month. Each card stays visible through its class date in America/New_York,
then drops off at midnight Eastern. The next month appears once the current group's
last class is over; after the final listed course, only the registration link remains.

`GET /monthly-image` is a backward-compatible, uncached redirect to the first visible
poster (or returns 204 when no class remains). The versioned poster paths are served
by Workers Static Assets, not by R2.

Run `node --test *.test.mjs`, then `npm run dev` to preview `/landing`. Deploy from the
verified `main` commit with `npm run deploy` when authenticated to the right account.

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
