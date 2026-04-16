const DIRECTORY_DATA = [
  { group: "stations", station: "ODS", address: "HQ - 1200 N. Delsea Drive, Clayton", map: "https://goo.gl/maps/DAkjtC1srqQNDWec9", unit: "BLS 100", phone: "856-364-5761" },
  { group: "stations", station: "ODS", address: "HQ - 1200 N. Delsea Drive, Clayton", map: "https://goo.gl/maps/DAkjtC1srqQNDWec9", unit: "BLS 200", phone: "856-508-0272" },
  { group: "stations", station: "Office", address: "HQ - 1200 N. Delsea Drive, Clayton", map: "https://goo.gl/maps/DAkjtC1srqQNDWec9", unit: "GCEMS Admin", phone: "856-307-7120" },
  { group: "stations", station: "82-1", address: "49 Jennie Lane (49 Coontown Rd), Logan Twp.", map: "https://goo.gl/maps/QoTGFqgpU7U5QCNy9", unit: "BLS 11", phone: "856-508-0566" },
  { group: "stations", station: "82-2", address: "124 Woodstown Rd., Woolwich", map: "https://goo.gl/maps/8urzmergDMJSS7vx9", unit: "BLS 13", phone: "856-508-0565" },
  { group: "stations", station: "82-3", address: "32 E. Broad St., Paulsboro", map: "https://goo.gl/maps/sSuJZay8QrFcYycP9", unit: "BLS 16", phone: "856-508-4256" },
  { group: "stations", station: "82-4", address: "794 Grove Rd., West Deptford", map: "https://goo.gl/maps/kRRkyNSyaQZX9c5R7", unit: "BLS 18", phone: "856-508-0576" },
  { group: "stations", station: "82-5", address: "1267 Hessian Ave., West Deptford", map: "https://goo.gl/maps/PvPgKpQLAQPmWzbn7", unit: "QRV 1", phone: "856-508-0579" },
  { group: "stations", station: "82-5", address: "1267 Hessian Ave., West Deptford", map: "https://goo.gl/maps/PvPgKpQLAQPmWzbn7", unit: "BLS 20", phone: "856-508-0579" },
  { group: "stations", station: "82-6", address: "411 Main St., Mantua", map: "https://goo.gl/maps/JXXeGnXJiVTBoJ4t7", unit: "BLS 22", phone: "856-508-0571" },
  { group: "stations", station: "82-7", address: "199 West Ave., Pitman", map: "https://goo.gl/maps/5BquW52dgkD3ERkV9", unit: "BLS 26", phone: "856-508-0577" },
  { group: "stations", station: "82-7", address: "199 West Ave., Pitman", map: "https://goo.gl/maps/5BquW52dgkD3ERkV9", unit: "BLS 27", phone: "856-553-2355" },
  { group: "stations", station: "82-8", address: "1200 N. Delsea Drive, Clayton", map: "https://goo.gl/maps/DAkjtC1srqQNDWec9", unit: "BLS 30", phone: "856-364-5836" },
  { group: "stations", station: "82-8", address: "1200 N. Delsea Drive, Clayton", map: "https://goo.gl/maps/DAkjtC1srqQNDWec9", unit: "BLS 31", phone: "856-508-0578" },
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
  { group: "stations", station: "84-3", address: "295 Whitehall Rd., Williamstown", map: "https://goo.gl/maps/7bRzV5gzUHL8XEUv7", unit: "QRV 4", phone: "856-269-6856" },
  { group: "admin", station: "Chief", address: "Andy Lovell", map: "", unit: "BLS 101", phone: "609-374-2206" },
  { group: "admin", station: "AttC", address: "Patrick McIlhenney", map: "", unit: "BLS 102", phone: "856-510-7777" },
  { group: "admin", station: "AttC", address: "Wendy Collins", map: "", unit: "BLS 103", phone: "856-508-0229" },
  { group: "admin", station: "AttC", address: "Dawn Amos", map: "", unit: "BLS 105", phone: "856-508-0485" },
  { group: "admin", station: "Scheduler", address: "David Couch", map: "", unit: "N / A", phone: "856-364-5855" },
  { group: "admin", station: "Logistics", address: "Donald Hymer", map: "", unit: "N / A", phone: "856-508-0575" },
  { group: "admin", station: "Logistics", address: "Adam Abernethy", map: "", unit: "N / A", phone: "856-508-0481" },
];

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function renderDirectoryPage() {
  const payload = JSON.stringify(DIRECTORY_DATA).replaceAll("<", "\\u003c");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>GCEMS Directory</title>
  <style>
    :root {
      --navy: #0f2d52;
      --blue: #1d5ea8;
      --pale: #eaf1fb;
      --bg: #f4f7fb;
      --card: #ffffff;
      --text: #1f2a36;
      --muted: #5a6878;
      --line: #d5deea;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: Arial, Helvetica, sans-serif;
      background: linear-gradient(180deg, #f6f9fd 0%, #eef4fb 100%);
      color: var(--text);
    }
    .shell {
      max-width: 1180px;
      margin: 0 auto;
      padding: 18px;
    }
    .panel {
      background: var(--card);
      border: 1px solid var(--line);
      border-radius: 18px;
      overflow: hidden;
      box-shadow: 0 12px 28px rgba(15, 45, 82, 0.08);
    }
    .hero {
      background: linear-gradient(135deg, var(--navy), #174777);
      color: #fff;
      padding: 20px;
    }
    .hero h1 {
      margin: 0 0 8px;
      font-size: 28px;
    }
    .hero p {
      margin: 0;
      color: rgba(255,255,255,0.86);
      line-height: 1.5;
      max-width: 72ch;
    }
    .toolbar {
      display: grid;
      grid-template-columns: 2fr 1fr 1fr;
      gap: 12px;
      padding: 16px;
      background: #f9fbfe;
      border-bottom: 1px solid var(--line);
    }
    .toolbar input,
    .toolbar select {
      width: 100%;
      min-height: 44px;
      border: 1px solid var(--line);
      border-radius: 10px;
      padding: 10px 12px;
      font: inherit;
      color: var(--text);
      background: #fff;
    }
    .summary {
      padding: 0 16px 14px;
      color: var(--muted);
      font-size: 14px;
    }
    .table-wrap {
      overflow: auto;
      max-height: 70vh;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      background: #fff;
    }
    thead th {
      position: sticky;
      top: 0;
      z-index: 2;
      background: var(--navy);
      color: #fff;
      text-align: left;
      padding: 12px 14px;
      font-size: 13px;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    tbody td {
      padding: 12px 14px;
      border-bottom: 1px solid #e6edf7;
      vertical-align: top;
    }
    tbody tr:nth-child(odd) td {
      background: #fbfdff;
    }
    .pill {
      display: inline-block;
      padding: 6px 10px;
      border-radius: 999px;
      background: var(--pale);
      color: var(--navy);
      font-size: 12px;
      font-weight: bold;
      white-space: nowrap;
    }
    .link {
      color: var(--blue);
      text-decoration: none;
      font-weight: bold;
    }
    .link:hover {
      text-decoration: underline;
    }
    .phone-link {
      color: var(--text);
      text-decoration: none;
      font-weight: bold;
    }
    .empty {
      padding: 24px 16px 28px;
      text-align: center;
      color: var(--muted);
      display: none;
    }
    @media (max-width: 800px) {
      .shell { padding: 10px; }
      .toolbar { grid-template-columns: 1fr; }
      .hero h1 { font-size: 24px; }
      thead th, tbody td { padding: 10px; }
    }
  </style>
</head>
<body>
  <div class="shell">
    <div class="panel">
      <div class="hero">
        <h1>GCEMS Station &amp; Phone Directory</h1>
        <p>Search by station, town, person, unit, or phone number. Use the filters to narrow to station resources or administration contacts.</p>
      </div>
      <div class="toolbar">
        <input id="search" type="search" placeholder="Search station, address, unit, staff, or phone" />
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
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Station / Role</th>
              <th>Address / Name</th>
              <th>Unit ID</th>
              <th>Phone</th>
              <th>Map</th>
            </tr>
          </thead>
          <tbody id="rows"></tbody>
        </table>
      </div>
      <div class="empty" id="empty">No matches found. Try a station number, town name, unit ID, or staff name.</div>
    </div>
  </div>

  <script>
    const data = ${payload};
    const rowsEl = document.getElementById('rows');
    const summaryEl = document.getElementById('summary');
    const emptyEl = document.getElementById('empty');
    const searchEl = document.getElementById('search');
    const groupEl = document.getElementById('groupFilter');
    const sortEl = document.getElementById('sortBy');

    function render() {
      const query = searchEl.value.trim().toLowerCase();
      const group = groupEl.value;
      const sortBy = sortEl.value;

      const filtered = data
        .filter((item) => group === 'all' || item.group === group)
        .filter((item) => {
          if (!query) return true;
          return [item.station, item.address, item.unit, item.phone].join(' ').toLowerCase().includes(query);
        })
        .sort((a, b) => {
          if (sortBy === 'unit') return a.unit.localeCompare(b.unit);
          if (sortBy === 'phone') return a.phone.localeCompare(b.phone);
          return a.station.localeCompare(b.station, undefined, { numeric: true });
        });

      rowsEl.innerHTML = filtered.map((item) => {
        const addressCell = item.map
          ? '<a class="link" href="' + item.map + '" target="_blank" rel="noopener">' + escape(item.address) + '</a>'
          : escape(item.address);
        const mapCell = item.map
          ? '<a class="link" href="' + item.map + '" target="_blank" rel="noopener">Open map</a>'
          : '<span style="color:#94a0ad;">N/A</span>';

        return '<tr>' +
          '<td>' + escape(item.station) + '</td>' +
          '<td>' + addressCell + '</td>' +
          '<td><span class="pill">' + escape(item.unit) + '</span></td>' +
          '<td><a class="phone-link" href="tel:' + item.phone + '">' + escape(item.phone) + '</a></td>' +
          '<td>' + mapCell + '</td>' +
        '</tr>';
      }).join('');

      summaryEl.textContent = filtered.length + ' entries shown';
      emptyEl.style.display = filtered.length ? 'none' : 'block';
    }

    function escape(value) {
      return String(value)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;');
    }

    searchEl.addEventListener('input', render);
    groupEl.addEventListener('change', render);
    sortEl.addEventListener('change', render);
    render();
  </script>
</body>
</html>`;
}

export { DIRECTORY_DATA, escapeHtml };
