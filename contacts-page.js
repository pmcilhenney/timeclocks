import { escapeHtml } from "./directory-page.js";

function toDataUri(photoBase64) {
  if (!photoBase64) return "";
  return `data:image/png;base64,${photoBase64}`;
}

function formatPhoneNumber(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (!digits) return "";

  if (digits.length === 11 && digits.startsWith("1")) {
    return formatPhoneNumber(digits.slice(1));
  }

  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }

  return String(value || "").trim();
}

function firstPhoneHref(phones) {
  const raw = Array.isArray(phones) ? phones.find(Boolean) : "";
  const normalized = String(raw || "").replace(/[^\d+]/g, "");
  return normalized ? `tel:${normalized}` : "";
}

function firstEmailHref(emails) {
  const raw = Array.isArray(emails) ? emails.find(Boolean) : "";
  return raw ? `mailto:${raw}` : "";
}

export function renderContactsPage({ contacts = [] } = {}) {
  const normalizedContacts = contacts
    .map((contact) => {
      const phones = Array.isArray(contact.phones)
        ? Array.from(new Set(contact.phones.map((phone) => formatPhoneNumber(phone)).filter(Boolean)))
        : [];
      const emails = Array.isArray(contact.emails)
        ? Array.from(new Set(contact.emails.map((email) => String(email || "").trim()).filter(Boolean)))
        : [];
      const name = String(contact.name || "").trim();
      const subtitle = String(contact.subtitle || "").trim();
      const company = String(contact.company || "").trim();
      const rawGroup = String(contact.group || "").trim();
      const lowerGroup = rawGroup.toLowerCase();
      const lowerName = name.toLowerCase();

      if (!name) return null;
      if (!phones.length && !emails.length) return null;
      if (
        ["all admin phones", "duty phones", "hospitals", "logistics"].includes(lowerName) ||
        ["all admin phones", "duty phones", "hospitals", "logistics"].includes(lowerGroup)
      ) {
        return null;
      }

      const displayGroup =
        lowerGroup === "hospital"
          ? "Hospitals"
          : rawGroup || subtitle || company || "Contacts";

      return {
        id: String(contact.id || ""),
        name,
        subtitle: subtitle || company || "GCEMS contact",
        group: displayGroup,
        company,
        phones,
        emails,
        photoUrl: toDataUri(contact.photoBase64),
        phoneHref: firstPhoneHref(phones),
        emailHref: firstEmailHref(emails),
      };
    })
    .filter(Boolean);

  const payload = JSON.stringify(
    normalizedContacts.map((contact) => ({
      id: contact.id,
      name: contact.name,
      subtitle: contact.subtitle,
      group: contact.group,
      company: contact.company,
      phones: contact.phones,
      emails: contact.emails,
      photoUrl: contact.photoUrl,
      phoneHref: contact.phoneHref,
      emailHref: contact.emailHref,
    })),
  ).replaceAll("<", "\\u003c");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>GCEMS Contacts</title>
  <style>
    :root {
      --navy:#14365a;
      --navy-deep:#0d2540;
      --blue:#1a5fb4;
      --blue-dark:#12498d;
      --paper:#ffffff;
      --line:#dbe3ee;
      --sky:#eef5ff;
      --muted:#5e6977;
      --ink:#1f2a36;
      --shadow:0 16px 34px rgba(13,37,64,0.08);
    }
    * { box-sizing:border-box; }
    body {
      margin:0;
      font-family:Arial, Helvetica, sans-serif;
      color:var(--ink);
      background:
        radial-gradient(circle at top right, rgba(26,95,180,0.1), transparent 26%),
        linear-gradient(180deg, #f7faff 0%, #eff4fb 100%);
    }
    button, input, select, a { font:inherit; }
    .shell { max-width:1220px; margin:0 auto; padding:18px; }
    .panel {
      background:var(--paper);
      border:1px solid var(--line);
      border-radius:22px;
      overflow:hidden;
      box-shadow:var(--shadow);
    }
    .hero {
      background:linear-gradient(135deg, var(--navy-deep) 0%, var(--navy) 100%);
      color:#fff;
      padding:22px 22px 18px;
    }
    .hero h1 { margin:0 0 8px; font-size:28px; letter-spacing:-0.02em; }
    .hero p { margin:0; color:rgba(255,255,255,0.86); line-height:1.55; max-width:72ch; }
    .toolbar {
      display:grid;
      grid-template-columns:2fr 1fr;
      gap:12px;
      padding:16px;
      background:linear-gradient(90deg, #fafcff 0%, #f3f7fd 100%);
      border-bottom:1px solid var(--line);
    }
    .toolbar input,
    .toolbar select {
      width:100%;
      min-height:46px;
      border:1px solid var(--line);
      border-radius:12px;
      padding:10px 12px;
      background:#fff;
      color:var(--ink);
    }
    .summary { padding:0 16px 16px; color:var(--muted); font-size:14px; }
    .grid {
      display:grid;
      grid-template-columns:repeat(3, minmax(0, 1fr));
      gap:12px;
      padding:0 16px 16px;
    }
    .contact-card {
      border:1px solid var(--line);
      border-radius:18px;
      background:linear-gradient(180deg, #ffffff 0%, #fbfcff 100%);
      box-shadow:0 10px 20px rgba(13,37,64,0.04);
      overflow:hidden;
      transition:transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
    }
    .contact-card:hover {
      transform:translateY(-2px);
      box-shadow:0 16px 28px rgba(13,37,64,0.1);
      border-color:#c8d9ee;
    }
    .contact-head {
      display:flex;
      gap:12px;
      padding:14px 14px 12px;
      border-bottom:1px solid #ebeff6;
    }
    .avatar {
      width:58px;
      height:58px;
      flex:0 0 58px;
      border-radius:16px;
      overflow:hidden;
      border:1px solid #d8e2f0;
      background:linear-gradient(135deg, #eef4ff 0%, #f8fbff 100%);
      display:flex;
      align-items:center;
      justify-content:center;
      color:var(--navy);
      font-weight:700;
      font-size:22px;
    }
    .avatar img { width:100%; height:100%; object-fit:cover; display:block; }
    .contact-copy { min-width:0; }
    .group-pill {
      display:inline-flex;
      align-items:center;
      padding:5px 9px;
      border-radius:999px;
      background:var(--sky);
      color:var(--navy);
      font-size:11px;
      font-weight:bold;
      margin-bottom:8px;
    }
    .contact-card h2 {
      margin:0 0 4px;
      color:var(--navy);
      font-size:18px;
      line-height:1.15;
      letter-spacing:-0.01em;
    }
    .contact-subtitle { margin:0; color:var(--muted); font-size:13px; line-height:1.4; }
    .contact-body { padding:12px 14px 14px; display:grid; gap:8px; }
    .contact-line {
      padding:10px 12px;
      border:1px solid #e4ebf4;
      border-radius:12px;
      background:#fff;
      color:#3e5167;
      line-height:1.45;
      word-break:break-word;
    }
    .contact-label {
      display:block;
      margin-bottom:4px;
      font-size:11px;
      font-weight:800;
      letter-spacing:0.08em;
      text-transform:uppercase;
      color:#5c7088;
    }
    .button-row { display:flex; flex-wrap:wrap; gap:10px; margin-top:4px; }
    .button {
      display:inline-block;
      text-decoration:none;
      padding:11px 16px;
      border-radius:12px;
      font-weight:bold;
      font-size:14px;
      color:#fff;
      background:linear-gradient(135deg, var(--blue) 0%, var(--blue-dark) 100%);
      box-shadow:0 10px 22px rgba(26,95,180,0.18);
      transition:transform 0.16s ease, box-shadow 0.16s ease, filter 0.16s ease;
    }
    .button:hover { transform:translateY(-1px); box-shadow:0 14px 28px rgba(26,95,180,0.24); filter:saturate(1.04); }
    .empty {
      margin:0 16px 16px;
      padding:16px;
      border:1px dashed #c8d9ee;
      border-radius:16px;
      background:#fbfdff;
      color:var(--muted);
    }
    @media (max-width: 960px) {
      .grid { grid-template-columns:repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 720px) {
      .toolbar { grid-template-columns:1fr; }
      .grid { grid-template-columns:1fr; }
    }
  </style>
</head>
<body>
  <div class="shell">
    <section class="panel">
      <div class="hero">
        <h1>GCEMS Contacts</h1>
        <p>This directory is generated from the live GCEMS contacts feed so the worker stays current without separate manual upkeep.</p>
      </div>
      <div class="toolbar">
        <input id="contactSearch" type="search" placeholder="Search by name, role, group, phone, or email" />
        <select id="contactGroup">
          <option value="all">All groups</option>
        </select>
      </div>
      <div class="summary" id="contactSummary"></div>
      <div class="grid" id="contactGrid"></div>
      <div class="empty" id="contactEmpty" hidden>No contacts matched the current filters.</div>
    </section>
  </div>
  <script>
    const contacts = ${payload};
    const searchEl = document.getElementById('contactSearch');
    const groupEl = document.getElementById('contactGroup');
    const summaryEl = document.getElementById('contactSummary');
    const gridEl = document.getElementById('contactGrid');
    const emptyEl = document.getElementById('contactEmpty');

    const preferredGroups = ['Logistics', 'All Admin Phones', 'Hospitals', 'Duty Phones'];
    const groups = Array.from(new Set(contacts.map((contact) => contact.group).filter(Boolean))).sort((a, b) => {
      const leftIndex = preferredGroups.indexOf(a);
      const rightIndex = preferredGroups.indexOf(b);
      if (leftIndex !== -1 || rightIndex !== -1) {
        if (leftIndex === -1) return 1;
        if (rightIndex === -1) return -1;
        return leftIndex - rightIndex;
      }
      return a.localeCompare(b);
    });
    for (const group of groups) {
      const option = document.createElement('option');
      option.value = group;
      option.textContent = group;
      groupEl.appendChild(option);
    }

    function render() {
      const query = String(searchEl.value || '').trim().toLowerCase();
      const selectedGroup = groupEl.value;
      const visible = contacts.filter((contact) => {
        const groupMatch = selectedGroup === 'all' || contact.group === selectedGroup;
        if (!groupMatch) return false;
        const haystack = [contact.name, contact.subtitle, contact.group, contact.company, ...(contact.phones || []), ...(contact.emails || [])].join(' ').toLowerCase();
        return !query || haystack.includes(query);
      });

      summaryEl.textContent = visible.length + ' contact' + (visible.length === 1 ? '' : 's') + ' shown';
      emptyEl.hidden = visible.length !== 0;
      gridEl.innerHTML = visible.map((contact) => {
        const avatar = contact.photoUrl
          ? '<img src="' + contact.photoUrl + '" alt="' + escapeHtmlJs(contact.name) + ' photo" />'
          : escapeHtmlJs((contact.name || '?').trim().charAt(0) || '?');
        const phoneLines = (contact.phones || []).length
          ? '<div class="contact-line"><span class="contact-label">Phone</span>' + contact.phones.map((phone) => escapeHtmlJs(phone)).join('<br />') + '</div>'
          : '';
        const emailLines = (contact.emails || []).length
          ? '<div class="contact-line"><span class="contact-label">Email</span>' + contact.emails.map((email) => escapeHtmlJs(email)).join('<br />') + '</div>'
          : '';
        const buttons = [];
        if (contact.phoneHref) buttons.push('<a class="button" href="' + contact.phoneHref + '">📱 Call</a>');
        if (contact.emailHref) buttons.push('<a class="button" href="' + contact.emailHref + '">Email</a>');
        return '<article class="contact-card">' +
          '<div class="contact-head">' +
            '<div class="avatar">' + avatar + '</div>' +
            '<div class="contact-copy">' +
              '<div class="group-pill">' + escapeHtmlJs(contact.group || 'Contact') + '</div>' +
              '<h2>' + escapeHtmlJs(contact.name) + '</h2>' +
              '<p class="contact-subtitle">' + escapeHtmlJs(contact.subtitle || 'GCEMS contact') + '</p>' +
            '</div>' +
          '</div>' +
          '<div class="contact-body">' +
            phoneLines +
            emailLines +
            (buttons.length ? '<div class="button-row">' + buttons.join('') + '</div>' : '') +
          '</div>' +
        '</article>';
      }).join('');
    }

    function escapeHtmlJs(value) {
      return String(value)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;');
    }

    searchEl.addEventListener('input', render);
    groupEl.addEventListener('change', render);
    render();
  </script>
</body>
</html>`;
}
