const MONTH_PATTERN =
  "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";
const EMS1_INCOMPLETE_ASSIGNMENTS_URL =
  "https://olt.ems1academy.com/assigned-learning/dashboard/assignments/incomplete/";

const EMS1_HOMEPAGE_EXCLUDED_TITLES = new Set([
  "2026 emt refresher updates",
  "crisis intervention for telecommunicators",
  "instructor",
]);

export const EMS1_COURSE_CATALOG = [
  {
    slug: "power-stretcher-troubleshooting",
    title: "Power Stretcher Troubleshooting",
    aliases: ["power stretcher troubleshooting"],
    synopsis:
      "This 15-minute Back to the Basics module prepares EMTs to recognize and respond safely to common powered-stretcher problems. Learners will review pre-shift inspection priorities, analyze typical equipment failures, identify the correct initial response, understand manual override and emergency lowering principles, and determine when a stretcher must be removed from service and reported to protect patients, providers, and system readiness.",
  },
  {
    slug: "ob-kit-awareness",
    title: "OB Kit Awareness",
    aliases: ["ob kit awareness", "obstetrics kit awareness"],
    synopsis:
      "This 15-minute Back to the Basics module familiarizes EMTs with the major components of an obstetrics kit and connects each item to field-delivery and immediate newborn-care priorities. Through practical scenarios, learners will review their responsibilities during an uncomplicated delivery, identify red-flag obstetric emergencies that require rapid intervention and notification, and reinforce infection-control and post-delivery disposal practices.",
  },
  {
    slug: "emscharts-now-best-practices",
    title: "emsCharts NOW Best Practices",
    aliases: ["emscharts now best practices", "ems charts now best practices"],
    synopsis:
      "This 15-minute Back to the Basics module strengthens real-time EMS documentation habits using emsCharts NOW. Learners will examine how contemporaneous charting improves accuracy and QA outcomes, apply a consistent field workflow for recording vital signs, procedures, and event times, and identify common documentation errors so they can produce clearer, more complete, and more defensible patient-care records.",
  },
  {
    slug: "soft-restraints",
    title: "Soft Restraints",
    aliases: ["soft restraints"],
    synopsis:
      "This 15-minute Back to the Basics module helps EMTs make ethical, safe, and policy-aligned decisions when soft restraints may be needed during a behavioral emergency. Learners will analyze indications and contraindications, review safe positioning and continuous monitoring, apply manufacturer-aligned restraint principles in realistic scenarios, and reinforce the documentation and medical-control requirements that protect patient dignity and provider safety.",
  },
  {
    slug: "oxygen-filling-awareness",
    title: "Cascade / Oxygen Filling Awareness",
    aliases: ["cascade oxygen filling awareness", "oxygen filling awareness", "cascade filling awareness"],
    synopsis:
      "This 15-minute Back to the Basics module builds awareness of the safety and regulatory risks associated with medical-oxygen cascade and transfill systems. Learners will review the operational purpose of these systems, recognize high-risk behaviors involving compressed oxygen, and apply agency expectations for authorization, restriction, and reporting so that cylinder handling and equipment concerns are managed through a strong safety culture.",
  },
];

export function parseEms1AcademyEmail({ subject = "", bodyText = "", receivedAt = new Date().toISOString() } = {}) {
  const text = normalizeText(bodyText);
  const signal = `${subject}\n${text}`;
  const isEms1 = /\bEMS1\s+Academy\b/i.test(signal);
  const hasAssignmentShape = /\b(?:Assignment|Course)\s+Title\s*:/i.test(text) || /\bAssignment\s+Name\s*:/i.test(text);
  const hasAssignmentSubject = /\b(?:new\s+)?online\s+training\s+assignment\b/i.test(subject);
  const hasReminderSubject =
    /\b(?:assignment|training|course)\b.*\breminder\b|\breminder\b.*\b(?:assignment|training|course)\b/i.test(subject);
  const isAccountMessage =
    /\bwelcome\s+to\s+EMS1\s+Academy\b/i.test(subject) ||
    /\b(?:password\s+reset|reset\s+your\s+password|forgot\s+(?:your\s+)?password)\b/i.test(subject) ||
    /\binvites?\s+you\s+to\s+join\b/i.test(text) ||
    /\baccount\s+has\s+(?:already\s+)?been\s+created\b/i.test(text) ||
    /\b(?:one\s+step\s+remaining|activate\s+your\s+account)\b/i.test(text) ||
    /#reset-password\//i.test(text) ||
    /\b(?:activate|verify)\s+(?:your\s+)?account\b/i.test(signal);

  if (isAccountMessage || !isEms1 || (!hasAssignmentShape && !hasAssignmentSubject && !hasReminderSubject)) {
    return null;
  }

  const title = firstCapture(text, [
    /(?:^|\n)\s*(?:📌\s*)?(?:Assignment|Course)\s+Title\s*:\s*(.*?)(?=\s*(?:💻\s*)?(?:Assignment\s+)?Access\s*:|\s*(?:Assignment|Course)\s+Link\s*:|\n|$)/i,
    /(?:^|\n)\s*Assignment\s+Name\s*:\s*(.*?)(?=\s*(?:💻\s*)?(?:Assignment\s+)?Access\s*:|\s*(?:Assignment|Course)\s+Link\s*:|\n|$)/i,
  ]) || titleFromSubject(subject);
  if (!title) return null;

  const assignmentLink = extractAssignmentLink(text);
  const dueAt = extractDueDate(text);
  const startAt = extractStartDate(text);
  const isReminder = /\bremind(?:er|ing)?\b/i.test(signal);
  const reminder = isReminder ? extractReminderText(text) : "";
  const matchedAsset = matchEms1CourseAsset(title);

  return {
    id: assignmentId(title),
    title: sanitizeAssignmentTitle(title),
    assignmentLink,
    startAt,
    dueAt,
    description: matchedAsset?.synopsis || "",
    assetSlug: matchedAsset?.slug || "",
    assetTitle: matchedAsset?.title || "",
    lastReminder: reminder,
    reminderCount: isReminder ? 1 : 0,
    lastReminderAt: isReminder ? receivedAt : "",
    receivedAt,
    updatedAt: receivedAt,
  };
}

export function mergeEms1Assignments(existing = [], incoming) {
  const normalized = Array.isArray(existing)
    ? existing.map(normalizeAssignmentRecord).filter((item) => !isEms1HomepageExcluded(item.title))
    : [];
  if (!incoming) return dedupeAssignments(normalized);

  const next = normalizeAssignmentRecord(incoming);
  if (isEms1HomepageExcluded(next.title)) return dedupeAssignments(normalized);
  const index = normalized.findIndex(
    (item) => item.id === next.id || normalizeKey(item.title) === normalizeKey(next.title),
  );
  if (index < 0) return dedupeAssignments([...normalized, next]);

  const previous = normalized[index];
  normalized[index] = normalizeAssignmentRecord({
    ...previous,
    ...next,
    assignmentLink: next.assignmentLink || previous.assignmentLink,
    startAt: next.startAt || previous.startAt,
    dueAt: next.dueAt || previous.dueAt,
    description: next.description || previous.description,
    assetSlug: next.assetSlug || previous.assetSlug,
    assetTitle: next.assetTitle || previous.assetTitle,
    lastReminder: next.lastReminder || previous.lastReminder,
    lastReminderAt: next.lastReminderAt || previous.lastReminderAt,
    reminderCount: Number(previous.reminderCount || 0) + Number(next.reminderCount || 0),
    receivedAt: previous.receivedAt || next.receivedAt,
  });
  return dedupeAssignments(normalized);
}

export function filterActiveEms1Assignments(records = [], now = new Date()) {
  const nowTime = now.getTime();
  return dedupeAssignments(records)
    .filter((item) => !isEms1HomepageExcluded(item.title))
    .filter((item) => {
      const start = parseDate(item.startAt);
      const due = parseDate(item.dueAt);
      if (start && nowTime < start.getTime()) return false;
      return !due || nowTime <= endOfIsoDate(due).getTime();
    })
    .sort((left, right) => dueTime(left.dueAt) - dueTime(right.dueAt));
}

export function isEms1HomepageExcluded(title = "") {
  return EMS1_HOMEPAGE_EXCLUDED_TITLES.has(normalizeKey(title));
}

export function matchEms1CourseAsset(title = "") {
  const key = normalizeKey(title).replace(/^back to the basics?\s+/, "");
  return EMS1_COURSE_CATALOG.find((course) =>
    course.aliases.some((alias) => key.includes(normalizeKey(alias)) || normalizeKey(alias).includes(key)),
  ) || null;
}

export function normalizeAssignmentRecord(input = {}) {
  const title = sanitizeAssignmentTitle(input.title || "Untitled assignment");
  return {
    id: assignmentId(title),
    title,
    assignmentLink: normalizeAssignmentLink(input.assignmentLink),
    startAt: normalizeIso(input.startAt),
    dueAt: normalizeIso(input.dueAt),
    description: cleanField(input.description),
    assetSlug: cleanField(input.assetSlug),
    assetTitle: cleanField(input.assetTitle),
    lastReminder: cleanField(input.lastReminder),
    reminderCount: Math.max(0, Number(input.reminderCount || 0)),
    lastReminderAt: normalizeIso(input.lastReminderAt),
    receivedAt: normalizeIso(input.receivedAt),
    updatedAt: normalizeIso(input.updatedAt),
  };
}

function extractAssignmentLink(text) {
  const labeled = firstCapture(text, [
    /(?:💻\s*)?(?:Assignment\s+)?Access\s*:\s*<?(https?:\/\/[^\s>]+)/i,
    /(?:Assignment|Course)\s+Link\s*:\s*<?(https?:\/\/[^\s>]+)/i,
  ]);
  if (labeled) return normalizeAssignmentLink(labeled);
  const urls = text.match(/https?:\/\/[^\s<>"']+/gi) || [];
  return normalizeAssignmentLink(urls.find((url) => /ems1academy|lexipol/i.test(url)) || "");
}

function normalizeAssignmentLink(value) {
  const link = safeHttpUrl(value);
  if (!link) return "";
  try {
    const url = new URL(link);
    const isEms1Login = /(^|\.)ems1academy\.com$/i.test(url.hostname) && /^\/login\/?$/i.test(url.pathname);
    const hasDestination = url.searchParams.has("next") || url.searchParams.has("returnUrl") || url.searchParams.has("redirect");
    return isEms1Login && !hasDestination ? EMS1_INCOMPLETE_ASSIGNMENTS_URL : link;
  } catch {
    return link;
  }
}

function extractDueDate(text) {
  const candidates = [
    new RegExp(`(?:due|complete(?:d)?\\s+by)(?:\\s+date)?\\s*(?:is|on|:)?\\s*(${MONTH_PATTERN}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,)?\\s+\\d{4}(?:\\s+(?:at\\s+)?\\d{1,2}:\\d{2}\\s*(?:a\\.?m\\.?|p\\.?m\\.?)?)?)`, "i"),
    /(?:due|complete(?:d)?\s+by)(?:\s+date)?\s*(?:is|on|:)?\s*(\d{1,2}\/\d{1,2}\/\d{2,4}(?:\s+(?:at\s+)?\d{1,2}:\d{2}\s*(?:a\.?m\.?|p\.?m\.?)?)?)/i,
    /(?:due|complete(?:d)?\s+by)(?:\s+date)?\s*(?:is|on|:)?\s*(\d{4}-\d{2}-\d{2})/i,
  ];
  return parsedDateCapture(text, candidates, { endOfDay: true });
}

function extractStartDate(text) {
  const candidates = [
    new RegExp(`(?:start(?:s|ing)?|begin(?:s|ning)?|available)(?:\\s+date)?\\s*(?:is|on|:)?\\s*(${MONTH_PATTERN}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,)?\\s+\\d{4}(?:\\s+(?:at\\s+)?\\d{1,2}:\\d{2}\\s*(?:a\\.?m\\.?|p\\.?m\\.?)?)?)`, "i"),
    /(?:start(?:s|ing)?|begin(?:s|ning)?|available)(?:\s+date)?\s*(?:is|on|:)?\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/i,
    /(?:start(?:s|ing)?|begin(?:s|ning)?|available)(?:\s+date)?\s*(?:is|on|:)?\s*(\d{4}-\d{2}-\d{2})/i,
  ];
  return parsedDateCapture(text, candidates);
}

function parsedDateCapture(text, patterns, { endOfDay = false } = {}) {
  const value = firstCapture(text, patterns);
  if (!value) return "";
  const normalized = value.replace(/(\d)(st|nd|rd|th)\b/gi, "$1").replace(/\bat\b/i, "");
  const date = parseEms1EasternDate(normalized, { endOfDay }) || parseDate(normalized);
  return date ? date.toISOString() : "";
}

function parseEms1EasternDate(value, { endOfDay = false } = {}) {
  const text = cleanField(value).replace(/,/g, "");
  const monthNames = {
    jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3,
    apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
    aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10,
    october: 10, nov: 11, november: 11, dec: 12, december: 12,
  };
  let year;
  let month;
  let day;
  let match = text.match(/^([A-Za-z]+)\s+(\d{1,2})\s+(\d{4})/);
  if (match && monthNames[match[1].toLowerCase()]) {
    month = monthNames[match[1].toLowerCase()];
    day = Number(match[2]);
    year = Number(match[3]);
  } else if ((match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/))) {
    month = Number(match[1]);
    day = Number(match[2]);
    year = Number(match[3]);
    if (year < 100) year += 2000;
  } else if ((match = text.match(/^(\d{4})-(\d{2})-(\d{2})/))) {
    year = Number(match[1]);
    month = Number(match[2]);
    day = Number(match[3]);
  } else {
    return null;
  }

  const timeMatch = text.match(/\b(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\b/i);
  let hour = timeMatch ? Number(timeMatch[1]) : endOfDay ? 23 : 0;
  const minute = timeMatch ? Number(timeMatch[2]) : endOfDay ? 59 : 0;
  const second = timeMatch?.[3] ? Number(timeMatch[3]) : endOfDay && !timeMatch ? 59 : 0;
  const millisecond = endOfDay && !timeMatch ? 999 : 0;
  const meridiem = String(timeMatch?.[4] || "").toLowerCase();
  if (meridiem.startsWith("p") && hour < 12) hour += 12;
  if (meridiem.startsWith("a") && hour === 12) hour = 0;

  return easternWallTimeToDate({ year, month, day, hour, minute, second, millisecond });
}

function easternWallTimeToDate({ year, month, day, hour, minute, second, millisecond }) {
  const wallTime = Date.UTC(year, month - 1, day, hour, minute, second, millisecond);
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(new Date(wallTime)).map((part) => [part.type, part.value]),
  );
  const representedAsUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
    millisecond,
  );
  return new Date(wallTime - (representedAsUtc - wallTime));
}

function extractReminderText(text) {
  const explicit = firstCapture(text, [/(?:^|\n)\s*(?:⚠️\s*)?Reminder\s*:\s*([^\n]+)/i]);
  return cleanField(explicit || "EMS1 Academy sent a course reminder.");
}

function titleFromSubject(subject) {
  return cleanField(String(subject || "")
    .replace(/^\s*(?:(?:FW|FWD|RE)\s*:\s*)+/i, "")
    .replace(/^[^A-Za-z0-9]+/, "")
    .replace(/^\s*(?:EMS1\s+Academy\s*[-:|]\s*)/i, "")
    .replace(/^\s*(?:new\s+)?online\s+training\s+assignment\s*[-:|]\s*/i, "")
    .replace(/^\s*(?:assignment|training|course)?\s*reminder\s*[-:|]\s*/i, "")
    .replace(/^\s*(?:new\s+)?(?:course\s+)?assignment\s*[-:|]\s*/i, ""));
}

function assignmentId(title) {
  return `ems1-${normalizeKey(title).replace(/\s+/g, "-").slice(0, 100)}`;
}

function sanitizeAssignmentTitle(value) {
  return cleanField(value)
    .replace(/\s*(?:💻\s*)?(?:Assignment\s+)?Access\s*:.*$/i, "")
    .replace(/\s*(?:Assignment|Course)\s+Link\s*:.*$/i, "")
    .replace(/[\s📌💻]+$/gu, "")
    .trim();
}

function dedupeAssignments(assignments) {
  const byId = new Map();
  for (const item of assignments.map(normalizeAssignmentRecord)) {
    const previous = byId.get(item.id);
    if (!previous || Date.parse(item.updatedAt || 0) >= Date.parse(previous.updatedAt || 0)) byId.set(item.id, item);
  }
  return Array.from(byId.values());
}

function endOfIsoDate(date) {
  const copy = new Date(date.getTime());
  if (copy.getUTCHours() === 0 && copy.getUTCMinutes() === 0 && copy.getUTCSeconds() === 0) {
    copy.setUTCHours(23, 59, 59, 999);
  }
  return copy;
}

function dueTime(value) {
  const date = parseDate(value);
  return date ? endOfIsoDate(date).getTime() : Number.MAX_SAFE_INTEGER;
}

function firstCapture(text, patterns) {
  for (const pattern of patterns) {
    const match = String(text || "").match(pattern);
    if (match?.[1]) return cleanField(match[1]);
  }
  return "";
}

function safeHttpUrl(value) {
  const candidate = cleanField(value).replace(/[),.;]+$/, "");
  try {
    const url = new URL(candidate);
    return /^https?:$/.test(url.protocol) ? url.toString() : "";
  } catch {
    return "";
  }
}

function normalizeIso(value) {
  const date = parseDate(value);
  return date ? date.toISOString() : "";
}

function parseDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(String(value));
  return Number.isFinite(date.getTime()) ? date : null;
}

function cleanField(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function normalizeText(value) {
  return String(value || "").replace(/\r\n?/g, "\n").replace(/[\u00a0\t]+/g, " ").trim();
}

function normalizeKey(value) {
  return cleanField(value).toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
}
