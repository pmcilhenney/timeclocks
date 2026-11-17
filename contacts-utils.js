const ALLOWED_EMAIL_DOMAINS = ["co.gloucester.nj.us", "gcemstrainingacademy.org"];
const HEADER_LABELS = new Set(["all admin phones", "duty phones", "hospitals", "logistics"]);
const BLOCKED_PHONE_DIGITS = new Set(["28863700"]);
const HOSPITAL_SOURCE_PATTERN = /\b(?:hospital|medical center|emergency department|trauma|sed)\b/i;

export function normalizeHospitalName(value = "") {
  return String(value || "").replace(/\bCooper University Hospital\b(?!\s+Cape Regional)/gi, "Cooper Norcross University Hospital");
}

export function toDataUri(photoBase64) {
  if (!photoBase64) return "";
  return `data:image/png;base64,${photoBase64}`;
}

export function formatPhoneNumber(value) {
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

export function toPhoneHref(value) {
  const digits = String(value || "").replace(/[^\d+]/g, "");
  return digits ? `tel:${digits}` : "";
}

export function filterAllowedEmails(emails = []) {
  return Array.from(
    new Set(
      (Array.isArray(emails) ? emails : [])
        .map((email) => String(email || "").trim())
        .filter(Boolean)
        .filter((email) => {
          const domain = email.toLowerCase().split("@")[1] || "";
          return ALLOWED_EMAIL_DOMAINS.some((allowed) => domain === allowed || domain.endsWith(`.${allowed}`));
        }),
    ),
  );
}

export function inferContactGroup(contact) {
  const name = String(contact.name || "").trim();
  const subtitle = String(contact.subtitle || "").trim();
  const group = String(contact.group || "").trim();
  const company = String(contact.company || "").trim();
  const source = `${name} ${subtitle} ${group} ${company}`.toLowerCase();

  if (source.includes("logistics")) return "Logistics";
  if (source.includes("bls unit") || /\bbls\s*\d+\b|\bqrv\s*\d+\b/i.test(source)) return "Duty Phones";
  if (HOSPITAL_SOURCE_PATTERN.test(source)) return "Hospitals";
  return "All Admin Phones";
}

export function normalizeContactsForDisplay(contacts = []) {
  return contacts
    .map((contact) => {
      const name = normalizeHospitalName(contact.name).trim();
      const subtitle = normalizeHospitalName(contact.subtitle).trim();
      const company = normalizeHospitalName(contact.company).trim();
      const jobTitle = String(contact.jobTitle || "").trim();
      const capabilities = String(contact.capabilities || "").trim();
      const doorCode = String(contact.doorCode || "").trim();
      const loungeCode = String(contact.loungeCode || "").trim();
      const workAddress = String(contact.workAddress || "").trim();
      const rawGroup = String(contact.group || "").trim();
      const phones = Array.from(
        new Set(
          (Array.isArray(contact.phones) ? contact.phones : [])
            .filter((phone) => !BLOCKED_PHONE_DIGITS.has(String(phone || "").replace(/\D/g, "")))
            .map((phone) => formatPhoneNumber(phone))
            .filter(Boolean),
        ),
      );
      const emails = filterAllowedEmails(contact.emails || []);
      const hasContactDetails = Boolean(
        phones.length ||
          emails.length ||
          capabilities ||
          doorCode ||
          loungeCode ||
          workAddress ||
          String(contact.notes || "").trim() ||
          String(contact.photoBase64 || "").trim(),
      );

      if (!name) return null;
      if (HEADER_LABELS.has(name.toLowerCase()) || HEADER_LABELS.has(rawGroup.toLowerCase())) return null;
      if (!hasContactDetails) return null;

      return {
        id: String(contact.id || ""),
        name,
        subtitle: subtitle || company || "GCEMS contact",
        jobTitle,
        group: inferContactGroup(contact),
        sourceGroup: rawGroup,
        company,
        notes: String(contact.notes || "").trim(),
        capabilities,
        doorCode,
        loungeCode,
        workAddress,
        phones,
        emails,
        photoBase64: String(contact.photoBase64 || "").trim(),
        photoUrl: toDataUri(contact.photoBase64),
        phoneHref: toPhoneHref(phones[0]),
        emailHref: emails[0] ? `mailto:${emails[0]}` : "",
      };
    })
    .filter(Boolean);
}

export function normalizeKey(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function extractUnitAliases(value) {
  const matches = String(value || "").match(/\b(?:BLS\s*\d+|QRV\s*\d+|GCEMS\s*Admin)\b/gi) || [];
  return Array.from(new Set(matches.map((match) => match.replace(/\s+/g, " ").trim())));
}

export function buildUnitPhoneMap(contacts = []) {
  const map = new Map();

  for (const contact of normalizeContactsForDisplay(contacts)) {
    const aliases = new Set([
      ...extractUnitAliases(contact.name),
      ...extractUnitAliases(contact.subtitle),
      ...extractUnitAliases(contact.company),
    ]);

    for (const alias of aliases) {
      if (!map.has(alias)) {
        map.set(alias, {
          phone: contact.phones[0] || "",
          href: contact.phoneHref || "",
        });
      }
    }
  }

  return map;
}
