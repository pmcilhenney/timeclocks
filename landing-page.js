import { DIRECTORY_DATA, escapeHtml } from "./directory-page.js";

const EXTERNAL_LINKS = {
  monthlyTraining: "https://register.gcemstrainingacademy.org",
  refresherTraining: "https://register.gcemstrainingacademy.org",
  email: "https://login.microsoftonline.com/",
  countyGuide:
    "https://www.gloucestercountynj.gov/DocumentCenter/View/9131/2023-Stigma-Free-Guide?bidId=",
  countyGuideLogo:
    "https://www.gloucestercountynj.gov/DocumentCenter/View/18634/Copy-of-Gloucester_County_Seal_Update_v2-3-4",
  ems1Academy: "https://www.ems1academy.com/",
  ems1AcademyLogo:
    "https://lms.cdn.lexipol.com/static/10792/images/sites/ems1_academy/logo.svg",
  emsCharts: "https://zoll.emscharts.com",
  emsChartsLogo:
    "https://zoll.emscharts.com/account/Content/images/zoll-emsCHARTS-restricted.png",
  emailLogo:
    "https://www.gloucestercountynj.gov/DocumentCenter/View/16238/outlook-icon.png",
};

export function renderLandingPage({
  origin,
  nextImageChangeIso,
  nextImageLabel,
  nowIso,
  events = [],
  divertStatus = null,
}) {
  const now = new Date(nowIso);
  const stationCount = DIRECTORY_DATA.filter((item) => item.group === "stations").length;
  const adminCount = DIRECTORY_DATA.filter((item) => item.group === "admin").length;
  const directoryUrl = `${origin}/directory`;
  const monthlyImageUrl = `${origin}/monthly-image`;
  const refresherIconUrl = `${origin}/refresher-icon`;
  const eventCards = renderEventCards(events);
  const divertMarkup = renderDivertSection(divertStatus, origin);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Gloucester County EMS</title>
  <style>
    :root {
      --navy: #14365a;
      --navy-deep: #0d2540;
      --blue: #1a5fb4;
      --blue-dark: #12498d;
      --sky: #eef5ff;
      --teal: #15807a;
      --amber: #d39a36;
      --paper: #ffffff;
      --ink: #1f2a36;
      --muted: #5e6977;
      --line: #dbe3ee;
      --sand: #fbf7ef;
      --mist: #f3f7fc;
      --shadow: 0 18px 42px rgba(13, 37, 64, 0.1);
      --radius: 22px;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: Arial, Helvetica, sans-serif;
      color: var(--ink);
      background:
        radial-gradient(circle at top left, rgba(21,128,122,0.12), transparent 24%),
        radial-gradient(circle at top right, rgba(211,154,54,0.15), transparent 22%),
        linear-gradient(180deg, #fbfcfe 0%, #f4f7fb 52%, #f8faf6 100%);
    }
    a { color: inherit; }
    .page {
      max-width: 1280px;
      margin: 0 auto;
      padding: 18px;
    }
    .hero {
      background: linear-gradient(135deg, var(--navy-deep) 0%, var(--navy) 100%);
      border-radius: 28px;
      overflow: hidden;
      box-shadow: var(--shadow);
      border: 1px solid rgba(255,255,255,0.08);
    }
    .hero-image {
      display: block;
      width: 100%;
      height: auto;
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
      background: linear-gradient(90deg, #fbf5ea 0%, #eef6ff 50%, #eef8f6 100%);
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
      line-height: 1.55;
    }
    .quick-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
      padding: 20px;
    }
    .quick-card {
      border: 1px solid var(--line);
      border-radius: 18px;
      background: linear-gradient(180deg, #ffffff 0%, #fbfcff 100%);
      box-shadow: 0 10px 24px rgba(13, 37, 64, 0.05);
      overflow: hidden;
    }
    .quick-card[open] {
      border-color: #c5d6ec;
      box-shadow: 0 14px 28px rgba(13, 37, 64, 0.08);
    }
    .quick-card summary {
      list-style: none;
      cursor: pointer;
      padding: 16px 18px;
    }
    .quick-card summary::-webkit-details-marker {
      display: none;
    }
    .quick-top {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .logo-wrap {
      width: 74px;
      height: 74px;
      flex: 0 0 74px;
      border-radius: 18px;
      background: linear-gradient(135deg, #eef4ff 0%, #f8fbff 100%);
      border: 1px solid #d8e2f0;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 10px;
    }
    .logo-wrap.county {
      background: linear-gradient(135deg, #fff4df 0%, #f9fbff 100%);
    }
    .logo-wrap img {
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
      display: block;
    }
    .quick-copy h3 {
      margin: 0 0 6px;
      color: var(--navy);
      font-size: 20px;
      line-height: 1.14;
    }
    .quick-copy p {
      margin: 0;
      color: var(--muted);
      font-size: 14px;
      line-height: 1.55;
    }
    .quick-body {
      border-top: 1px solid #e9eef5;
      padding: 14px 18px 18px;
    }
    .quick-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 14px;
    }
    .quick-chip {
      display: inline-flex;
      align-items: center;
      border-radius: 999px;
      padding: 7px 11px;
      background: var(--sky);
      color: var(--navy);
      font-size: 12px;
      font-weight: bold;
    }
    .button-row {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .button {
      display: inline-block;
      text-decoration: none;
      padding: 11px 16px;
      border-radius: 12px;
      font-weight: bold;
      font-size: 14px;
      color: #fff;
      background: linear-gradient(135deg, var(--blue) 0%, var(--blue-dark) 100%);
      box-shadow: 0 10px 22px rgba(26, 95, 180, 0.18);
    }
    .button.secondary {
      background: #f4f7fb;
      color: var(--navy);
      border: 1px solid #d4deea;
      box-shadow: none;
    }
    .training-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 18px;
      padding: 20px;
    }
    .training-card {
      border: 1px solid var(--line);
      border-radius: 24px;
      background: linear-gradient(180deg, #ffffff 0%, #fbfcff 100%);
      box-shadow: 0 10px 24px rgba(13, 37, 64, 0.05);
      padding: 18px;
      display: grid;
      grid-template-columns: 108px 1fr;
      gap: 16px;
      align-items: center;
    }
    .training-icon-shell {
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .training-icon {
      display: block;
      width: 96px;
      height: 96px;
      border-radius: 23px;
      object-fit: cover;
      background: linear-gradient(180deg, #edf3fb 0%, #dfeaf8 100%);
      box-shadow:
        inset 0 1px 0 rgba(255,255,255,0.68),
        0 14px 24px rgba(13, 37, 64, 0.14);
      border: 1px solid rgba(20,54,90,0.08);
    }
    .training-body {
      min-width: 0;
    }
    .training-body h3 {
      margin: 0 0 6px;
      color: var(--navy);
      font-size: 21px;
    }
    .training-body p {
      margin: 0;
      color: var(--muted);
      line-height: 1.5;
      font-size: 14px;
    }
    .training-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin: 12px 0 0;
    }
    .training-chip {
      display: inline-flex;
      align-items: center;
      padding: 8px 12px;
      border-radius: 999px;
      background: #eef5ff;
      color: var(--navy);
      font-size: 12px;
      font-weight: bold;
    }
    .training-card.refresher {
      background:
        radial-gradient(circle at top right, rgba(211,154,54,0.16), transparent 28%),
        linear-gradient(180deg, #ffffff 0%, #f8fbff 100%);
    }
    .events-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
      padding: 18px;
    }
    .event-card {
      border: 1px solid var(--line);
      border-radius: 16px;
      background: linear-gradient(180deg, #ffffff 0%, #fbfcff 100%);
      box-shadow: 0 8px 18px rgba(13, 37, 64, 0.04);
      overflow: hidden;
    }
    .event-card[open] {
      border-color: #c8d9ee;
      box-shadow: 0 12px 24px rgba(13, 37, 64, 0.08);
    }
    .event-card summary {
      list-style: none;
      cursor: pointer;
      padding: 12px 14px;
    }
    .event-card summary::-webkit-details-marker {
      display: none;
    }
    .event-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-bottom: 8px;
    }
    .event-tag {
      padding: 5px 9px;
      border-radius: 999px;
      background: #eaf2ff;
      color: var(--navy);
      font-size: 11px;
      font-weight: bold;
    }
    .event-tag.cancelled {
      background: #fde9e9;
      color: #b94141;
    }
    .event-card h3 {
      margin: 0 0 8px;
      color: var(--navy);
      font-size: 17px;
      line-height: 1.22;
    }
    .event-inline {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin: 0;
      color: var(--muted);
      font-size: 13px;
      line-height: 1.45;
    }
    .event-inline strong {
      color: var(--ink);
    }
    .event-body {
      border-top: 1px solid #e8eef6;
      padding: 12px 14px 14px;
    }
    .event-line {
      margin: 0;
      color: var(--muted);
      font-size: 13px;
      line-height: 1.55;
    }
    .event-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 12px;
    }
    .status-shell {
      padding: 18px;
    }
    .status-summary {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-bottom: 14px;
    }
    .status-chip {
      display: inline-flex;
      align-items: center;
      border-radius: 999px;
      padding: 9px 13px;
      background: #edf4ff;
      color: var(--navy);
      font-size: 12px;
      font-weight: bold;
    }
    .status-chip.alert {
      background: #fff1e8;
      color: #9b4d00;
    }
    .status-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
    }
    .status-card {
      border: 1px solid var(--line);
      border-radius: 16px;
      background: linear-gradient(180deg, #ffffff 0%, #fbfcff 100%);
      box-shadow: 0 8px 18px rgba(13, 37, 64, 0.04);
      padding: 14px;
      display: grid;
      grid-template-columns: 72px 1fr;
      gap: 14px;
      align-items: start;
    }
    .status-card.critical {
      border-color: #f1c1c1;
      background: linear-gradient(180deg, #fff8f8 0%, #fffdfd 100%);
    }
    .status-card.warning {
      border-color: #f3d6b0;
      background: linear-gradient(180deg, #fffaf3 0%, #fffefd 100%);
    }
    .status-tone {
      display: inline-flex;
      align-items: center;
      margin-bottom: 8px;
      border-radius: 999px;
      padding: 5px 9px;
      font-size: 11px;
      font-weight: bold;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      background: #e8effa;
      color: var(--navy);
    }
    .status-card.critical .status-tone {
      background: #fce2e2;
      color: #a12626;
    }
    .status-card.warning .status-tone {
      background: #fdebd2;
      color: #9b5b10;
    }
    .status-card h3 {
      margin: 0 0 6px;
      color: var(--navy);
      font-size: 16px;
      line-height: 1.28;
    }
    .status-logo {
      width: 72px;
      height: 72px;
      border-radius: 18px;
      background: linear-gradient(180deg, #ffffff 0%, #f6f9fd 100%);
      border: 1px solid #d9e4f0;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 8px;
      overflow: hidden;
    }
    .status-logo img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      display: block;
    }
    .status-copy {
      min-width: 0;
    }
    .status-line {
      margin: 0;
      color: var(--muted);
      font-size: 13px;
      line-height: 1.5;
    }
    .status-line strong {
      color: var(--ink);
    }
    .directory-frame {
      padding: 20px;
    }
    .directory-frame iframe {
      width: 100%;
      height: 880px;
      border: 1px solid var(--line);
      border-radius: 18px;
      background: #f8fbff;
    }
    @media (max-width: 1120px) {
      .quick-grid,
      .events-grid,
      .status-grid {
        grid-template-columns: 1fr 1fr;
      }
      .training-grid { grid-template-columns: 1fr; }
    }
    @media (max-width: 760px) {
      .page { padding: 10px; }
      .quick-grid,
      .training-grid,
      .events-grid,
      .directory-frame { padding: 16px; }
      .quick-grid,
      .events-grid {
        grid-template-columns: 1fr;
      }
      .status-grid {
        grid-template-columns: 1fr;
      }
      .status-card {
        grid-template-columns: 60px 1fr;
        gap: 12px;
      }
      .status-logo {
        width: 60px;
        height: 60px;
        border-radius: 16px;
      }
      .quick-top {
        align-items: flex-start;
      }
      .directory-frame iframe {
        height: 1120px;
      }
    }
  </style>
</head>
<body>
  <div class="page">
    <section class="hero">
      <img class="hero-image" src="https://www.gc-ems.com/images/main.png" alt="Gloucester County EMS header" />
    </section>

    <section class="section">
      <div class="section-card">
        <div class="section-head">
          <h2>Quick Access</h2>
          <p>Open common systems and reference materials without digging through multiple menus.</p>
        </div>
        <div class="quick-grid">
          <details class="quick-card">
            <summary>
              <div class="quick-top">
                <div class="logo-wrap county">
                  <img src="${EXTERNAL_LINKS.countyGuideLogo}" alt="County seal" />
                </div>
                <div class="quick-copy">
                  <h3>Mental Health and Substance Abuse Guide</h3>
                  <p>County reference material for crisis support, behavioral health, and substance abuse resources.</p>
                </div>
              </div>
            </summary>
            <div class="quick-body">
              <div class="quick-meta">
                <span class="quick-chip">County Resource Guide</span>
                <span class="quick-chip">Reference PDF</span>
              </div>
              <div class="button-row">
                <a class="button" href="${EXTERNAL_LINKS.countyGuide}" target="_blank" rel="noopener">Open Guide</a>
              </div>
            </div>
          </details>

          <details class="quick-card">
            <summary>
              <div class="quick-top">
                <div class="logo-wrap">
                  <img src="${EXTERNAL_LINKS.ems1AcademyLogo}" alt="EMS1 Academy logo" />
                </div>
                <div class="quick-copy">
                  <h3>EMS1 Academy</h3>
                  <p>Coursework, assignments, and continuing education content for academy and crew training.</p>
                </div>
              </div>
            </summary>
            <div class="quick-body">
              <div class="quick-meta">
                <span class="quick-chip">Education Platform</span>
                <span class="quick-chip">Continuing Education</span>
              </div>
              <div class="button-row">
                <a class="button" href="${EXTERNAL_LINKS.ems1Academy}" target="_blank" rel="noopener">Open EMS1 Academy</a>
              </div>
            </div>
          </details>

          <details class="quick-card">
            <summary>
              <div class="quick-top">
                <div class="logo-wrap">
                  <img src="${EXTERNAL_LINKS.emsChartsLogo}" alt="EMS Charts logo" />
                </div>
                <div class="quick-copy">
                  <h3>EMS Charts</h3>
                  <p>Documentation, chart review, and reporting access for daily patient care workflows.</p>
                </div>
              </div>
            </summary>
            <div class="quick-body">
              <div class="quick-meta">
                <span class="quick-chip">Charting</span>
                <span class="quick-chip">Reporting</span>
              </div>
              <div class="button-row">
                <a class="button" href="${EXTERNAL_LINKS.emsCharts}" target="_blank" rel="noopener">Open EMS Charts</a>
              </div>
            </div>
          </details>

          <details class="quick-card">
            <summary>
              <div class="quick-top">
                <div class="logo-wrap">
                  <img src="${EXTERNAL_LINKS.emailLogo}" alt="County Email logo" />
                </div>
                <div class="quick-copy">
                  <h3>County Email</h3>
                  <p>Direct access to Microsoft sign-in for county email, notices, and routine follow-up.</p>
                </div>
              </div>
            </summary>
            <div class="quick-body">
              <div class="quick-meta">
                <span class="quick-chip">Microsoft 365</span>
                <span class="quick-chip">County Communications</span>
              </div>
              <div class="button-row">
                <a class="button" href="${EXTERNAL_LINKS.email}" target="_blank" rel="noopener">Open Email</a>
              </div>
            </div>
          </details>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="section-card">
        <div class="section-head">
          <h2>Training</h2>
          <p>Compact app-style shortcuts for the current monthly class cycle and EMT refresher registration.</p>
        </div>
        <div class="training-grid">
          <div class="training-card">
            <div class="training-icon-shell">
              <img class="training-icon" src="${monthlyImageUrl}" alt="Current monthly class image" />
            </div>
            <div class="training-body">
              <h3>Monthly Class</h3>
              <p>The current monthly class image updates automatically while the active registration page stays one tap away.</p>
              <div class="training-meta">
                <span class="training-chip">Updated ${escapeHtml(
                  now.toLocaleString("en-US", {
                    timeZone: "America/New_York",
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  }),
                )}</span>
                <span class="training-chip">${stationCount} units</span>
              </div>
              <div class="button-row" style="margin-top:16px;">
                <a class="button" href="${EXTERNAL_LINKS.monthlyTraining}" target="_blank" rel="noopener">Open Monthly Registration</a>
              </div>
            </div>
          </div>
          <div class="training-card refresher">
            <div class="training-icon-shell">
              <img class="training-icon" src="${refresherIconUrl}" alt="EMT refresher icon" />
            </div>
            <div class="training-body">
              <h3>EMT Refresher</h3>
              <p>Direct access to refresher registration in the same compact app-style layout as the monthly class tile.</p>
              <div class="training-meta">
                <span class="training-chip">Refresher Registration</span>
                <span class="training-chip">${adminCount} admin contacts</span>
              </div>
              <div class="button-row" style="margin-top:16px;">
                <a class="button" href="${EXTERNAL_LINKS.refresherTraining}" target="_blank" rel="noopener">Open EMT Refresher</a>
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
          <p>Compact cards keep the schedule readable up front, with expandable details when crews need more context.</p>
        </div>
        <div class="events-grid">
          ${eventCards}
        </div>
      </div>
    </section>

    <section class="section">
      <div class="section-card">
        <div class="section-head">
          <h2>Hospital Status</h2>
          <p>Live regional divert information is pulled from the NJ emergency department status feed and condensed into an at-a-glance operational view.</p>
        </div>
        ${divertMarkup}
      </div>
    </section>

    <section class="section">
      <div class="section-card">
        <div class="section-head">
          <h2>Station Directory</h2>
          <p>Search by station, town, unit, staff, or phone number. Detail views open inside the directory, while map actions launch directly.</p>
        </div>
        <div class="directory-frame">
          <iframe src="${directoryUrl}" title="GCEMS interactive directory"></iframe>
        </div>
      </div>
    </section>
  </div>
</body>
</html>`;
}

function renderEventCards(events) {
  if (!events.length) {
    return `<div class="event-card" style="grid-column: 1 / -1;">
      <summary style="display:block;padding:14px;">
        <div class="event-meta"><span class="event-tag">Schedule loading</span></div>
        <h3>Upcoming events will appear here</h3>
        <p class="event-inline">The schedule is waiting on the latest calendar refresh.</p>
      </summary>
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
          <p class="event-line">${escapeHtml(event.descriptionPreview)}</p>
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

function renderDivertSection(divertStatus, origin) {
  if (!divertStatus) {
    return `<div class="status-shell">
      <div class="status-summary">
        <span class="status-chip">Hospital status unavailable</span>
      </div>
      <div class="status-grid">
        <article class="status-card">
          <div class="status-tone">Feed</div>
          <h3>Regional status is temporarily unavailable</h3>
          <p class="status-line">The worker could not reach the NJ divert feed on this refresh.</p>
        </article>
      </div>
    </div>`;
  }

  const cards = divertStatus.items
    .map((item) => {
      const toneLabel =
        item.tone === "critical" ? "Active Alert" : item.tone === "warning" ? "Advisory" : "Normal";
      const iconUrl = item.brand
        ? `${origin}/hospital-icon/${encodeURIComponent(item.brand)}`
        : "";
      const logoMarkup = iconUrl
        ? `<div class="status-logo"><img src="${iconUrl}" alt="${escapeHtml(item.facility)} logo" /></div>`
        : `<div class="status-logo" aria-hidden="true"></div>`;

      return `<article class="status-card ${escapeHtml(item.tone)}">
        ${logoMarkup}
        <div class="status-copy">
          <div class="status-tone">${escapeHtml(toneLabel)}</div>
          <h3>${escapeHtml(item.facility)}</h3>
          <p class="status-line"><strong>${escapeHtml(item.county)}</strong> County</p>
          <p class="status-line">${escapeHtml(item.statusLabel)}</p>
          <p class="status-line">${escapeHtml(item.detail)}</p>
        </div>
      </article>`;
    })
    .join("");

  return `<div class="status-shell">
    <div class="status-summary">
      <span class="status-chip">Updated ${escapeHtml(divertStatus.updatedLabel)}</span>
      <span class="status-chip">${escapeHtml(String(divertStatus.facilityCount))} tracked hospitals</span>
      <span class="status-chip ${divertStatus.alertCount ? "alert" : ""}">${escapeHtml(
        String(divertStatus.alertCount),
      )} active alerts</span>
      <span class="status-chip">${escapeHtml(String(divertStatus.normalCount))} normal</span>
    </div>
    <div class="status-grid">${cards}</div>
  </div>`;
}
