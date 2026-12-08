import { buildUnitPhoneMap } from "./contacts-utils.js";

const DIRECTORY_DATA = [
  { group: "stations", station: "ODS", address: "HQ - 1200 N. Delsea Drive, Clayton", map: "https://goo.gl/maps/DAkjtC1srqQNDWec9", staticImage: "/station-image/hq-administration.png", unit: "BLS 100", phone: "856-364-5761" },
  { group: "stations", station: "ODS", address: "HQ - 1200 N. Delsea Drive, Clayton", map: "https://goo.gl/maps/DAkjtC1srqQNDWec9", staticImage: "/station-image/hq-administration.png", unit: "BLS 200", phone: "856-508-0272" },
  { group: "stations", station: "Office", address: "HQ - 1200 N. Delsea Drive, Clayton", map: "https://goo.gl/maps/DAkjtC1srqQNDWec9", staticImage: "/station-image/hq-administration.png", unit: "GCEMS Admin", phone: "856-307-7120" },
  { group: "stations", station: "82-1", address: "49 Jennie Lane (49 Coontown Rd), Logan Twp.", map: "https://goo.gl/maps/QoTGFqgpU7U5QCNy9", unit: "BLS 11", phone: "856-508-0566" },
  { group: "stations", station: "82-2", address: "124 Woodstown Rd., Woolwich", map: "https://goo.gl/maps/8urzmergDMJSS7vx9", unit: "BLS 13", phone: "856-508-0565" },
  { group: "stations", station: "82-3", address: "32 E. Broad St., Paulsboro", map: "https://goo.gl/maps/sSuJZay8QrFcYycP9", unit: "BLS 16", phone: "856-508-4256" },
  { group: "stations", station: "82-4", address: "794 Grove Rd., West Deptford", map: "https://goo.gl/maps/kRRkyNSyaQZX9c5R7", unit: "BLS 18", phone: "856-508-0576" },
  { group: "stations", station: "82-5", address: "1267 Hessian Ave., West Deptford", map: "https://goo.gl/maps/PvPgKpQLAQPmWzbn7", unit: "QRV 1", phone: "856-508-0579" },
  { group: "stations", station: "82-5", address: "1267 Hessian Ave., West Deptford", map: "https://goo.gl/maps/PvPgKpQLAQPmWzbn7", unit: "BLS 20", phone: "856-508-0579" },
  { group: "stations", station: "82-6", address: "411 Main St., Mantua", map: "https://goo.gl/maps/JXXeGnXJiVTBoJ4t7", unit: "BLS 22", phone: "856-508-0571" },
  { group: "stations", station: "82-7", address: "199 West Ave., Pitman", map: "https://goo.gl/maps/5BquW52dgkD3ERkV9", unit: "BLS 26", phone: "856-508-0577" },
  { group: "stations", station: "82-7", address: "199 West Ave., Pitman", map: "https://goo.gl/maps/5BquW52dgkD3ERkV9", unit: "BLS 27", phone: "856-553-2355" },
  { group: "stations", station: "82-8", address: "1200 N. Delsea Drive, Clayton", map: "https://goo.gl/maps/DAkjtC1srqQNDWec9", staticImage: "/station-image/station-82-8.png", unit: "BLS 30", phone: "856-364-5836" },
  { group: "stations", station: "82-8", address: "1200 N. Delsea Drive, Clayton", map: "https://goo.gl/maps/DAkjtC1srqQNDWec9", staticImage: "/station-image/station-82-8.png", unit: "BLS 31", phone: "856-508-0578" },
  { group: "stations", station: "83-1", address: "637 N. Broad St., Woodbury", map: "https://goo.gl/maps/V6tLWGfjZWnLniGc9", unit: "BLS 34", phone: "856-462-5328" },
  { group: "stations", station: "83-2", address: "664 Harrisonville Rd., South Harrison", map: "https://goo.gl/maps/51tt4GadUaEutf5WA", unit: "QRV 2", phone: "856-508-0583" },
  { group: "stations", station: "83-2", address: "664 Harrisonville Rd., South Harrison", map: "https://goo.gl/maps/51tt4GadUaEutf5WA", unit: "BLS 15", phone: "856-508-0583" },
  { group: "stations", station: "83-3", address: "137 North Main Street, Harrison Township", map: "https://goo.gl/maps/HGnvx5Re9qANEgj66?coh=178572&entry=tt", unit: "BLS 38", phone: "856-508-0580" },
  { group: "stations", station: "83-4", address: "1672 Coles Mill Rd., Franklinville", map: "https://goo.gl/maps/dJC9ZsRNgu3hbhGM8", unit: "BLS 41", phone: "856-508-0582" },
  { group: "stations", station: "83-5", address: "113 Catawba Ave., Newfield", map: "https://goo.gl/maps/fjcEsynZUsHZ7oUE8", unit: "QRV 3", phone: "856-270-9236" },
  { group: "stations", station: "83-5", address: "113 Catawba Ave., Newfield", map: "https://goo.gl/maps/fjcEsynZUsHZ7oUE8", unit: "BLS 43", phone: "856-270-9236" },
  { group: "stations", station: "83-6", address: "254 County House Rd., Clarksboro", map: "https://goo.gl/maps/1pLtwBmDzrzYaDuW9", unit: "BLS 17", phone: "856-508-0573" },
  { group: "stations", station: "83-7", address: "1219 Delsea Dr., Deptford Twp", map: "https://goo.gl/maps/Vi7owfJS4h8T6JY17", unit: "BLS 45", phone: "856-508-0042" },
  { group: "stations", station: "83-8", address: "2506 Good Intent Rd., Deptford Twp", map: "https://goo.gl/maps/rJ4LiCVZZmELeDGS9", unit: "BLS 47", phone: "856-508-0852" },
  { group: "stations", station: "83-8", address: "2506 Good Intent Rd., Deptford Twp", map: "https://goo.gl/maps/rJ4LiCVZZmELeDGS9", unit: "BLS 48", phone: "856-553-3407" },
  { group: "stations", station: "84-1", address: "1200 Glassboro Rd., Williamstown", map: "https://goo.gl/maps/aAmS5HRkA6k27dVw7", unit: "BLS 61", phone: "856-508-0384" },
  { group: "stations", station: "84-2", address: "700 Corkery Lane, Williamstown", map: "https://goo.gl/maps/ZhbsEx1rpxofMGhT7", unit: "BLS 63", phone: "856-508-0382" },
  { group: "stations", station: "84-3", address: "295 Whitehall Rd., Williamstown", map: "https://goo.gl/maps/7bRzV5gzUHL8XEUv7", unit: "BLS 65", phone: "856-716-4481" },
  { group: "stations", station: "84-3", address: "295 Whitehall Rd., Williamstown", map: "https://goo.gl/maps/7bRzV5gzUHL8XEUv7", unit: "QRV 4", phone: "856-716-4481" },
  { group: "admin", station: "Chief", address: "Andy Lovell", map: "", unit: "BLS 101", phone: "609-374-2206" },
  { group: "admin", station: "AttC", address: "Patrick McIlhenney", map: "", unit: "BLS 102", phone: "856-510-7777" },
  { group: "admin", station: "AttC", address: "Wendy Collins", map: "", unit: "BLS 103", phone: "856-508-0229" },
  { group: "admin", station: "AttC", address: "Dawn Amos", map: "", unit: "BLS 105", phone: "856-508-0485" },
  { group: "admin", station: "Scheduler", address: "David Couch", map: "", unit: "N / A", phone: "856-364-5855" },
  { group: "admin", station: "Logistics", address: "Donald Hymer", map: "", unit: "N / A", phone: "856-508-0575" },
  { group: "admin", station: "Logistics", address: "Adam Abernethy", map: "", unit: "N / A", phone: "856-508-0481" },
];

const HQ_ADDRESS = "HQ - 1200 N. Delsea Drive, Clayton";

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function renderDirectoryPage({ streetViewBaseUrl = "", contacts = [], vehicleStatusByStation = {} } = {}) {
  const unitPhoneMap = buildUnitPhoneMap(contacts);
  const resolvedDirectoryData = DIRECTORY_DATA.map((item) => {
    const phoneUnit = item.unit === "QRV 4" ? "BLS 65" : String(item.unit || "").trim();
    const override = unitPhoneMap.get(phoneUnit);
    if (!override?.phone) return item;
    return {
      ...item,
      phone: override.phone,
    };
  });
  const payload = JSON.stringify(resolvedDirectoryData).replaceAll("<", "\\u003c");
  const vehicleStatusPayload = JSON.stringify(vehicleStatusByStation || {}).replaceAll("<", "\\u003c");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>GCEMS Directory</title>
  <style>
    :root {
      --navy: #14365a;
      --navy-deep: #0d2540;
      --blue: #1a5fb4;
      --blue-dark: #12498d;
      --paper: #ffffff;
      --line: #dbe3ee;
      --sky: #eef5ff;
      --muted: #5e6977;
      --ink: #1f2a36;
      --shadow: 0 16px 34px rgba(13, 37, 64, 0.08);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: Arial, Helvetica, sans-serif;
      color: var(--ink);
      background:
        radial-gradient(circle at top right, rgba(26,95,180,0.1), transparent 26%),
        linear-gradient(180deg, #f7faff 0%, #eff4fb 100%);
    }
    button, input, select {
      font: inherit;
    }
    .shell {
      max-width: 1220px;
      margin: 0 auto;
      padding: 18px;
    }
    .panel {
      background: var(--paper);
      border: 1px solid var(--line);
      border-radius: 22px;
      overflow: hidden;
      box-shadow: var(--shadow);
    }
    .hero {
      background: linear-gradient(135deg, var(--navy-deep) 0%, var(--navy) 100%);
      color: #fff;
      padding: 22px 22px 18px;
    }
    .hero h1 {
      margin: 0 0 8px;
      font-size: 28px;
      letter-spacing: -0.02em;
    }
    .hero p {
      margin: 0;
      color: rgba(255,255,255,0.86);
      line-height: 1.55;
      max-width: 72ch;
    }
    .toolbar {
      display: grid;
      grid-template-columns: 2fr 1fr 1fr;
      gap: 12px;
      padding: 16px;
      background: linear-gradient(90deg, #fafcff 0%, #f3f7fd 100%);
      border-bottom: 1px solid var(--line);
    }
    .toolbar input,
    .toolbar select {
      width: 100%;
      min-height: 46px;
      border: 1px solid var(--line);
      border-radius: 12px;
      padding: 10px 12px;
      background: #fff;
      color: var(--ink);
    }
    .summary {
      padding: 0 16px 16px;
      color: var(--muted);
      font-size: 14px;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
      padding: 0 16px 16px;
      align-items: start;
    }
    .dir-card {
      border: 1px solid var(--line);
      border-radius: 18px;
      background: linear-gradient(180deg, #ffffff 0%, #fbfcff 100%);
      box-shadow: 0 10px 20px rgba(13, 37, 64, 0.04);
      overflow: hidden;
      display: flex;
      flex-direction: column;
      align-self: start;
      transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
    }
    .dir-card:hover {
      transform: translateY(-2px);
      box-shadow: 0 16px 28px rgba(13, 37, 64, 0.1);
    }
    .dir-card-head {
      padding: 0;
      border-bottom: 1px solid #ebeff6;
    }
    .station-thumb {
      display: block;
      width: 100%;
      height: 102px;
      object-fit: cover;
      background: linear-gradient(135deg, rgba(20,54,90,0.9), rgba(26,95,180,0.78));
    }
    .dir-card-copy {
      padding: 12px 12px 10px;
    }
    .dir-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 8px;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      padding: 5px 9px;
      border-radius: 999px;
      background: var(--sky);
      color: var(--navy);
      font-size: 11px;
      font-weight: bold;
    }
    .dir-card h2 {
      margin: 0 0 4px;
      color: var(--navy);
      font-size: 18px;
      line-height: 1.15;
    }
    .dir-subtitle {
      margin: 0;
      color: var(--muted);
      font-size: 13px;
      line-height: 1.35;
      min-height: 34px;
    }
    .dir-card-body {
      padding: 10px 12px 12px;
      display: grid;
      gap: 10px;
      flex: 1 1 auto;
    }
    .unit-list {
      display: grid;
      gap: 8px;
      margin: 0 0 8px;
    }
    .dir-card.standard .unit-list {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      margin-bottom: 0;
      align-items: stretch;
    }
    .dir-card.hq .unit-list {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .unit-row {
      border: 1px solid #e4ebf4;
      border-radius: 14px;
      padding: 10px;
      background: #f9fbfe;
      height: 100%;
    }
    .unit-row-top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 8px;
    }
    .unit-name {
      margin: 0;
      color: var(--navy);
      font-size: 14px;
      font-weight: bold;
      line-height: 1.2;
    }
    .unit-phone {
      margin: 3px 0 0;
      color: var(--muted);
      font-size: 12px;
      line-height: 1.3;
    }
    .unit-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .vehicle-status-list {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .unit-vehicle-list {
      margin-top: 8px;
      gap: 6px;
    }
    .unit-vehicle-list .vehicle-chip {
      padding: 4px 8px;
      font-size: 10.5px;
    }
    .vehicle-status-section {
      display: grid;
      gap: 8px;
    }
    .vehicle-status-section h3 {
      margin: 0;
      color: var(--navy);
      font-size: 13px;
      line-height: 1.2;
    }
    .dir-card.hq .vehicle-status-section .vehicle-status-list {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .dir-card.hq .vehicle-status-section .vehicle-chip {
      justify-content: center;
    }
    .vehicle-chip {
      appearance: none;
      border: 1px solid transparent;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      max-width: 100%;
      border-radius: 999px;
      padding: 5px 9px;
      font-weight: 600;
      font-size: 11px;
      line-height: 1.2;
      background: #f1f4f8;
      color: #526172;
      white-space: normal;
      text-align: left;
      box-shadow: none;
      transition: background 0.14s ease, color 0.14s ease, border-color 0.14s ease;
    }
    .vehicle-chip:hover,
    .vehicle-chip:focus-visible {
      border-color: #cbd6e4;
      background: #e9eef5;
      color: var(--navy);
    }
    .vehicle-chip.in-service {
      background: #eef7f1;
      color: #2f7548;
    }
    .vehicle-chip.out-of-service {
      background: #fbeeee;
      color: #9a3c3c;
    }
    .vehicle-chip.other {
      background: #fbf4e6;
      color: #795d22;
    }
    .vehicle-chip.assigned {
      background: #eef4ff;
      color: #275985;
    }
    .vehicle-details-grid {
      display: grid;
      gap: 10px;
    }
    .vehicle-detail-card {
      border: 1px solid #e4ebf4;
      border-radius: 14px;
      padding: 12px;
      background: #f9fbfe;
    }
    .vehicle-detail-card h4 {
      margin: 0 0 8px;
      color: var(--navy);
      font-size: 15px;
      line-height: 1.2;
    }
    .vehicle-detail-card p {
      margin: 4px 0 0;
      color: var(--muted);
      font-size: 13px;
      line-height: 1.45;
    }
    .detail-line {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      color: var(--muted);
      font-size: 14px;
      line-height: 1.45;
    }
    .detail-line strong {
      color: var(--ink);
      min-width: 68px;
      flex: 0 0 68px;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: auto;
    }
    .button,
    .button-link {
      appearance: none;
      border: 0;
      cursor: pointer;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 9px 12px;
      border-radius: 11px;
      font-weight: bold;
      font-size: 13px;
      transition: transform 0.16s ease, box-shadow 0.16s ease, filter 0.16s ease;
    }
    .button-link.primary,
    .button.primary {
      color: #fff;
      background: linear-gradient(135deg, var(--blue) 0%, var(--blue-dark) 100%);
      box-shadow: 0 10px 22px rgba(26, 95, 180, 0.18);
    }
    .button-link.primary:hover,
    .button.primary:hover,
    .button-link.secondary:hover,
    .button.secondary:hover {
      transform: translateY(-1px);
    }
    .button-link.primary:hover,
    .button.primary:hover {
      box-shadow: 0 14px 28px rgba(26, 95, 180, 0.24);
      filter: saturate(1.04);
    }
    .button-link.secondary,
    .button.secondary {
      color: var(--navy);
      background: #f4f7fb;
      border: 1px solid #d6dfeb;
    }
    .button-link.secondary:hover,
    .button.secondary:hover {
      box-shadow: 0 10px 20px rgba(13, 37, 64, 0.1);
    }
    .empty {
      padding: 8px 16px 24px;
      color: var(--muted);
      display: none;
      text-align: center;
    }
    .overlay {
      position: fixed;
      inset: 0;
      background: rgba(13, 37, 64, 0.42);
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.18s ease;
      z-index: 20;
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
      width: min(440px, 100vw);
      background: #fff;
      box-shadow: -18px 0 38px rgba(13, 37, 64, 0.18);
      transform: translateX(100%);
      transition: transform 0.22s ease;
      z-index: 21;
      display: flex;
      flex-direction: column;
    }
    .drawer.open {
      transform: translateX(0);
    }
    .drawer-head {
      padding: 18px;
      background: linear-gradient(135deg, var(--navy-deep) 0%, var(--navy) 100%);
      color: #fff;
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
      display: grid;
      gap: 16px;
    }
    .drawer-card {
      border: 1px solid var(--line);
      border-radius: 18px;
      padding: 16px;
      background: linear-gradient(180deg, #ffffff 0%, #fbfcff 100%);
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
    .drawer-photo {
      display: block;
      width: 100%;
      height: 220px;
      object-fit: cover;
      border-radius: 16px;
      background: linear-gradient(135deg, rgba(20,54,90,0.9), rgba(26,95,180,0.78));
    }
    @media (max-width: 980px) {
      .grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    @media (max-width: 760px) {
      .shell { padding: 10px; }
      .toolbar,
      .grid {
        grid-template-columns: 1fr;
      }
      .drawer {
        width: 100vw;
      }
    }
  </style>
</head>
<body>
  <div class="shell">
    <div class="panel">
      <div class="hero">
        <h1>GCEMS Station and Phone Directory</h1>
        <p>Search by station, town, person, unit, or phone number. Open details in the drawer and launch maps directly when you need navigation.</p>
      </div>
      <div class="toolbar">
        <input id="search" type="search" placeholder="Search station, address, town, unit, staff, or phone" />
        <select id="groupFilter" aria-label="Directory group">
          <option value="all">All entries</option>
          <option value="stations">Stations only</option>
          <option value="admin">Administration only</option>
        </select>
        <select id="sortBy" aria-label="Sort directory">
          <option value="station">Sort by station / role</option>
          <option value="unit">Sort by unit ID</option>
          <option value="phone">Sort by phone number</option>
        </select>
      </div>
      <div class="summary" id="summary">Loading directory...</div>
      <div class="grid" id="cards"></div>
      <div class="empty" id="empty">No matches found. Try a station number, town name, unit ID, or staff name.</div>
    </div>
  </div>

  <div class="overlay" id="overlay"></div>
  <aside class="drawer" id="drawer" aria-hidden="true">
    <div class="drawer-head">
      <div class="drawer-head-top">
        <div>
          <h2 id="drawerTitle">Directory Item</h2>
          <p id="drawerSubtitle"></p>
        </div>
        <button class="close" id="drawerClose" aria-label="Close directory details">×</button>
      </div>
    </div>
    <div class="drawer-body" id="drawerBody"></div>
  </aside>

  <script>
    const data = ${payload};
    const vehicleStatusByStation = ${vehicleStatusPayload};
    const cardsEl = document.getElementById('cards');
    const summaryEl = document.getElementById('summary');
    const emptyEl = document.getElementById('empty');
    const searchEl = document.getElementById('search');
    const groupEl = document.getElementById('groupFilter');
    const sortEl = document.getElementById('sortBy');
    const overlayEl = document.getElementById('overlay');
    const drawerEl = document.getElementById('drawer');
    const drawerTitleEl = document.getElementById('drawerTitle');
    const drawerSubtitleEl = document.getElementById('drawerSubtitle');
    const drawerBodyEl = document.getElementById('drawerBody');
    const closeEl = document.getElementById('drawerClose');
    const streetViewBaseUrl = ${JSON.stringify(streetViewBaseUrl)};

    function escape(value) {
      return String(value)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;');
    }

    function mapHref(address) {
      const encoded = encodeURIComponent(address + ', NJ');
      const ua = navigator.userAgent || '';

      if (/iPhone|iPad|iPod/i.test(ua)) {
        return 'https://maps.apple.com/?q=' + encoded;
      }
      if (/Android/i.test(ua)) {
        return 'geo:0,0?q=' + encoded;
      }
      return 'https://www.google.com/maps/search/?api=1&query=' + encoded;
    }

    function streetViewHref(address) {
      if (!streetViewBaseUrl) return '';
      return streetViewBaseUrl + '?address=' + encodeURIComponent(address + ', NJ');
    }

    function stationImageHref(entry) {
      if (entry.staticImage && streetViewBaseUrl) {
        return streetViewBaseUrl.replace(/\\/streetview$/, '') + entry.staticImage;
      }
      return streetViewHref(entry.address);
    }

    function normalizeAssignmentText(value) {
      return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    }

    function assignedVehicleOwner(vehicle) {
      const status = String(vehicle.status || '');
      const match = status.match(/^Assigned to\\s+(.+)$/i);
      return match ? normalizeAssignmentText(match[1]) : '';
    }

    function vehicleMatchesContact(vehicle, contact) {
      const owner = assignedVehicleOwner(vehicle);
      if (!owner) return false;

      const role = normalizeAssignmentText(contact.role);
      const name = normalizeAssignmentText(contact.name);
      const lastName = name.split(' ').filter(Boolean).pop() || '';

      if (role && owner.includes(role) && lastName && owner.includes(lastName)) return true;
      if (lastName && owner.includes(lastName)) return true;
      return false;
    }

    function vehicleMatchesUnit(vehicle, unit) {
      const owner = assignedVehicleOwner(vehicle);
      if (!owner) return false;

      const unitKey = normalizeAssignmentText(unit.unit);
      return unitKey && owner.includes(unitKey);
    }

    function vehicleMatchesStationUnit(vehicle, unit) {
      const notesKey = normalizeAssignmentText(vehicle.issues);
      const unitKey = normalizeAssignmentText(unit.unit);

      return Boolean(notesKey && unitKey && notesKey === unitKey);
    }

    function attachStationVehicleStatus(station) {
      if (!station || station.isHqAdmin) return;

      const unassignedVehicles = [];

      station.units.forEach((unit) => {
        unit.assignedVehicles = [];
      });

      station.vehicleStatus.forEach((vehicle) => {
        const targetUnit = station.units.find((unit) => vehicleMatchesStationUnit(vehicle, unit));
        if (targetUnit) {
          targetUnit.assignedVehicles.push(vehicle);
          return;
        }

        unassignedVehicles.push(vehicle);
      });

      station.vehicleStatus = unassignedVehicles;
    }

    function attachAssignedVehicles(hqGroup) {
      if (!hqGroup) return;

      const hqVehicles = vehicleStatusByStation['ODS'] || [];
      const unassignedVehicles = [];

      hqGroup.units.forEach((unit) => {
        unit.assignedVehicles = [];
      });
      hqGroup.adminContacts.forEach((contact) => {
        contact.assignedVehicles = [];
      });

      hqVehicles.forEach((vehicle) => {
        const targetUnit = hqGroup.units.find((unit) => vehicleMatchesUnit(vehicle, unit));
        if (targetUnit) {
          targetUnit.assignedVehicles.push(vehicle);
          return;
        }

        const targetContact = hqGroup.adminContacts.find((contact) => vehicleMatchesContact(vehicle, contact));
        if (targetContact) {
          targetContact.assignedVehicles.push(vehicle);
          return;
        }

        unassignedVehicles.push(vehicle);
      });

      hqGroup.vehicleStatus = unassignedVehicles;
      hqGroup.vehicleStatusSections = [
        { title: 'HQ Vehicles', vehicles: unassignedVehicles },
        { title: 'Fenceline', vehicles: vehicleStatusByStation['__fenceline__'] || [] },
      ];
    }

    function filteredData() {
      const query = searchEl.value.trim().toLowerCase();
      const group = groupEl.value;
      const sortBy = sortEl.value;
      const stationGroups = [];
      const stationMap = new Map();
      let hqGroup = null;

      data.forEach((item, index) => {
        const isHqStation = item.group === 'stations' && item.address === ${JSON.stringify(HQ_ADDRESS)};

        if (!hqGroup && (isHqStation || item.group === 'admin')) {
          hqGroup = {
            id: 'hq-admin|' + ${JSON.stringify(HQ_ADDRESS)},
            type: 'station',
            group: 'stations',
            station: 'HQ / Administration',
            address: ${JSON.stringify(HQ_ADDRESS)},
            map: 'https://goo.gl/maps/DAkjtC1srqQNDWec9',
            staticImage: '/station-image/hq-administration.png',
            units: [],
            adminContacts: [],
            searchText: '',
            isHqAdmin: true,
            vehicleStatus: [],
            vehicleStatusSections: [],
          };
          stationGroups.push(hqGroup);
        }

        if (isHqStation) {
          hqGroup.units.push({
            index,
            unit: item.unit,
            phone: item.phone,
            stationLabel: item.station,
          });
          return;
        }

        if (item.group === 'admin') {
          hqGroup.adminContacts.push({
            index,
            role: item.station,
            name: item.address,
            unit: item.unit,
            phone: item.phone,
          });
          return;
        }

        if (item.group === 'stations') {
          const key = item.station + '|' + item.address;
          let station = stationMap.get(key);

          if (!station) {
            station = {
              id: key,
              type: 'station',
              group: item.group,
              station: item.station,
              address: item.address,
              map: item.map,
              staticImage: item.staticImage || '',
              units: [],
              searchText: '',
              adminContacts: [],
              isHqAdmin: false,
              vehicleStatus: vehicleStatusByStation[item.station] || [],
              vehicleStatusSections: [],
            };
            stationMap.set(key, station);
            stationGroups.push(station);
          }

          station.units.push({
            index,
            unit: item.unit,
            phone: item.phone,
          });
          return;
        }
      });

      attachAssignedVehicles(hqGroup);

      stationGroups.forEach((station) => {
        attachStationVehicleStatus(station);
      });

      stationGroups.forEach((station) => {
        station.searchText = [
          station.station,
          station.address,
          ...station.units.flatMap((unit) => [unit.unit, unit.phone, ...(unit.assignedVehicles || []).flatMap((vehicle) => [vehicle.vehicleId, vehicle.status, vehicle.issues])]),
          ...station.vehicleStatus.flatMap((vehicle) => [vehicle.vehicleId, vehicle.status, vehicle.issues, vehicle.reportedBy]),
          ...station.vehicleStatusSections.flatMap((section) => [section.title, ...section.vehicles.flatMap((vehicle) => [vehicle.vehicleId, vehicle.status, vehicle.issues])]),
          ...station.adminContacts.flatMap((contact) => [contact.role, contact.name, contact.unit, contact.phone, ...(contact.assignedVehicles || []).flatMap((vehicle) => [vehicle.vehicleId, vehicle.status, vehicle.issues])]),
        ].join(' ').toLowerCase();
      });

      return stationGroups
        .filter((entry) => {
          if (group === 'all') return true;
          if (group === 'stations') return true;
          if (group === 'admin') return entry.isHqAdmin;
          return entry.group === group;
        })
        .filter((entry) => !query || entry.searchText.includes(query))
        .sort((a, b) => {
          if (a.isHqAdmin !== b.isHqAdmin) {
            return a.isHqAdmin ? 1 : -1;
          }
          if (sortBy === 'unit') {
            const aUnit = a.units[0]?.unit || '';
            const bUnit = b.units[0]?.unit || '';
            return aUnit.localeCompare(bUnit, undefined, { numeric: true });
          }
          if (sortBy === 'phone') {
            const aPhone = a.units[0]?.phone || a.adminContacts[0]?.phone || '';
            const bPhone = b.units[0]?.phone || b.adminContacts[0]?.phone || '';
            return aPhone.localeCompare(bPhone);
          }
          return a.station.localeCompare(b.station, undefined, { numeric: true });
        });
    }

    function renderStationUnitRows(units) {
      return units.map((unit) =>
        '<div class="unit-row">' +
          '<div class="unit-row-top">' +
            '<div>' +
              '<p class="unit-name">' + escape(unit.unit) + (unit.stationLabel ? ' <span style="color:#5e6977;font-weight:normal;">(' + escape(unit.stationLabel) + ')</span>' : '') + '</p>' +
              '<p class="unit-phone">' + escape(unit.phone) + '</p>' +
            '</div>' +
          '</div>' +
          '<div class="unit-actions">' +
            '<a class="button-link primary" href="tel:' + unit.phone + '">📱 Call</a>' +
          '</div>' +
          renderAssignedVehicleChips(unit.assignedVehicles || []) +
        '</div>'
      ).join('');
    }

    function renderAdminRows(contacts) {
      return contacts.map((contact) =>
        '<div class="unit-row">' +
          '<div class="unit-row-top">' +
            '<div>' +
              '<p class="unit-name">' + escape(contact.role) + '</p>' +
              '<p class="unit-phone">' + escape(contact.name) + ' · ' + escape(contact.phone) + '</p>' +
            '</div>' +
          '</div>' +
          '<div class="unit-actions">' +
            '<a class="button-link primary" href="tel:' + contact.phone + '">📱 Call</a>' +
          '</div>' +
          renderAssignedVehicleChips(contact.assignedVehicles || []) +
        '</div>'
      ).join('');
    }

    function statusClass(vehicle) {
      if (vehicle.statusKey === 'in_service') return 'in-service';
      if (vehicle.statusKey === 'out_of_service') return 'out-of-service';
      if (assignedVehicleOwner(vehicle)) return 'assigned';
      return 'other';
    }

    function assignedVehicleLabel(vehicle) {
      const owner = assignedVehicleOwner(vehicle);
      if (!owner) return vehicle.status;
      return String(vehicle.status || '').replace(/^Assigned to\\s+/i, '');
    }

    function renderVehicleStatusChips(vehicles) {
      if (!vehicles.length) return '';

      return '<div class="vehicle-status-list">' + vehicles.map((vehicle) =>
        '<button class="vehicle-chip ' + statusClass(vehicle) + '" type="button" data-vehicle-id="' + escape(vehicle.vehicleId) + '">' +
          escape(vehicle.vehicleId) + ': ' + escape(assignedVehicleLabel(vehicle)) +
        '</button>'
      ).join('') + '</div>';
    }

    function renderAssignedVehicleChips(vehicles) {
      if (!vehicles.length) return '';
      return '<div class="vehicle-status-list unit-vehicle-list">' + vehicles.map((vehicle) =>
        '<button class="vehicle-chip ' + statusClass(vehicle) + '" type="button" data-vehicle-id="' + escape(vehicle.vehicleId) + '">' +
          escape(vehicle.vehicleId) + ': ' + escape(assignedVehicleOwner(vehicle) ? assignedVehicleLabel(vehicle) : vehicle.status) +
        '</button>'
      ).join('') + '</div>';
    }

    function renderVehicleStatusSections(sections) {
      const visibleSections = sections.filter((section) => section.vehicles.length);
      if (!visibleSections.length) return '';

      return visibleSections.map((section) =>
        '<div class="vehicle-status-section">' +
          '<h3>' + escape(section.title) + '</h3>' +
          renderVehicleStatusChips(section.vehicles) +
        '</div>'
      ).join('');
    }

    function allVehicleStatusRecords(entry) {
      const assignedVehicles = [
        ...entry.units.flatMap((unit) => unit.assignedVehicles || []),
        ...entry.adminContacts.flatMap((contact) => contact.assignedVehicles || []),
      ];

      if (entry.vehicleStatusSections.length) {
        return [
          ...assignedVehicles,
          ...entry.vehicleStatusSections.flatMap((section) => section.vehicles),
        ];
      }

      return [
        ...assignedVehicles,
        ...entry.vehicleStatus,
      ];
    }

    function renderVehicleStatusDetails(entry, focusedVehicleId) {
      const vehicles = allVehicleStatusRecords(entry);
      if (!vehicles.length) return '';

      const sortedVehicles = vehicles.slice().sort((a, b) => {
        if (a.vehicleId === focusedVehicleId) return -1;
        if (b.vehicleId === focusedVehicleId) return 1;
        return a.vehicleId.localeCompare(b.vehicleId, undefined, { numeric: true });
      });

      return '<div class="drawer-card">' +
        '<h3>Vehicle Status</h3>' +
        '<div class="vehicle-details-grid">' + sortedVehicles.map((vehicle) =>
          '<div class="vehicle-detail-card">' +
            '<h4>' + escape(vehicle.vehicleId) + ': ' + escape(vehicle.status) + '</h4>' +
            '<p><strong>Notes:</strong> ' + escape(vehicle.issues || 'No notes') + '</p>' +
          '</div>'
        ).join('') + '</div>' +
      '</div>';
    }

    function openDrawer(entryId, focusedVehicleId = '') {
      const entry = filteredData().find((item) => item.id === entryId);
      if (!entry) return;

      drawerTitleEl.textContent = entry.station;
      drawerSubtitleEl.textContent = entry.address;

      if (entry.type === 'station') {
        const preview = '<div class="drawer-card"><img class="drawer-photo" src="' + stationImageHref(entry) + '" alt="' + escape(entry.station) + ' station image" loading="lazy" /></div>';
        const details = '<div class="drawer-card">' +
          '<h3>Station Details</h3>' +
          '<div class="drawer-details">' +
            '<div><strong>Address:</strong> ' + escape(entry.address) + '</div>' +
            '<div><strong>Units / Roles:</strong> ' + escape(String(entry.units.length)) + '</div>' +
            (entry.adminContacts.length
              ? '<div><strong>Administration:</strong> ' + escape(String(entry.adminContacts.length)) + '</div>'
              : '') +
          '</div>' +
        '</div>';
        const unitSection = '<div class="drawer-card">' +
          '<h3>Units and Roles</h3>' +
          '<div class="unit-list">' + renderStationUnitRows(entry.units) + '</div>' +
          (entry.adminContacts.length
            ? '<h3 style="margin-top:18px;">Administration</h3><div class="unit-list">' + renderAdminRows(entry.adminContacts) + '</div>'
            : '') +
          '<div class="actions">' +
            '<a class="button-link secondary" href="' + mapHref(entry.address) + '" target="_blank" rel="noopener">Open Map</a>' +
          '</div>' +
        '</div>';

        drawerBodyEl.innerHTML = preview + details + renderVehicleStatusDetails(entry, focusedVehicleId) + unitSection;
      }

      overlayEl.classList.add('open');
      drawerEl.classList.add('open');
      drawerEl.setAttribute('aria-hidden', 'false');
    }

    function closeDrawer() {
      overlayEl.classList.remove('open');
      drawerEl.classList.remove('open');
      drawerEl.setAttribute('aria-hidden', 'true');
    }

    function render() {
      const filtered = filteredData();

      cardsEl.innerHTML = filtered.map((item) => {
        return '<article class="dir-card ' + (item.isHqAdmin ? 'hq' : 'standard') + '">' +
          '<div class="dir-card-head">' +
            '<img class="station-thumb" src="' + stationImageHref(item) + '" alt="' + escape(item.station) + ' station image" loading="lazy" />' +
            '<div class="dir-card-copy">' +
              '<div class="dir-meta">' +
                '<span class="pill">' + (item.isHqAdmin ? 'Headquarters' : 'Station') + '</span>' +
                '<span class="pill">' + escape(String(item.units.length)) + ' units / roles</span>' +
                (item.adminContacts.length
                  ? '<span class="pill">' + escape(String(item.adminContacts.length)) + ' admin contacts</span>'
                  : '') +
              '</div>' +
              '<h2>' + escape(item.station) + '</h2>' +
              '<p class="dir-subtitle">' + escape(item.address) + '</p>' +
            '</div>' +
          '</div>' +
          '<div class="dir-card-body">' +
            '<div class="unit-list">' + renderStationUnitRows(item.units) + '</div>' +
            (item.adminContacts.length
              ? '<details style="margin:0 0 14px;"><summary style="cursor:pointer;color:#14365a;font-weight:bold;">Administration</summary><div class="unit-list" style="margin-top:10px;">' + renderAdminRows(item.adminContacts) + '</div></details>'
              : '') +
            (item.vehicleStatusSections.length
              ? renderVehicleStatusSections(item.vehicleStatusSections)
              : renderVehicleStatusChips(item.vehicleStatus)) +
            '<div class="actions">' +
              '<button class="button primary" type="button" data-entry-id="' + item.id + '">Open Details</button>' +
              '<a class="button-link secondary" href="' + mapHref(item.address) + '" target="_blank" rel="noopener">Map</a>' +
            '</div>' +
          '</div>' +
        '</article>';
      }).join('');

      summaryEl.textContent = filtered.length + ' entries shown';
      emptyEl.style.display = filtered.length ? 'none' : 'block';
    }

    searchEl.addEventListener('input', render);
    groupEl.addEventListener('change', render);
    sortEl.addEventListener('change', render);
    cardsEl.addEventListener('click', (event) => {
      const vehicleChip = event.target.closest('button[data-vehicle-id]');
      if (vehicleChip) {
        const cardButton = vehicleChip.closest('.dir-card')?.querySelector('button[data-entry-id]');
        if (!cardButton) return;
        openDrawer(cardButton.getAttribute('data-entry-id'), vehicleChip.getAttribute('data-vehicle-id'));
        return;
      }

      const button = event.target.closest('button[data-entry-id]');
      if (!button) return;
      openDrawer(button.getAttribute('data-entry-id'));
    });
    overlayEl.addEventListener('click', closeDrawer);
    closeEl.addEventListener('click', closeDrawer);
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeDrawer();
    });

    render();
  </script>
</body>
</html>`;
}

export { DIRECTORY_DATA, escapeHtml };
