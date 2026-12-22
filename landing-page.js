import { formatTrainingDate } from "./monthly-training.mjs";
import { escapeHtml } from "./directory-page.js";

const EXTERNAL_LINKS = {
  monthlyTraining: "https://register.gcemstrainingacademy.org",
  refresherTraining: "https://register.gcemstrainingacademy.org",
  email: "https://outlook.office.com/mail/",
  countyGuide:
    "https://www.gloucestercountynj.gov/DocumentCenter/View/9131/2023-Stigma-Free-Guide?bidId=",
  countyGuideLogo:
    "https://www.gloucestercountynj.gov/DocumentCenter/View/18634/Copy-of-Gloucester_County_Seal_Update_v2-3-4",
  ems1Academy: "https://www.ems1academy.com/",
  emsCharts: "https://zoll.emscharts.com",
  emsChartsLogo:
    "https://zoll.emscharts.com/account/Content/images/zoll-emsCHARTS-restricted.png",
  emailLogo:
    "https://www.gloucestercountynj.gov/DocumentCenter/View/16238/outlook-icon.png",
  itSupport: "https://form.jotform.com/240314537921048",
  njHighways: "https://www.charliesballparks.com/charliez/njhwy/index.htm",
  sdsSheets: "https://records.gcemstrainingacademy.org/sds",
  proPhoenixRms: "https://rms.co.gloucester.nj.us/fire/firelogin.aspx",
};

export function renderLandingPage({
  origin,
  monthlyCourses = [],
  nowIso,
  events = [],
  yearEvents = [],
  contacts = [],
  currentYear = new Date().getFullYear(),
  refresherEvents = [],
  divertStatus = null,
  announcements = [],
  uniformAdvisory = null,
  ems1Assignments = [],
}) {
  const directoryUrl = `${origin}/directory`;
  const refresherIconUrl = `${origin}/refresher-icon`;
  const ems1AcademyLogoUrl = `${origin}/ems1-academy-logo.svg?v=20260518b`;
  const contactsIconUrl = `${origin}/contacts-icon?v=20260421c`;
  const itSupportIconUrl = `${origin}/employee-guide-icon?v=20260423`;
  const njHighwaysIconUrl = `${origin}/nj-highways-icon?v=20260607b`;
  const sdsSheetsIconUrl = `${origin}/sds-sheets-icon?v=20260729`;
  const proPhoenixRmsIconUrl = `${origin}/prophoenix-rms-icon?v=20260812`;
  const employeeDirectoryIconUrl = `${origin}/employee-directory-icon?v=20260622`;
  const employeeDirectoryDataUrl = `${origin}/employee-directory-submissions.json`;
  const contactsDataUrl = `${origin}/contacts-fragment`;
  const poloIconUrl = `${origin}/polo-uniform-icon?v=20260613`;
  const stationDirectoryIconUrl = "https://records.gcemstrainingacademy.org/images/gcems_logo.png";
  const eventCards = renderEventCards(events, currentYear, origin);
  const uniformAdvisoryMarkup = renderUniformAdvisorySection(uniformAdvisory, poloIconUrl);
  const announcementsMarkup = renderAnnouncementsSection(announcements);
  const refresherScheduleMarkup = renderRefresherSchedule(refresherEvents);
  const ems1AssignmentsMarkup = renderEms1Assignments(ems1Assignments, origin, ems1AcademyLogoUrl);
  const divertMarkup = renderDivertSection(divertStatus, origin);
  const hospitalDrawerMarkup = renderHospitalDrawer();
  const hospitalScript = renderHospitalScript(divertStatus, origin);
  const contentDrawerMarkup = renderContentDrawer();
  const contentDrawerScript = renderContentDrawerScript({
    eventsMarkup: renderEventsDrawerMarkup(yearEvents, currentYear),
    employeeDirectoryDataUrl,
    contactsDataUrl,
  });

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
    body.drawer-locked {
      overflow: hidden;
      overscroll-behavior: none;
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
    .uniform-card {
      display: grid;
      grid-template-columns: 96px 1fr;
      gap: 16px;
      align-items: center;
      padding: 18px;
      border-radius: 22px;
      border: 1px solid #c9d7e8;
      background:
        radial-gradient(circle at top right, rgba(21,128,122,0.12), transparent 28%),
        linear-gradient(135deg, #ffffff 0%, #eef7f5 48%, #f7fbff 100%);
      box-shadow: var(--shadow);
    }
    .uniform-icon {
      width: 82px;
      height: 82px;
      border-radius: 20px;
      object-fit: cover;
      object-position: center 22%;
      background: #f8fbff;
      border: 1px solid rgba(20,54,90,0.1);
      box-shadow:
        inset 0 1px 0 rgba(255,255,255,0.8),
        0 14px 24px rgba(13,37,64,0.14);
    }
    .uniform-copy {
      min-width: 0;
    }
    .uniform-copy h2 {
      margin: 0;
      color: var(--navy);
      font-size: 24px;
      line-height: 1.12;
      letter-spacing: -0.02em;
    }
    .uniform-copy p {
      margin: 7px 0 0;
      color: var(--muted);
      line-height: 1.45;
      font-size: 14px;
    }
    .uniform-weather {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 12px;
    }
    .uniform-chip {
      display: inline-flex;
      align-items: center;
      border-radius: 999px;
      padding: 8px 12px;
      background: #ffffff;
      border: 1px solid #d5e3ef;
      color: var(--navy);
      font-size: 12px;
      font-weight: 700;
      box-shadow: 0 6px 12px rgba(13,37,64,0.04);
    }
    .quick-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
      padding: 16px;
    }
    .quick-card {
      border: 1px solid var(--line);
      border-radius: 14px;
      background: linear-gradient(180deg, #ffffff 0%, #fbfcff 100%);
      box-shadow: 0 8px 18px rgba(13, 37, 64, 0.05);
      overflow: hidden;
      transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
    }
    .quick-card[open] {
      border-color: #c5d6ec;
      box-shadow: 0 14px 28px rgba(13, 37, 64, 0.08);
    }
    .quick-card:hover {
      transform: translateY(-2px);
      box-shadow: 0 12px 24px rgba(13, 37, 64, 0.09);
    }
    .quick-card summary {
      list-style: none;
      cursor: pointer;
      padding: 0;
    }
    .quick-card summary::-webkit-details-marker {
      display: none;
    }
    .quick-card.action {
      cursor: pointer;
    }
    .quick-top {
      display: flex;
      align-items: center;
      gap: 10px;
      min-height: 76px;
      padding: 12px;
    }
    .logo-wrap {
      width: 68px;
      height: 68px;
      flex: 0 0 68px;
      border-radius: 16px;
      background: linear-gradient(135deg, #eef4ff 0%, #f8fbff 100%);
      border: 1px solid #d8e2f0;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 9px;
    }
    .logo-wrap.county {
      background: linear-gradient(135deg, #fff4df 0%, #f9fbff 100%);
    }
    .logo-wrap.contacts {
      background: linear-gradient(135deg, #fffdf9 0%, #eef4ff 100%);
      padding: 6px;
    }
    .logo-wrap.contacts img {
      width: 100%;
      height: 100%;
      border-radius: 10px;
      object-fit: cover;
      object-position: center;
      background: linear-gradient(135deg, #ffffff 0%, #eef4ff 100%);
    }
    .logo-wrap.employee-directory {
      background: linear-gradient(135deg, #eaf5ff 0%, #f8fbff 100%);
      padding: 5px;
    }
    .logo-wrap.employee-directory img {
      width: 100%;
      height: 100%;
      border-radius: 13px;
      object-fit: cover;
      object-position: center;
    }
    .logo-wrap.ems1 {
      background: linear-gradient(135deg, #eef4ff 0%, #f8fbff 100%);
      border-color: #d8e2f0;
      padding: 4px;
    }
    .logo-wrap.ems1 img {
      width: 100%;
      height: 100%;
      border-radius: 10px;
      object-fit: cover;
    }
    .logo-wrap img {
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
      display: block;
    }
    .quick-copy h3 {
      margin: 0;
      color: var(--navy);
      font-size: 15px;
      line-height: 1.18;
    }
    .quick-copy p {
      display: none;
    }
    .quick-body {
      border-top: 1px solid #e9eef5;
      padding: 14px 18px 18px;
    }
    .quick-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .quick-action-pill {
      border: 1px solid #cbd8e7;
      border-radius: 999px;
      background: #f6f9fd;
      color: var(--navy);
      cursor: pointer;
      font-size: 12px;
      font-weight: 700;
      padding: 8px 12px;
      transition: transform 0.16s ease, border-color 0.16s ease, background 0.16s ease;
    }
    .quick-action-pill:hover {
      background: #ffffff;
      border-color: #a9bfd9;
      transform: translateY(-1px);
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
      border: 0;
      cursor: pointer;
      font-family: inherit;
      text-decoration: none;
      padding: 11px 16px;
      border-radius: 12px;
      font-weight: bold;
      font-size: 14px;
      color: #fff;
      background: linear-gradient(135deg, var(--blue) 0%, var(--blue-dark) 100%);
      box-shadow: 0 10px 22px rgba(26, 95, 180, 0.18);
      transition: transform 0.16s ease, box-shadow 0.16s ease, filter 0.16s ease;
    }
    .button:hover {
      transform: translateY(-1px);
      box-shadow: 0 14px 28px rgba(26, 95, 180, 0.24);
      filter: saturate(1.04);
    }
    .button.secondary {
      background: #f4f7fb;
      color: var(--navy);
      border: 1px solid #d4deea;
      box-shadow: none;
    }
    .button.secondary:hover {
      box-shadow: 0 10px 22px rgba(13, 37, 64, 0.1);
    }
    .training-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 14px;
      padding: 20px;
    }
    .training-card {
      border: 1px solid var(--line);
      border-radius: 24px;
      background: linear-gradient(180deg, #ffffff 0%, #fbfcff 100%);
      box-shadow: 0 10px 24px rgba(13, 37, 64, 0.05);
      padding: 16px;
      display: grid;
      grid-template-columns: 88px 1fr;
      gap: 14px;
      align-items: center;
      transition: transform 0.18s ease, box-shadow 0.18s ease;
    }
    .training-card:hover {
      transform: translateY(-2px);
      box-shadow: 0 16px 30px rgba(13, 37, 64, 0.1);
    }
    .training-icon-shell {
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .training-icon {
      display: block;
      width: 78px;
      height: 78px;
      border-radius: 19px;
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
      font-size: 20px;
    }
    .training-body p {
      margin: 0;
      color: var(--muted);
      line-height: 1.42;
      font-size: 13px;
    }
    .training-card.monthly-training { grid-template-columns: minmax(0, 1fr); }
    .monthly-training-courses {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 235px), 1fr));
      gap: 15px;
      margin-top: 12px;
    }
    .monthly-training-course { min-width: 0; }
    .monthly-training-course img {
      display: block;
      width: 100%;
      height: auto;
      border-radius: 13px;
      border: 1px solid var(--line);
    }
    .monthly-training-course h4 { margin: 8px 0 4px; color: var(--navy); }
    .training-action-row {
      margin-top: 14px;
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .training-action-row .button,
    .training-details summary {
      width: 190px;
      min-height: 42px;
    }
    .training-details {
      margin-top: 10px;
      border: 0;
      background: transparent;
      overflow: hidden;
    }
    .training-details summary {
      cursor: pointer;
      list-style: none;
      padding: 11px 14px;
      color: #fff;
      font-weight: 700;
      font-size: 14px;
      border-radius: 12px;
      background: linear-gradient(135deg, var(--blue) 0%, var(--blue-dark) 100%);
      display: flex;
      align-items: center;
      justify-content: space-between;
      box-shadow: 0 10px 22px rgba(26, 95, 180, 0.18);
      transition: transform 0.16s ease, box-shadow 0.16s ease;
    }
    .training-details summary:hover {
      transform: translateY(-1px);
      box-shadow: 0 14px 28px rgba(26, 95, 180, 0.24);
    }
    .training-details summary::-webkit-details-marker {
      display: none;
    }
    .training-details-arrow {
      font-size: 16px;
      line-height: 1;
      transition: transform 0.16s ease;
    }
    .training-details[open] .training-details-arrow {
      transform: rotate(180deg);
    }
    .training-details-body {
      padding: 12px 0 0;
      display: grid;
      gap: 10px;
    }
    .training-date-card {
      border: 1px solid #dbe4ef;
      border-radius: 14px;
      background: #fff;
      padding: 12px;
    }
    .training-date-card h4 {
      margin: 0 0 6px;
      color: var(--navy);
      font-size: 15px;
      line-height: 1.3;
    }
    .training-date-card p {
      margin: 0;
      color: var(--muted);
      font-size: 13px;
      line-height: 1.55;
    }
    .announcement-wrap {
      padding: 20px;
      display: grid;
      gap: 18px;
    }
    .announcement-card {
      border: 1px solid var(--line);
      border-radius: 20px;
      background:
        radial-gradient(circle at top right, rgba(26,95,180,0.08), transparent 26%),
        linear-gradient(180deg, #ffffff 0%, #fbfcff 100%);
      box-shadow: 0 12px 28px rgba(13, 37, 64, 0.06);
      overflow: hidden;
      transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease;
    }
    .announcement-card[open] {
      border-color: #c7d9ef;
      box-shadow: 0 16px 30px rgba(13, 37, 64, 0.09);
    }
    .announcement-card:hover {
      transform: translateY(-1px);
      box-shadow: 0 16px 30px rgba(13, 37, 64, 0.09);
    }
    .announcement-card summary {
      list-style: none;
      cursor: pointer;
      padding: 18px;
    }
    .announcement-card summary::-webkit-details-marker {
      display: none;
    }
    .announcement-card summary:hover .announcement-expand {
      background: #e4eefc;
    }
    .announcement-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .announcement-head h3 {
      margin: 0;
      color: var(--navy);
      font-size: 22px;
      line-height: 1.1;
      letter-spacing: -0.02em;
    }
    .announcement-copy {
      margin: 6px 0 0;
      color: var(--muted);
      font-size: 14px;
      line-height: 1.55;
    }
    .announcement-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 12px;
    }
    .announcement-chip {
      display: inline-flex;
      align-items: center;
      border-radius: 999px;
      padding: 8px 12px;
      background: #edf4ff;
      color: var(--navy);
      font-size: 12px;
      font-weight: 700;
      white-space: nowrap;
    }
    .announcement-chip.pinned {
      background: #fff1d7;
      color: #8b5a05;
    }
    .announcement-body {
      border-top: 1px solid #e9eef5;
      padding: 0 18px 18px;
      display: grid;
      gap: 14px;
    }
    .announcement-text {
      margin: 0;
      color: var(--muted);
      line-height: 1.6;
      font-size: 14px;
      white-space: pre-wrap;
    }
    .announcement-expand {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      margin-top: 12px;
      border-radius: 999px;
      padding: 8px 12px;
      background: #edf4ff;
      color: var(--navy);
      font-size: 12px;
      font-weight: 700;
      transition: background 0.16s ease;
    }
    .announcement-player {
      position: relative;
      width: 100%;
      padding-top: 56.25%;
      border-radius: 18px;
      overflow: hidden;
      background: #081a2b;
      box-shadow: inset 0 0 0 1px rgba(255,255,255,0.05);
    }
    .announcement-player.image {
      padding-top: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 220px;
      max-height: min(52vw, 420px);
      padding: 14px;
      background: linear-gradient(180deg, #f7fbff 0%, #edf4ff 100%);
    }
    .announcement-player img {
      display: block;
      width: auto;
      max-width: 100%;
      height: auto;
      max-height: min(48vw, 392px);
      object-fit: contain;
      border-radius: 14px;
      box-shadow: 0 10px 24px rgba(13, 37, 64, 0.12);
      background: #fff;
    }
    .announcement-player iframe {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      border: 0;
      display: block;
    }
    .training-card.refresher {
      background:
        radial-gradient(circle at top right, rgba(211,154,54,0.16), transparent 28%),
        linear-gradient(180deg, #ffffff 0%, #f8fbff 100%);
    }
    .training-card.ems1-card {
      align-items: start;
      background:
        radial-gradient(circle at top right, rgba(26,95,180,0.1), transparent 30%),
        linear-gradient(180deg, #ffffff 0%, #f8fbff 100%);
    }
    .ems1-assignment-list {
      display: grid;
      gap: 10px;
      margin-top: 14px;
    }
    .ems1-assignment-heading {
      margin: 0;
      color: var(--navy);
      font-size: 13px;
      font-weight: 800;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    .ems1-assignment {
      display: grid;
      grid-template-columns: 64px minmax(0, 1fr);
      gap: 12px;
      align-items: center;
      padding: 12px;
      border: 1px solid #d5e1ef;
      border-radius: 18px;
      background: rgba(255,255,255,0.92);
      box-shadow: 0 8px 18px rgba(13,37,64,0.05);
    }
    .ems1-assignment-icon {
      display: block;
      width: 60px;
      height: 60px;
      border-radius: 15px;
      object-fit: cover;
      background: #edf3fb;
      border: 1px solid rgba(20,54,90,0.08);
      box-shadow: 0 9px 18px rgba(13,37,64,0.12);
    }
    .ems1-assignment-copy { min-width: 0; }
    .ems1-assignment-copy h4 {
      margin: 0;
      color: var(--navy);
      font-size: 16px;
      line-height: 1.25;
    }
    .ems1-assignment-description {
      margin-top: 5px !important;
    }
    .ems1-assignment-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 8px;
    }
    .ems1-assignment-chip {
      display: inline-flex;
      align-items: center;
      border-radius: 999px;
      padding: 6px 9px;
      background: #edf4ff;
      color: var(--navy);
      font-size: 11px;
      font-weight: 800;
    }
    .ems1-assignment-chip.reminder {
      background: #fff1d7;
      color: #845600;
    }
    .ems1-assignment .training-action-row { margin-top: 9px; }
    .ems1-assignment .button {
      width: auto;
      min-height: 0;
      padding: 9px 12px;
      font-size: 12px;
    }
    .events-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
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
    .event-card {
      transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
    }
    .event-card:hover {
      transform: translateY(-2px);
      box-shadow: 0 16px 32px rgba(13, 37, 64, 0.1);
    }
    .event-card.action {
      cursor: pointer;
      text-align: left;
    }
    .event-card[open] {
      border-color: #c8d9ee;
      box-shadow: 0 12px 24px rgba(13, 37, 64, 0.08);
    }
    .event-card.happening-now {
      border-color: #f0c96c;
      background: linear-gradient(180deg, #fffdf5 0%, #fff6da 100%);
      box-shadow: 0 14px 30px rgba(203, 157, 48, 0.14);
    }
    .event-card.canceled {
      border-color: #efc3c3;
      background: linear-gradient(180deg, #fffafa 0%, #ffe9e9 100%);
      box-shadow: 0 14px 30px rgba(192, 63, 63, 0.12);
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
    .event-tag.live {
      background: #fff1c9;
      color: #8b5d00;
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
    .status-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-bottom: 14px;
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
    .status-card.normal {
      border-color: #bfe8c8;
      background: linear-gradient(180deg, #f8fff9 0%, #ffffff 100%);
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
    .status-card.normal .status-tone {
      background: #27c05d;
      color: #fff;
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
    .status-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 12px;
    }
    .hospital-card {
      cursor: pointer;
      transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease, background 0.18s ease;
      padding: 10px;
      grid-template-columns: 56px 1fr;
      gap: 10px;
      min-height: 112px;
    }
    .hospital-card:hover,
    .hospital-card:focus-visible {
      transform: translateY(-2px);
      box-shadow: 0 16px 28px rgba(13, 37, 64, 0.1);
      outline: none;
    }
    .status-pill-topline {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 8px;
      flex-wrap: wrap;
    }
    .hospital-card h3 {
      margin: 0 0 4px;
      color: #14365a;
      font-size: 16px;
      line-height: 1.15;
      letter-spacing: -0.01em;
    }
    .hospital-card .status-logo {
      width: 56px;
      height: 56px;
      border-radius: 14px;
    }
    .hospital-card .status-tone {
      margin: 0;
      padding: 5px 9px;
      font-size: 11px;
      letter-spacing: 0.04em;
    }
    .status-tone.normal {
      background: #27c05d;
      color: #fff;
    }
    .status-tone.critical {
      background: #d53a3a;
      color: #fff;
    }
    .status-tone.warning {
      background: #d08924;
      color: #fff;
    }
    .hospital-note {
      margin-top: 4px;
      color: #526273;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .hospital-address {
      margin-top: 4px;
      color: #526273;
      font-size: 12px;
      line-height: 1.35;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .status-inline-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 8px;
      max-width: 100%;
      overflow: hidden;
    }
    .status-inline-chip {
      display: inline-flex;
      align-items: center;
      padding: 5px 9px;
      border-radius: 999px;
      background: #eef5ff;
      color: #14365a;
      font-size: 11px;
      font-weight: 700;
      line-height: 1.2;
      max-width: 100%;
    }
    .status-inline-chip.code {
      background: #e8f6ef;
      color: #17603d;
    }
    .hospital-phone {
      margin-top: 4px;
      font-size: 12px;
      font-weight: 700;
      color: #1f5ea7;
      line-height: 1.35;
    }
    .hospital-phone strong {
      color: #14365a;
    }
    .status-panel-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-bottom: 14px;
    }
    .status-search {
      width: 100%;
      padding: 12px 14px;
      border-radius: 14px;
      border: 1px solid #d6dfeb;
      font: inherit;
      color: var(--ink);
      background: #fff;
    }
    .status-sort {
      width: 100%;
      padding: 12px 14px;
      border-radius: 14px;
      border: 1px solid #d6dfeb;
      font: inherit;
      color: var(--ink);
      background: #fff;
    }
    .overlay {
      position: fixed;
      inset: 0;
      background: rgba(13, 37, 64, 0.42);
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.18s ease;
      z-index: 50;
    }
    .overlay.open {
      opacity: 1;
      pointer-events: auto;
    }
    .drawer {
      position: fixed;
      top: 0;
      right: 0;
      height: 100vh;
      height: 100dvh;
      width: min(460px, 100vw);
      background: #fff;
      box-shadow: -18px 0 38px rgba(13, 37, 64, 0.18);
      transform: translateX(100%);
      transition: transform 0.22s ease;
      z-index: 51;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      overscroll-behavior: contain;
    }
    .drawer.open {
      transform: translateX(0);
    }
    .drawer.frame-open {
      width: min(980px, 100vw);
    }
    .drawer-head {
      padding: 18px;
      background: linear-gradient(135deg, var(--navy-deep) 0%, var(--navy) 100%);
      color: #fff;
      flex: 0 0 auto;
      position: sticky;
      top: 0;
      z-index: 2;
    }
    .drawer-head-top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 14px;
    }
    .drawer-head h2 {
      margin: 0 0 8px;
      font-size: 26px;
      line-height: 1.05;
      letter-spacing: -0.02em;
    }
    .drawer-head p {
      margin: 0;
      color: rgba(255,255,255,0.86);
      line-height: 1.55;
    }
    .close {
      border: 1px solid rgba(255,255,255,0.22);
      background: rgba(255,255,255,0.12);
      color: #fff;
      width: 42px;
      height: 42px;
      border-radius: 12px;
      cursor: pointer;
      font-size: 22px;
      line-height: 1;
    }
    .drawer-body {
      padding: 18px;
      overflow: auto;
      -webkit-overflow-scrolling: touch;
      overscroll-behavior: contain;
      display: grid;
      gap: 16px;
      align-content: start;
      flex: 1 1 auto;
      min-height: 0;
    }
    .drawer-body.embedded {
      padding: 0;
      overflow: hidden;
      display: flex;
      flex: 1 1 auto;
      min-height: 0;
    }
    .drawer-embed-frame {
      display: block;
      flex: 1 1 auto;
      width: 100%;
      height: 100%;
      min-height: 0;
      border: 0;
      background: #fff;
    }
    .drawer-card {
      border: 1px solid var(--line);
      border-radius: 18px;
      padding: 16px;
      background: linear-gradient(180deg, #ffffff 0%, #fbfcff 100%);
      align-self: start;
    }
    .drawer-card h3 {
      margin: 0 0 10px;
      color: var(--navy);
      font-size: 18px;
    }
    .drawer-details {
      display: grid;
      gap: 10px;
      color: var(--muted);
      font-size: 14px;
      line-height: 1.55;
    }
    .drawer-details strong {
      color: var(--ink);
    }
    .drawer-list {
      display: grid;
      gap: 12px;
    }
    .drawer-list-item {
      border: 1px solid var(--line);
      border-radius: 16px;
      padding: 12px;
      background: #fff;
    }
    .drawer-list-item h4 {
      margin: 0 0 6px;
      color: var(--navy);
      font-size: 15px;
    }
    .drawer-list-item p {
      margin: 0;
      color: var(--muted);
      font-size: 13px;
      line-height: 1.5;
    }
    .drawer-native-grid {
      display: grid;
      gap: 12px;
    }
    .drawer-search {
      width: 100%;
      min-height: 46px;
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 10px 12px;
      background: #fff;
      color: var(--ink);
      font: inherit;
    }
    .native-contact-card,
    .native-event-card {
      padding: 14px;
      background: linear-gradient(180deg, #ffffff 0%, #fbfcff 100%);
    }
    .native-contact-head {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      margin-bottom: 12px;
    }
    .native-avatar {
      width: 60px;
      height: 60px;
      flex: 0 0 60px;
      border-radius: 16px;
      border: 1px solid #d8e2f0;
      background: linear-gradient(135deg, #eef4ff 0%, #f8fbff 100%);
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      color: var(--navy);
      font-weight: bold;
      font-size: 22px;
    }
    .native-avatar img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .native-contact-copy {
      min-width: 0;
      display: grid;
      gap: 6px;
    }
    .native-contact-copy h4,
    .native-event-card h4 {
      margin: 0;
      color: var(--navy);
      font-size: 20px;
      line-height: 1.15;
    }
    .native-event-card.happening-now {
      border-color: #f0c96c;
      background: linear-gradient(180deg, #fffdf5 0%, #fff6da 100%);
      box-shadow: 0 14px 30px rgba(203, 157, 48, 0.14);
    }
    .native-event-card.canceled {
      border-color: #efc3c3;
      background: linear-gradient(180deg, #fffafa 0%, #ffe9e9 100%);
      box-shadow: 0 14px 30px rgba(192, 63, 63, 0.12);
    }
    .native-contact-card .button-row,
    .native-event-card .button-row {
      margin-top: 12px;
    }
    .employee-directory-disclaimer {
      display: grid;
      gap: 12px;
    }
    .employee-directory-disclaimer p {
      margin: 0;
      color: var(--muted);
      font-size: 14px;
      line-height: 1.55;
    }
    .employee-key {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      margin-top: 10px;
      color: var(--muted);
      font-size: 12px;
      line-height: 1.35;
    }
    .employee-key span {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      white-space: nowrap;
    }
    .employee-key strong {
      color: var(--ink);
    }
    .employee-key .quick-chip {
      color: var(--navy);
      background: #eef5ff;
    }
    .employee-removal-note {
      display: grid;
      gap: 12px;
    }
    .employee-removal-note p {
      margin: 0;
      color: var(--muted);
      font-size: 14px;
      line-height: 1.55;
    }
    .employee-field-list {
      display: grid;
      gap: 8px;
      margin-top: 12px;
      padding-top: 12px;
      border-top: 1px solid #eef2f7;
      color: var(--muted);
      font-size: 13px;
      line-height: 1.45;
    }
    .employee-field-list strong {
      color: var(--ink);
    }
    .jotform-script-shell {
      width: 100%;
      min-height: 100%;
      background: #fff;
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
      .quick-grid { grid-template-columns: 1fr 1fr; }
      .events-grid,
      .status-grid { grid-template-columns: 1fr 1fr; }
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
      .uniform-card {
        grid-template-columns: 68px 1fr;
        gap: 12px;
        padding: 14px;
      }
      .uniform-icon {
        width: 64px;
        height: 64px;
        border-radius: 16px;
      }
      .uniform-copy h2 {
        font-size: 19px;
      }
      .status-logo {
        width: 60px;
        height: 60px;
        border-radius: 16px;
      }
      .training-grid { grid-template-columns: 1fr; }
      .training-card {
        grid-template-columns: 74px 1fr;
        gap: 12px;
      }
      .announcement-wrap {
        padding: 16px;
      }
      .training-icon {
        width: 68px;
        height: 68px;
        border-radius: 17px;
      }
      .training-action-row .button,
      .training-details summary {
        width: 100%;
      }
      .drawer {
        width: 100vw;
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

    ${uniformAdvisoryMarkup}

    <section class="section">
      <div class="section-card">
        <div class="section-head">
          <h2>Quick Access</h2>
          <p>Common tools and reference links used during the shift.</p>
        </div>
        <div class="quick-grid">
          <article class="quick-card action" tabindex="0" role="button" data-external-url="${EXTERNAL_LINKS.countyGuide}">
            <div class="quick-top">
              <div class="logo-wrap county">
                <img src="${EXTERNAL_LINKS.countyGuideLogo}" alt="County seal" />
              </div>
              <div class="quick-copy">
                <h3>Mental Health and Substance Abuse Guide</h3>
              </div>
            </div>
          </article>

          <article class="quick-card action" tabindex="0" role="button" data-external-url="${EXTERNAL_LINKS.emsCharts}">
            <div class="quick-top">
              <div class="logo-wrap">
                <img src="${EXTERNAL_LINKS.emsChartsLogo}" alt="EMS Charts logo" />
              </div>
              <div class="quick-copy">
                <h3>EMS Charts</h3>
              </div>
            </div>
          </article>

          <article class="quick-card action" tabindex="0" role="button" data-external-url="${EXTERNAL_LINKS.email}">
            <div class="quick-top">
              <div class="logo-wrap">
                <img src="${EXTERNAL_LINKS.emailLogo}" alt="County Email logo" />
              </div>
              <div class="quick-copy">
                <h3>County Email</h3>
              </div>
            </div>
          </article>

          <article class="quick-card action" tabindex="0" role="button" data-drawer-url="${EXTERNAL_LINKS.njHighways}" data-drawer-title="NJ Highways" data-drawer-subtitle="State highways of New Jersey reference.">
            <div class="quick-top">
              <div class="logo-wrap">
                <img src="${njHighwaysIconUrl}" alt="New Jersey highways icon" />
              </div>
              <div class="quick-copy">
                <h3>NJ Highways</h3>
              </div>
            </div>
          </article>

          <article class="quick-card action" tabindex="0" role="button" data-drawer-url="${EXTERNAL_LINKS.sdsSheets}" data-drawer-title="SDS Sheets" data-drawer-subtitle="Safety data sheet records.">
            <div class="quick-top">
              <div class="logo-wrap">
                <img src="${sdsSheetsIconUrl}" alt="SDS Sheets icon" />
              </div>
              <div class="quick-copy">
                <h3>SDS Sheets</h3>
              </div>
            </div>
          </article>

          <article class="quick-card action" tabindex="0" role="button" hidden data-network-gated="prophoenix-rms" data-network-test-url="${EXTERNAL_LINKS.proPhoenixRms}" data-external-url="${EXTERNAL_LINKS.proPhoenixRms}">
            <div class="quick-top">
              <div class="logo-wrap">
                <img src="${proPhoenixRmsIconUrl}" alt="ProPhoenix RMS icon" />
              </div>
              <div class="quick-copy">
                <h3>ProPhoenix RMS Login</h3>
              </div>
            </div>
          </article>

          <article class="quick-card action" tabindex="0" role="button" data-drawer-content="contacts" data-drawer-title="GCEMS Contacts" data-drawer-subtitle="Live browser directory generated from the current contacts feed.">
            <div class="quick-top">
              <div class="logo-wrap contacts">
                <img src="${contactsIconUrl}" alt="GCEMS Contacts icon" />
              </div>
              <div class="quick-copy">
                <h3>GCEMS Contacts</h3>
              </div>
            </div>
          </article>

          <details class="quick-card employee-directory-card">
            <summary>
              <div class="quick-top">
                <div class="logo-wrap employee-directory">
                  <img src="${employeeDirectoryIconUrl}" alt="Employee Directory icon" />
                </div>
                <div class="quick-copy">
                  <h3>Employee Directory</h3>
                </div>
              </div>
            </summary>
            <div class="quick-body">
              <div class="quick-actions">
                <button class="quick-action-pill" type="button" data-employee-directory-action="view">View Directory</button>
                <button class="quick-action-pill" type="button" data-employee-directory-action="add">Add to Directory</button>
              </div>
            </div>
          </details>

          <article class="quick-card action" tabindex="0" role="button" data-drawer-url="${EXTERNAL_LINKS.itSupport}" data-drawer-title="IT Support" data-drawer-subtitle="Submit a support request without leaving this page.">
            <div class="quick-top">
              <div class="logo-wrap">
                <img src="${itSupportIconUrl}" alt="IT Support shortcut" />
              </div>
              <div class="quick-copy">
                <h3>IT Support</h3>
              </div>
            </div>
          </article>
        </div>
      </div>
    </section>

    ${announcementsMarkup}

    <section class="section" id="station-directory-panel">
      <div class="section-card">
        <div class="section-head">
          <h2>Training</h2>
          <p>Register for monthly CEU classes and EMT refreshers from one place.</p>
        </div>
        <div class="training-grid">
          <div class="training-card ems1-card">
            <div class="training-icon-shell">
              <img class="training-icon" src="${ems1AcademyLogoUrl}" alt="EMS1 Academy logo" />
            </div>
            <div class="training-body">
              <h3>EMS1 Academy</h3>
              <div class="button-row training-action-row">
                <a class="button" href="${EXTERNAL_LINKS.ems1Academy}" target="_blank" rel="noopener">Open EMS1 Academy</a>
              </div>
              ${ems1AssignmentsMarkup}
            </div>
          </div>
          <div class="training-card monthly-training">
            <div class="training-body">
              <h3>Upcoming Monthly CEU Classes</h3>
              ${renderMonthlyTraining(monthlyCourses)}
              <div class="button-row training-action-row">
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
              <div class="button-row training-action-row">
                <a class="button" href="${EXTERNAL_LINKS.refresherTraining}" target="_blank" rel="noopener">Register for Refresher</a>
              </div>
              ${refresherScheduleMarkup}
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="section" id="station-directory">
      <div class="section-card">
        <div class="section-head">
          <h2>Upcoming Events</h2>
          <p>See what is coming up next, and open the full calendar when needed.</p>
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
          <p>Live divert information for the hospitals GCEMS crews use most often.</p>
        </div>
        ${divertMarkup}
      </div>
    </section>

    <section class="section">
      <div class="section-card">
        <div class="section-head">
          <h2>Station Directory</h2>
          <p>View station locations, call unit phones, and open each station in Maps.</p>
        </div>
        <div class="directory-frame">
          <iframe src="${directoryUrl}" title="GCEMS interactive directory"></iframe>
        </div>
      </div>
    </section>
  </div>
  ${hospitalDrawerMarkup}
  ${contentDrawerMarkup}
  ${hospitalScript}
  ${contentDrawerScript}
</body>
</html>`;
}

function renderEventCards(events, currentYear, origin) {
  if (!events.length) {
    return `<div class="event-card" style="grid-column: 1 / -1;">
      <summary style="display:block;padding:14px;">
        <div class="event-meta"><span class="event-tag">Schedule loading</span></div>
        <h3>Upcoming events will appear here</h3>
        <p class="event-inline">The schedule is waiting on the latest calendar refresh.</p>
      </summary>
    </div>`;
  }

  const eventMarkup = events.map((event) => {
      const cardClass = event.cancelled ? "canceled" : event.happeningNow ? "happening-now" : "";
      const statusTag = event.cancelled
        ? `<span class="event-tag cancelled">Cancelled</span>`
        : `<span class="event-tag">${escapeHtml(event.kind)}</span>`;
      const happeningNowTag = !event.cancelled && event.happeningNow
        ? `<span class="event-tag live">Happening Now</span>`
        : "";
      const mapLink = event.location
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.location)}`
        : "";
      const registrationAction = event.registrationUrl
        ? `<a class="button" href="${event.registrationUrl}" target="_blank" rel="noopener">Open Registration</a>`
        : "";

      return `<details class="event-card ${cardClass}">
        <summary>
          <div class="event-meta">
            <span class="event-tag">${escapeHtml(event.dateLabel)}</span>
            ${happeningNowTag}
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

  return `${eventMarkup}<button class="event-card action" type="button" data-drawer-content="events" data-drawer-title="${escapeHtml(
    String(currentYear),
  )} Events" data-drawer-subtitle="Every scheduled event for the current calendar year.">
    <div style="padding:12px 14px;">
      <div class="event-meta">
        <span class="event-tag">${escapeHtml(String(currentYear))}</span>
        <span class="event-tag">Calendar</span>
      </div>
      <h3>All ${escapeHtml(String(currentYear))} Events</h3>
      <p class="event-inline">
        <span><strong>Open full schedule</strong></span>
        <span>Load the complete current-year calendar in the drawer.</span>
      </p>
    </div>
  </button>`;
}

function renderContentDrawer() {
  return `<div class="overlay" id="contentOverlay"></div>
  <aside class="drawer" id="contentDrawer" aria-hidden="true">
    <div class="drawer-head">
      <div class="drawer-head-top">
        <div>
          <h2 id="contentDrawerTitle">Directory</h2>
          <p id="contentDrawerSubtitle"></p>
        </div>
        <button class="close" id="contentDrawerClose" aria-label="Close drawer content">×</button>
      </div>
    </div>
    <div class="drawer-body" id="contentDrawerBody"></div>
  </aside>`;
}

function renderContentDrawerScript({ eventsMarkup, employeeDirectoryDataUrl, contactsDataUrl }) {
  const contentByType = JSON.stringify({
    contacts: '<div class="drawer-card"><p>Loading current contacts...</p></div>',
    events: eventsMarkup,
  }).replaceAll("<", "\\u003c");
  return `<script>
    const contentOverlayEl = document.getElementById('contentOverlay');
    const contentDrawerEl = document.getElementById('contentDrawer');
    const contentDrawerTitleEl = document.getElementById('contentDrawerTitle');
    const contentDrawerSubtitleEl = document.getElementById('contentDrawerSubtitle');
    const contentDrawerBodyEl = document.getElementById('contentDrawerBody');
    const contentDrawerCloseEl = document.getElementById('contentDrawerClose');
    const contentDrawerMarkup = ${contentByType};
    const employeeDirectoryDataUrl = ${JSON.stringify(employeeDirectoryDataUrl)};
    const contactsDataUrl = ${JSON.stringify(contactsDataUrl)};
    let employeeDirectoryAgreed = false;
    let employeeDirectoryRecords = null;

    function initializeNetworkGatedLinks() {
      const gatedCards = Array.from(document.querySelectorAll('[data-network-gated][data-network-test-url]'));
      gatedCards.forEach((card) => {
        const testUrl = card.getAttribute('data-network-test-url');
        if (!testUrl) return;

        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timeoutId = controller ? window.setTimeout(() => controller.abort(), 3500) : null;

        fetch(testUrl, {
          method: 'GET',
          mode: 'no-cors',
          cache: 'no-store',
          signal: controller ? controller.signal : undefined,
        })
          .then(() => {
            card.hidden = false;
          })
          .catch(() => {
            card.hidden = true;
          })
          .finally(() => {
            if (timeoutId) window.clearTimeout(timeoutId);
          });
      });
    }

    function openContentDrawer(type, title, subtitle) {
      if (!contentOverlayEl || !contentDrawerEl || !contentDrawerBodyEl) return;
      contentDrawerTitleEl.textContent = title || 'Directory';
      contentDrawerSubtitleEl.textContent = subtitle || '';
      contentDrawerEl.classList.remove('frame-open');
      contentDrawerBodyEl.classList.remove('embedded');
      contentDrawerBodyEl.innerHTML = contentDrawerMarkup[type] || '<div class="drawer-card"><p>No content available.</p></div>';
      contentOverlayEl.classList.add('open');
      contentDrawerEl.classList.add('open');
      contentDrawerEl.setAttribute('aria-hidden', 'false');
      lockPageScroll();
      if (type === 'contacts') loadContactsDrawer();
    }

    async function loadContactsDrawer() {
      try {
        const refreshUrl = contactsDataUrl + (contactsDataUrl.includes('?') ? '&' : '?') + 'refresh=' + Date.now();
        const response = await fetch(refreshUrl, {
          headers: { Accept: 'text/html' },
          cache: 'no-store',
        });
        if (!response.ok) throw new Error('Contacts are unavailable right now.');
        contentDrawerBodyEl.innerHTML = await response.text();
      } catch (error) {
        contentDrawerBodyEl.innerHTML =
          '<div class="drawer-card"><h3>Contacts unavailable</h3><p>' +
          escapeHtmlJs(error && error.message ? error.message : 'Unable to load contacts right now.') +
          '</p></div>';
      }
    }

    function openContentFrame(url, title, subtitle) {
      if (!contentOverlayEl || !contentDrawerEl || !contentDrawerBodyEl || !url) return;
      contentDrawerTitleEl.textContent = title || 'Guide';
      contentDrawerSubtitleEl.textContent = subtitle || '';
      contentDrawerEl.classList.add('frame-open');
      contentDrawerBodyEl.classList.add('embedded');
      contentDrawerBodyEl.innerHTML =
        '<iframe class="drawer-embed-frame" src="' +
        escapeAttributeJs(url) +
        '" title="' +
        escapeAttributeJs(title || 'Embedded guide') +
        '" loading="lazy" allow="geolocation; microphone; camera; fullscreen; payment" allowfullscreen></iframe>';
      contentOverlayEl.classList.add('open');
      contentDrawerEl.classList.add('open');
      contentDrawerEl.setAttribute('aria-hidden', 'false');
      lockPageScroll();
    }

    function closeContentDrawer() {
      if (!contentOverlayEl || !contentDrawerEl) return;
      contentOverlayEl.classList.remove('open');
      contentDrawerEl.classList.remove('open');
      contentDrawerEl.classList.remove('frame-open');
      contentDrawerEl.setAttribute('aria-hidden', 'true');
      unlockPageScrollIfNoDrawer();
    }

    function openEmployeeDirectoryDisclaimer() {
      if (!contentOverlayEl || !contentDrawerEl || !contentDrawerBodyEl) return;
      contentDrawerTitleEl.textContent = 'Employee Directory';
      contentDrawerSubtitleEl.textContent = 'Internal contact information';
      contentDrawerEl.classList.remove('frame-open');
      contentDrawerBodyEl.classList.remove('embedded');
      contentDrawerBodyEl.innerHTML =
        '<div class="drawer-card employee-directory-disclaimer">' +
          '<h3>Appropriate Use</h3>' +
          '<p>This directory is for Gloucester County EMS operational communication only. Contact information should not be copied, shared outside authorized department use, or used for personal, commercial, or non-work purposes.</p>' +
          '<div class="button-row">' +
            '<button class="button" type="button" data-employee-directory-agree="true">I Agree</button>' +
            '<button class="button secondary" type="button" data-employee-directory-cancel="true">Cancel</button>' +
          '</div>' +
        '</div>';
      contentOverlayEl.classList.add('open');
      contentDrawerEl.classList.add('open');
      contentDrawerEl.setAttribute('aria-hidden', 'false');
      lockPageScroll();
    }

    async function openEmployeeDirectoryView() {
      if (!employeeDirectoryAgreed) {
        openEmployeeDirectoryDisclaimer();
        return;
      }

      contentDrawerTitleEl.textContent = 'Employee Directory';
      contentDrawerSubtitleEl.textContent = 'Internal contact information';
      contentDrawerEl.classList.remove('frame-open');
      contentDrawerBodyEl.classList.remove('embedded');
      contentDrawerBodyEl.innerHTML = '<div class="drawer-card"><p>Loading employee directory...</p></div>';
      contentOverlayEl.classList.add('open');
      contentDrawerEl.classList.add('open');
      contentDrawerEl.setAttribute('aria-hidden', 'false');
      lockPageScroll();

      try {
        employeeDirectoryRecords = null;
        const refreshUrl = employeeDirectoryDataUrl + (employeeDirectoryDataUrl.includes('?') ? '&' : '?') + 'refresh=' + Date.now();
        const response = await fetch(refreshUrl, {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || 'Employee directory unavailable');
        employeeDirectoryRecords = Array.isArray(payload.records) ? payload.records : [];
        contentDrawerBodyEl.innerHTML = renderEmployeeDirectoryMarkup(employeeDirectoryRecords);
      } catch (error) {
        contentDrawerBodyEl.innerHTML =
          '<div class="drawer-card"><h3>Directory unavailable</h3><p>' +
          escapeHtmlJs(error && error.message ? error.message : 'Unable to load the directory right now.') +
          '</p></div>';
      }
    }

    function openEmployeeDirectoryAddForm() {
      if (!contentOverlayEl || !contentDrawerEl || !contentDrawerBodyEl) return;
      contentDrawerTitleEl.textContent = 'Add to Directory';
      contentDrawerSubtitleEl.textContent = 'Submit or update employee contact information';
      contentDrawerEl.classList.add('frame-open');
      contentDrawerBodyEl.classList.add('embedded');
      contentDrawerBodyEl.innerHTML = '<div class="jotform-script-shell" id="employeeDirectoryJotform"></div>';
      contentOverlayEl.classList.add('open');
      contentDrawerEl.classList.add('open');
      contentDrawerEl.setAttribute('aria-hidden', 'false');
      lockPageScroll();

      const shell = document.getElementById('employeeDirectoryJotform');
      if (!shell) return;
      const script = document.createElement('script');
      script.type = 'text/javascript';
      script.src = 'https://form.jotform.com/jsform/241643633220043';
      script.async = true;
      shell.appendChild(script);
    }

    function renderEmployeeDirectoryMarkup(records) {
      if (!records.length) {
        return '<div class="drawer-card"><p>No employee directory records are available right now.</p></div>';
      }

      const sortedRecords = [...records].sort(compareEmployeeDirectoryRecords);
      const cards = sortedRecords.map((record) => {
        const phones = Array.isArray(record.phones) ? record.phones.filter(Boolean) : [];
        const emails = Array.isArray(record.emails) ? record.emails.filter(Boolean) : [];
        const fields = Array.isArray(record.fields) ? record.fields.filter((field) => field && field.label && field.value) : [];
        const preferredMethod = record.preferredContactMethod || preferredContactMethodFromFields(fields);
        const preferredChip = preferredContactChip(preferredMethod);
        const contactEmoji = preferredChip || '☎️📱';
        const phoneBlocks = phones.map((phone) => '<div><strong>Phone</strong><br />' + escapeHtmlJs(phone) + '</div>').join('');
        const emailBlocks = emails.map((email) => '<div><strong>Email</strong><br />' + escapeHtmlJs(email) + '</div>').join('');
        const phoneButtons = phones
          .map((phone) => '<a class="button" href="' + escapeAttributeJs(phoneHref(phone)) + '">Call</a><a class="button secondary" href="' + escapeAttributeJs(textHref(phone)) + '">Text</a>')
          .join('');
        const emailButtons = emails
          .map((email) => '<a class="button secondary" href="mailto:' + escapeAttributeJs(email) + '">Email</a>')
          .join('');
        const removalButton = emails.length && record.id
          ? '<button class="button secondary" type="button" data-employee-directory-remove="true" data-submission-id="' + escapeAttributeJs(record.id) + '" data-email="' + escapeAttributeJs(emails[0]) + '" data-name="' + escapeAttributeJs(record.name || 'Directory Contact') + '">Remove from Directory</button>'
          : '';
        const searchText = [
          record.name,
          record.jobTitle,
          record.group,
          record.company,
          record.notes,
          preferredMethod,
          phones.join(' '),
          emails.join(' '),
        ].filter(Boolean).join(' ');

        return '<article class="drawer-list-item native-contact-card" data-search-type="employee-directory" data-search="' + escapeAttributeJs(searchText) + '">' +
          '<div class="native-contact-head">' +
            '<div class="native-avatar" title="' + escapeAttributeJs(preferredMethod || 'Any contact method') + '">' + contactEmoji + '</div>' +
            '<div class="native-contact-copy">' +
              '<h4>' + escapeHtmlJs(record.name || 'Directory Contact') + '</h4>' +
            '</div>' +
          '</div>' +
          '<div class="drawer-details">' + phoneBlocks + emailBlocks + (record.notes ? '<div><strong>Notes</strong><br />' + escapeHtmlJs(record.notes) + '</div>' : '') + '</div>' +
          '<div class="button-row">' + phoneButtons + emailButtons + removalButton + '</div>' +
        '</article>';
      }).join('');

      return '<div class="drawer-card">' +
        '<input class="drawer-search" type="search" placeholder="Search employees by name, title, phone, or email" data-search-scope="employee-directory" />' +
        '<div class="employee-key" aria-label="Preferred contact method key">' +
          '<span><strong>Preferred:</strong></span>' +
          '<span class="quick-chip">📱 Text</span>' +
          '<span class="quick-chip">☎️ Call</span>' +
          '<span class="quick-chip">☎️📱 Any</span>' +
        '</div>' +
      '</div>' +
      '<div class="drawer-native-grid contacts">' + cards + '</div>';
    }

    function compareEmployeeDirectoryRecords(a, b) {
      const aName = employeeSortName(a && a.name);
      const bName = employeeSortName(b && b.name);
      return aName.localeCompare(bName, undefined, { sensitivity: 'base' });
    }

    function employeeSortName(name) {
      const parts = String(name || '').trim().split(/\\s+/).filter(Boolean);
      if (!parts.length) return '';
      const last = parts.length > 1 ? parts[parts.length - 1] : parts[0];
      const first = parts.slice(0, -1).join(' ');
      return (last + ' ' + first).toLowerCase();
    }

    function phoneHref(phone) {
      return 'tel:' + String(phone || '').replace(/[^\\d+]/g, '');
    }

    function textHref(phone) {
      return 'sms:' + String(phone || '').replace(/[^\\d+]/g, '');
    }

    function preferredContactMethodFromFields(fields) {
      const match = fields.find((field) => /preferred\\s+method\\s+of\\s+contact/i.test(String(field.label || '')));
      return match ? String(match.value || '') : '';
    }

    function preferredContactChip(value) {
      const normalized = String(value || '').toLowerCase();
      if (!normalized) return '';
      if (normalized.includes('any') || (normalized.includes('call') && normalized.includes('text'))) return '☎️📱';
      if (normalized.includes('text')) return '📱';
      if (normalized.includes('call') || normalized.includes('phone')) return '☎️';
      return '';
    }

    function openEmployeeDirectoryRemovalExplanation(trigger) {
      const submissionId = trigger.getAttribute('data-submission-id') || '';
      const email = trigger.getAttribute('data-email') || '';
      const name = trigger.getAttribute('data-name') || 'Directory Contact';

      contentDrawerTitleEl.textContent = 'Remove from Directory';
      contentDrawerSubtitleEl.textContent = 'Email confirmation required';
      contentDrawerEl.classList.remove('frame-open');
      contentDrawerBodyEl.classList.remove('embedded');
      contentDrawerBodyEl.innerHTML =
        '<div class="drawer-card employee-removal-note">' +
          '<h3>Confirm by Email</h3>' +
          '<p>To protect staff contact information, removal requests must be confirmed from the email address currently listed in the directory.</p>' +
          '<p>We will send a confirmation link to <strong>' + escapeHtmlJs(email) + '</strong>. Nothing is removed until that link is opened and the final confirmation page is submitted.</p>' +
          '<div class="button-row">' +
            '<button class="button" type="button" data-employee-directory-send-removal="true" data-submission-id="' + escapeAttributeJs(submissionId) + '" data-email="' + escapeAttributeJs(email) + '" data-name="' + escapeAttributeJs(name) + '">Send Confirmation Email</button>' +
            '<button class="button secondary" type="button" data-employee-directory-back="true">Back</button>' +
          '</div>' +
        '</div>';
      contentOverlayEl.classList.add('open');
      contentDrawerEl.classList.add('open');
      contentDrawerEl.setAttribute('aria-hidden', 'false');
      lockPageScroll();
    }

    async function sendEmployeeDirectoryRemovalRequest(trigger) {
      const submissionId = trigger.getAttribute('data-submission-id') || '';
      const email = trigger.getAttribute('data-email') || '';
      const name = trigger.getAttribute('data-name') || '';

      trigger.disabled = true;
      trigger.textContent = 'Sending...';

      try {
        const response = await fetch('/employee-directory-removal/request', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ submissionId, email, name }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || 'Unable to send confirmation email.');

        contentDrawerBodyEl.innerHTML =
          '<div class="drawer-card employee-removal-note">' +
            '<h3>Check Your Email</h3>' +
            '<p>' + escapeHtmlJs(payload.message || 'A confirmation email has been sent.') + '</p>' +
            '<p>The directory entry will remain visible until the confirmation link is completed.</p>' +
          '</div>';
      } catch (error) {
        trigger.disabled = false;
        trigger.textContent = 'Send Confirmation Email';
        contentDrawerBodyEl.insertAdjacentHTML(
          'beforeend',
          '<div class="drawer-card"><p>' + escapeHtmlJs(error && error.message ? error.message : 'Unable to send confirmation email.') + '</p></div>',
        );
      }
    }

    document.addEventListener('input', (event) => {
      const searchEl = event.target.closest('.drawer-search');
      if (!searchEl) return;
      const scope = searchEl.getAttribute('data-search-scope');
      const query = String(searchEl.value || '').trim().toLowerCase();
      const cards = contentDrawerBodyEl ? contentDrawerBodyEl.querySelectorAll('[data-search-type="' + scope + '"]') : [];
      cards.forEach((card) => {
        const haystack = String(card.getAttribute('data-search') || '').toLowerCase();
        card.hidden = Boolean(query) && !haystack.includes(query);
      });
    });

    document.addEventListener('click', (event) => {
      const removalTrigger = event.target.closest('[data-employee-directory-remove]');
      if (removalTrigger) {
        event.preventDefault();
        openEmployeeDirectoryRemovalExplanation(removalTrigger);
        return;
      }

      const removalSendTrigger = event.target.closest('[data-employee-directory-send-removal]');
      if (removalSendTrigger) {
        event.preventDefault();
        sendEmployeeDirectoryRemovalRequest(removalSendTrigger);
        return;
      }

      if (event.target.closest('[data-employee-directory-back]')) {
        event.preventDefault();
        openEmployeeDirectoryView();
        return;
      }

      const employeeDirectoryAction = event.target.closest('[data-employee-directory-action]');
      if (employeeDirectoryAction) {
        event.preventDefault();
        const action = employeeDirectoryAction.getAttribute('data-employee-directory-action');
        if (action === 'view') {
          openEmployeeDirectoryView();
        } else if (action === 'add') {
          openEmployeeDirectoryAddForm();
        }
        return;
      }

      if (event.target.closest('[data-employee-directory-agree]')) {
        event.preventDefault();
        employeeDirectoryAgreed = true;
        openEmployeeDirectoryView();
        return;
      }

      if (event.target.closest('[data-employee-directory-cancel]')) {
        event.preventDefault();
        closeContentDrawer();
        return;
      }

      const externalTrigger = event.target.closest('[data-external-url]');
      if (externalTrigger) {
        event.preventDefault();
        window.open(externalTrigger.getAttribute('data-external-url'), '_blank', 'noopener');
        return;
      }
      const frameTrigger = event.target.closest('[data-drawer-url]');
      if (frameTrigger) {
        event.preventDefault();
        openContentFrame(
          frameTrigger.getAttribute('data-drawer-url'),
          frameTrigger.getAttribute('data-drawer-title'),
          frameTrigger.getAttribute('data-drawer-subtitle'),
        );
        return;
      }
      const trigger = event.target.closest('[data-drawer-content]');
      if (!trigger) return;
      event.preventDefault();
      openContentDrawer(
        trigger.getAttribute('data-drawer-content'),
        trigger.getAttribute('data-drawer-title'),
        trigger.getAttribute('data-drawer-subtitle'),
      );
    });

    if (contentOverlayEl) contentOverlayEl.addEventListener('click', closeContentDrawer);
    if (contentDrawerCloseEl) contentDrawerCloseEl.addEventListener('click', closeContentDrawer);
    initializeNetworkGatedLinks();
    document.addEventListener('keydown', (event) => {
      const externalTrigger = event.target.closest ? event.target.closest('[data-external-url]') : null;
      if (externalTrigger && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        window.open(externalTrigger.getAttribute('data-external-url'), '_blank', 'noopener');
        return;
      }
      const frameTrigger = event.target.closest ? event.target.closest('[data-drawer-url]') : null;
      if (frameTrigger && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        openContentFrame(
          frameTrigger.getAttribute('data-drawer-url'),
          frameTrigger.getAttribute('data-drawer-title'),
          frameTrigger.getAttribute('data-drawer-subtitle'),
        );
        return;
      }
      const trigger = event.target.closest ? event.target.closest('[data-drawer-content]') : null;
      if (trigger && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        openContentDrawer(
          trigger.getAttribute('data-drawer-content'),
          trigger.getAttribute('data-drawer-title'),
          trigger.getAttribute('data-drawer-subtitle'),
        );
        return;
      }
      if (event.key === 'Escape') closeContentDrawer();
    });

    function escapeAttributeJs(value) {
      return String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    }

    function escapeHtmlJs(value) {
      return String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function lockPageScroll() {
      document.body.classList.add('drawer-locked');
    }

    function unlockPageScrollIfNoDrawer() {
      const hasOpenDrawer = document.querySelector('.drawer.open');
      if (!hasOpenDrawer) document.body.classList.remove('drawer-locked');
    }
  </script>`;
}

export function renderContactsDrawerMarkup(contacts) {
  if (!contacts.length) {
    return `<div class="drawer-card"><p>No contacts are available right now.</p></div>`;
  }

  const cards = contacts
    .map((contact) => {
      const photo = contact.photoUrl
        ? `<img src="${escapeHtml(contact.photoUrl)}" alt="${escapeHtml(contact.name)} photo" />`
        : escapeHtml((contact.name || "?").charAt(0));
      const phoneBlocks = (contact.phones || [])
        .map((phone) => `<div><strong>Phone</strong><br />${escapeHtml(phone)}</div>`)
        .join("");
      const emailBlocks = (contact.emails || [])
        .map((email) => `<div><strong>Email</strong><br />${escapeHtml(email)}</div>`)
        .join("");
      const phoneButtons = (contact.phones || [])
        .map((phone, index) => {
          const href = `tel:${String(phone).replace(/[^\d+]/g, "")}`;
          return `<a class="button${index > 0 ? " secondary" : ""}" href="${escapeHtml(href)}">📱 ${escapeHtml(phone)}</a>`;
        })
        .join("");
      const emails = (contact.emails || [])
        .map((email) => `<a class="button secondary" href="mailto:${escapeHtml(email)}">Email</a>`)
        .join("");

      const searchText = [
        contact.name,
        contact.subtitle,
        contact.jobTitle,
        contact.group,
        contact.company,
        ...(contact.phones || []),
        ...(contact.emails || []),
      ]
        .filter(Boolean)
        .join(" ");
      return `<article class="drawer-list-item native-contact-card" data-search-type="contacts" data-search="${escapeHtml(searchText)}">
        <div class="native-contact-head">
          <div class="native-avatar">${photo}</div>
          <div class="native-contact-copy">
            <div class="quick-chip">${escapeHtml(contact.jobTitle || contact.group || "GCEMS")}</div>
            <h4>${escapeHtml(contact.name)}</h4>
            <p>${escapeHtml(contact.subtitle || contact.company || "GCEMS contact")}</p>
          </div>
        </div>
        <div class="drawer-details">
          ${phoneBlocks}
          ${emailBlocks}
        </div>
        <div class="button-row">${phoneButtons}${emails}</div>
      </article>`;
    })
    .join("");

  return `<div class="drawer-card">
    <input class="drawer-search" type="search" placeholder="Search contacts by name, title, phone, or email" data-search-scope="contacts" />
  </div>
  <div class="drawer-native-grid contacts">${cards}</div>`;
}

function renderEventsDrawerMarkup(events, currentYear) {
  if (!events.length) {
    return `<div class="drawer-card"><p>No events are scheduled from today through the end of ${escapeHtml(String(currentYear))}.</p></div>`;
  }

  const cards = events
    .map((event) => {
      const mapLink = event.location
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.location)}`
        : "";
      const registration = event.registrationUrl
        ? `<a class="button" href="${escapeHtml(event.registrationUrl)}" target="_blank" rel="noopener">Open Registration</a>`
        : "";
      const cardClass = event.cancelled ? " canceled" : event.happeningNow ? " happening-now" : "";
      const liveTag = !event.cancelled && event.happeningNow ? `<span class="event-tag live">Happening Now</span>` : "";
      const statusTag = event.cancelled
        ? `<span class="event-tag cancelled">Cancelled</span>`
        : `<span class="event-tag">${escapeHtml(event.kind)}</span>`;
      const searchText = [
        event.title,
        event.dateLabel,
        event.timeLabel,
        event.kind,
        event.location,
        event.descriptionPreview,
      ]
        .filter(Boolean)
        .join(" ");
      return `<article class="drawer-list-item native-event-card${cardClass}" data-search-type="events" data-search="${escapeHtml(searchText)}">
        <div class="event-meta">
          <span class="event-tag">${escapeHtml(event.dateLabel)}</span>
          ${liveTag}
          ${statusTag}
        </div>
        <h4>${escapeHtml(event.title)}</h4>
        <p><strong>${escapeHtml(event.timeLabel)}</strong></p>
        <p>${escapeHtml(event.location || "Location not listed")}</p>
        <p>${escapeHtml(event.descriptionPreview)}</p>
        <div class="button-row">
          ${registration}
          ${mapLink ? `<a class="button secondary" href="${mapLink}" target="_blank" rel="noopener">Open Map</a>` : ""}
        </div>
      </article>`;
    })
    .join("");

  return `<div class="drawer-card">
    <input class="drawer-search" type="search" placeholder="Search events by title, date, location, or type" data-search-scope="events" />
  </div>
  <div class="drawer-native-grid events">${cards}</div>`;
}

export function renderHospitalStatusPage({ origin, nowIso, divertStatus = null }) {
  const hospitalDrawerMarkup = renderHospitalDrawer();
  const hospitalScript = renderHospitalScript(divertStatus, origin, { standalonePage: true });
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>GCEMS Hospital Status</title>
  <style>
    :root {
      --navy: #14365a;
      --navy-deep: #0d2540;
      --blue: #1a5fb4;
      --blue-dark: #12498d;
      --paper: #ffffff;
      --ink: #1f2a36;
      --muted: #5e6977;
      --line: #dbe3ee;
      --shadow: 0 18px 42px rgba(13, 37, 64, 0.1);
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
      overflow-x: hidden;
      overflow-y: auto;
    }
    .page {
      max-width: 1440px;
      margin: 0 auto;
      padding: 12px;
    }
    .section-card {
      background: var(--paper);
      border: 1px solid var(--line);
      border-radius: 24px;
      overflow: hidden;
      box-shadow: var(--shadow);
    }
    .section-head {
      padding: 14px 18px;
      border-bottom: 1px solid var(--line);
      background: linear-gradient(90deg, #fbf5ea 0%, #eef6ff 50%, #eef8f6 100%);
    }
    .section-head h1 {
      margin: 0;
      color: var(--navy);
      font-size: 28px;
      letter-spacing: -0.02em;
    }
    .section-head p {
      margin: 6px 0 0;
      color: var(--muted);
      line-height: 1.55;
    }
    ${renderHospitalStyles()}
    @media (max-width: 760px) {
      .page { padding: 10px; }
      .drawer { width: 100vw; }
    }
  </style>
</head>
<body>
  <div class="page">
    <section class="section-card">
      <div class="section-head">
        <h1>Hospital Status</h1>
        <p>Live NJ divert status for the primary destination hospitals used by Gloucester County crews.</p>
      </div>
      <div id="hospitalStatusContent">${renderDivertSection(divertStatus, origin, { standalone: true })}</div>
    </section>
  </div>
  ${hospitalDrawerMarkup}
  ${hospitalScript}
</body>
</html>`;
}

function renderMonthlyTraining(courses) {
  if (!courses.length) return "<p>Check the registration portal for the next elective offerings.</p>";
  return `<div class="monthly-training-courses">
    ${courses.map((course) => `<article class="monthly-training-course">
      <a href="${EXTERNAL_LINKS.monthlyTraining}" target="_blank" rel="noopener"
         aria-label="Register for ${escapeHtml(course.title)}">
        <img src="${escapeHtml(course.image)}" alt="" loading="lazy" decoding="async" />
      </a>
      <h4>${escapeHtml(course.title)}</h4>
      <p><time datetime="${escapeHtml(course.date)}">${escapeHtml(formatTrainingDate(course.date))}</time>
        · ${escapeHtml(course.hours)} ET · ${course.credits} CEUs</p>
    </article>`).join("")}
  </div>`;
}

function renderRefresherSchedule(refresherEvents) {
  if (!refresherEvents.length) {
    return `<details class="training-details">
      <summary><span>Upcoming refresher dates</span><span class="training-details-arrow" aria-hidden="true">▾</span></summary>
      <div class="training-details-body">
        <div class="training-date-card">
          <h4>No upcoming refresher dates in the live calendar</h4>
          <p>The schedule will populate automatically as future refresher sessions are added to the events feed.</p>
        </div>
      </div>
    </details>`;
  }

  return `<details class="training-details">
    <summary><span>Upcoming refresher dates</span><span class="training-details-arrow" aria-hidden="true">▾</span></summary>
    <div class="training-details-body">
      ${refresherEvents
        .map(
          (event) => `<div class="training-date-card">
            <h4>${escapeHtml(event.title)}</h4>
            <p>${escapeHtml(event.dateLabel)} · ${escapeHtml(event.timeLabel)}</p>
            <p>${escapeHtml(event.location || "Gloucester County EMS")}</p>
          </div>`,
        )
        .join("")}
    </div>
  </details>`;
}

function renderEms1Assignments(assignments, origin, fallbackIconUrl) {
  if (!Array.isArray(assignments) || !assignments.length) return "";

  return `<div class="ems1-assignment-list" aria-label="Current EMS1 Academy assignments">
    <p class="ems1-assignment-heading">Current assignments</p>
    ${assignments.map((assignment) => renderEms1Assignment(assignment, origin, fallbackIconUrl)).join("")}
  </div>`;
}

function renderEms1Assignment(assignment, origin, fallbackIconUrl) {
  const title = escapeHtml(assignment.title || "EMS1 Academy assignment");
  const iconUrl = assignment.assetSlug
    ? `${origin}/ems1-course-icon/${encodeURIComponent(assignment.assetSlug)}.png`
    : fallbackIconUrl;
  const dueLabel = assignment.dueAt ? `Due ${formatEms1Date(assignment.dueAt)}` : "Due date pending";
  const reminderLabel = assignment.lastReminderAt
    ? `Reminder ${formatEms1Date(assignment.lastReminderAt)}`
    : "";
  const action = assignment.assignmentLink
    ? `<div class="button-row training-action-row">
        <a class="button" href="${escapeHtml(assignment.assignmentLink)}" target="_blank" rel="noopener">Open assignment</a>
      </div>`
    : "";

  return `<article class="ems1-assignment">
    <img class="ems1-assignment-icon" src="${escapeHtml(iconUrl)}" alt="${title} course icon" loading="lazy" onerror="this.onerror=null;this.src='${escapeHtml(fallbackIconUrl)}'" />
    <div class="ems1-assignment-copy">
      <h4>${title}</h4>
      ${assignment.description ? `<p class="ems1-assignment-description">${escapeHtml(assignment.description)}</p>` : ""}
      <div class="ems1-assignment-meta">
        <span class="ems1-assignment-chip">${escapeHtml(dueLabel)}</span>
        ${reminderLabel ? `<span class="ems1-assignment-chip reminder">${escapeHtml(reminderLabel)}</span>` : ""}
      </div>
      ${assignment.lastReminder ? `<p class="ems1-assignment-description"><strong>Reminder:</strong> ${escapeHtml(assignment.lastReminder)}</p>` : ""}
      ${action}
    </div>
  </article>`;
}

function formatEms1Date(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "date unavailable";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function renderAnnouncementsSection(announcements) {
  if (!announcements.length) {
    return "";
  }

  return `<section class="section">
    <div class="section-card">
      <div class="section-head">
        <h2>Announcements</h2>
      </div>
      <div class="announcement-wrap">
        ${announcements
          .map((announcement) => renderAnnouncementCard(announcement))
          .join("")}
      </div>
    </div>
  </section>`;
}

function renderUniformAdvisorySection(advisory, iconUrl) {
  if (!advisory) return "";

  const weather = advisory.weather || null;
  const weatherChips = [];
  if (weather?.high !== null && weather?.high !== undefined) weatherChips.push(`High ${weather.high}°F`);
  if (weather?.low !== null && weather?.low !== undefined) weatherChips.push(`Low ${weather.low}°F`);
  if (weather?.precipitationChance !== null && weather?.precipitationChance !== undefined) {
    weatherChips.push(`${weather.precipitationChance}% rain`);
  }
  if (weather?.summary) weatherChips.push(weather.summary);

  return `<section class="section" id="uniform-advisory">
    <article class="uniform-card">
      <img class="uniform-icon" src="${escapeHtml(iconUrl)}" alt="Polo uniform shirt" />
      <div class="uniform-copy">
        <h2>Polos approved by ${escapeHtml(advisory.supervisor || "Supervisor")} until ${escapeHtml(formatUniformDateTime(advisory.expiresAt))}</h2>
        ${advisory.message ? `<p>${escapeHtml(advisory.message)}</p>` : ""}
        <div class="uniform-weather">
          <span class="uniform-chip">${escapeHtml(weather?.label || formatUniformDateTime(advisory.coverageStartsAt || advisory.startsAt))}</span>
          ${weatherChips.map((chip) => `<span class="uniform-chip">${escapeHtml(chip)}</span>`).join("")}
        </div>
      </div>
    </article>
  </section>`;
}

function renderAnnouncementCard(announcement) {
  const mediaType = getAnnouncementMediaType(announcement.embedUrl);
  const hasMedia = mediaType !== "none";
  const fullText = String(announcement.body || "").trim();
  const previewText = String(announcement.summary || buildAnnouncementPreview(fullText)).trim();
  const shouldCollapseTextOnly = !hasMedia && isAnnouncementExpandable(fullText, previewText);
  const metaMarkup = `<div class="announcement-meta">
    ${announcement.pinned ? '<span class="announcement-chip pinned">Pinned</span>' : ""}
    <span class="announcement-chip">Starts ${escapeHtml(formatAnnouncementDate(announcement.startsAt))}</span>
    <span class="announcement-chip">Ends ${escapeHtml(formatAnnouncementDate(announcement.expiresAt))}</span>
  </div>`;

  if (hasMedia) {
    return `<article class="announcement-card">
      <div class="announcement-body">
        <div class="announcement-head">
          <div>
            <h3>${escapeHtml(announcement.title)}</h3>
            ${previewText ? `<p class="announcement-copy">${escapeHtml(previewText)}</p>` : ""}
          </div>
        </div>
        ${metaMarkup}
        ${fullText ? `<p class="announcement-text">${escapeHtml(fullText)}</p>` : ""}
        ${
          mediaType === "video"
            ? `<div class="announcement-player">
          <iframe
            src="${escapeHtml(announcement.embedUrl)}"
            allow="autoplay; fullscreen; picture-in-picture; clipboard-write; encrypted-media; web-share"
            referrerpolicy="strict-origin-when-cross-origin"
            title="${escapeHtml(announcement.title)}"
            allowfullscreen
          ></iframe>
        </div>`
            : mediaType === "image"
              ? `<div class="announcement-player image">
          <img src="${escapeHtml(announcement.embedUrl)}" alt="${escapeHtml(announcement.title)}" loading="lazy" />
        </div>`
              : ""
        }
      </div>
    </article>`;
  }

  if (!shouldCollapseTextOnly) {
    return `<article class="announcement-card">
      <div class="announcement-body">
        <div class="announcement-head">
          <div>
            <h3>${escapeHtml(announcement.title)}</h3>
            ${previewText ? `<p class="announcement-copy">${escapeHtml(previewText)}</p>` : ""}
          </div>
        </div>
        ${metaMarkup}
      </div>
    </article>`;
  }

  return `<details class="announcement-card">
    <summary>
      <div class="announcement-head">
        <div>
          <h3>${escapeHtml(announcement.title)}</h3>
          ${previewText ? `<p class="announcement-copy">${escapeHtml(previewText)}</p>` : ""}
        </div>
      </div>
      ${metaMarkup}
      <span class="announcement-expand">Read more <span aria-hidden="true">▾</span></span>
    </summary>
    <div class="announcement-body">
      <p class="announcement-text">${escapeHtml(fullText)}</p>
    </div>
  </details>`;
}

function buildAnnouncementPreview(text) {
  const normalized = String(text || "").replace(/\s+/g, " ").trim();
  if (!normalized) return "";
  const sentenceParts = normalized.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [normalized];
  const preview = sentenceParts.slice(0, 2).join(" ").trim();
  return preview.length > 220 ? `${preview.slice(0, 217).trimEnd()}...` : preview;
}

function isAnnouncementExpandable(fullText, previewText) {
  const normalizedFull = String(fullText || "").replace(/\s+/g, " ").trim();
  const normalizedPreview = String(previewText || "").replace(/\s+/g, " ").trim();
  if (!normalizedFull) return false;
  return normalizedFull.length > normalizedPreview.length + 8;
}

function getAnnouncementMediaType(url) {
  const source = String(url || "").trim();
  if (!source) return "none";
  const normalized = source.toLowerCase();
  if (/\.(png|jpe?g|gif|webp|avif|svg)(\?|#|$)/i.test(normalized)) return "image";
  if (normalized.includes("player.vimeo.com") || normalized.includes("youtube.com/embed") || normalized.includes("youtu.be/")) {
    return "video";
  }
  return "video";
}

function formatAnnouncementDate(value) {
  if (!value) return "further notice";
  const date = new Date(value);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "numeric",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function formatUniformDateTime(value) {
  if (!value) return "further notice";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "numeric",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function renderDivertSection(divertStatus, origin, options = {}) {
  const isStandalone = Boolean(options.standalone);

  if (!divertStatus) {
    return `<div class="status-shell ${isStandalone ? "standalone" : ""}">
      <div class="status-summary ${isStandalone ? "minimal" : ""}">
        <span class="status-chip">Hospital status unavailable</span>
      </div>
      <div class="status-grid ${isStandalone ? "wallboard" : ""}">
        <article class="status-card ${isStandalone ? "wallboard" : ""}">
          <div class="status-tone">Feed</div>
          <h3>Regional status is temporarily unavailable</h3>
          <p class="status-line">The worker could not reach the NJ divert feed on this refresh.</p>
        </article>
      </div>
    </div>`;
  }

  return `<div class="status-shell ${isStandalone ? "standalone" : ""}">
    <div class="status-summary ${isStandalone ? "minimal" : ""}">
      <span class="status-chip">Updated ${escapeHtml(divertStatus.updatedLabel)}</span>
      ${
        isStandalone
          ? `<span class="status-chip ${divertStatus.alertCount ? "alert" : ""}">${escapeHtml(
              String(divertStatus.alertCount),
            )} divert</span>`
          : `<span class="status-chip">${escapeHtml(String(divertStatus.facilityCount))} tracked hospitals</span>
      <span class="status-chip ${divertStatus.alertCount ? "alert" : ""}">${escapeHtml(
        String(divertStatus.alertCount),
      )} active alerts</span>
      <span class="status-chip">${escapeHtml(String(divertStatus.normalCount))} normal</span>`
      }
    </div>
    ${
      isStandalone
        ? ""
        : `<div class="status-panel-actions">
      <button class="button" type="button" id="openAllHospitals">All Hospitals</button>
    </div>`
    }
    ${
      isStandalone
        ? `<div class="status-panel-actions">
      <input class="status-search" id="hospitalStatusSearch" type="search" placeholder="Search hospital, notes, capabilities, codes, or status" />
    </div>`
        : ""
    }
    <div class="status-grid ${isStandalone ? "wallboard" : ""}">${renderHospitalCards(divertStatus.items, origin, {
      standalone: isStandalone,
    })}</div>
  </div>`;
}

export function renderStandaloneHospitalStatusFragment(divertStatus, origin) {
  return renderDivertSection(divertStatus, origin, { standalone: true });
}

function renderHospitalCards(items, origin, options = {}) {
  const isStandalone = Boolean(options.standalone);
  return items
    .map((item) => {
      const toneLabel =
        item.tone === "critical" ? "Divert" : item.tone === "warning" ? "Advisory" : "Normal";
      const toneCardStyle =
        item.tone === "critical"
          ? "border-color:#f1c1c1;background:linear-gradient(180deg,#ffffff 0%,#fff8f8 100%);"
          : item.tone === "warning"
            ? "border-color:#f3d6b0;background:linear-gradient(180deg,#ffffff 0%,#fffaf3 100%);"
            : "border-color:#cae6d2;background:linear-gradient(180deg,#ffffff 0%,#f8fff9 100%);";
      const toneChipStyle =
        item.tone === "critical"
          ? "background:#d53a3a;color:#ffffff;"
          : item.tone === "warning"
            ? "background:#d08924;color:#ffffff;"
            : "background:#27c05d;color:#ffffff;";
      const iconUrl = item.photoUrl || (item.brand ? `${origin}/hospital-icon/${encodeURIComponent(item.brand)}` : "");
      const logoMarkup = iconUrl
        ? `<div class="status-logo"><img src="${iconUrl}" alt="${escapeHtml(item.facility)} logo" /></div>`
        : `<div class="status-logo" aria-hidden="true"></div>`;

      const addressChip = Array.isArray(item.noteChips)
        ? item.noteChips.find((chip) => chip.category === "Address")
        : null;
      const metaChips = Array.isArray(item.noteChips)
        ? item.noteChips.filter((chip) => chip.category !== "Address")
        : [];
      const capabilityCount = metaChips.filter((chip) => chip.category === "Capability").length;
      const codeCount = metaChips.filter((chip) => chip.category === "Door" || chip.category === "Lounge").length;
      const metaSummaryLabel =
        capabilityCount && codeCount
          ? `${capabilityCount} capabilities + ${codeCount} codes`
          : capabilityCount
            ? `${capabilityCount} capabilities`
            : codeCount
              ? `${codeCount} access codes`
              : "Additional details";
      const renderedMetaChips = metaChips
        .map((chip) => {
          const chipLabel =
            chip.category === "Door" || chip.category === "Lounge" ? `${chip.category}: ${chip.text}` : chip.text;
          const chipClass =
            chip.category === "Door" || chip.category === "Lounge" ? "status-inline-chip code" : "status-inline-chip";
          return `<span class="${chipClass}" title="${escapeHtml(chip.category)}">${escapeHtml(chipLabel)}</span>`;
        })
        .join("");
      const noteChipMarkup = metaChips.length
        ? isStandalone
          ? `<details class="status-meta-toggle">
              <summary class="status-meta-summary">
                <span>${escapeHtml(metaSummaryLabel)}</span>
                <span class="status-meta-arrow" aria-hidden="true">▾</span>
              </summary>
              <div class="status-inline-chips compact">${renderedMetaChips}</div>
            </details>`
          : `<div class="status-inline-chips">${renderedMetaChips}</div>`
        : "";
      const addressMarkup = addressChip
        ? `<p class="status-line hospital-address">${escapeHtml(addressChip.text)}</p>`
        : "";

      if (isStandalone) {
        return `<article class="status-card wallboard ${escapeHtml(item.tone)}" data-hospital-search="${escapeHtml(
          item.searchText || "",
        )}">
          ${logoMarkup}
          <div class="status-copy">
            <div class="status-tone">${escapeHtml(toneLabel)}</div>
            <h3>${escapeHtml(item.facility)}</h3>
            <p class="status-line wallboard-status">${escapeHtml(item.statusLabel)}</p>
            ${addressMarkup}
            <p class="status-line wallboard-reason">${escapeHtml(item.detail)}</p>
            ${noteChipMarkup}
          </div>
        </article>`;
      }

      const phoneMarkup =
        Array.isArray(item.phones) && item.phones.length
          ? item.phones
              .map(
                (phone) =>
                  `<p class="status-line hospital-phone"><strong>${escapeHtml(phone.label)}:</strong> ${escapeHtml(
                    phone.display,
                  )}</p>`,
              )
              .join("")
          : `<p class="status-line hospital-phone">Phone not listed</p>`;

      return `<article class="status-card hospital-card ${escapeHtml(item.tone)}" style="${toneCardStyle}" data-hospital-id="${escapeHtml(
        String(item.id),
      )}" data-hospital-search="${escapeHtml(item.searchText || "")}" role="button" tabindex="0" aria-label="Open hospital details for ${escapeHtml(item.facility)}">
        ${logoMarkup}
        <div class="status-copy">
          <div class="status-pill-topline">
            <span class="status-tone ${escapeHtml(item.tone)}" style="${toneChipStyle}">${escapeHtml(toneLabel)}</span>
          </div>
          <h3>${escapeHtml(item.facility)}</h3>
          ${phoneMarkup}
          ${addressMarkup}
          <p class="status-line status-line-detail hospital-note">${escapeHtml(item.detail)}</p>
          ${noteChipMarkup}
        </div>
      </article>`;
    })
    .join("");
}

function renderHospitalDrawer() {
  return `<div class="overlay" id="hospitalOverlay"></div>
  <aside class="drawer" id="hospitalDrawer" aria-hidden="true">
    <div class="drawer-head">
      <div class="drawer-head-top">
        <div>
          <h2 id="hospitalDrawerTitle">Hospital Status</h2>
          <p id="hospitalDrawerSubtitle"></p>
        </div>
        <button class="close" id="hospitalDrawerClose" aria-label="Close hospital details">×</button>
      </div>
    </div>
    <div class="drawer-body" id="hospitalDrawerBody"></div>
  </aside>`;
}

function renderHospitalScript(divertStatus, origin, options = {}) {
  const payload = JSON.stringify(divertStatus || { items: [], allItems: [] });
  const standalonePage = Boolean(options.standalonePage);
  return `<script>
    let hospitalData = ${payload};
    const hospitalOrigin = ${JSON.stringify(origin)};
    const hospitalStandalonePage = ${standalonePage ? "true" : "false"};
    const hospitalStandaloneRefreshUrl = ${JSON.stringify(`${origin}/hospital-status-fragment`)};
    const overlayEl = document.getElementById('hospitalOverlay');
    const drawerEl = document.getElementById('hospitalDrawer');
    const drawerTitleEl = document.getElementById('hospitalDrawerTitle');
    const drawerSubtitleEl = document.getElementById('hospitalDrawerSubtitle');
    const drawerBodyEl = document.getElementById('hospitalDrawerBody');
    const closeEl = document.getElementById('hospitalDrawerClose');
    const openAllEl = document.getElementById('openAllHospitals');
    const hospitalContentEl = document.getElementById('hospitalStatusContent');
    let standaloneSearchQuery = '';
    let standaloneRefreshInFlight = false;
    let standaloneRefreshSignature = JSON.stringify(hospitalData || null);

    function mapHref(query) {
      const encoded = encodeURIComponent(query);
      const ua = navigator.userAgent || '';
      if (/iPhone|iPad|iPod/i.test(ua)) return 'https://maps.apple.com/?q=' + encoded;
      if (/Android/i.test(ua)) return 'geo:0,0?q=' + encoded;
      return 'https://www.google.com/maps/search/?api=1&query=' + encoded;
    }

    function openDrawer() {
      if (!overlayEl || !drawerEl) return;
      overlayEl.classList.add('open');
      drawerEl.classList.add('open');
      drawerEl.setAttribute('aria-hidden', 'false');
      lockPageScroll();
    }

    function closeDrawer() {
      if (!overlayEl || !drawerEl) return;
      overlayEl.classList.remove('open');
      drawerEl.classList.remove('open');
      drawerEl.setAttribute('aria-hidden', 'true');
      unlockPageScrollIfNoDrawer();
    }

    function buildHospitalMetaMarkup(item) {
      const addressChip = Array.isArray(item.noteChips)
        ? item.noteChips.find((chip) => chip.category === 'Address')
        : null;
      const metaChips = Array.isArray(item.noteChips)
        ? item.noteChips.filter((chip) => chip.category !== 'Address')
        : [];
      const addressMarkup = addressChip
        ? '<div class="status-line hospital-address drawer-address">' + escapeHtmlJs(addressChip.text) + '</div>'
        : '';
      const chipMarkup = metaChips.length
        ? '<div class="status-inline-chips">' +
            metaChips.map((chip) => {
              const chipLabel = (chip.category === 'Door' || chip.category === 'Lounge')
                ? (chip.category + ': ' + chip.text)
                : chip.text;
              const chipClass = (chip.category === 'Door' || chip.category === 'Lounge')
                ? 'status-inline-chip code'
                : 'status-inline-chip';
              return '<span class="' + chipClass + '" title="' + escapeHtmlJs(chip.category) + '">' + escapeHtmlJs(chipLabel) + '</span>';
            }).join('') +
          '</div>'
        : '';
      return { addressMarkup, chipMarkup };
    }

    function renderHospitalDetail(item) {
      drawerTitleEl.textContent = item.facility;
      drawerSubtitleEl.textContent = item.county + ' County';
      const phoneRows = Array.isArray(item.phones) && item.phones.length
        ? item.phones.map((phone) =>
            '<div><strong>' + escapeHtmlJs(phone.label) + ':</strong> ' + escapeHtmlJs(phone.display) + '</div>'
          ).join('')
        : '<div><strong>Phone:</strong> Phone not listed</div>';
      const callButtons = Array.isArray(item.phones) && item.phones.length
        ? item.phones
            .filter((phone) => phone.href)
            .map((phone) =>
              '<a class="button secondary" href="' + phone.href + '">📱 Call ' + escapeHtmlJs(phone.label) + '</a>'
            )
            .join('')
        : '';
      const hospitalMeta = buildHospitalMetaMarkup(item);
      const noteMarkup = item.detail && item.detail !== 'No additional notes provided.'
        ? '<div><strong>Notes:</strong> ' + escapeHtmlJs(item.detail) + '</div>'
        : '';
      drawerBodyEl.innerHTML =
        '<div class="drawer-card">' +
          '<h3>Current Status</h3>' +
          '<div class="drawer-details">' +
            '<div><strong>Status:</strong> ' + escapeHtmlJs(item.statusLabel) + '</div>' +
            '<div><strong>County:</strong> ' + escapeHtmlJs(item.county) + '</div>' +
            phoneRows +
            hospitalMeta.addressMarkup +
            noteMarkup +
          '</div>' +
          hospitalMeta.chipMarkup +
        '</div>' +
        '<div class="drawer-card">' +
          '<h3>Actions</h3>' +
          '<div class="status-actions">' +
            callButtons +
            '<a class="button secondary" href="' + mapHref(item.erQuery || item.mapQuery) + '" target="_blank" rel="noopener">Open Map</a>' +
            '<a class="button secondary" href="https://njdivert.juvare.com" target="_blank" rel="noopener">Open Juvare</a>' +
          '</div>' +
        '</div>';
      openDrawer();
    }

    function renderFullFeed() {
      drawerTitleEl.textContent = 'Full Juvare Feed';
      drawerSubtitleEl.textContent = (hospitalData.allCount || hospitalData.allItems.length || 0) + ' hospitals available';
      drawerBodyEl.innerHTML =
        '<div class="drawer-card">' +
          '<input class="status-search" id="hospitalFeedSearch" type="search" placeholder="Search hospital, county, status, notes, capabilities, or codes" />' +
          '<div style="height:10px"></div>' +
          '<select class="status-sort" id="hospitalFeedSort">' +
            '<option value="tone">Sort by status</option>' +
            '<option value="facility">Sort by hospital</option>' +
            '<option value="county">Sort by county</option>' +
          '</select>' +
        '</div>' +
        '<div class="drawer-list" id="hospitalFeedList"></div>';

      const searchEl = document.getElementById('hospitalFeedSearch');
      const sortEl = document.getElementById('hospitalFeedSort');
      const listEl = document.getElementById('hospitalFeedList');

      function renderList() {
        const query = (searchEl.value || '').trim().toLowerCase();
        const sortBy = sortEl.value;
        const items = hospitalData.allItems
          .filter((item) => {
            const haystack = [item.searchText || item.facility, item.county, item.statusLabel, item.detail].join(' ').toLowerCase();
            return !query || haystack.includes(query);
          })
          .slice()
          .sort((left, right) => {
            if (sortBy === 'facility') return left.facility.localeCompare(right.facility);
            if (sortBy === 'county') return left.county.localeCompare(right.county) || left.facility.localeCompare(right.facility);
            return left.toneRank - right.toneRank || left.county.localeCompare(right.county) || left.facility.localeCompare(right.facility);
          });

        listEl.innerHTML = items.map((item) => {
          const toneLabel = item.tone === 'critical' ? 'Divert' : item.tone === 'warning' ? 'Advisory' : 'Normal';
          const phoneText = Array.isArray(item.phones) && item.phones.length
            ? item.phones.map((phone) => escapeHtmlJs(phone.label + ': ' + phone.display)).join('<br />')
            : 'Phone not listed';
          const hospitalMeta = buildHospitalMetaMarkup(item);
          const detailMarkup = item.detail && item.detail !== 'No additional notes provided.'
            ? '<p>' + escapeHtmlJs(item.detail) + '</p>'
            : '';
          return '<div class="drawer-list-item">' +
            '<div class="status-tone ' + (item.tone === 'normal' ? 'normal' : '') + '">' + toneLabel + '</div>' +
            '<h4>' + escapeHtmlJs(item.facility) + '</h4>' +
            '<p>' + escapeHtmlJs(item.county) + ' County · ' + escapeHtmlJs(item.statusLabel) + '</p>' +
            '<p><strong>' + phoneText + '</strong></p>' +
            hospitalMeta.addressMarkup +
            detailMarkup +
            hospitalMeta.chipMarkup +
            '<div class="status-actions">' +
              '<button class="button" type="button" data-full-hospital-id="' + escapeHtmlJs(String(item.id)) + '">Open Details</button>' +
              '<a class="button secondary" href="' + mapHref(item.erQuery || item.mapQuery) + '" target="_blank" rel="noopener">Map</a>' +
            '</div>' +
          '</div>';
        }).join('');
      }

      searchEl.addEventListener('input', renderList);
      sortEl.addEventListener('change', renderList);
      listEl.addEventListener('click', (event) => {
        const button = event.target.closest('button[data-full-hospital-id]');
        if (!button) return;
        const item = hospitalData.allItems.find((entry) => String(entry.id) === button.getAttribute('data-full-hospital-id'));
        if (item) renderHospitalDetail(item);
      });

      renderList();
      openDrawer();
    }

    function escapeHtmlJs(value) {
      return String(value)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;');
    }

    document.addEventListener('click', (event) => {
      const button = event.target.closest('[data-hospital-id]');
      if (button) {
        const item = hospitalData.items.find((entry) => String(entry.id) === button.getAttribute('data-hospital-id'));
        if (item) renderHospitalDetail(item);
        return;
      }
      if (openAllEl && event.target === openAllEl) {
        renderFullFeed();
      }
    });

    if (overlayEl) overlayEl.addEventListener('click', closeDrawer);
    if (closeEl) closeEl.addEventListener('click', closeDrawer);
    document.addEventListener('keydown', (event) => {
      const card = event.target.closest ? event.target.closest('[data-hospital-id]') : null;
      if (card && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        const item = hospitalData.items.find((entry) => String(entry.id) === card.getAttribute('data-hospital-id'));
        if (item) renderHospitalDetail(item);
        return;
      }
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeDrawer();
    });
    function applyStandaloneSearch() {
      const query = String(standaloneSearchQuery || '').trim().toLowerCase();
      const cards = hospitalContentEl ? hospitalContentEl.querySelectorAll('[data-hospital-search]') : [];
      cards.forEach((card) => {
        const haystack = String(card.getAttribute('data-hospital-search') || '').toLowerCase();
        card.hidden = Boolean(query) && !haystack.includes(query);
      });
    }

    function bindStandaloneSearch() {
      const standaloneSearchEl = document.getElementById('hospitalStatusSearch');
      if (!standaloneSearchEl) return;
      standaloneSearchEl.value = standaloneSearchQuery;
      standaloneSearchEl.addEventListener('input', () => {
        standaloneSearchQuery = String(standaloneSearchEl.value || '');
        applyStandaloneSearch();
      });
      applyStandaloneSearch();
    }

    async function refreshStandaloneHospitalBoard() {
      if (!hospitalStandalonePage || !hospitalContentEl || standaloneRefreshInFlight) return;
      standaloneRefreshInFlight = true;
      try {
        const response = await fetch(hospitalStandaloneRefreshUrl, {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        });
        if (!response.ok) return;
        const payload = await response.json();
        const nextSignature = JSON.stringify(payload.data || null);
        hospitalData = payload.data || { items: [], allItems: [] };
        if (payload.html && nextSignature !== standaloneRefreshSignature) {
          hospitalContentEl.innerHTML = payload.html;
          standaloneRefreshSignature = nextSignature;
          bindStandaloneSearch();
        } else if (payload.html && !document.getElementById('hospitalStatusSearch')) {
          hospitalContentEl.innerHTML = payload.html;
          bindStandaloneSearch();
        }
      } catch {}
      standaloneRefreshInFlight = false;
    }

    bindStandaloneSearch();
    if (hospitalStandalonePage && hospitalContentEl) {
      window.setInterval(refreshStandaloneHospitalBoard, 60000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') refreshStandaloneHospitalBoard();
      });
    }

    function lockPageScroll() {
      document.body.classList.add('drawer-locked');
    }

    function unlockPageScrollIfNoDrawer() {
      const hasOpenDrawer = document.querySelector('.drawer.open');
      if (!hasOpenDrawer) document.body.classList.remove('drawer-locked');
    }
  </script>`;
}

function renderHospitalStyles() {
  return `
    .button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      text-decoration: none;
      padding: 11px 16px;
      border-radius: 12px;
      font-weight: bold;
      font-size: 14px;
      color: #fff;
      border: 0;
      cursor: pointer;
      background: linear-gradient(135deg, #1a5fb4 0%, #12498d 100%);
      box-shadow: 0 10px 22px rgba(26, 95, 180, 0.18);
      transition: transform 0.16s ease, box-shadow 0.16s ease, filter 0.16s ease;
    }
    .button:hover {
      transform: translateY(-1px);
      box-shadow: 0 14px 28px rgba(26, 95, 180, 0.24);
      filter: saturate(1.04);
    }
    .button.secondary {
      background: #f4f7fb;
      color: #14365a;
      border: 1px solid #d4deea;
      box-shadow: none;
    }
    .button.secondary:hover {
      box-shadow: 0 10px 22px rgba(13, 37, 64, 0.1);
    }
    .status-shell { padding: 18px; }
    .status-shell.standalone { padding: 12px; }
    .status-summary, .status-panel-actions { display:flex; flex-wrap:wrap; gap:10px; margin-bottom:14px; }
    .status-summary.minimal { margin-bottom: 10px; }
    .status-panel-actions.hidden { display:none; }
    .status-chip { display:inline-flex; align-items:center; border-radius:999px; padding:9px 13px; background:#edf4ff; color:#14365a; font-size:12px; font-weight:bold; }
    .status-chip.alert { background:#fff1e8; color:#9b4d00; }
    .status-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:10px; }
    .status-grid.wallboard { grid-template-columns:repeat(4,minmax(0,1fr)); gap:10px; }
    .status-card { border:1px solid #dbe3ee; border-radius:16px; background:linear-gradient(180deg,#ffffff 0%,#fbfcff 100%); box-shadow:0 8px 18px rgba(13,37,64,0.04); padding:12px; display:grid; grid-template-columns:60px 1fr; gap:12px; align-items:start; }
    .status-card.wallboard { min-height:136px; padding:12px; grid-template-columns:64px 1fr; gap:10px; align-content:start; }
    .status-card.normal { border-color:#bfe8c8; background:linear-gradient(180deg,#f8fff9 0%,#ffffff 100%); }
    .status-card.critical { border-color:#f1c1c1; background:linear-gradient(180deg,#fff8f8 0%,#fffdfd 100%); }
    .status-card.warning { border-color:#f3d6b0; background:linear-gradient(180deg,#fffaf3 0%,#fffefd 100%); }
    .status-tone { display:inline-flex; align-items:center; margin-bottom:8px; border-radius:999px; padding:5px 9px; font-size:11px; font-weight:bold; letter-spacing:0.04em; text-transform:uppercase; background:#e8effa; color:#14365a; }
    .status-card.critical .status-tone { background:#fce2e2; color:#a12626; }
    .status-card.warning .status-tone { background:#fdebd2; color:#9b5b10; }
    .status-card.normal .status-tone { background:#27c05d; color:#fff; }
    .status-logo { width:60px; height:60px; border-radius:16px; background:linear-gradient(180deg,#ffffff 0%,#f6f9fd 100%); border:1px solid #d9e4f0; display:flex; align-items:center; justify-content:center; padding:7px; overflow:hidden; }
    .status-card.wallboard .status-logo { width:64px; height:64px; border-radius:16px; padding:7px; }
    .status-logo img { width:100%; height:100%; object-fit:contain; display:block; }
    .status-copy { min-width:0; }
    .hospital-card { cursor:pointer; transition:transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease, background 0.18s ease; padding:10px; grid-template-columns:56px 1fr; gap:10px; min-height:112px; }
    .hospital-card:hover,
    .hospital-card:focus-visible { transform:translateY(-2px); box-shadow:0 16px 28px rgba(13,37,64,0.1); outline:none; }
    .status-pill-topline { display:flex; align-items:center; gap:8px; margin-bottom:8px; flex-wrap:wrap; }
    .hospital-card h3 { margin:0 0 4px; color:#14365a; font-size:16px; line-height:1.15; letter-spacing:-0.01em; }
    .hospital-card .status-logo { width:56px; height:56px; border-radius:14px; }
    .hospital-card .status-tone { margin:0; padding:5px 9px; font-size:11px; letter-spacing:0.04em; }
    .status-tone.normal { background:#27c05d; color:#fff; }
    .status-tone.critical { background:#d53a3a; color:#fff; }
    .status-tone.warning { background:#d08924; color:#fff; }
    .hospital-note { margin-top:4px; -webkit-line-clamp:2; color:#526273; }
    .hospital-address { margin-top:4px; color:#526273; font-size:12px; line-height:1.35; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
    .status-inline-chips { display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; max-width:100%; overflow:hidden; }
    .status-inline-chips.compact { margin-top:10px; }
    .status-inline-chip { display:inline-flex; align-items:center; padding:5px 9px; border-radius:999px; background:#eef5ff; color:#14365a; font-size:11px; font-weight:700; line-height:1.2; max-width:100%; }
    .status-inline-chip.code { background:#e8f6ef; color:#17603d; }
    .status-card h3 { margin:0 0 4px; color:#14365a; font-size:15px; line-height:1.2; }
    .status-card.wallboard h3 { font-size:18px; margin:0 0 6px; line-height:1.08; letter-spacing:-0.02em; min-height:unset; }
    .status-line { margin:0; color:#5e6977; font-size:12px; line-height:1.38; }
    .status-line-meta { font-weight:700; color:#3e5167; }
    .status-line-status { margin-top:2px; font-weight:700; color:#14365a; }
    .status-line-detail { margin-top:2px; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
    .hospital-phone { margin-top:4px; font-size:12px; font-weight:700; color:#1f5ea7; line-height:1.35; }
    .hospital-phone strong { color:#14365a; }
    .status-line.wallboard-status { font-size:13px; font-weight:800; color:#14365a; line-height:1.22; margin-bottom:3px; }
    .status-line.wallboard-reason { font-size:12px; line-height:1.3; min-height:30px; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
    .status-meta-toggle { margin-top:8px; }
    .status-meta-toggle[open] { margin-bottom:2px; }
    .status-meta-summary {
      list-style:none;
      display:flex;
      align-items:center;
      justify-content:space-between;
      gap:10px;
      width:100%;
      padding:7px 10px;
      border-radius:999px;
      border:1px solid #d7e4f2;
      background:linear-gradient(180deg,#f9fbff 0%,#eff5fc 100%);
      color:#14365a;
      font-size:11px;
      font-weight:800;
      letter-spacing:0.01em;
      cursor:pointer;
      transition:transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease;
    }
    .status-meta-summary::-webkit-details-marker { display:none; }
    .status-meta-summary:hover { transform:translateY(-1px); box-shadow:0 8px 16px rgba(13,37,64,0.08); border-color:#c2d6eb; }
    .status-meta-arrow { font-size:12px; line-height:1; transition:transform 0.16s ease; }
    .status-meta-toggle[open] .status-meta-arrow { transform:rotate(180deg); }
    .status-line strong { color:#1f2a36; }
    .status-actions { display:flex; flex-wrap:wrap; gap:8px; margin-top:10px; }
    .overlay { position:fixed; inset:0; background:rgba(13,37,64,0.42); opacity:0; pointer-events:none; transition:opacity 0.18s ease; z-index:50; }
    .overlay.open { opacity:1; pointer-events:auto; }
    body.drawer-locked { overflow:hidden; overscroll-behavior:none; }
    .drawer { position:fixed; top:0; right:0; height:100vh; height:100dvh; width:min(460px,100vw); background:#fff; box-shadow:-18px 0 38px rgba(13,37,64,0.18); transform:translateX(100%); transition:transform 0.22s ease; z-index:51; display:flex; flex-direction:column; overflow:hidden; overscroll-behavior:contain; }
    .drawer.open { transform:translateX(0); }
    .drawer-head { padding:18px; background:linear-gradient(135deg,#0d2540 0%,#14365a 100%); color:#fff; flex:0 0 auto; position:sticky; top:0; z-index:2; }
    .drawer-head-top { display:flex; align-items:flex-start; justify-content:space-between; gap:14px; }
    .drawer-head h2 { margin:0 0 8px; font-size:26px; line-height:1.05; letter-spacing:-0.02em; }
    .drawer-head p { margin:0; color:rgba(255,255,255,0.86); line-height:1.55; }
    .close { border:1px solid rgba(255,255,255,0.22); background:rgba(255,255,255,0.12); color:#fff; width:42px; height:42px; border-radius:12px; cursor:pointer; font-size:22px; line-height:1; }
    .drawer-body { padding:18px; overflow:auto; -webkit-overflow-scrolling:touch; overscroll-behavior:contain; display:grid; gap:16px; flex:1 1 auto; min-height:0; }
    .drawer-card { border:1px solid #dbe3ee; border-radius:18px; padding:16px; background:linear-gradient(180deg,#ffffff 0%,#fbfcff 100%); }
    .drawer-card h3 { margin:0 0 10px; color:#14365a; font-size:18px; }
    .drawer-details { display:grid; gap:10px; color:#5e6977; font-size:14px; line-height:1.55; }
    .drawer-details strong { color:#1f2a36; }
    .status-search, .status-sort { width:100%; padding:12px 14px; border-radius:14px; border:1px solid #d6dfeb; font:inherit; color:#1f2a36; background:#fff; }
    .drawer-list { display:grid; gap:12px; }
    .drawer-list-item { border:1px solid #dbe3ee; border-radius:16px; padding:12px; background:#fff; }
    .drawer-list-item h4 { margin:0 0 6px; color:#14365a; font-size:15px; }
    .drawer-list-item p { margin:0; color:#5e6977; font-size:13px; line-height:1.5; }
    .drawer-frame {
      border: 1px solid #dbe3ee;
      border-radius: 0;
      overflow: hidden;
      background: #f8fbff;
      display: flex;
      flex: 1 1 auto;
      min-height: 0;
      height: auto;
    }
    .drawer-frame iframe {
      display: block;
      flex: 1 1 auto;
      width: 100%;
      height: 100%;
      min-height: 100%;
      border: 0;
      background: #fff;
    }
    @media (max-width:1320px) { .status-grid.wallboard { grid-template-columns:repeat(3,minmax(0,1fr)); } }
    @media (max-width:1120px) { .status-grid { grid-template-columns:1fr 1fr; } }
    @media (max-width:760px) {
      .status-grid, .status-grid.wallboard { grid-template-columns:1fr; }
      .status-card { grid-template-columns:60px 1fr; gap:12px; }
      .status-logo { width:60px; height:60px; border-radius:16px; }
      .status-card.wallboard { min-height:unset; }
      .status-card.wallboard h3 { font-size:18px; min-height:unset; }
      .hospital-card { grid-template-columns:52px 1fr; gap:10px; min-height:unset; }
      .hospital-card .status-logo { width:52px; height:52px; border-radius:14px; }
      .hospital-card h3 { font-size:15px; }
    }
  `;
}

function renderMapHref(query) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
