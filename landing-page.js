import { DIRECTORY_DATA, escapeHtml } from "./directory-page.js";

const EXTERNAL_LINKS = {
  monthlyTraining: "https://register.gcemstrainingacademy.org",
  refresherTraining: "https://register.gcemstrainingacademy.org",
  email: "https://login.microsoftonline.com/",
  countyGuide:
    "https://www.gloucestercountynj.gov/DocumentCenter/View/18634/Copy-of-Gloucester_County_Seal_Update_v2-3-4",
  ems1Academy: "https://www.ems1academy.com/",
  ems1AcademyLogo:
    "https://lms.cdn.lexipol.com/static/10792/images/sites/ems1_academy/logo.svg",
  emsCharts: "https://zoll.emscharts.com",
  emsChartsLogo:
    "https://zoll.emscharts.com/account/Content/images/zoll-emsCHARTS-restricted.png",
  timeclock: "https://kiosk-secure4.aladtec.com/gcems/kiosk",
};

export function renderLandingPage({
  origin,
  nextImageChangeIso,
  nextImageLabel,
  nowIso,
  events = [],
}) {
  const now = new Date(nowIso);
  const stationCount = DIRECTORY_DATA.filter((item) => item.group === "stations").length;
  const adminCount = DIRECTORY_DATA.filter((item) => item.group === "admin").length;
  const uniqueStations = new Set(
    DIRECTORY_DATA.filter((item) => item.group === "stations").map((item) => item.station),
  ).size;
  const directoryUrl = `${origin}/directory`;
  const monthlyImageUrl = `${origin}/monthly-image`;
  const eventCards = renderEventCards(events);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>GCEMS Operations Board</title>
  <style>
    :root {
      --navy: #16324f;
      --navy-deep: #0c1f33;
      --blue: #0f6c8f;
      --blue-soft: #e6f5fb;
      --teal: #1a8c7a;
      --amber: #d58b2a;
      --rose: #b14a5f;
      --ink: #1b2430;
      --muted: #5d6673;
      --line: #d8dee8;
      --paper: #ffffff;
      --mist: #f7f3ec;
      --gold: #d4aa4e;
      --success: #1a7a45;
      --cancel: #b94141;
      --shadow: 0 18px 42px rgba(12, 31, 51, 0.12);
      --radius: 22px;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: Arial, Helvetica, sans-serif;
      color: var(--ink);
      background:
        radial-gradient(circle at top right, rgba(213,139,42,0.18), transparent 24%),
        radial-gradient(circle at top left, rgba(26,140,122,0.12), transparent 20%),
        linear-gradient(180deg, #fcfaf6 0%, #f3f7fc 54%, #eef7f4 100%);
    }
    a { color: inherit; }
    .page {
      max-width: 1260px;
      margin: 0 auto;
      padding: 18px;
    }
    .hero {
      background:
        radial-gradient(circle at top right, rgba(212,170,78,0.3), transparent 24%),
        linear-gradient(135deg, #102742 0%, #17395b 38%, #116d69 100%);
      color: #fff;
      border-radius: 28px;
      box-shadow: var(--shadow);
      overflow: hidden;
    }
    .hero-image {
      display: block;
      width: 100%;
      height: auto;
      background: rgba(255,255,255,0.06);
    }
    .hero-grid {
      display: grid;
      grid-template-columns: 1.35fr 0.85fr;
      gap: 22px;
      padding: 24px 28px 28px;
      align-items: start;
    }
    .eyebrow {
      margin: 0 0 6px;
      font-size: 12px;
      font-weight: bold;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: rgba(255,255,255,0.7);
    }
    h1 {
      margin: 0 0 10px;
      font-size: clamp(2.2rem, 4vw, 3.7rem);
      line-height: 0.96;
      letter-spacing: -0.05em;
    }
    .hero-copy {
      max-width: 68ch;
      color: rgba(255,255,255,0.9);
      font-size: 17px;
      line-height: 1.7;
      margin: 0;
    }
    .meta-row {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 18px;
    }
    .meta-pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 10px 14px;
      border-radius: 999px;
      background: rgba(255,255,255,0.1);
      border: 1px solid rgba(255,255,255,0.14);
      color: rgba(255,255,255,0.96);
      font-size: 14px;
    }
    .snapshot {
      background: linear-gradient(180deg, rgba(255,255,255,0.98) 0%, #fffaf1 100%);
      color: var(--ink);
      border-radius: 24px;
      padding: 18px;
    }
    .snapshot h2 {
      margin: 0 0 12px;
      color: var(--navy);
      font-size: 18px;
    }
    .snapshot-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 12px;
    }
    .snapshot-card {
      border: 1px solid var(--line);
      border-radius: 16px;
      padding: 14px;
      background: linear-gradient(180deg, #ffffff 0%, #fff8ee 100%);
    }
    .snapshot-label {
      margin: 0 0 8px;
      color: var(--muted);
      font-size: 12px;
      font-weight: bold;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    .snapshot-value {
      margin: 0;
      color: var(--navy);
      font-size: 28px;
      font-weight: bold;
    }
    .snapshot-note {
      margin: 8px 0 0;
      color: var(--muted);
      font-size: 13px;
      line-height: 1.5;
    }
    .section {
      margin-top: 20px;
    }
    .section-card {
      background: var(--paper);
      border: 1px solid var(--line);
      border-radius: var(--radius);
      overflow: hidden;
      box-shadow: var(--shadow);
    }
    .section-head {
      padding: 18px 20px;
      border-bottom: 1px solid var(--line);
      background: linear-gradient(90deg, #fdf7ec 0%, #eef8f5 48%, #eef4fb 100%);
    }
    .section-head h2 {
      margin: 0;
      color: var(--navy);
      font-size: 24px;
      letter-spacing: -0.02em;
    }
    .section-head p {
      margin: 6px 0 0;
      color: var(--muted);
      line-height: 1.58;
    }
    .action-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 16px;
      padding: 20px;
    }
    .action-card {
      border: 1px solid var(--line);
      border-radius: 18px;
      padding: 18px;
      background: linear-gradient(180deg, #ffffff 0%, #fbfcfe 100%);
      display: flex;
      flex-direction: column;
      min-height: 230px;
      box-shadow: 0 10px 26px rgba(12, 31, 51, 0.04);
      transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
    }
    .action-card:hover {
      transform: translateY(-2px);
      border-color: #bfd0e4;
      box-shadow: 0 16px 32px rgba(12, 31, 51, 0.08);
    }
    .card-kicker {
      margin: 0 0 8px;
      color: var(--amber);
      font-size: 12px;
      font-weight: bold;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    .action-card h3 {
      margin: 0 0 10px;
      color: var(--navy);
      font-size: 22px;
      line-height: 1.12;
    }
    .action-card p {
      margin: 0;
      color: var(--muted);
      line-height: 1.58;
      font-size: 14px;
    }
    .card-actions {
      margin-top: auto;
      padding-top: 16px;
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
    }
    .button {
      display: inline-block;
      text-decoration: none;
      padding: 12px 16px;
      border-radius: 12px;
      font-weight: bold;
      font-size: 14px;
      background: linear-gradient(135deg, var(--blue) 0%, var(--teal) 100%);
      color: #fff;
      box-shadow: 0 10px 20px rgba(15, 108, 143, 0.18);
    }
    .button.secondary {
      background: #fff6e7;
      color: var(--navy);
      border: 1px solid #ecd5ad;
      box-shadow: none;
    }
    .training-promo {
      display: grid;
      grid-template-columns: 230px 1fr;
      gap: 16px;
      padding: 16px 20px 20px;
      align-items: center;
    }
    .promo-media {
      border: 1px solid var(--line);
      border-radius: 16px;
      overflow: hidden;
      background: linear-gradient(180deg, #ffffff 0%, #f9fbff 100%);
    }
    .promo-media img {
      display: block;
      width: 100%;
      height: 156px;
      object-fit: cover;
      background: #e6eef8;
    }
    .promo-copy {
      border: 1px solid var(--line);
      border-radius: 16px;
      background: linear-gradient(135deg, #fffdfa 0%, #f5fbf8 100%);
      padding: 16px 18px;
    }
    .promo-copy h3 {
      margin: 0 0 6px;
      font-size: 22px;
      color: var(--navy);
      line-height: 1.08;
      letter-spacing: -0.03em;
    }
    .promo-copy p {
      margin: 0 0 10px;
      color: var(--muted);
      line-height: 1.55;
      font-size: 14px;
    }
    .promo-inline {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin: 0 0 12px;
    }
    .promo-chip {
      display: inline-flex;
      align-items: center;
      padding: 8px 12px;
      border-radius: 999px;
      background: #fff;
      border: 1px solid #e6dcc7;
      color: var(--navy);
      font-size: 13px;
      font-weight: bold;
    }
    .events-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
      padding: 20px;
    }
    .event-card {
      border: 1px solid var(--line);
      border-radius: 18px;
      padding: 16px;
      background: linear-gradient(180deg, #ffffff 0%, #f9fbff 100%);
      min-height: 0;
      box-shadow: 0 10px 24px rgba(12, 31, 51, 0.04);
    }
    .event-card[open] {
      border-color: #c7d7e8;
      box-shadow: 0 10px 24px rgba(12, 31, 51, 0.06);
    }
    .event-card summary {
      list-style: none;
      cursor: pointer;
    }
    .event-card summary::-webkit-details-marker {
      display: none;
    }
    .event-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 10px;
    }
    .event-tag {
      padding: 6px 10px;
      border-radius: 999px;
      background: var(--blue-soft);
      color: var(--navy);
      font-size: 12px;
      font-weight: bold;
    }
    .event-tag.cancelled {
      background: #fde9e9;
      color: var(--cancel);
    }
    .event-card h3 {
      margin: 0 0 10px;
      color: var(--navy);
      font-size: 20px;
      line-height: 1.2;
    }
    .event-line {
      margin: 0 0 8px;
      color: var(--ink);
      font-size: 14px;
      line-height: 1.55;
    }
    .event-line.subtle {
      color: var(--muted);
    }
    .event-inline {
      display: flex;
      flex-wrap: wrap;
      gap: 10px 14px;
      margin: 0;
      color: var(--muted);
      font-size: 13px;
      line-height: 1.5;
    }
    .event-inline span {
      display: inline-flex;
      align-items: center;
    }
    .event-inline strong {
      color: var(--ink);
    }
    .event-body {
      margin-top: 12px;
      padding-top: 12px;
      border-top: 1px solid #e7eef7;
    }
    .event-actions {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
      margin-top: 14px;
    }
    .directory-frame {
      padding: 20px;
    }
    .directory-frame iframe {
      width: 100%;
      height: 720px;
      border: 1px solid var(--line);
      border-radius: 18px;
      background: #f8fbff;
    }
    .resource-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 16px;
      padding: 20px;
    }
    .resource-card {
      border: 1px solid var(--line);
      border-radius: 18px;
      padding: 18px;
      background: linear-gradient(180deg, #ffffff 0%, #fbfcfe 100%);
      display: flex;
      flex-direction: column;
      min-height: 220px;
      box-shadow: 0 10px 24px rgba(12, 31, 51, 0.04);
    }
    .resource-logo {
      height: 52px;
      width: auto;
      max-width: 100%;
      object-fit: contain;
      margin-bottom: 16px;
      align-self: flex-start;
      background: transparent;
    }
    .resource-card h3 {
      margin: 0 0 10px;
      color: var(--navy);
      font-size: 22px;
      line-height: 1.12;
    }
    .resource-card p {
      margin: 0;
      color: var(--muted);
      line-height: 1.58;
      font-size: 14px;
    }
    @media (max-width: 1120px) {
      .hero-grid,
      .action-grid,
      .events-grid,
      .resource-grid {
        grid-template-columns: 1fr;
      }
      .training-promo {
        grid-template-columns: 1fr;
      }
    }
    @media (max-width: 720px) {
      .page { padding: 10px; }
      .hero-grid,
      .action-grid,
      .events-grid,
      .directory-frame,
      .resource-grid,
      .training-promo { padding: 16px; }
      .snapshot-grid { grid-template-columns: 1fr; }
      .directory-frame iframe { height: 900px; }
    }
  </style>
</head>
<body>
  <div class="page">
    <section class="hero">
      <img class="hero-image" src="https://www.gc-ems.com/images/main.png" alt="Gloucester County EMS header" />
      <div class="hero-grid">
        <div>
          <p class="eyebrow">Gloucester County EMS</p>
          <h1>Operations Board</h1>
          <p class="hero-copy">
            The core systems crews use most are surfaced here in one place, with a live schedule view, the current class promotion, and a searchable directory built for fast use during the workday.
          </p>
          <div class="meta-row">
            <div class="meta-pill">Eastern time: ${escapeHtml(
              now.toLocaleString("en-US", {
                timeZone: "America/New_York",
                weekday: "short",
                month: "short",
                day: "numeric",
                year: "numeric",
                hour: "numeric",
                minute: "2-digit",
              }),
            )}</div>
            <div class="meta-pill">Stations and units: ${stationCount}</div>
            <div class="meta-pill">Admin contacts: ${adminCount}</div>
            <div class="meta-pill">Posts represented: ${uniqueStations}</div>
          </div>
        </div>
        <aside class="snapshot">
          <h2>At a Glance</h2>
          <div class="snapshot-grid">
            <div class="snapshot-card">
              <p class="snapshot-label">Upcoming Events</p>
              <p class="snapshot-value">${events.length}</p>
              <p class="snapshot-note">The schedule below highlights the next items on the calendar.</p>
            </div>
            <div class="snapshot-card">
              <p class="snapshot-label">Current Month</p>
              <p class="snapshot-value">${escapeHtml(now.toLocaleString("en-US", { timeZone: "America/New_York", month: "long" }))}</p>
              <p class="snapshot-note">The class image below updates as the schedule rolls forward.</p>
            </div>
            <div class="snapshot-card">
              <p class="snapshot-label">Directory</p>
              <p class="snapshot-value">Ready</p>
              <p class="snapshot-note">Search, map, and phone access are available below.</p>
            </div>
          </div>
        </aside>
      </div>
    </section>

    <section class="section">
      <div class="section-card">
        <div class="section-head">
          <h2>Quick Access</h2>
          <p>Each card below is built to be used directly. The action button is the primary path; secondary links stay available where they help.</p>
        </div>
        <div class="action-grid">
          <div class="action-card">
            <p class="card-kicker">Training</p>
            <h3>Monthly CEU Class</h3>
            <p>Use the current registration page for the in-person monthly class cycle tied to the active board image.</p>
            <div class="card-actions">
              <a class="button" href="${EXTERNAL_LINKS.monthlyTraining}" target="_blank" rel="noopener">Open Registration</a>
            </div>
          </div>
          <div class="action-card">
            <p class="card-kicker">Training</p>
            <h3>EMT Refresher</h3>
            <p>Go straight to refresher registration instead of navigating through the academy site.</p>
            <div class="card-actions">
              <a class="button" href="${EXTERNAL_LINKS.refresherTraining}" target="_blank" rel="noopener">Open Refresher</a>
            </div>
          </div>
          <div class="action-card">
            <p class="card-kicker">Operations</p>
            <h3>Timeclock Kiosk</h3>
            <p>Open the GCEMS kiosk endpoint used for timeclock access in Aladtec.</p>
            <div class="card-actions">
              <a class="button" href="${EXTERNAL_LINKS.timeclock}" target="_blank" rel="noopener">Open Kiosk</a>
            </div>
          </div>
          <div class="action-card">
            <p class="card-kicker">Systems</p>
            <h3>County Email</h3>
            <p>Launch Microsoft sign-in for county email and routine follow-up.</p>
            <div class="card-actions">
              <a class="button" href="${EXTERNAL_LINKS.email}" target="_blank" rel="noopener">Open Email</a>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="section-card">
        <div class="section-head">
          <h2>Current Monthly Class</h2>
          <p>The current class image stays in sync with the monthly cycle while registration remains one click away.</p>
        </div>
        <div class="training-promo">
          <div class="promo-media">
            <img src="${monthlyImageUrl}" alt="Current monthly class image" />
          </div>
          <div class="promo-copy">
              <h3>Current Class Spotlight</h3>
              <p>
                A compact view of the active monthly class promotion with direct access to the current registration page.
              </p>
              <div class="promo-inline">
                <span class="promo-chip">Updated ${escapeHtml(
                  now.toLocaleString("en-US", {
                    timeZone: "America/New_York",
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  }),
                )} ET</span>
                <span class="promo-chip">Current monthly cycle</span>
              </div>
              <div class="card-actions">
                <a class="button" href="${EXTERNAL_LINKS.monthlyTraining}" target="_blank" rel="noopener">Register for Monthly Class</a>
                <a class="button secondary" href="${monthlyImageUrl}" target="_blank" rel="noopener">View Graphic</a>
              </div>
          </div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="section-card">
        <div class="section-head">
          <h2>Upcoming Events</h2>
          <p>The next scheduled items are shown here with the essentials up front. Open a card when you want the full details.</p>
        </div>
        <div class="events-grid">
          ${eventCards}
        </div>
      </div>
    </section>

    <section class="section">
      <div class="section-card">
        <div class="section-head">
          <h2>Station Directory</h2>
          <p>Search by station, town, role, unit, or phone number. Open maps directly from the directory and tap phone numbers on mobile devices.</p>
        </div>
        <div class="directory-frame">
          <iframe src="${directoryUrl}" title="GCEMS interactive directory"></iframe>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="section-card">
        <div class="section-head">
          <h2>Reference Links</h2>
          <p>Frequently used systems and county materials that crews may need during routine operations and training.</p>
        </div>
        <div class="resource-grid">
          <div class="resource-card">
            <p class="card-kicker">Reference</p>
            <h3>County Resource Guide</h3>
            <p>Open the Gloucester County resource guide and county reference material in a new tab.</p>
            <div class="card-actions">
              <a class="button" href="${EXTERNAL_LINKS.countyGuide}" target="_blank" rel="noopener">Open Guide</a>
            </div>
          </div>
          <div class="resource-card">
            <img class="resource-logo" src="${EXTERNAL_LINKS.ems1AcademyLogo}" alt="EMS1 Academy logo" />
            <h3>EMS1 Academy</h3>
            <p>Access continuing education coursework, assignments, and academy training content.</p>
            <div class="card-actions">
              <a class="button" href="${EXTERNAL_LINKS.ems1Academy}" target="_blank" rel="noopener">Open EMS1 Academy</a>
            </div>
          </div>
          <div class="resource-card">
            <img class="resource-logo" src="${EXTERNAL_LINKS.emsChartsLogo}" alt="EMS Charts logo" />
            <h3>EMS Charts</h3>
            <p>Open EMS Charts for documentation, chart review, and patient care reporting workflows.</p>
            <div class="card-actions">
              <a class="button" href="${EXTERNAL_LINKS.emsCharts}" target="_blank" rel="noopener">Open EMS Charts</a>
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>

</body>
</html>`;
}

function renderEventCards(events) {
  if (!events.length) {
    return `<div class="event-card" style="grid-column: 1 / -1; min-height: 0;">
      <div class="event-meta"><span class="event-tag">Schedule loading</span></div>
      <h3>Upcoming events will appear here</h3>
      <p class="event-line subtle">The board is waiting on the latest calendar response. Core training, directory, and system links remain available while the schedule refreshes.</p>
    </div>`;
  }

  return events
    .map((event) => {
      const statusTag = event.cancelled
        ? `<span class="event-tag cancelled">Cancelled</span>`
        : `<span class="event-tag">${escapeHtml(event.kind)}</span>`;
      const mapLink = event.location
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.location)}`
        : "";
      const registrationAction = event.registrationUrl
        ? `<a class="button" href="${event.registrationUrl}" target="_blank" rel="noopener">Open Registration</a>`
        : "";

      return `<details class="event-card">
        <summary>
          <div class="event-meta">
            <span class="event-tag">${escapeHtml(event.dateLabel)}</span>
            ${statusTag}
          </div>
          <h3>${escapeHtml(event.title)}</h3>
          <p class="event-inline">
            <span><strong>${escapeHtml(event.timeLabel)}</strong></span>
            <span>${escapeHtml(event.location || "Location not listed")}</span>
          </p>
        </summary>
        <div class="event-body">
          <p class="event-line subtle">${escapeHtml(event.descriptionPreview)}</p>
          <div class="event-actions">
          ${registrationAction}
          ${
            mapLink
              ? `<a class="button secondary" href="${mapLink}" target="_blank" rel="noopener">Open Map</a>`
              : ""
          }
          </div>
        </div>
      </details>`;
    })
    .join("");
}
