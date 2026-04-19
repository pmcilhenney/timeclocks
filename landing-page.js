import { DIRECTORY_DATA, escapeHtml } from "./directory-page.js";

const EXTERNAL_LINKS = {
  monthlyTraining: "https://register.gcemstrainingacademy.org",
  refresherTraining: "https://register.gcemstrainingacademy.org",
  email: "https://login.microsoftonline.com/",
  countyGuide:
    "https://www.gloucestercountynj.gov/DocumentCenter/View/9131/2023-Stigma-Free-Guide?bidId=",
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
      --navy: #0f2744;
      --navy-deep: #091a30;
      --blue: #1f5ea7;
      --blue-soft: #e8f1fb;
      --ink: #182433;
      --muted: #5f6c7a;
      --line: #d4dfeb;
      --paper: #ffffff;
      --mist: #f3f7fc;
      --gold: #d4aa4e;
      --success: #1a7a45;
      --cancel: #b94141;
      --shadow: 0 18px 42px rgba(9, 26, 48, 0.12);
      --radius: 22px;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: Arial, Helvetica, sans-serif;
      color: var(--ink);
      background:
        radial-gradient(circle at top right, rgba(212,170,78,0.12), transparent 24%),
        linear-gradient(180deg, #f6f9fd 0%, #eef4fb 100%);
    }
    a { color: inherit; }
    .page {
      max-width: 1260px;
      margin: 0 auto;
      padding: 18px;
    }
    .hero {
      background: linear-gradient(135deg, var(--navy-deep) 0%, var(--navy) 46%, #245c9d 100%);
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
      font-size: 16px;
      line-height: 1.68;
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
      background: rgba(255,255,255,0.98);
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
      background: linear-gradient(180deg, #ffffff 0%, #f8fbff 100%);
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
      background: linear-gradient(180deg, #f8fbff 0%, #eef4fb 100%);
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
      background: linear-gradient(180deg, #ffffff 0%, #f8fbff 100%);
      display: flex;
      flex-direction: column;
      min-height: 230px;
    }
    .card-kicker {
      margin: 0 0 8px;
      color: var(--blue);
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
      border-radius: 10px;
      font-weight: bold;
      font-size: 14px;
      background: var(--blue);
      color: #fff;
    }
    .button.secondary {
      background: var(--blue-soft);
      color: var(--navy);
      border: 1px solid var(--line);
    }
    .feature-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 18px;
      padding: 20px;
      align-items: stretch;
    }
    .feature-panel {
      border: 1px solid var(--line);
      border-radius: 20px;
      overflow: hidden;
      background: linear-gradient(180deg, #ffffff 0%, #f9fbff 100%);
    }
    .feature-panel.media img {
      display: block;
      width: 100%;
      height: 100%;
      min-height: 320px;
      object-fit: cover;
      background: #e6eef8;
    }
    .feature-copy {
      padding: 22px;
    }
    .feature-copy h3 {
      margin: 0 0 10px;
      font-size: 30px;
      color: var(--navy);
      line-height: 1.04;
      letter-spacing: -0.04em;
    }
    .feature-copy p {
      margin: 0 0 14px;
      color: var(--muted);
      line-height: 1.65;
    }
    .detail-list {
      list-style: none;
      padding: 0;
      margin: 0;
    }
    .detail-list li {
      position: relative;
      padding-left: 18px;
      margin: 0 0 10px;
      line-height: 1.58;
      color: var(--ink);
    }
    .detail-list li::before {
      content: "";
      position: absolute;
      left: 0;
      top: 9px;
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--gold);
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
    .footer-note {
      padding: 0 20px 20px;
      color: var(--muted);
      font-size: 13px;
      line-height: 1.56;
    }
    @media (max-width: 1120px) {
      .hero-grid,
      .feature-grid,
      .action-grid,
      .events-grid {
        grid-template-columns: 1fr;
      }
    }
    @media (max-width: 720px) {
      .page { padding: 10px; }
      .hero-grid,
      .action-grid,
      .feature-grid,
      .events-grid,
      .directory-frame { padding: 16px; }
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
            Daily-use links, the current class image, upcoming scheduled items, and the contact directory are organized here so crews can move quickly without digging through multiple systems.
          </p>
          <div class="meta-row">
            <div class="meta-pill" id="liveClock">Loading Eastern time...</div>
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
          <h2>Current Training Window</h2>
          <p>The class image stays current on its own. When registration is active, the action stays one tap away.</p>
        </div>
        <div class="feature-grid">
          <div class="feature-panel media">
            <img src="${monthlyImageUrl}" alt="Current monthly class image" />
          </div>
          <div class="feature-panel">
            <div class="feature-copy">
              <h3>Monthly Class View</h3>
              <p>
                The current class graphic updates with the existing monthly cycle, so the page stays current without hand-editing the visual every month.
              </p>
              <ul class="detail-list">
                <li>Board build time: <span id="buildTime">${escapeHtml(
                  now.toLocaleString("en-US", {
                    timeZone: "America/New_York",
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  }),
                )}</span> Eastern</li>
                <li>The active image above is the current visual reference for the month.</li>
                <li>Registration stays one tap away when crews need it.</li>
              </ul>
              <div class="card-actions">
                <a class="button" href="${EXTERNAL_LINKS.monthlyTraining}" target="_blank" rel="noopener">Register for Monthly Class</a>
                <a class="button secondary" href="${monthlyImageUrl}" target="_blank" rel="noopener">Open Current Image</a>
              </div>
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
        <div class="footer-note">
          If your browser blocks the embedded directory, open it directly:
          <a href="${directoryUrl}" target="_blank" rel="noopener">${directoryUrl}</a>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="section-card">
        <div class="section-head">
          <h2>Reference</h2>
          <p>Resources that belong on the board but are used less often than the primary shift links.</p>
        </div>
        <div class="action-grid">
          <div class="action-card">
            <p class="card-kicker">Reference</p>
            <h3>County Resource Guide</h3>
            <p>Open the Gloucester County mental health and substance abuse guide in a new tab.</p>
            <div class="card-actions">
              <a class="button" href="${EXTERNAL_LINKS.countyGuide}" target="_blank" rel="noopener">Open Guide</a>
            </div>
          </div>
          <div class="action-card">
            <p class="card-kicker">Directory</p>
            <h3>Standalone Contact View</h3>
            <p>Use the full directory outside the embedded frame when you want a larger working view.</p>
            <div class="card-actions">
              <a class="button" href="${directoryUrl}" target="_blank" rel="noopener">Open Directory</a>
            </div>
          </div>
          <div class="action-card">
            <p class="card-kicker">Calendar</p>
            <h3>Schedule View</h3>
            <p>Open the upcoming events list in a separate page when you want a cleaner schedule-only view.</p>
            <div class="card-actions">
              <a class="button" href="${origin}/events" target="_blank" rel="noopener">Open Schedule</a>
            </div>
          </div>
          <div class="action-card">
            <p class="card-kicker">Media</p>
            <h3>Current Class Graphic</h3>
            <p>Open the image endpoint directly if you need the active training graphic on its own.</p>
            <div class="card-actions">
              <a class="button" href="${monthlyImageUrl}" target="_blank" rel="noopener">Open Image</a>
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>

  <script>
    const liveClock = document.getElementById("liveClock");

    function formatEastern(date) {
      return new Intl.DateTimeFormat("en-US", {
        timeZone: "America/New_York",
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }).format(date);
    }

    function updateClock() {
      liveClock.textContent = "Eastern time: " + formatEastern(new Date());
    }

    updateClock();
    window.setInterval(updateClock, 30000);
  </script>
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
