const EASTERN_TIME_ZONE = "America/New_York";
const APPROVAL_PATTERN = /\b(?:approved|authorized|permitted|allowed|ok(?:ay)?|may\s+wear|can\s+wear|will\s+be\s+allowed)\b/i;
const REVERSAL_PATTERN = /\b(?:not\s+approved|no\s+longer\s+approved|cancel(?:ed|led)|rescinded|revoked|denied|prohibited|not\s+authorized|not\s+permitted)\b/i;
const POLO_PATTERN = /\bpolos?\b/i;

export function parseUniformAdvisoryEmail(bodyText, options = {}) {
  const text = String(bodyText || "").replace(/\r/g, "").trim();
  const signalText = [options.source?.subject, text].filter(Boolean).join("\n");
  if (!POLO_PATTERN.test(signalText) || !APPROVAL_PATTERN.test(signalText) || REVERSAL_PATTERN.test(signalText)) {
    return null;
  }

  const sentAt = parseAladtecMessageSentAt(text) || parseDateOrNull(options.receivedAt) || new Date();
  const supervisor = extractSupervisorName(text) || "Supervisor";
  const messageText = extractAdvisoryMessageText(text);
  const window = inferPoloApprovalWindow([options.source?.subject, messageText || text].filter(Boolean).join(" "), sentAt);

  if (!window) return null;

  const id = `polo-${sentAt.toISOString().replace(/[^0-9]/g, "").slice(0, 12)}-${normalizeId(supervisor)}`;

  return {
    id,
    type: "polo",
    supervisor,
    message: messageText || text,
    receivedAt: options.receivedAt || new Date().toISOString(),
    sentAt: sentAt.toISOString(),
    startsAt: sentAt.toISOString(),
    coverageStartsAt: window.coverageStart.toISOString(),
    expiresAt: window.coverageEnd.toISOString(),
    createdAt: new Date().toISOString(),
    source: options.source || {},
  };
}

export function inferPoloApprovalWindow(messageText, sentAtInput) {
  const sentAt = parseDateOrNull(sentAtInput) || new Date();
  const message = String(messageText || "").toLowerCase();
  const sentParts = getEasternParts(sentAt);
  const sentMinutes = sentParts.hour * 60 + sentParts.minute;

  const hasTonight = /\b(?:tonight|this\s+evening|night\s+shift)\b/.test(message);
  const hasTomorrow = /\btomorrow\b/.test(message);
  const hasToday = /\b(?:today|this\s+afternoon|this\s+day)\b/.test(message);
  const hasWeekend = /\b(?:weekend|holiday\s+weekend)\b/.test(message);
  const hasDayShift = /\b(?:day\s+shift|day\s+shifts|days)\b/.test(message);
  const hasNightShift = /\b(?:night\s+shift|night\s+shifts|nights|overnight)\b/.test(message) || hasTonight;
  const hasBothShifts = /day\s+and\s+night|night\s+and\s+day|both\s+shifts|all\s+shifts|day\/night/i.test(message);
  const hasNextOperationalPeriod = /next\s+operational\s+period|next\s+op(?:erations?)?\s+period/i.test(message);
  const explicitDateTargets = extractExplicitMonthDayTargets(message, sentParts);

  let coverageStart = null;
  let coverageEnd = null;
  const include = (start, end) => {
    if (!coverageStart || start < coverageStart) coverageStart = start;
    if (!coverageEnd || end > coverageEnd) coverageEnd = end;
  };

  if (explicitDateTargets.length) {
    for (const target of explicitDateTargets) {
      includeShiftWindow(target, { hasDayShift, hasNightShift, hasBothShifts }, include);
    }
  }

  if (!explicitDateTargets.length && hasTonight) {
    include(easternDateAt(sentParts.year, sentParts.month, sentParts.day, 18, 0), easternDateAtOffset(sentParts, 1, 6, 0));
  }

  if (!explicitDateTargets.length && hasTomorrow) {
    const tomorrow = addEasternDays(sentParts, 1);
    includeShiftWindow(tomorrow, { hasDayShift, hasNightShift, hasBothShifts }, include);
  }

  if (!coverageEnd && !explicitDateTargets.length && hasWeekend) {
    includeWeekendWindow(sentParts, include);
  }

  if (!coverageEnd && !hasTomorrow && !hasTonight && !hasWeekend && (hasToday || hasDayShift || hasNightShift)) {
    if (hasNightShift && !hasDayShift) {
      include(easternDateAt(sentParts.year, sentParts.month, sentParts.day, 18, 0), easternDateAtOffset(sentParts, 1, 6, 0));
    } else if (hasDayShift && !hasNightShift) {
      include(sentAt, easternDateAt(sentParts.year, sentParts.month, sentParts.day, 18, 0));
    } else {
      include(sentAt, easternDateAtOffset(sentParts, 1, 6, 0));
    }
  }

  if (!coverageEnd && hasNextOperationalPeriod) {
    const nextStart = sentMinutes < 360
      ? easternDateAt(sentParts.year, sentParts.month, sentParts.day, 6, 0)
      : sentMinutes < 1080
        ? easternDateAt(sentParts.year, sentParts.month, sentParts.day, 18, 0)
        : easternDateAtOffset(sentParts, 1, 6, 0);
    include(nextStart, addHours(nextStart, 12));
  }

  if (!coverageEnd) {
    include(sentAt, easternDateAtOffset(sentParts, sentMinutes >= 1080 ? 2 : 1, 6, 0));
  }

  if (coverageEnd <= sentAt) {
    coverageEnd = addHours(sentAt, 12);
  }

  return {
    coverageStart: coverageStart && coverageStart > sentAt ? coverageStart : sentAt,
    coverageEnd,
  };
}

function includeShiftWindow(dayParts, shiftFlags, include) {
  const { hasDayShift, hasNightShift, hasBothShifts } = shiftFlags;
  if (hasBothShifts || (hasDayShift && hasNightShift) || (!hasDayShift && !hasNightShift)) {
    include(easternDateAt(dayParts.year, dayParts.month, dayParts.day, 6, 0), easternDateAtOffset(dayParts, 1, 6, 0));
  } else if (hasDayShift) {
    include(easternDateAt(dayParts.year, dayParts.month, dayParts.day, 6, 0), easternDateAt(dayParts.year, dayParts.month, dayParts.day, 18, 0));
  } else if (hasNightShift) {
    include(easternDateAt(dayParts.year, dayParts.month, dayParts.day, 18, 0), easternDateAtOffset(dayParts, 1, 6, 0));
  }
}

function includeWeekendWindow(sentParts, include) {
  const dayOfWeek = easternDayOfWeek(sentParts);
  const daysSinceFriday = (dayOfWeek + 2) % 7;
  let fridayOffset = -daysSinceFriday;
  const mondayOffsetFromFriday = 3;
  const currentWeekendEnd = easternDateAtOffset(sentParts, fridayOffset + mondayOffsetFromFriday, 6, 0);
  const sentDate = easternDateAt(sentParts.year, sentParts.month, sentParts.day, sentParts.hour, sentParts.minute);

  if (sentDate >= currentWeekendEnd) {
    fridayOffset += 7;
  }

  include(easternDateAtOffset(sentParts, fridayOffset, 6, 0), easternDateAtOffset(sentParts, fridayOffset + mondayOffsetFromFriday, 6, 0));
}

function extractExplicitMonthDayTargets(message, sentParts) {
  const targets = [];
  const seen = new Set();
  const pattern = /\b(?:(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(?:day)?\s+)?(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/gi;
  let match;

  while ((match = pattern.exec(String(message || "")))) {
    const month = Number(match[1]);
    const day = Number(match[2]);
    if (month < 1 || month > 12 || day < 1 || day > 31) continue;

    let year = match[3] ? Number(match[3]) : sentParts.year;
    if (year < 100) year += 2000;
    if (!match[3] && (month < sentParts.month || (month === sentParts.month && day < sentParts.day))) {
      year += 1;
    }

    const key = `${year}-${month}-${day}`;
    if (seen.has(key)) continue;
    seen.add(key);
    targets.push({ year, month, day });
  }

  return targets;
}

function extractSupervisorName(text) {
  const source = String(text || "");
  const match =
    source.match(/Message\s+From\s+(.+?)\s+of\s+Gloucester\s+County\s+EMS\s+on\b/i) ||
    source.match(/(?:^|\n)\s*From:\s*(.+?)\s*(?:\([^)]*\))?\s*:\s*/i);
  const raw = match ? match[1] : "";
  return raw.replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim();
}

function extractAdvisoryMessageText(text) {
  const lines = String(text || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const firstMessageLine = lines.findIndex((line) => /Message\s+From\b/i.test(line));
  const candidates = firstMessageLine >= 0 ? lines.slice(firstMessageLine + 1) : lines;
  const joined = candidates
    .filter((line) => !/^[-–—\s]+$/.test(line))
    .join(" ")
    .replace(/Message\s+From\s+.+?\s+of\s+Gloucester\s+County\s+EMS\s+on\s+[A-Z][a-z]{2,9}\s+\d{1,2},\s+\d{4}\s+at\s+\d{1,2}:\d{2}:?\s*/gi, "")
    .replace(/^From:\s*.+?\s*(?:\([^)]*\))?\s*:\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();

  return dedupeRepeatedSentences(joined);
}

function dedupeRepeatedSentences(value) {
  const source = String(value || "").trim();
  if (!source) return "";

  const sentences = source.split(/(?<=[.!?])\s+/).map((sentence) => sentence.trim()).filter(Boolean);
  if (sentences.length < 2) return source;

  const seen = new Set();
  const deduped = [];
  for (const sentence of sentences) {
    const key = sentence.toLowerCase().replace(/\s+/g, " ").replace(/[^\w\s/]/g, "").trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    deduped.push(sentence);
  }

  return deduped.join(" ");
}

function parseAladtecMessageSentAt(text) {
  const match = String(text || "").match(/\bon\s+([A-Z][a-z]{2,9}\s+\d{1,2},\s+\d{4})\s+at\s+(\d{1,2}):(\d{2})/i);
  if (!match) return null;
  const [, datePart, hourText, minuteText] = match;
  return parseEasternDateTime(`${datePart} ${hourText}:${minuteText}`);
}

function parseEasternDateTime(value) {
  const parsed = new Date(`${value} GMT-0400`);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function parseDateOrNull(value) {
  const parsed = value ? new Date(value) : null;
  return parsed && Number.isFinite(parsed.getTime()) ? parsed : null;
}

function getEasternParts(value) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: EASTERN_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(value);
  const lookup = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    year: Number(lookup.year),
    month: Number(lookup.month),
    day: Number(lookup.day),
    hour: Number(lookup.hour),
    minute: Number(lookup.minute),
  };
}

function easternDateAt(year, month, day, hour, minute) {
  return new Date(Date.UTC(year, month - 1, day, hour + 4, minute, 0));
}

function easternDateAtOffset(parts, dayOffset, hour, minute) {
  const base = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + dayOffset, 12, 0, 0));
  const next = getEasternParts(base);
  return easternDateAt(next.year, next.month, next.day, hour, minute);
}

function addEasternDays(parts, dayOffset) {
  const base = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + dayOffset, 12, 0, 0));
  return getEasternParts(base);
}

function easternDayOfWeek(parts) {
  const date = easternDateAt(parts.year, parts.month, parts.day, 12, 0);
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: EASTERN_TIME_ZONE,
    weekday: "short",
  }).format(date);
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(weekday);
}

function addHours(date, hours) {
  return new Date(date.getTime() + hours * 60 * 60 * 1000);
}

function normalizeId(value) {
  return String(value || "supervisor")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}
