import { renderDirectoryPage } from "./directory-page.js";
import { renderLandingPage } from "./landing-page.js";

const CALENDAR_FEED_URL =
  "https://secure4.aladtec.com/gcems/index.php?action=ical_sync&utc=1&uid=TfxPiEfZiXd3do9KK99y6srVltfp0NnTFiCHitAgxtlVkbwYdwv2ZHtzYJZ3kGGjkHzJi4MWmJvVW4PvJu8U8qamuPwhmCy4Llve305";
const CALENDAR_CACHE_TTL_MS = 15 * 60 * 1000;
const CALENDAR_RETRY_BACKOFF_MS = 5 * 60 * 1000;

let calendarCache = {
  events: [],
  fetchedAt: 0,
  lastAttemptAt: 0,
};

const SCHEDULE = [
  {
    date: "2026-04-01T00:00:00Z",
    image: "https://www.gc-ems.com/files/gallery/4/April.png",
  },
  {
    date: "2026-04-22T00:00:00Z",
    image: "https://www.gc-ems.com/files/gallery/4/May.png",
  },
  {
    date: "2026-05-20T00:00:00Z",
    image: "https://www.gc-ems.com/files/gallery/4/June.png",
  },
  {
    date: "2026-06-24T00:00:00Z",
    image: "https://www.gc-ems.com/files/gallery/4/July.png",
  },
  {
    date: "2026-07-22T00:00:00Z",
    image: "https://www.gc-ems.com/files/gallery/4/August.png",
  },
  {
    date: "2026-08-19T00:00:00Z",
    image: "https://www.gc-ems.com/files/gallery/4/September.png",
  },
  {
    date: "2026-09-23T00:00:00Z",
    image: "https://www.gc-ems.com/files/gallery/4/October.png",
  },
  {
    date: "2026-10-21T00:00:00Z",
    image: "https://www.gc-ems.com/files/gallery/4/November.png",
  },
  {
    date: "2026-11-11T00:00:00Z",
    image: "https://www.gc-ems.com/files/gallery/4/December.png",
  },
];

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const now = new Date();

    if (request.method === "GET" && url.pathname === "/directory") {
      return new Response(renderDirectoryPage(), {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    if (request.method === "GET" && url.pathname === "/events") {
      const events = await fetchCalendarEvents(now);
      return new Response(renderEventsPage(events), {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    if (
      request.method === "GET" &&
      (url.pathname === "/" || url.pathname === "/landing")
    ) {
      const nextChange = getNextScheduledChange(now);
      const events = await fetchCalendarEvents(now);
      return new Response(
        renderLandingPage({
          origin: url.origin,
          nextImageChangeIso: nextChange ? nextChange.date : null,
          nextImageLabel: nextChange ? formatEasternDate(nextChange.date) : "No future schedule set",
          nowIso: now.toISOString(),
          events,
        }),
        {
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
          },
        },
      );
    }

    if (request.method === "GET" && url.pathname === "/monthly-image") {
      const selectedImage = getScheduledImage(now);
      return Response.redirect(selectedImage, 302);
    }

    return new Response("Not found", {
      status: 404,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  },
};

function getScheduledImage(now) {
  let selectedImage = SCHEDULE[0].image;

  for (const item of SCHEDULE) {
    if (now >= new Date(item.date)) {
      selectedImage = item.image;
    }
  }

  return selectedImage;
}

function getNextScheduledChange(now) {
  for (const item of SCHEDULE) {
    const changeDate = new Date(item.date);
    if (now < changeDate) {
      return item;
    }
  }

  return null;
}

function formatEasternDate(isoDate) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(isoDate));
}

async function fetchCalendarEvents(now) {
  const nowMs = now.getTime();
  const cacheAge = nowMs - calendarCache.fetchedAt;
  const attemptAge = nowMs - calendarCache.lastAttemptAt;

  if (calendarCache.events.length && cacheAge < CALENDAR_CACHE_TTL_MS) {
    return calendarCache.events;
  }

  if (attemptAge < CALENDAR_RETRY_BACKOFF_MS) {
    return calendarCache.events;
  }

  calendarCache.lastAttemptAt = nowMs;

  try {
    const response = await fetch(CALENDAR_FEED_URL, {
      headers: {
        Accept: "text/calendar,text/plain;q=0.9,*/*;q=0.8",
      },
      cf: {
        cacheTtl: 300,
        cacheEverything: true,
      },
    });

    if (!response.ok) {
      return calendarCache.events;
    }

    const text = await response.text();
    if (!text.includes("BEGIN:VEVENT")) {
      return calendarCache.events;
    }

    const events = parseIcsEvents(text)
      .map((event) => normalizeEvent(event))
      .filter(Boolean);

    const upcoming = events
      .filter((event) => event.end >= now)
      .sort((a, b) => a.start - b.start)
      .slice(0, 6);

    const selectedEvents = upcoming.length
      ? upcoming
      : events
      .sort((a, b) => b.start - a.start)
      .slice(0, 6)
      .reverse();

    calendarCache = {
      events: selectedEvents,
      fetchedAt: nowMs,
      lastAttemptAt: nowMs,
    };

    return selectedEvents;
  } catch {
    return calendarCache.events;
  }
}

function parseIcsEvents(icsText) {
  const unfolded = icsText.replace(/\r?\n[ \t]/g, "");
  const matches = unfolded.match(/BEGIN:VEVENT[\s\S]*?END:VEVENT/g) || [];

  return matches.map((block) => {
    const lines = block.split(/\r?\n/);
    const event = {};

    for (const line of lines) {
      const separatorIndex = line.indexOf(":");
      if (separatorIndex === -1) continue;

      const rawKey = line.slice(0, separatorIndex);
      const value = line.slice(separatorIndex + 1);
      const key = rawKey.split(";")[0];

      if (!event[key]) {
        event[key] = value;
      }
    }

    return event;
  });
}

function normalizeEvent(event) {
  const start = parseIcsDate(event.DTSTART);
  const end = parseIcsDate(event.DTEND) || start;
  const summary = cleanText(event.SUMMARY || "");
  const description = cleanText(event.DESCRIPTION || "");
  const location = cleanText(event.LOCATION || "");

  if (!start || !summary) {
    return null;
  }

  const registrationUrl = extractFirstUrl(description);
  const cancelled = /\bcancel+ed\b|\bcanceled\b/i.test(summary) || /\bcancel+ed\b|\bcanceled\b/i.test(description);

  return {
    start,
    end,
    title: summary.replace(/\s*@\s*Gloucester County EMS$/i, "").trim(),
    location,
    description,
    descriptionPreview: summarizeDescription(description, location),
    registrationUrl,
    cancelled,
    dateLabel: new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      weekday: "short",
      month: "short",
      day: "numeric",
    }).format(start),
    timeLabel: formatEventTimeRange(start, end),
    kind: classifyEvent(summary, description),
  };
}

function parseIcsDate(value) {
  if (!value) return null;

  const match = value.match(
    /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?)?(Z)?$/,
  );
  if (!match) return null;

  const [, year, month, day, hour = "00", minute = "00", second = "00", zulu] = match;

  if (zulu) {
    return new Date(
      Date.UTC(
        Number(year),
        Number(month) - 1,
        Number(day),
        Number(hour),
        Number(minute),
        Number(second),
      ),
    );
  }

  return new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
  );
}

function cleanText(value) {
  return String(value || "")
    .replace(/\\n/g, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\")
    .trim();
}

function extractFirstUrl(text) {
  const match = String(text || "").match(/https?:\/\/[^\s)]+/i);
  return match ? match[0].replace(/[.,;:]+$/, "") : "";
}

function summarizeDescription(description, location) {
  const source = (description || "").replace(/\s+/g, " ").trim();
  if (source) {
    return source.length > 170 ? `${source.slice(0, 167)}...` : source;
  }

  if (location) {
    return "Location details are listed for this event.";
  }

  return "Additional details were not included in the event feed.";
}

function formatEventTimeRange(start, end) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    hour: "numeric",
    minute: "2-digit",
  });

  return `${formatter.format(start)} - ${formatter.format(end)} Eastern`;
}

function classifyEvent(summary, description) {
  const source = `${summary} ${description}`.toLowerCase();

  if (source.includes("refresher")) return "Refresher";
  if (source.includes("cpr")) return "CPR";
  if (source.includes("community")) return "Community";
  if (source.includes("drill")) return "Drill";
  if (source.includes("event crew")) return "Event Crew";
  if (source.includes("expanded scope")) return "Expanded Scope";
  if (source.includes("training")) return "Training";
  if (source.includes("flag")) return "Notice";

  return "Event";
}

function renderEventsPage(events) {
  const cards = events.length
    ? events
        .map(
          (event) => `<article style="border:1px solid #d4dfeb;border-radius:18px;padding:18px;background:#fff;">
            <div style="font-size:12px;font-weight:bold;letter-spacing:.08em;text-transform:uppercase;color:#1f5ea7;margin-bottom:8px;">${escapeHtml(event.kind)}</div>
            <h2 style="margin:0 0 10px;font-size:24px;line-height:1.16;color:#0f2744;">${escapeHtml(event.title)}</h2>
            <p style="margin:0 0 8px;color:#182433;"><strong>${escapeHtml(event.dateLabel)}</strong> • ${escapeHtml(event.timeLabel)}</p>
            <p style="margin:0 0 8px;color:#5f6c7a;">${escapeHtml(event.location || "Location not listed")}</p>
            <p style="margin:0;color:#5f6c7a;line-height:1.6;">${escapeHtml(event.descriptionPreview)}</p>
          </article>`,
        )
        .join("")
    : `<article style="border:1px solid #d4dfeb;border-radius:18px;padding:18px;background:#fff;">
        <h2 style="margin:0 0 10px;font-size:24px;line-height:1.16;color:#0f2744;">No event items available</h2>
        <p style="margin:0;color:#5f6c7a;line-height:1.6;">The calendar feed did not return any usable event data at render time.</p>
      </article>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>GCEMS Events</title>
  <style>
    body{margin:0;font-family:Arial,Helvetica,sans-serif;background:#f4f8fc;color:#182433;}
    .page{max-width:1100px;margin:0 auto;padding:18px;}
    .hero{background:linear-gradient(135deg,#091a30,#0f2744 50%,#245c9d);color:#fff;border-radius:24px;padding:24px;box-shadow:0 18px 42px rgba(9,26,48,.12);}
    .grid{display:grid;grid-template-columns:1fr;gap:16px;margin-top:20px;}
    h1{margin:0;font-size:42px;letter-spacing:-.04em;}
    p{line-height:1.65;}
  </style>
</head>
<body>
  <div class="page">
    <section class="hero">
      <p style="margin:0 0 6px;font-size:12px;font-weight:bold;letter-spacing:.12em;text-transform:uppercase;color:rgba(255,255,255,.7);">Gloucester County EMS</p>
      <h1>Upcoming Events</h1>
      <p style="margin:10px 0 0;color:rgba(255,255,255,.88);">This view is generated from the Aladtec calendar feed and shows the next available event items without requiring separate upkeep.</p>
    </section>
    <section class="grid">${cards}</section>
  </div>
</body>
</html>`;
}
