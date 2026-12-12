import {WorkerEntrypoint} from 'cloudflare:workers';
import {createAladtecOffboarding} from './aladtec-offboarding.mjs';
export class AcademyOffboarding extends WorkerEntrypoint {
 async activeRoster(){return createAladtecOffboarding(this.env).activeRoster();}
 async reviewedStatus(identity,id){return createAladtecOffboarding(this.env).reviewedStatus(identity,id);}
 async preview(identity){return createAladtecOffboarding(this.env).preview(identity);}
 async deactivate(identity,review){return createAladtecOffboarding(this.env).deactivate(identity,review);}
}
import PostalMime from "postal-mime";
import { renderDirectoryPage, escapeHtml } from "./directory-page.js";
import { renderContactsPage } from "./contacts-page.js";
import {
  renderContactsDrawerMarkup,
  renderLandingPage,
  renderHospitalStatusPage,
  renderStandaloneHospitalStatusFragment,
} from "./landing-page.js";
import { normalizeContactsForDisplay, normalizeHospitalName, normalizeKey, toDataUri } from "./contacts-utils.js";
import {
  groupVehicleStatusByStation,
  mergeVehicleStatusRecords,
  parseAladtecReportCsv,
  parseAladtecSubmissionPayload,
  parseVehicleStatusText,
} from "./vehicle-status.js";
import { parseUniformAdvisoryEmail } from "./uniform-advisory.js";
import {
  filterActiveEms1Assignments,
  isEms1HomepageExcluded,
  mergeEms1Assignments,
  normalizeAssignmentRecord,
  parseEms1AcademyEmail,
} from "./ems1-utils.mjs";

const CALENDAR_FEED_URL =
  "https://secure4.aladtec.com/gcems/index.php?action=ical_sync&utc=1&uid=TfxPiEfZiXd3do9KK99y6srVltfp0NnTFiCHitAgxtlVkbwYdwv2ZHtzYJZ3kGGjkHzJi4MWmJvVW4PvJu8U8qamuPwhmCy4Llve305";
const DIVERT_FEED_URL = "https://njdivert.juvare.com/njdivert.juvare.com.json";
const CONTACTS_FEED_URL = "https://alertsapp.gcemstrainingacademy.org/directory-full";
const HOSPITAL_CONTACTS_KEY = "contacts/hospitals.json";
const ANNOUNCEMENTS_KEY = "announcements/records.json";
const ANNOUNCEMENTS_ASSET_PREFIX = "announcements/assets/";
const VEHICLE_STATUS_KEY = "vehicle-status/records.json";
const VEHICLE_STATUS_INGEST_STATUS_KEY = "vehicle-status/ingest-status.json";
const VEHICLE_STATUS_INGEST_HISTORY_KEY = "vehicle-status/ingest-history.json";
const UNIFORM_ADVISORY_KEY = "uniform-advisory/current.json";
const UNIFORM_ADVISORY_INGEST_STATUS_KEY = "uniform-advisory/ingest-status.json";
const EMS1_ASSIGNMENTS_KEY = "ems1/assignments.json";
const EMS1_INGEST_STATUS_KEY = "ems1/ingest-status.json";
const EMS1_ASSET_PREFIX = "ems1/assets/";
const ALADETEC_BASE_URL = "https://secure4.aladtec.com/gcems/index.php";
const EMPLOYEE_DIRECTORY_FORM_ID = "241643633220043";
const EMPLOYEE_DIRECTORY_SUBMISSIONS_URL = `https://api.jotform.com/form/${EMPLOYEE_DIRECTORY_FORM_ID}/submissions`;
const SMARTERMAIL_BASE_URL = "https://firehouse.email/";
const SMARTERMAIL_AUTH_PATH = "api/v1/auth/authenticate-user";
const SMARTERMAIL_SEND_EMAIL_PATH = "api/v1/mail/message-put";
const SMARTERMAIL_USERNAME = "no-reply@gc-ems.com";
const DIRECTORY_REMOVAL_FROM_ADDRESS = "no-reply@gc-ems.com";
const DIRECTORY_REMOVAL_REPLY_TO_ADDRESS = "no-reply@gc-ems.com";
const DIRECTORY_REMOVAL_TOKEN_TTL_SECONDS = 48 * 60 * 60;
const NWS_POINTS_URL = "https://api.weather.gov/points/39.7046,-75.1118";
const CALENDAR_CACHE_TTL_MS = 15 * 60 * 1000;
const CALENDAR_RETRY_BACKOFF_MS = 5 * 60 * 1000;
const CALENDAR_EDGE_CACHE_TTL_S = 30 * 60;
const DIVERT_CACHE_TTL_MS = 60 * 1000;
const DIVERT_RETRY_BACKOFF_MS = 60 * 1000;
const CONTACTS_CACHE_TTL_MS = 2 * 60 * 1000;
const CONTACTS_RETRY_BACKOFF_MS = 2 * 60 * 1000;
const EMPLOYEE_DIRECTORY_CACHE_TTL_MS = 2 * 60 * 1000;
const EMPLOYEE_DIRECTORY_RETRY_BACKOFF_MS = 30 * 1000;
const STREETVIEW_REFRESH_MS = 30 * 24 * 60 * 60 * 1000;

let calendarCache = {
  events: [],
  yearEvents: [],
  refresherEvents: [],
  fetchedAt: 0,
  lastAttemptAt: 0,
};

let divertCache = {
  data: null,
  fetchedAt: 0,
  lastAttemptAt: 0,
};

let contactsCache = {
  data: [],
  fetchedAt: 0,
  lastAttemptAt: 0,
};

let employeeDirectoryCache = {
  data: [],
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

const DEFAULT_ANNOUNCEMENTS = [
  {
    id: "seed-vimeo-2026-05",
    title: "Announcements",
    summary: "Current crew announcement",
    body: "",
    embedUrl:
      "https://player.vimeo.com/video/1094766651?badge=0&autopause=0&player_id=0&app_id=58479&autoplay=1&loop=1&muted=1&controls=1",
    startsAt: "2026-05-18T00:00:00-04:00",
    expiresAt: "2026-09-01T23:59:59-04:00",
    pinned: false,
    createdAt: "2026-05-18T00:00:00-04:00",
    updatedAt: "2026-05-18T00:00:00-04:00",
  },
];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const now = new Date();

    if (request.method === "GET" && url.pathname === "/directory") {
      const contacts = await fetchContactsFeed(now);
      const vehicleStatusByStation = groupVehicleStatusByStation(await fetchVehicleStatusRecords(env));
      return new Response(
        renderDirectoryPage({
          streetViewBaseUrl: `${url.origin}/streetview`,
          contacts,
          vehicleStatusByStation,
        }),
        {
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
          },
        },
      );
    }

    if (request.method === "GET" && url.pathname === "/vehicle-status.json") {
      const records = await fetchVehicleStatusRecords(env);
      return new Response(
        JSON.stringify(
          {
            schemaVersion: 1,
            records,
            byStation: groupVehicleStatusByStation(records),
          },
          null,
          2,
        ),
        {
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
          },
        },
      );
    }

    if (request.method === "GET" && url.pathname === "/vehicle-status-ingest-status.json") {
      return new Response(JSON.stringify(await fetchVehicleStatusIngestStatus(env), null, 2), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    if (request.method === "GET" && url.pathname === "/vehicle-status-ingest-history.json") {
      return new Response(JSON.stringify(await fetchVehicleStatusIngestHistory(env), null, 2), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    if (request.method === "GET" && url.pathname === "/uniform-advisory.json") {
      const advisory = await fetchActiveUniformAdvisory(env, now);
      return new Response(JSON.stringify({ advisory }, null, 2), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    if (request.method === "GET" && url.pathname === "/uniform-advisory-ingest-status.json") {
      return new Response(JSON.stringify(await fetchUniformAdvisoryIngestStatus(env), null, 2), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    if (request.method === "GET" && url.pathname === "/ems1-assignments.json") {
      const records = await fetchEms1Assignments(env);
      const assignments = url.searchParams.has("all") ? records : filterActiveEms1Assignments(records, now);
      return new Response(JSON.stringify({ assignments, count: assignments.length }, null, 2), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    if (request.method === "GET" && url.pathname === "/ems1-ingest-status.json") {
      return new Response(JSON.stringify(await fetchEms1IngestStatus(env), null, 2), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    if (request.method === "GET" && url.pathname === "/employee-directory-submissions.json") {
      try {
        const records = await fetchEmployeeDirectorySubmissions(now, env, {
          forceRefresh: url.searchParams.has("refresh") || url.searchParams.has("noCache"),
        });
        return new Response(
          JSON.stringify(
            {
              records,
              count: records.length,
              updatedAt: new Date(employeeDirectoryCache.fetchedAt || now.getTime()).toISOString(),
            },
            null,
            2,
          ),
          {
            headers: {
              "Content-Type": "application/json; charset=utf-8",
              "Cache-Control": "no-store",
            },
          },
        );
      } catch (error) {
        return new Response(
          JSON.stringify(
            {
              records: employeeDirectoryCache.data,
              count: employeeDirectoryCache.data.length,
              error: error?.message || "Employee directory unavailable",
            },
            null,
            2,
          ),
          {
            status: error?.status || 502,
            headers: {
              "Content-Type": "application/json; charset=utf-8",
              "Cache-Control": "no-store",
            },
          },
        );
      }
    }

    if (request.method === "POST" && url.pathname === "/employee-directory-removal/request") {
      return handleEmployeeDirectoryRemovalRequest(request, env, url.origin, now);
    }

    if (request.method === "GET" && url.pathname === "/employee-directory-removal") {
      return renderEmployeeDirectoryRemovalPage(url, env, now);
    }

    if (request.method === "POST" && url.pathname === "/employee-directory-removal/confirm") {
      return handleEmployeeDirectoryRemovalConfirm(request, env, url.origin, now);
    }

    if (request.method === "GET" && url.pathname === "/employee-directory-removal/cancel") {
      return renderEmployeeDirectoryRemovalCancelPage(url, env, now);
    }

    if (request.method === "GET" && url.pathname === "/streetview") {
      return handleStreetViewRequest(request, env);
    }

    if (request.method === "GET" && url.pathname.startsWith("/station-image/")) {
      return handleStationImageRequest(request, env);
    }

    if (request.method === "GET" && url.pathname === "/refresher-icon") {
      return new Response(refresherIconResponseBytes(), {
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "public, max-age=604800",
        },
      });
    }

    if (request.method === "GET" && url.pathname === "/contacts-icon") {
      return new Response(contactsIconResponseBytes(), {
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "public, max-age=604800",
        },
      });
    }

    if (request.method === "GET" && url.pathname === "/nj-highways-icon") {
      return serveStoredAsset(env, "assets/nj-highways-icon.png", "image/png");
    }

    if (request.method === "GET" && url.pathname === "/sds-sheets-icon") {
      return serveStoredAsset(env, "assets/sds-sheets-icon.png", "image/png");
    }

    if (request.method === "GET" && url.pathname === "/prophoenix-rms-icon") {
      return serveStoredAsset(env, "assets/prophoenix-rms-icon.jpeg", "image/jpeg");
    }

    if (request.method === "GET" && url.pathname === "/polo-uniform-icon") {
      return serveStoredAsset(env, "assets/polo-uniform-icon.png", "image/png");
    }

    if (request.method === "GET" && url.pathname === "/employee-guide-icon") {
      return serveStoredAsset(env, "assets/employee-guide-icon.png", "image/png");
    }

    if (request.method === "GET" && url.pathname === "/employee-directory-icon") {
      return serveStoredAsset(env, "assets/employee-directory-icon.png", "image/png");
    }

    if (request.method === "GET" && url.pathname === "/ems1-academy-logo.svg") {
      return serveStoredAsset(env, "assets/ems1-academy-logo.png", "image/png");
    }

    if (request.method === "GET" && url.pathname.startsWith("/ems1-course-icon/")) {
      const slug = decodeURIComponent(url.pathname.replace(/^\/ems1-course-icon\//, "")).replace(/\.png$/i, "");
      if (!/^[a-z0-9-]+$/.test(slug)) return new Response("Not found", { status: 404 });
      return serveStoredAsset(env, `${EMS1_ASSET_PREFIX}${slug}.png`, "image/png");
    }

    if (request.method === "GET" && url.pathname.startsWith("/hospital-icon/")) {
      const brand = url.pathname.split("/").pop() || "";
      const bytes = hospitalIconResponseBytes(brand);

      if (!bytes) {
        return new Response("Not found", { status: 404 });
      }

      return new Response(bytes, {
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "public, max-age=604800",
        },
      });
    }

    if (request.method === "GET" && url.pathname === "/events") {
      const calendar = await fetchCalendarEvents(now, url.origin);
      const todayEasternKey = getEasternDateKey(now);
      const visibleEvents = calendar.yearEvents.filter((event) => {
        const dayKey = event.dayKey || getEasternDateKey(new Date(event.start));
        return dayKey >= todayEasternKey;
      });
      return new Response(renderEventsPage(visibleEvents, now.getFullYear(), { embedded: url.searchParams.get("embed") === "1", now }), {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    if (request.method === "GET" && url.pathname === "/contacts") {
      const contacts = await fetchContactsFeed(now);
      return new Response(renderContactsPage({ contacts, embedded: url.searchParams.get("embed") === "1" }), {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    if (request.method === "GET" && url.pathname === "/contacts-fragment") {
      const contacts = normalizeContactsForDisplay(await fetchContactsFeed(now));
      return new Response(renderContactsDrawerMarkup(contacts), {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    if (request.method === "GET" && url.pathname === "/hospital-status") {
      const divertStatus = await fetchDivertStatus(now, env);
      return new Response(
        renderHospitalStatusPage({
          origin: url.origin,
          nowIso: now.toISOString(),
          divertStatus,
        }),
        {
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
          },
        },
      );
    }

    if (request.method === "GET" && url.pathname === "/hospital-status-fragment") {
      const divertStatus = await fetchDivertStatus(now, env);
      return new Response(
        JSON.stringify({
          html: renderStandaloneHospitalStatusFragment(divertStatus, url.origin),
          data: divertStatus,
        }),
        {
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
          },
        },
      );
    }

    if (request.method === "GET" && url.pathname === "/announcements-admin") {
      const announcements = await fetchAnnouncements(env);
      return new Response(renderAnnouncementsAdminPage(announcements, {
        saved: url.searchParams.get("saved") === "1",
        error: url.searchParams.get("error") || "",
      }), {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    if (request.method === "GET" && url.pathname.startsWith("/announcements-assets/")) {
      return serveAnnouncementAsset(env, url.pathname.replace(/^\/announcements-assets\//, ""));
    }

    if (request.method === "POST" && url.pathname === "/announcements-admin") {
      const form = await request.formData();
      const announcements = await fetchAnnouncements(env);
      const action = String(form.get("action") || "save");
      const nowIso = now.toISOString();
      let nextAnnouncements = announcements.slice();

      if (action === "delete") {
        const id = cleanText(form.get("originalId") || form.get("id") || "");
        nextAnnouncements = nextAnnouncements.filter((announcement) => announcement.id !== id);
      } else {
        const normalized = normalizeAnnouncementForm(form, nowIso);
        const targetId = cleanText(form.get("originalId") || normalized.id);
        let uploadedImageUrl = "";
        try {
          uploadedImageUrl = await saveAnnouncementImageUpload(env, form.get("imageFile"), {
            origin: url.origin,
            announcementId: targetId,
            nowIso,
          });
        } catch (error) {
          return Response.redirect(`${url.origin}/announcements-admin?error=${encodeURIComponent(error?.message || "Image upload failed")}`, 303);
        }
        if (uploadedImageUrl) normalized.embedUrl = uploadedImageUrl;
        const existingIndex = nextAnnouncements.findIndex((announcement) => announcement.id === targetId);
        if (existingIndex >= 0) {
          nextAnnouncements[existingIndex] = {
            ...nextAnnouncements[existingIndex],
            ...normalized,
            id: targetId,
            createdAt: nextAnnouncements[existingIndex].createdAt || nowIso,
            updatedAt: nowIso,
          };
        } else {
          nextAnnouncements.push({
            ...normalized,
            id: targetId,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }
      }

      await saveAnnouncements(env, dedupeAnnouncements(nextAnnouncements));
      return Response.redirect(`${url.origin}/announcements-admin?saved=1`, 303);
    }

    if (
      request.method === "GET" &&
      (url.pathname === "/" || url.pathname === "/landing")
    ) {
      const nextChange = getNextScheduledChange(now);
      const [calendar, divertStatus, announcements, uniformAdvisory, ems1Records] = await Promise.all([
        fetchCalendarEvents(now, url.origin),
        fetchDivertStatus(now, env),
        fetchAnnouncements(env),
        fetchActiveUniformAdvisory(env, now),
        fetchEms1Assignments(env),
      ]);
      const todayEasternKey = getEasternDateKey(now);
      const yearEvents = calendar.yearEvents.filter((event) => {
        const dayKey = event.dayKey || getEasternDateKey(new Date(event.start));
        return dayKey >= todayEasternKey;
      });
      const announcementsForDisplay = filterActiveAnnouncements(announcements, now);
      const ems1Assignments = filterActiveEms1Assignments(ems1Records, now);
      return new Response(
        renderLandingPage({
          origin: url.origin,
          nextImageChangeIso: nextChange ? nextChange.date : null,
          nextImageLabel: nextChange ? formatEasternDate(nextChange.date) : "No future schedule set",
          nowIso: now.toISOString(),
          events: calendar.events,
          yearEvents,
          currentYear: now.getFullYear(),
          refresherEvents: calendar.refresherEvents,
          divertStatus,
          announcements: announcementsForDisplay,
          uniformAdvisory,
          ems1Assignments,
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

  async email(message, env, ctx) {
    ctx.waitUntil(handleInboundEmail(message, env));
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(refreshHospitalContacts(env));
  },
};

async function handleInboundEmail(message, env) {
  const receivedAt = new Date().toISOString();
  const initialHeaderText = collectEmailHeaderReferenceText(message.headers);
  let source = {
    from: message.from || "",
    subject: message.headers?.get("Subject") || "",
    formHeaderUrl: extractAladtecSubmissionReference(initialHeaderText)?.url || "",
  };

  try {
    const rawEmail = await new Response(message.raw).arrayBuffer();
    const parsed = await PostalMime.parse(rawEmail);
    const bodyText = [parsed.text, stripHtml(parsed.html || ""), extractHtmlLinks(parsed.html || "")]
      .filter(Boolean)
      .join("\n\n");
    const headerText = collectEmailHeaderReferenceText(message.headers, parsed.headers);
    const formHeaderUrl = extractAladtecSubmissionReference(headerText)?.url || "";
    source = {
      from: parsed.from?.address || message.from || "",
      subject: parsed.subject || message.headers?.get("Subject") || "",
      formHeaderUrl,
    };

    await Promise.allSettled([
      handleUniformAdvisoryParsedEmail({ bodyText, receivedAt, source }, env),
      handleVehicleStatusParsedEmail({ bodyText, headerText, receivedAt, source }, env),
      handleEms1ParsedEmail({ bodyText, receivedAt, source }, env),
    ]);
  } catch (error) {
    console.warn("Inbound email parse failed", {
      message: error?.message || String(error),
      from: source.from,
      subject: source.subject,
    });
    await Promise.allSettled([
      saveUniformAdvisoryIngestStatus(env, {
        status: "error",
        receivedAt,
        completedAt: new Date().toISOString(),
        source,
        error: error?.message || String(error),
      }),
      saveVehicleStatusIngestStatus(env, {
        status: "error",
        receivedAt,
        completedAt: new Date().toISOString(),
        source,
        error: error?.message || String(error),
      }),
    ]);
  }
}

async function handleEms1ParsedEmail({ bodyText, receivedAt, source }, env) {
  const parsed = parseEms1AcademyEmail({ subject: source.subject, bodyText, receivedAt });
  if (!parsed) {
    if (/\bEMS1\s+Academy\b/i.test(`${source.subject}\n${bodyText}`)) {
      await saveEms1IngestStatus(env, {
        status: "ignored",
        reason: "not_assignment_or_reminder",
        receivedAt,
        completedAt: new Date().toISOString(),
        source,
      });
    }
    return;
  }

  if (isEms1HomepageExcluded(parsed.title)) {
    await saveEms1IngestStatus(env, {
      status: "ignored",
      reason: "homepage_excluded_assignment",
      receivedAt,
      completedAt: new Date().toISOString(),
      source,
      assignmentId: parsed.id,
      title: parsed.title,
    });
    return;
  }

  try {
    const existing = await fetchEms1Assignments(env);
    const records = mergeEms1Assignments(existing, parsed);
    await saveEms1Assignments(env, records);
    const saved = records.find((item) => item.id === parsed.id) || parsed;
    await saveEms1IngestStatus(env, {
      status: "saved",
      receivedAt,
      completedAt: new Date().toISOString(),
      source,
      assignmentId: saved.id,
      title: saved.title,
      dueAt: saved.dueAt,
      assignmentLink: saved.assignmentLink,
      matchedAsset: saved.assetSlug || "",
      reminderCount: saved.reminderCount,
    });
  } catch (error) {
    console.warn("EMS1 Academy email ingest failed", {
      message: error?.message || String(error),
      from: source.from,
      subject: source.subject,
    });
    await saveEms1IngestStatus(env, {
      status: "error",
      receivedAt,
      completedAt: new Date().toISOString(),
      source,
      error: error?.message || String(error),
    });
  }
}

async function fetchEms1Assignments(env) {
  const object = env.STREETVIEW_CACHE ? await env.STREETVIEW_CACHE.get(EMS1_ASSIGNMENTS_KEY) : null;
  if (!object) return [];
  try {
    const payload = await object.json();
    const records = Array.isArray(payload) ? payload : payload?.assignments;
    return Array.isArray(records) ? records.map(normalizeAssignmentRecord) : [];
  } catch {
    return [];
  }
}

async function saveEms1Assignments(env, assignments) {
  if (!env.STREETVIEW_CACHE) throw new Error("Missing STREETVIEW_CACHE binding for EMS1 assignment storage");
  await env.STREETVIEW_CACHE.put(
    EMS1_ASSIGNMENTS_KEY,
    JSON.stringify({ updatedAt: new Date().toISOString(), assignments }, null, 2),
    { httpMetadata: { contentType: "application/json; charset=utf-8", cacheControl: "no-store" } },
  );
}

async function fetchEms1IngestStatus(env) {
  const object = env.STREETVIEW_CACHE ? await env.STREETVIEW_CACHE.get(EMS1_INGEST_STATUS_KEY) : null;
  if (!object) return { status: "never_received" };
  try {
    return await object.json();
  } catch {
    return { status: "unreadable" };
  }
}

async function saveEms1IngestStatus(env, status) {
  if (!env.STREETVIEW_CACHE) return;
  await env.STREETVIEW_CACHE.put(EMS1_INGEST_STATUS_KEY, JSON.stringify(status, null, 2), {
    httpMetadata: { contentType: "application/json; charset=utf-8", cacheControl: "no-store" },
  });
}

function extractHtmlLinks(html) {
  return Array.from(String(html || "").matchAll(/href\s*=\s*["'](https?:\/\/[^"']+)["']/gi))
    .map((match) => match[1].replace(/&amp;/gi, "&"))
    .join("\n");
}

function collectEmailHeaderReferenceText(...headerSources) {
  const lines = [];

  for (const headers of headerSources) {
    if (!headers) continue;

    if (typeof headers.get === "function") {
      for (const name of ["FORM", "Form", "form", "X-FORM", "X-Form", "X-Aladtec-Form"]) {
        const value = headers.get(name);
        if (value) lines.push(`${name}: ${value}`);
      }

      if (typeof headers.entries === "function") {
        for (const [name, value] of headers.entries()) {
          if (/\bform\b|aladtec/i.test(name) || /secure4\.aladtec\.com/i.test(value)) {
            lines.push(`${name}: ${value}`);
          }
        }
      }
      continue;
    }

    if (Array.isArray(headers)) {
      for (const header of headers) {
        const name = cleanText(header?.key || header?.name || "");
        const value = cleanText(header?.value || header?.line || "");
        if (!name && !value) continue;
        if (/\bform\b|aladtec/i.test(name) || /secure4\.aladtec\.com/i.test(value)) {
          lines.push(`${name}: ${value}`);
        }
      }
      continue;
    }

    if (typeof headers === "object") {
      for (const [name, value] of Object.entries(headers)) {
        const cleanValue = cleanText(Array.isArray(value) ? value.join(" ") : value);
        if (/\bform\b|aladtec/i.test(name) || /secure4\.aladtec\.com/i.test(cleanValue)) {
          lines.push(`${name}: ${cleanValue}`);
        }
      }
    }
  }

  return Array.from(new Set(lines.filter(Boolean))).join("\n");
}

async function handleStreetViewRequest(request, env) {
  const url = new URL(request.url);
  const address = url.searchParams.get("address");
  const apiKey = env.GOOGLE_MAPS_API_KEY;
  const cache = env.STREETVIEW_CACHE;

  if (!address) {
    return new Response("Missing address", { status: 400 });
  }

  if (!apiKey) {
    return new Response("Street View unavailable", { status: 503 });
  }

  const cacheKey = getStreetViewCacheKey(address);
  const cachedObject = cache ? await cache.get(cacheKey) : null;
  const now = Date.now();
  const cachedAt = cachedObject?.uploaded ? cachedObject.uploaded.getTime() : 0;
  const cachedIsFresh = cachedAt && now - cachedAt < STREETVIEW_REFRESH_MS;

  if (cachedObject && cachedIsFresh) {
    return streetViewObjectResponse(cachedObject);
  }

  const streetViewUrl = new URL("https://maps.googleapis.com/maps/api/streetview");
  streetViewUrl.searchParams.set("size", "800x450");
  streetViewUrl.searchParams.set("location", address);
  streetViewUrl.searchParams.set("key", apiKey);

  const response = await fetch(streetViewUrl.toString());

  if (!response.ok) {
    if (cachedObject) {
      return streetViewObjectResponse(cachedObject);
    }
    return new Response("Street View unavailable", { status: 502 });
  }

  const contentType = response.headers.get("Content-Type") || "image/jpeg";
  const buffer = await response.arrayBuffer();

  if (cache) {
    await cache.put(cacheKey, buffer, {
      httpMetadata: {
        contentType,
        cacheControl: `public, max-age=${Math.floor(STREETVIEW_REFRESH_MS / 1000)}`,
      },
      customMetadata: {
        address,
      },
    });
  }

  return new Response(buffer, {
    headers: {
      "Content-Type": contentType,
      "Cache-Control": `public, max-age=${Math.floor(STREETVIEW_REFRESH_MS / 1000)}`,
    },
  });
}

async function handleStationImageRequest(request, env) {
  const filename = decodeURIComponent(new URL(request.url).pathname.replace(/^\/station-image\//, ""));
  if (!/^(hq-administration|station-82-8)\.png$/.test(filename) || !env.STREETVIEW_CACHE) {
    return new Response("Not found", { status: 404 });
  }

  const object = await env.STREETVIEW_CACHE.get(`stations/${filename}`);
  if (!object) return new Response("Not found", { status: 404 });

  return new Response(object.body, {
    headers: {
      "Content-Type": object.httpMetadata?.contentType || "image/png",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}

function getStreetViewCacheKey(address) {
  return `streetview/${encodeURIComponent(address.trim().toLowerCase())}.jpg`;
}

function streetViewObjectResponse(object) {
  return new Response(object.body, {
    headers: {
      "Content-Type": object.httpMetadata?.contentType || "image/jpeg",
      "Cache-Control":
        object.httpMetadata?.cacheControl ||
        `public, max-age=${Math.floor(STREETVIEW_REFRESH_MS / 1000)}`,
    },
  });
}

async function handleUniformAdvisoryParsedEmail({ bodyText, receivedAt, source }, env) {
  try {
    const advisory = parseUniformAdvisoryEmail(bodyText, { receivedAt, source });
    const signalText = [source.subject, bodyText].filter(Boolean).join("\n");

    if (!advisory) {
      if (/\bpolos?\b/i.test(signalText)) {
        await saveUniformAdvisoryIngestStatus(env, {
          status: "ignored",
          reason: "polo_message_without_approval",
          receivedAt,
          completedAt: new Date().toISOString(),
          source,
        });
      }
      return;
    }

    await saveUniformAdvisory(env, advisory);
    await saveUniformAdvisoryIngestStatus(env, {
      status: "saved",
      receivedAt,
      completedAt: new Date().toISOString(),
      source,
      supervisor: advisory.supervisor,
      startsAt: advisory.startsAt,
      coverageStartsAt: advisory.coverageStartsAt,
      expiresAt: advisory.expiresAt,
    });
  } catch (error) {
    console.warn("Uniform advisory email ingest failed", {
      message: error?.message || String(error),
      from: source.from,
      subject: source.subject,
    });
    await saveUniformAdvisoryIngestStatus(env, {
      status: "error",
      receivedAt,
      completedAt: new Date().toISOString(),
      source,
      error: error?.message || String(error),
    });
  }
}

async function fetchActiveUniformAdvisory(env, now) {
  const advisory = await fetchUniformAdvisory(env);
  if (!advisory) return null;

  const startsAt = new Date(advisory.startsAt || advisory.sentAt || advisory.receivedAt || 0);
  const expiresAt = new Date(advisory.expiresAt || 0);
  if (!Number.isFinite(expiresAt.getTime()) || now > expiresAt) return null;
  if (Number.isFinite(startsAt.getTime()) && now < startsAt) return null;

  return {
    ...advisory,
    weather: await fetchUniformAdvisoryWeather(advisory),
  };
}

async function fetchUniformAdvisory(env) {
  const object = env.STREETVIEW_CACHE ? await env.STREETVIEW_CACHE.get(UNIFORM_ADVISORY_KEY) : null;
  if (!object) return null;

  try {
    const payload = await object.json();
    if (!payload || typeof payload !== "object") return null;
    return normalizeUniformAdvisoryRecord(payload);
  } catch {
    return null;
  }
}

async function fetchUniformAdvisoryIngestStatus(env) {
  const object = env.STREETVIEW_CACHE ? await env.STREETVIEW_CACHE.get(UNIFORM_ADVISORY_INGEST_STATUS_KEY) : null;
  if (!object) return { status: "never_received" };

  try {
    return await object.json();
  } catch {
    return { status: "unreadable" };
  }
}

async function saveUniformAdvisoryIngestStatus(env, status) {
  if (!env.STREETVIEW_CACHE) return;

  await env.STREETVIEW_CACHE.put(UNIFORM_ADVISORY_INGEST_STATUS_KEY, JSON.stringify(status, null, 2), {
    httpMetadata: {
      contentType: "application/json; charset=utf-8",
      cacheControl: "no-store",
    },
  });
}

async function saveUniformAdvisory(env, advisory) {
  if (!env.STREETVIEW_CACHE) {
    throw new Error("Missing STREETVIEW_CACHE binding for uniform advisory storage");
  }

  await env.STREETVIEW_CACHE.put(UNIFORM_ADVISORY_KEY, JSON.stringify(normalizeUniformAdvisoryRecord(advisory), null, 2), {
    httpMetadata: {
      contentType: "application/json; charset=utf-8",
      cacheControl: "no-store",
    },
  });
}

function normalizeUniformAdvisoryRecord(input) {
  return {
    id: cleanText(input.id || crypto.randomUUID()),
    type: cleanText(input.type || "polo"),
    supervisor: cleanText(input.supervisor || "Supervisor"),
    message: cleanText(input.message || ""),
    receivedAt: cleanText(input.receivedAt || ""),
    sentAt: cleanText(input.sentAt || ""),
    startsAt: cleanText(input.startsAt || input.sentAt || input.receivedAt || ""),
    coverageStartsAt: cleanText(input.coverageStartsAt || input.startsAt || ""),
    expiresAt: cleanText(input.expiresAt || ""),
    createdAt: cleanText(input.createdAt || ""),
    source: input.source && typeof input.source === "object" ? input.source : {},
  };
}

async function fetchUniformAdvisoryWeather(advisory) {
  const coverageStart = new Date(advisory.coverageStartsAt || advisory.startsAt || advisory.sentAt || Date.now());
  const coverageEnd = new Date(advisory.expiresAt || Date.now());
  if (!Number.isFinite(coverageStart.getTime()) || !Number.isFinite(coverageEnd.getTime())) return null;

  try {
    const pointsResponse = await fetch(NWS_POINTS_URL, {
      headers: {
        Accept: "application/geo+json,application/json;q=0.9",
        "User-Agent": "GCEMS Timeclock Landing Page (pmcilhenney@gc-ems.com)",
      },
      cf: {
        cacheTtl: 12 * 60 * 60,
        cacheEverything: true,
      },
    });
    if (!pointsResponse.ok) return null;
    const points = await pointsResponse.json();
    const hourlyUrl = points?.properties?.forecastHourly;
    if (!hourlyUrl) return null;

    const forecastResponse = await fetch(hourlyUrl, {
      headers: {
        Accept: "application/geo+json,application/json;q=0.9",
        "User-Agent": "GCEMS Timeclock Landing Page (pmcilhenney@gc-ems.com)",
      },
      cf: {
        cacheTtl: 30 * 60,
        cacheEverything: true,
      },
    });
    if (!forecastResponse.ok) return null;
    const forecast = await forecastResponse.json();
    const periods = Array.isArray(forecast?.properties?.periods) ? forecast.properties.periods : [];
    return summarizeUniformWeather(periods, coverageStart, coverageEnd);
  } catch {
    return null;
  }
}

function summarizeUniformWeather(periods, start, end) {
  const selected = periods.filter((period) => {
    const periodStart = new Date(period.startTime || 0);
    const periodEnd = new Date(period.endTime || 0);
    return Number.isFinite(periodStart.getTime()) && Number.isFinite(periodEnd.getTime()) && periodEnd > start && periodStart < end;
  });
  if (!selected.length) return null;

  const temperatures = selected.map((period) => Number(period.temperature)).filter(Number.isFinite);
  const precipValues = selected
    .map((period) => Number(period.probabilityOfPrecipitation?.value))
    .filter(Number.isFinite);
  const summaries = Array.from(
    new Set(selected.map((period) => cleanText(period.shortForecast || "")).filter(Boolean)),
  ).slice(0, 3);

  return {
    label: formatUniformWeatherWindow(start, end),
    high: temperatures.length ? Math.max(...temperatures) : null,
    low: temperatures.length ? Math.min(...temperatures) : null,
    precipitationChance: precipValues.length ? Math.max(...precipValues) : null,
    summary: summaries.join(", "),
    periodCount: selected.length,
  };
}

async function handleVehicleStatusParsedEmail({ bodyText, headerText = "", receivedAt, source }, env) {
  try {
    const referenceSearchText = [source.formHeaderUrl ? `FORM: ${source.formHeaderUrl}` : "", headerText, bodyText]
      .filter(Boolean)
      .join("\n");
    const headerReference = extractAladtecSubmissionReference([source.formHeaderUrl ? `FORM: ${source.formHeaderUrl}` : "", headerText].filter(Boolean).join("\n"));
    const bodyReference = extractAladtecSubmissionReference(bodyText);
    const aladtecReference = headerReference || bodyReference;
    const aladtecReferenceSource = headerReference ? "header" : bodyReference ? "body" : "";

    if (!aladtecReference && !/\b(?:station|vehicle|vehilce|status|resource\s+list|amb-\d+|suv-\d+|bls\s+\d+)\b/i.test(bodyText)) {
      return;
    }

    await saveVehicleStatusIngestStatus(env, {
      status: "received",
      receivedAt,
      source,
    });

    const aladtecResult = await fetchAladtecVehicleStatusFromEmail(referenceSearchText, env, { receivedAt, source });
    const parsedStatus =
      aladtecResult?.parsed ||
      parseVehicleStatusText(bodyText, {
        receivedAt,
        source,
      });
    const aladtecAttempt = aladtecResult?.attempt || null;

    if (!parsedStatus.records.length) {
      console.warn("Vehicle status email did not contain parseable records", {
        from: source.from,
        subject: source.subject,
        hasAladtecReference: Boolean(aladtecReference),
      });
      await saveVehicleStatusIngestStatus(env, {
        status: "no_records",
        receivedAt,
        completedAt: new Date().toISOString(),
        source,
        hasAladtecReference: Boolean(aladtecReference),
        aladtecReferenceSource,
        aladtecReference: scrubAladtecReference(aladtecReference),
        aladtecAttempt,
        recordCount: 0,
      });
      return;
    }

    const existingRecords = parsedStatus.completeSnapshot ? [] : await fetchVehicleStatusRecords(env);
    const mergedRecords = mergeVehicleStatusRecords(existingRecords, parsedStatus.records);
    await saveVehicleStatusRecords(env, mergedRecords, { completeSnapshot: Boolean(parsedStatus.completeSnapshot) });
    await saveVehicleStatusIngestStatus(env, {
      status: "saved",
      receivedAt,
      completedAt: new Date().toISOString(),
      source,
      hasAladtecReference: Boolean(aladtecReference),
      aladtecReferenceSource,
      aladtecReference: scrubAladtecReference(aladtecReference),
      aladtecAttempt,
      completeSnapshot: Boolean(parsedStatus.completeSnapshot),
      recordCount: parsedStatus.records.length,
      storedRecordCount: mergedRecords.length,
    });
  } catch (error) {
    console.warn("Vehicle status email ingest failed", {
      message: error?.message || String(error),
      from: source.from,
      subject: source.subject,
    });
    await saveVehicleStatusIngestStatus(env, {
      status: "error",
      receivedAt,
      completedAt: new Date().toISOString(),
      source,
      error: error?.message || String(error),
    });
  }
}

async function fetchAladtecVehicleStatusFromEmail(bodyText, env, { receivedAt, source }) {
  const submission = extractAladtecSubmissionReference(bodyText);

  if (!submission) return null;
  const baseUrl = env.ALADETEC_BASE_URL || ALADETEC_BASE_URL;
  const attempt = {
    formId: submission.formId,
    submissionId: submission.submissionId,
    originalUrl: submission.url,
    reportAttempted: false,
    jsonAttempted: false,
    viewerAttempted: false,
  };

  if (!env.ALADETEC_USERNAME || !env.ALADETEC_PASSWORD) {
    console.warn("Aladtec secrets are not configured; falling back to email parsing");
    attempt.error = "Aladtec secrets are not configured";
    return { parsed: null, attempt };
  }

  try {
    attempt.reportAttempted = true;
    const csvText = await fetchAladtecReportCsvText({
      formId: submission.formId,
      username: env.ALADETEC_USERNAME,
      password: env.ALADETEC_PASSWORD,
      baseUrl,
      attempt,
    });
    const parsed = parseAladtecReportCsv(csvText, {
      receivedAt,
      source: {
        ...source,
        submittedLabel: "Aladtec form report CSV",
      },
    });
    attempt.reportRecordCount = parsed.records.length;

    if (parsed.records.length) {
      attempt.mode = "report_csv";
      return {
        parsed: {
          ...parsed,
          completeSnapshot: true,
        },
        attempt,
      };
    }

    attempt.reportError = "Aladtec report CSV did not contain parseable vehicle records";
  } catch (error) {
    attempt.reportError = error?.message || String(error);
    console.warn("Aladtec report CSV fetch failed; trying load_submission", {
      message: attempt.reportError,
      formId: submission.formId,
      submissionId: submission.submissionId,
    });
  }

  try {
    attempt.jsonAttempted = true;
    const payload = await fetchAladtecSubmissionPayload({
      formId: submission.formId,
      submissionId: submission.submissionId,
      originalUrl: submission.url,
      username: env.ALADETEC_USERNAME,
      password: env.ALADETEC_PASSWORD,
      baseUrl,
      attempt,
    });
    const parsed = parseAladtecSubmissionPayload(payload, {
      receivedAt,
      source: {
        ...source,
        submittedLabel: buildAladtecSubmittedLabel(payload),
      },
    });
    attempt.jsonRecordCount = parsed.records.length;

    if (!parsed.records.length) {
      console.warn("Aladtec JSON did not contain parseable vehicle records", {
        formId: submission.formId,
        submissionId: submission.submissionId,
      });
      attempt.jsonError = "Aladtec JSON did not contain parseable vehicle records";
    } else {
      attempt.mode = "json";
      return {
        parsed: {
          ...parsed,
          completeSnapshot: true,
        },
        attempt,
      };
    }
  } catch (error) {
    console.warn("Aladtec JSON fetch failed; falling back to email parsing", {
      message: error?.message || String(error),
      formId: submission.formId,
      submissionId: submission.submissionId,
    });
    attempt.jsonError = error?.message || String(error);
  }

  try {
    attempt.viewerAttempted = true;
    const viewerHtml = await fetchAladtecAuthenticatedViewerHtml({
      originalUrl: submission.url,
      username: env.ALADETEC_USERNAME,
      password: env.ALADETEC_PASSWORD,
      baseUrl,
    });
    const viewerText = htmlFormToText(viewerHtml);
    const parsed = parseVehicleStatusText(viewerText, {
      receivedAt,
      source: {
        ...source,
        submittedLabel: "Aladtec viewer page",
      },
    });
    attempt.viewerRecordCount = parsed.records.length;

    if (!parsed.records.length) {
      attempt.viewerError = "Aladtec viewer page did not contain parseable vehicle records";
      console.warn("Aladtec viewer page did not contain parseable vehicle records", {
        formId: submission.formId,
        submissionId: submission.submissionId,
      });
      return { parsed: null, attempt };
    }

    attempt.mode = "viewer_html";
    return {
      parsed: {
        ...parsed,
        completeSnapshot: Boolean(parsed.completeSnapshot || parsed.records.length >= 40),
      },
      attempt,
    };
  } catch (error) {
    attempt.viewerError = error?.message || String(error);
    console.warn("Aladtec viewer fetch failed; falling back to email parsing", {
      message: attempt.viewerError,
      formId: submission.formId,
      submissionId: submission.submissionId,
    });
    return { parsed: null, attempt };
  }
}

async function fetchAladtecReportCsvText({ formId, username, password, baseUrl, attempt = null }) {
  const reportUrl = new URL(baseUrl);
  reportUrl.searchParams.set("action", "manage_form_reports");
  reportUrl.searchParams.set("form", `form_${formId}`);

  const { cookies } = await createAuthenticatedAladtecSession({
    originalUrl: reportUrl.toString(),
    username,
    password,
    baseUrl,
  });

  const reportResponse = await aladtecFetch(reportUrl.toString(), {
    cookies,
    headers: {
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      Referer: baseUrl,
    },
  });
  const reportHtml = await reportResponse.text();

  if (/id=["']submit_login_form["']/i.test(reportHtml)) {
    throw new Error("Aladtec form report returned login form");
  }

  if (!/Form Reports/i.test(reportHtml) || !/mode=export/i.test(reportHtml)) {
    throw new Error("Aladtec form report export link was not available");
  }

  const exportUrl = new URL(reportUrl.toString());
  exportUrl.searchParams.set("mode", "export");
  const exportResponse = await aladtecFetch(exportUrl.toString(), {
    cookies,
    headers: {
      Accept: "text/csv,text/plain,*/*",
      Referer: reportUrl.toString(),
    },
  });
  const csvText = await exportResponse.text();

  if (!exportResponse.ok) {
    throw new Error(`Aladtec form report export returned HTTP ${exportResponse.status}`);
  }

  if (!/^"?Report\s+-/i.test(csvText.trim())) {
    throw new Error("Aladtec form report export did not return CSV");
  }

  if (attempt) {
    attempt.reportPageStatus = reportResponse.status;
    attempt.reportCsvStatus = exportResponse.status;
    attempt.reportCsvLength = csvText.length;
  }

  return csvText;
}

function extractAladtecSubmissionReference(text) {
  const linkMatch = String(text || "").match(/https?:\/\/secure4\.aladtec\.com\/gcems\/index\.php[^\s<>"']+/i);
  if (!linkMatch) return null;

  try {
    const url = new URL(linkMatch[0].replace(/&amp;/g, "&"));
    const formParam = url.searchParams.get("form") || "";
    const formId = formParam.match(/\d+/)?.[0] || url.searchParams.get("form_id") || "";
    const submissionId = url.searchParams.get("submission_id") || "";

    if (!formId || !submissionId) return null;

    return {
      url: url.toString(),
      formId,
      submissionId,
    };
  } catch {
    return null;
  }
}

function scrubAladtecReference(reference) {
  if (!reference) return null;

  return {
    formId: reference.formId,
    submissionId: reference.submissionId,
  };
}

async function fetchAladtecSubmissionPayload({ formId, submissionId, originalUrl, username, password, baseUrl, attempt = null }) {
  const { cookies } = await createAuthenticatedAladtecSession({ originalUrl, username, password, baseUrl });
  const viewerResponse = await aladtecFetch(originalUrl, {
    cookies,
    headers: {
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      Referer: baseUrl,
    },
  });
  let viewerHtml = await viewerResponse.text();
  viewerHtml = await acknowledgeAladtecForceMessages(viewerHtml, cookies, baseUrl);

  if (/id=["']submit_login_form["']/i.test(viewerHtml)) {
    throw new Error("Aladtec form viewer returned login form before load_submission");
  }

  if (attempt) {
    attempt.viewerPageStatus = viewerResponse.status;
    attempt.viewerPageLoaded = true;
    attempt.viewerPageLooksLikeResourceViewer = looksLikeAladtecResourceViewer(viewerHtml);
  }

  const loadUrl = new URL(baseUrl);
  loadUrl.searchParams.set("action", "manage_form_viewer");
  loadUrl.searchParams.set("command", "load_submission");

  const payloadBody = new URLSearchParams(extractAladtecAjaxFields(viewerHtml));
  payloadBody.set("mode", "ajax");
  payloadBody.set("submission_id", submissionId);
  payloadBody.set("form_id", formId);
  payloadBody.set("print_view", "0");

  const payloadFieldNames = Array.from(payloadBody.keys());
  if (attempt) {
    attempt.payloadFieldNames = payloadFieldNames.slice(0, 25);
  }

  const payloadResponse = await aladtecFetch(loadUrl.toString(), {
    cookies,
    method: "POST",
    body: payloadBody,
    headers: {
      Accept: "application/json, text/javascript, */*; q=0.01",
      Referer: originalUrl,
      "X-Requested-With": "XMLHttpRequest",
    },
  });

  if (!payloadResponse.ok) {
    throw new Error(`Aladtec load_submission returned HTTP ${payloadResponse.status}`);
  }

  const payload = await payloadResponse.json();

  if (payload?.success === false) {
    throw new Error(`Aladtec load_submission failed: ${payload?.message || "unknown error"}`);
  }

  return payload;
}

function extractAladtecAjaxFields(html) {
  const fields = {};

  for (const inputMatch of String(html || "").matchAll(/<input\b[^>]*>/gi)) {
    const input = inputMatch[0];
    const name = input.match(/\bname=["']([^"']+)["']/i)?.[1];
    if (!name || !/(token|csrf|nonce|hash|key|form|submission|viewer|request|action)/i.test(name)) continue;
    const type = input.match(/\btype=["']?([^"'\s>]+)/i)?.[1]?.toLowerCase() || "text";
    if (["submit", "button", "image", "password"].includes(type)) continue;
    fields[decodeHtmlEntities(name)] = decodeHtmlEntities(input.match(/\bvalue=["']([^"']*)["']/i)?.[1] || "");
  }

  for (const metaMatch of String(html || "").matchAll(/<meta\b[^>]*>/gi)) {
    const meta = metaMatch[0];
    const name = meta.match(/\bname=["']([^"']+)["']/i)?.[1] || meta.match(/\bproperty=["']([^"']+)["']/i)?.[1];
    if (!name || !/(token|csrf|nonce|hash|key)/i.test(name)) continue;
    const content = meta.match(/\bcontent=["']([^"']*)["']/i)?.[1] || "";
    if (content) fields[decodeHtmlEntities(name)] = decodeHtmlEntities(content);
  }

  return fields;
}

async function fetchAladtecAuthenticatedViewerHtml({ originalUrl, username, password, baseUrl }) {
  const { cookies, html: sessionHtml } = await createAuthenticatedAladtecSession({
    originalUrl,
    username,
    password,
    baseUrl,
  });
  let html = sessionHtml;

  if (!looksLikeAladtecResourceViewer(html)) {
    const viewerResponse = await aladtecFetch(originalUrl, {
      cookies,
      headers: {
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        Referer: baseUrl,
      },
    });
    html = await viewerResponse.text();
    html = await acknowledgeAladtecForceMessages(html, cookies, baseUrl);
  }

  if (/id=["']submit_login_form["']/i.test(html)) {
    throw new Error("Aladtec viewer request returned login form");
  }

  return html;
}

async function createAuthenticatedAladtecSession({ originalUrl, username, password, baseUrl }) {
  const cookies = new AladtecCookieJar();
  const initialResponse = await aladtecFetch(originalUrl, { cookies });
  const initialHtml = await initialResponse.text();

  if (!/id=["']submit_login_form["']/i.test(initialHtml)) {
    const html = await acknowledgeAladtecForceMessages(initialHtml, cookies, baseUrl);
    return { cookies, html };
  }

  const loginForm = parseAladtecLoginForm(initialHtml, originalUrl, baseUrl);
  const loginBody = new URLSearchParams(loginForm.fields);

  loginBody.set("username", username);
  loginBody.set("password", password);

  const loginResponse = await aladtecFetch(loginForm.action, {
    cookies,
    method: "POST",
    body: loginBody,
    headers: {
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      Referer: originalUrl,
    },
  });
  let html = await loginResponse.text();

  html = await acknowledgeAladtecForceMessages(html, cookies, baseUrl);

  if (/id=["']submit_login_form["']/i.test(html)) {
    throw new Error("Aladtec login did not complete");
  }

  return { cookies, html };
}

function looksLikeAladtecResourceViewer(html) {
  return /210\s+Resource\s+List|Station\s+Vehicle\s+Number|HQ\s+Vehicles|Off\s+Site\s+Vehicles/i.test(String(html || ""));
}

function htmlFormToText(html) {
  let text = String(html || "")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<textarea\b[^>]*>([\s\S]*?)<\/textarea>/gi, (_match, value) => `\n${decodeHtmlEntities(value)}\n`)
    .replace(/<select\b[^>]*>([\s\S]*?)<\/select>/gi, (_match, optionsHtml) => {
      const selected = Array.from(String(optionsHtml || "").matchAll(/<option\b[^>]*>[\s\S]*?<\/option>/gi))
        .map((optionMatch) => optionMatch[0])
        .find((optionHtml) => /\bselected(?:\s*=\s*["'][^"']*["'])?/i.test(optionHtml));
      return selected ? `\n${stripHtml(selected)}\n` : "\n";
    })
    .replace(/<input\b[^>]*>/gi, (inputHtml) => {
      const type = inputHtml.match(/\btype=["']?([^"'\s>]+)/i)?.[1]?.toLowerCase() || "text";
      if (["hidden", "submit", "button", "image", "password"].includes(type)) return " ";
      if (["checkbox", "radio"].includes(type) && !/\bchecked(?:\s*=\s*["'][^"']*["'])?/i.test(inputHtml)) return " ";
      const value = inputHtml.match(/\bvalue=["']([^"']*)["']/i)?.[1] || "";
      return value ? `\n${decodeHtmlEntities(value)}\n` : " ";
    });

  return stripHtml(text);
}

async function acknowledgeAladtecForceMessages(html, cookies, baseUrl) {
  let currentHtml = html;

  for (let index = 0; index < 5; index += 1) {
    const messageId = extractAladtecForceMessageId(currentHtml);
    if (!messageId) return currentHtml;

    const actionUrl = new URL(baseUrl);
    actionUrl.searchParams.set("action", "manage_force_message");
    const body = new URLSearchParams({
      msg_agree: messageId,
      agree_submit: "sub",
    });
    const response = await aladtecFetch(actionUrl.toString(), {
      cookies,
      method: "POST",
      body,
    });
    currentHtml = await response.text();
  }

  throw new Error("Aladtec forced-message acknowledgement did not clear");
}

function extractAladtecForceMessageId(html) {
  const text = String(html || "");
  return (
    text.match(/name=["']msg_agree["'][^>]*value=["']([^"']+)["']/i)?.[1] ||
    text.match(/value=["']([^"']+)["'][^>]*name=["']msg_agree["']/i)?.[1] ||
    ""
  );
}

function parseAladtecLoginForm(html, originalUrl, baseUrl) {
  const formMatch = String(html || "").match(/<form\b[^>]*id=["']submit_login_form["'][\s\S]*?<\/form>/i);
  const formHtml = formMatch ? formMatch[0] : "";
  const actionMatch = formHtml.match(/\baction=["']([^"']+)["']/i);
  const action = actionMatch ? new URL(decodeHtmlEntities(actionMatch[1]), baseUrl).toString() : `${baseUrl}?action=login`;
  const fields = {};

  for (const inputMatch of formHtml.matchAll(/<input\b[^>]*>/gi)) {
    const input = inputMatch[0];
    const name = input.match(/\bname=["']([^"']+)["']/i)?.[1];
    if (!name) continue;
    fields[decodeHtmlEntities(name)] = decodeHtmlEntities(input.match(/\bvalue=["']([^"']*)["']/i)?.[1] || "");
  }

  const original = new URL(originalUrl);
  fields["sub-action"] = fields["sub-action"] || original.searchParams.get("action") || "manage_form_viewer";
  fields.form = fields.form || original.searchParams.get("form") || "";
  fields.submission_id = fields.submission_id || original.searchParams.get("submission_id") || "";

  return { action, fields };
}

async function aladtecFetch(url, { cookies, method = "GET", body, headers: extraHeaders = {} } = {}) {
  const headers = new Headers({
    "User-Agent": "GCEMS-Timeclocks/1.0",
  });

  for (const [name, value] of Object.entries(extraHeaders || {})) {
    if (value) headers.set(name, value);
  }

  if (cookies?.header) {
    const cookieHeader = cookies.header();
    if (cookieHeader) headers.set("Cookie", cookieHeader);
  }

  if (body instanceof URLSearchParams) {
    headers.set("Content-Type", "application/x-www-form-urlencoded; charset=UTF-8");
  }

  const response = await fetch(url, {
    method,
    headers,
    body: body instanceof URLSearchParams ? body.toString() : body,
    redirect: "manual",
  });

  cookies?.store(response.headers);

  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get("Location");
    if (location) {
      return aladtecFetch(new URL(location, url).toString(), {
        cookies,
        headers: extraHeaders,
      });
    }
  }

  return response;
}

class AladtecCookieJar {
  constructor() {
    this.cookies = new Map();
  }

  store(headers) {
    const setCookies = getSetCookieHeaders(headers);

    for (const item of setCookies) {
      const [cookiePair] = item.split(";");
      const separatorIndex = cookiePair.indexOf("=");
      if (separatorIndex <= 0) continue;

      this.cookies.set(cookiePair.slice(0, separatorIndex).trim(), cookiePair.slice(separatorIndex + 1).trim());
    }
  }

  header() {
    return Array.from(this.cookies.entries())
      .map(([name, value]) => `${name}=${value}`)
      .join("; ");
  }
}

function getSetCookieHeaders(headers) {
  if (typeof headers.getAll === "function") return headers.getAll("Set-Cookie");
  if (typeof headers.getSetCookie === "function") return headers.getSetCookie();

  const combined = headers.get("Set-Cookie");
  if (!combined) return [];

  return combined.split(/,\s*(?=[^;,]+=)/);
}

function buildAladtecSubmittedLabel(payload) {
  return cleanText(
    [
      payload?.form_title || payload?.formTitle || payload?.title || "",
      payload?.submitted_by || payload?.submittedBy || "",
      payload?.submitted_on || payload?.submittedOn || "",
    ]
      .filter(Boolean)
      .join(" >>> "),
  );
}

async function fetchVehicleStatusRecords(env) {
  const object = env.STREETVIEW_CACHE ? await env.STREETVIEW_CACHE.get(VEHICLE_STATUS_KEY) : null;
  if (!object) return [];

  try {
    const payload = await object.json();
    if (Array.isArray(payload)) return mergeVehicleStatusRecords([], payload);
    if (Array.isArray(payload.records)) return mergeVehicleStatusRecords([], payload.records);
  } catch {
    return [];
  }

  return [];
}

async function fetchVehicleStatusIngestStatus(env) {
  const object = env.STREETVIEW_CACHE ? await env.STREETVIEW_CACHE.get(VEHICLE_STATUS_INGEST_STATUS_KEY) : null;
  if (!object) return { status: "never_received" };

  try {
    return await object.json();
  } catch {
    return { status: "unreadable" };
  }
}

async function fetchVehicleStatusIngestHistory(env) {
  const object = env.STREETVIEW_CACHE ? await env.STREETVIEW_CACHE.get(VEHICLE_STATUS_INGEST_HISTORY_KEY) : null;
  if (!object) return [];

  try {
    const payload = await object.json();
    if (Array.isArray(payload?.items)) return payload.items;
    if (Array.isArray(payload)) return payload;
  } catch {
    return [];
  }

  return [];
}

async function saveVehicleStatusIngestStatus(env, status) {
  if (!env.STREETVIEW_CACHE) return;

  const entry = {
    ...status,
    savedAt: new Date().toISOString(),
  };

  await env.STREETVIEW_CACHE.put(VEHICLE_STATUS_INGEST_STATUS_KEY, JSON.stringify(status, null, 2), {
    httpMetadata: {
      contentType: "application/json; charset=utf-8",
    },
  });

  const history = await fetchVehicleStatusIngestHistory(env);
  history.unshift(entry);
  await env.STREETVIEW_CACHE.put(
    VEHICLE_STATUS_INGEST_HISTORY_KEY,
    JSON.stringify({ items: history.slice(0, 100) }, null, 2),
    {
      httpMetadata: {
        contentType: "application/json; charset=utf-8",
      },
    },
  );
}

async function saveVehicleStatusRecords(env, records, { completeSnapshot = false } = {}) {
  if (!env.STREETVIEW_CACHE) {
    throw new Error("Missing STREETVIEW_CACHE binding for vehicle status storage");
  }

  await env.STREETVIEW_CACHE.put(
    VEHICLE_STATUS_KEY,
    JSON.stringify(
      {
        schemaVersion: 1,
        completeSnapshot,
        updatedAt: new Date().toISOString(),
        records: mergeVehicleStatusRecords([], records),
      },
      null,
      2,
    ),
    {
      httpMetadata: {
        contentType: "application/json; charset=utf-8",
      },
    },
  );
}

function stripHtml(value) {
  return String(value || "")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<a\b[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) =>
      `${String(label || "").replace(/<[^>]+>/g, " ")} ${href.replace(/&amp;/gi, "&")}`,
    )
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, decodeNumericHtmlEntity)
    .replace(/&#([0-9]+);/g, decodeNumericHtmlEntity);
}

function decodeNumericHtmlEntity(match, value) {
  const codePoint = Number.parseInt(value, /^&#x/i.test(match) ? 16 : 10);
  return Number.isFinite(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff
    ? String.fromCodePoint(codePoint)
    : match;
}

function decodeHtmlEntities(value) {
  return String(value || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'");
}

async function serveStoredAsset(env, key, contentType) {
  const object = env.STREETVIEW_CACHE ? await env.STREETVIEW_CACHE.get(key) : null;

  if (!object) {
    return new Response("Not found", { status: 404 });
  }

  return new Response(object.body, {
    headers: {
      "Content-Type": object.httpMetadata?.contentType || contentType,
      "Cache-Control": object.httpMetadata?.cacheControl || "public, max-age=604800",
    },
  });
}

function ems1AcademyLogoSvg() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 100" role="img" aria-labelledby="title desc">
  <title id="title">EMS1 Academy</title>
  <desc id="desc">EMS1 Academy wordmark with star of life emblem and gold swoosh.</desc>
  <defs>
    <linearGradient id="gold" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#f6ca2d"/>
      <stop offset="100%" stop-color="#eca61c"/>
    </linearGradient>
    <linearGradient id="blue" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0f5b8f"/>
      <stop offset="100%" stop-color="#0b4468"/>
    </linearGradient>
  </defs>
  <path d="M168 7c58 1 109 24 137 49-33-14-80-23-138-23-6 0-12 0-18 1 8-13 12-20 19-27z" fill="url(#gold)"/>
  <path d="M181 74c38-20 79-26 122-18-30 5-66 20-101 44-13 0-20 0-33-1 3-9 6-16 12-25z" fill="url(#gold)"/>
  <g fill="#0b5b8b">
    <path d="M8 22h41v12H22v10h24v11H22v11h28v12H8z"/>
    <path d="M57 22h14l17 20 17-20h14v56h-14V44l-17 19-17-19v34H57z"/>
    <path d="M127 22h14l17 20 17-20h14v56h-14V44l-17 19-17-19v34h-14z"/>
    <path d="M193 22h12v44h27v12h-39z"/>
  </g>
  <g transform="translate(218 8)">
    <circle cx="52" cy="36" r="30" fill="url(#gold)"/>
    <path d="M52 8l8 11h14l-8 12 8 12H60l-8 11-8-11H30l8-12-8-12h14z" fill="url(#blue)"/>
    <rect x="48.5" y="18" width="7" height="36" rx="2" fill="#fff"/>
    <rect x="35" y="31.5" width="34" height="7" rx="2" fill="#fff"/>
    <path d="M52 22c4 7 4 12 0 16-4 4-4 8 0 13" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
  </g>
  <g fill="#0b5b8b">
    <path d="M13 91V80h5l3 7 3-7h5v11h-3v-8l-3 8h-3l-3-8v8z"/>
    <path d="M35 91l5-11h4l5 11h-4l-1-2h-5l-1 2zm6-5h3l-1-3z"/>
    <path d="M53 91V80h4v11z"/>
    <path d="M63 91V80h4l5 6v-6h4v11h-4l-5-6v6z"/>
    <path d="M82 91V80h4v11z"/>
    <path d="M92 91V80h10v3h-6v1h5v3h-5v1h6v3z"/>
    <path d="M115 91V80h5l3 7 3-7h5v11h-3v-8l-3 8h-3l-3-8v8z"/>
    <path d="M137 91l5-11h4l5 11h-4l-1-2h-5l-1 2zm6-5h3l-1-3z"/>
    <path d="M157 91v-8h-4v-3h12v3h-4v8z"/>
    <path d="M169 91V80h10v3h-6v1h5v3h-5v1h6v3z"/>
  </g>
</svg>`;
}

function njHighwaysIconSvg() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-labelledby="title desc">
  <title id="title">State Highways of New Jersey</title>
  <desc id="desc">Green New Jersey highway marker shortcut icon.</desc>
  <defs>
    <linearGradient id="bg" x1="0" x2="1" y1="0" y2="1">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="1" stop-color="#f4f5f2"/>
    </linearGradient>
    <linearGradient id="shield" x1="0" x2="0.85" y1="0" y2="1">
      <stop offset="0" stop-color="#087655"/>
      <stop offset="1" stop-color="#005f46"/>
    </linearGradient>
    <filter id="softShadow" x="-20%" y="-20%" width="140%" height="150%">
      <feDropShadow dx="0" dy="12" stdDeviation="12" flood-color="#0d2540" flood-opacity="0.2"/>
    </filter>
  </defs>
  <rect x="20" y="20" width="472" height="472" rx="72" fill="url(#bg)" stroke="#d6d9dc" stroke-width="3"/>
  <path filter="url(#softShadow)" d="M258 66c15 0 118 66 144 114 22 41 55 204 37 243-20 43-148 56-181 56s-161-13-181-56c-18-39 15-202 37-243C140 132 243 66 258 66z" fill="url(#shield)"/>
  <path d="M258 82c14 0 106 60 130 103 20 38 50 190 35 224-17 37-137 50-165 50S110 446 93 409c-15-34 15-186 35-224 24-43 116-103 130-103z" fill="none" stroke="#f7f7f3" stroke-width="14"/>
  <text x="256" y="176" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="45" font-weight="700" letter-spacing="12" fill="#f7f7f3">STATE</text>
  <text x="256" y="239" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="54" font-weight="800" letter-spacing="11" fill="#f7f7f3">HIGHWAYS</text>
  <line x1="150" y1="278" x2="218" y2="278" stroke="#f7f7f3" stroke-width="6"/>
  <text x="256" y="295" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="40" font-weight="800" letter-spacing="10" fill="#f7f7f3">OF</text>
  <line x1="312" y1="278" x2="380" y2="278" stroke="#f7f7f3" stroke-width="6"/>
  <text x="256" y="355" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="54" font-weight="800" letter-spacing="9" fill="#f7f7f3">NEW JERSEY</text>
  <path d="M256 378c13 0 57 39 62 70 1 10-38 17-62 17s-63-7-62-17c5-31 49-70 62-70z" fill="#f7f7f3" stroke="#00654b" stroke-width="5"/>
  <text x="256" y="424" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="27" font-weight="800" fill="#00654b">NJ</text>
  <text x="256" y="459" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="54" font-weight="900" fill="#00654b">1</text>
</svg>`;
}

function refresherIconResponseBytes() {
  const base64 = "iVBORw0KGgoAAAANSUhEUgAAAgAAAAIACAYAAAD0eNT6AAEAAElEQVR4nOy9B7wlV3En/O9w88t5clLO0gjlRBAgkgEjGQM2GLwsa3+s1+td26yDpG/zrj97vd41thfb2NhgkE2OQiCEAiiAhKSRNNKMJs+8nN/N3f39qurU6XPvPBHW9q496pLevPvu7dvh9OlTVf+q+heQSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJplkkkkmmWSSSSaZZJJJJpl0SuKlP5lkksnfveizlT1nmfzdSTaRXpTStYAkOhM8evW3keC0094f9vc3gtZQb8cxxvH3KFN/3wf4W8i4Ob8X+gzrfL7etUyZy3yh65z6/t/9gfv/UfZ3kkys897kD7GNs+3UBKYw+cKHG/87mh/2uibMOervdb6z3rGnJta5b5Mdhzn5dr/AMdY95hSmMA4/t5LgOJDPN+JDh6oxgAi4I8LfVhLz7Hc8nfzH3/bZz+QfoWQGwCkviWcf7e+r5K8Pr7j5klyc78v1VTZ6g4ODAAb5f/MP/9ZX7vsVfzWI4qDHK5d3Jgl2BUEwEvgIPc/3fF8259/2tbzwEfNr+otWOHrhB3Yz/k2bxrH53Ai/7l4Kzffs8cw/7vc6JO783D2m+yU9r/W+T+dFL2Rzn8+J3+vanq4Jes7uCfnmvOl93iYGIvmy7tMPYsTmPdq5Haeu3cj2MeLARxyZsUgvU37TOXd9t+OSugfL2ZY+MpfbIaH7Ft+szkFKz83ZpPs469ykWL9r7n26Hx2L9Jw6rrFjW/fC1xsv9530fEnaZoP1xzk9VrqBfjedgHr+9vPYR+zHiOkmmO35WYjpOdD3gcRHEvh+FCdoB563FiGeR5wcC/34OPL+8uJc1C5WkmRhYeHkgVt4HvT2IBbAny4sYOH5BRxv1aLmsfnWvn2/11p/xNddK/jN9bfN5FSQzAA4pcQ8wPaudir763FrmH/HrsLGXefn4kIhQG8fwrjPbwTtciWH7Z5fOMcL/XEPyLur/0mLKn/k8yJJv5OknY89rx9RsisCtiYe+lmleam3QS/iJJHT8zx45hzpl0+gpsUl5DN+Xzdgx0U+p8/odZzIR3zBZme0H37Jb5mdODNcj5nwztJ96fmZo9v9Mthqztd+weyS3o/pJOh/HmXZke7H/uXJdcg2+oF8mniJPd/0yGZD55wSZ7m2++nCcdwHmcep4zw6vyjXlH7LSxK5P2ZPPD68D7oXNNjm/sjl2vPQIXYHWK+AD5fQtcs9T0Gm9Hrphe5TP7f6R3fA/+qNlL/5lfleHNM4muPQ8XgymWM6Yy7vOJNY55PdrzPR7Fz1ZE7RK/ptBo7GJ+ax8eCRcaH3neaD3zXZ9Fwj8wyY69E55nsegkD2T/slB93z/YRsvcRLIs/z6kmcLPuedyJJvONJkswHvt+kLwdBmOT1MTWWqxeaJ5XuGRupZEDGcRJFS3G7eShu159GszHXyteaOL6KWmMhWT5xNJqqzje+fccvNdY1DjpQg781SpjJPyDJDIB/7MIrxroPpvfOW+8uhH2j5STfW2zH/aUg9DfHwNkIc1sCPywjgO/5Ia0/PfDjrYiT7XGMgThOcuR+RLSAtMkzidFsx2i3Y1YIvOTxCiYLlx/QOXh+4CPHit/3vSAwixwtULSKysnKYumnBgAvsLRmqUHg+UaxyOKbXo1qnw5VZxZnsXtSpSSLM3/OSkmUhKqS9EzklRoBfD66OKsxYc9Lj22UklH8bANYzZgaAKpA9Tt6XlYdJh4rGbu5ozDSW2sUnnXM5FxTZa2qpPt7zrDpMfWLdFyzN7pWox1FAbEOMwaA2XfC1ocZKb7eTkXsnmuSsKljB9i6k7xvr+uc0uuT46rS17E2xhW/TMeKp4F+zyhM8bL1nOjex/ZW0ed0/bStx8ZqbMdH3lfTNlXKagRF7v3pMu/ofO1RzT8yReUe8TjSf7EZRwsF0Ma+MT7sBcpdimm/9OMjjiNj5NBrMnPoougRjKPAo5HSe2jmfxIjCH0EuQJyYYAgAMLQR5gLkjAMkjDwq74fTIeBtz8I/FnPj+u0k9AnzKm5HEfNg7Xq2pPtNmYazcVmVFuKV44+31x96s7aPff8GRkGmeI/BSUzAP5RCi8f7gPpv+69f1jcuHt32StsLzSjsACEvb7nn+XF3rleGI578Pu8BBuiKN7SbCdD7Qj5drvtNVsJWs3Eb8cIms12ECeBR7g9qXk/8BDkEuRytJgA+YKHXMFjGDef91mxh4GHMJTTEUXPC1JCng0tovTbSpdTbtWjgwa4AUq73Orn6q2rXmHFkmKWqqM7HH8XERCtZPdj19+OoU1/qSEgx6Lrod9G+RivWPehDqtFFZxzsdfmfKYKxD2mKEp7mp1gjuvFOuet3nC6G1fR6jkZI8dBUux4OidBXq17UPncMXgUHbA3RRSrq9ydr4gnrpaFQXbk++p3y3etAZXeInutYmjRF0VJp9eROIaDGWhW8qJ4FXFyjRf7PfO+GEbpXFPDg88pTmeW2E7pTdFz5jllx1AUuIs8qJGoexWAzlX6OrcMEmKMGzWO2Gw0xg9dJ4dDzFixgRLJl6J2gjiKEEXk7SeyXdRGFJOxQ38zXkHPZ5zLBVGuEEZh6CeFfIhCMUzyhVwtlw9mi7ngeT/05gHU4zhqxnF9yo+ip7xG9dnm2sLKan2ueuzRh9Ye+OyvrKVIQcJ2mzx7GTrwj00yA+Afqae/e/cf5nb/5O7+sH/LQM3HRJxUdiDyzsqFuQnfR08AvzcGNrXb8cZaPepZrbX91ZV2sFJt+o0GPakhgpwHL/Dg532UygFKZaBUDlEseijkgXzowQ9FiZPSVwWWKin1bDshXAWzVXSd7HjPeXHy+/ImXam7xnZ473bN74Tmu393K/JOpZou8um5dh5QoV8XNtfjugqi0+vuhLw7kAnHe3RRafbGjYLsHk8bfXC83xS/6BwX/Zi21zCJhiAU2hdEV3aqXrfqSvea0vi3QvWqgNPQhx7HGdKTDBd3YNxx0s9dA8YqVscASI0sRSVSdEAMAGecjBGaGkxyvzhcQ/qUlXR6semcVjRFvhs723SaON1jLIrdva82ekGf85ukxMliTA0oQa3S4EZ6XHdeGKOBDQdS5p1hhU5rwzW+5KJI8dNBIkLv4sSLWhGidoQW/bTaiNptHg+SXBgkhXw+yuX9pFjOx7195TjIB6tB6J3I5f2jvo9l32tPod3cm8Sr3yvHK8dXlvfO/cmvvNExBsw6JReYGQP/CCQzAP7BK3314+Dt3v3e8Iyf/Jf9ub7+8SQqb4uTYDd878zQ9zfn/GDM9zESNePeWr0dLq22vJXVtrdabfvVZowo8ZDLh8iXQpQqOfT151EqE0QoXn2pCAR+urDQ4iGvUxiXFb4qSY7jmxBABzzeCYMrjG/hdudzNw9A/zkJIVCFRcdy9qJ5A2qE2E+d2LQ1FKz2dqLJ6jqb9+UyU0vlpAeD48wGIDaOY6dXmaITXZiEMy6d2jA1Isxtts61geU1fNB5GzrW/c7pkh4tParC5uk4y5rfCYPY/aZmx8mGRXcOgPkwDWVoiIMmkqMTHJ9fv9uNdLjn36H8VUHbk0gtOest098GkbHzxzGA1GhxFaRrwDm3uOOepueUevsuMpEiFcYw6gQy0vwGOhYZHqmVYkaK9qsPXTqP7PlqiMMZeEFD6NridIidG2SNBHtCaaKLhEfk/Oj5bhNiwGE+MgwStFoxWo0m2lEEzwtkbcj7SalcjHr6ikmlp1jL5YLZIAwOeEl7Xxy3H4taK0+XkubS6sLBlWPPPrr4tY+8fxkAJRqapywzBP4hS2YA/MP29L3rr78+OO8tH+yvBeMb2ihsacfxbg/BeYGX7PIDfzPF7FvNOFdda/pLy3VvZTVGswXEnoewFKLck2NFX+rNoVIJkctT0pGjfWmRoJi8aj27sKrXY36bzQMTv+eF1qc4faebbo0Ies3HUa9aFlGruC1Ub7x9PZZ9ncLEVhH65MEZo8KZubxPirU6SIBrAJi8MJMP0Bnzd710GX47Kqkx0PWUcF7cOp62NSKc89J9qvLnxdfeXeNVc6Q33Y9z6E40wt3GGEZOVkGnt93hEaa6wFVyem6pcZDmA1ilxvB0pyHSYQzo9819V4MtRSrS8+84F6uQjWFkBtlVrK7Rw+NtEwbVMzaxe71/jtevr31P0hBlv2kugWP7aTQjHXW+JqNdNfSj49xhrRh0wVo0nQaANTSMIu+YQKwazaxwc0nsGEs+gKBUeg4OAmTQDP08IqWdgPMWJOFQrpnDAjHNL8qVIFTAhOq6EJKAjRI5R/pOux2h2Wih2WgKWhBR2C9EsZRDuVJqV/qKtUKpNB3m/GnE8QrQmvLaq3vRrn13bfHwkbnnv3viax95/xKnP9rJnBkD/9AkMwD+AXr71+P68LT/7z/2BT07NzX9ni3tNi70kvgiD/7OwPc2e4nXX6u3C4tLLX9psYHVaoQW5T3lfZR7C+jtzaHc66PcEyJHMD8pTuOfieIySpwT8Iw3rzaBKmzjUgn0n4YAaPGw31VF7rj0GhDk2L/dJl20OuB5kyNgIXLy8tPFwvGYUwVkzQP1ttcLIaT6xL7XMdFTsEIH337glqglL5Cn0KE0urw+d3d8bY7iT5Vbuq/ulGurjLvOoWMfjmGh59Gt1Dsu08bpdRY4560GX1e+guzI8dodHWnxDEWJVHnbRLiTr8kBGzQQYvbfMXKpSrLJerpvo/ycqgH+VBVZx77TcIEYSsYAMHkp9hZ15WzYzxX2N4YtKWKLADjeum5vj+u81m3WRYnUaHHGM43ty5saOlADmOF8fq4kkTH9rHM/PIcjTfMUI0OMJ8kN0NCA5ApQboBBHSjN0Nws3twgFjxHIzEKyBgQo6DBB8sXwqRQLqB3sD+p9JUbxWJuMUmio1HU2B+3avfn1pa+WTv2nefv+P1bqmne6gsmLWfyf0EyA+AfjuL33vCvP10Z3Xjh5nZpcFsrSi5A7O/2vWBnPkg2ARioNpLC0krbX1puYnmljVbkIV/ModyXR6U3QLnH41h+yJ63KvvU+1BviFzTkBQ5Z+iTESAJfepZk5evC6CWw1ko32yTJvk57ztKW/fFjzkdQxfgjiCAm7RllLyWzZktOpS74x7L4dJPrSoxC3Nq8jjlhM6SowlpHfFmG19OTQ37lfW8Z/uP6+WbxX9dhZr+6lCUTm6FhZXtOpmiMutVCuix5VxSLzU9timLS53bjnFYL5SQnpbErjuCFy5S4lgamm3f4UzrV5yBdM/TPU7n5+kO1AhIk+c6Y/adSIPxih0Did9VpMVA8W75pz1Bm3/hIgjpHOBdsVLstC41oVCeMz2enIcel5R59zC7NqiiKhZcMHkKuj81DvT+kwEgrzUZUc/FoCIMS2loRnMfUhRM4/5UacAVOfQ9YxzQZxFVIBAlRZsqEeQzNoL4R9AG+qxeq6NWryftFrwgl0NPTxkDo31xpa9cD3PBgbgdP9RqNb6FZu25UnvuUOPxL0zeIaWGapFlRsD/ZckMgP9rYlWE/7pbP1sYHLlis++VXtKK8bK4HZ0Tht7mIPCHo3ZcWFlt+3PLbSxVIzQij0p7GNrvH8yj0uMjzJMiNnCgwrXGAxdFzBnA4r0HBPep8veEpIZrj1PPRZ9LqddPTkrK47I9oye5gq/DCOiM+7uJc+a6UyTACUyrn+d+x9UirhLt1INp/Nw9hhtzdivs5dSd2oFu5WRuTaqoBP3oVmqOPkpju+45uft+geQ39xI7jIn1vtSRcb7+dzvUTLL+b8epduLNJ59Pt8Fk49SO0rV3jb1T3Wn6y15HB/LgKHardE16pGsUGUWbVh10nIYoJD2LrnwMHS72eC3yYMyTjoOkF+peNnu9XfdLDZ6ONAQ2gLlMT/7WUk97M00yXldeiD1aB4qUogbpvUlOMnb0tU1eZGMgDXOooUDvS96jGdeu/Qo6ot+Rc02NEdmn5gFJVUEk19nW5MI0QyVuRVhdXkOt2kSjGSHM5zA43N8eGO6tliql2QjekVa7sSfvNR4ptOf3LU4+9fyB3/nzmadwR2udmZfJ/0HJDID/O+Kdg3NyO37xQ6O9W04/E15plxcnl8RJcmkQ4rTQR2+jGflzCw1vdrmFesuHlwtQrORQ6QvR0xMgXySvnbG7dFU3kD4p7RwRgrA3T7F4ec0secY7Vvifk5DMgpnC9k4svkupy4Jrnlnj2dvPdR9W8Rrjw1EGus9Ob91BC/Qo1jtTgyH1zGzsdh2EQCF6u6Taenz9wPH409J4G9d3t9S/VEW4nrAooM5F23qkHcd0ztEc2j2O7CvNU1Al6a6Izsili3env2037FhF1zE61tHpXa87lbYLV6SGhrmckwwQZ3RdRekqto7z6trImoGuwdF17hrO6D6oez8dAyNVsHrPnYlmj9k5UJ2limnoIUVj9OvOfoxG7jQKnVAB/5EaGycf1XjzmmqrOQCO0uatukIaqrX1bwkdqKGSomvp2DlhhkhRCmcs1jEk03kYI25TjgElICagqgLKFfAT3yAJQKPWxMpyFWurDZ7XlZ4KhseH2j3DldXE92aSpHUw7zfuzyf1u6tTe/Z8+j/96jLwnXaGCPzfkcwA+D8ut/qvfv/lPb0bLjg3yve9zIuTl/nwtudy3nAQolyvRbnp+QZI8bdiH2EhRKU3RG9fiGKFyvJk6SCiEWYS4wQ+Ue4K64c5ItORpDmX0EZLzWwMnz18+bHK32T2p8oz9TisN+94/DZ+b95Ik/g6s/zd5D9Xcac1+cb71wWnu/zOVc5pMNUaBG4yYWpw6HdTlMA9dpqI5jjYJoEt3cZFK9R7U2WcahoXorYIhovzmuN8PyVtFY+tl0+3WU9ZyBh15Rl07bNDbFZ61+Ed9zclHzpZqXV44SdpWtc4cVrX6Pe7j6kv3Bi8HYeTz637nNlL7Qi6dG3nGAxyPk4oxNnWvVVpdUR6Ni4C4SrRFMDr/DzlBzDKXu9PR66BGhKdZ2+TSV3jy1Iwa9mmKOI078LZlzPJ1TggQi9aI/jczAE0LESfsZPgeUL6RZTEiroo46E7ZlqVkMTw6bqimPeRRGQMtNig8Pm7PqJWjOpqnY2Beq2FQrmIkY3DSd9IX9MLMZnE7e/lk/a9Raw9uvrcvfsf+uzd0ydObKgDt78ge3cmf/eSGQD/58S7+dZP5DD4iolWO3d1HEWvQRxflQu8TflcLt9otb2p2RpmlmK0Ew/lSiilej1AoSDetkCJBq5nBj4f5OhTzN4PUypcRQFYcTP0bzxx87kkp5n1wvd4AeATNJ+pIW6pdZ31Xg0OfdMqX1WVjoGhK4eEDjqVbZp4aFj71HjoyrrvPj7vosMYMCAIrWARU9mYXgMaGzXnRgtWRxw/WVchqbdmk+O6bqL1vLRW3GSXd3iDrpHUdd4d73Xt3FX63SEDx05Kx6ZbmZ70ZreB0QmJW0PC/ZKFo7tPwDFyTjJoFKLWgUsRCvc7HdC4PZYw9KniOsk48tIaet1rR2y/24DqCpW4qIqcg2vUuIWlqZG57thYOD6933bIO64v5QRI9yUxJC7v7LiHzrmY73YgFSYRV8/CJP2L2cMVMaY7AoUAvG6DlGB8+q4T9NJKCHOH6TlhmJ/yFZj8y83V0QGRh4aPLbwC6bhyTgT1NCCF3+bkw3azzYmCiGld8dmwIFRgdbmKlaV6kisVvcGJ/rhvuL+WL+RmPLSfz/mNx8Lm0v0Lz3z74aMf/uTUU/hEK0sS/D8jmQHw9yqCN96KW/19v/v+nmbDO7cZ514RR9GrfR9nhaHX32q2/NmFlje32EI78VGq5NE3EKKnj4h6mP6DY3Acb+eYPZXx+QhCIfEJjNvMilsNA5MiL+95bCAIba96/KkS5uWB+Mjd0ID15NVjUGg/Vfr8ko0MdVbMAmOqBii0wMYCHT/QZMPU2zLLm6QYt9uIGi3EtIi0W8RcIjAjJyURwxktLrIecUIV/WEyGP0gj3y5B4WeXuQKoUCUrRYCSnbQa9AsAEf5dShtY75Yw8L1al3vuiNGLe+6oQ233MyqCgdF53FS/jQnGdJCujqWRrHqgU/KH1hvpnUYF2kiI7/Xdd6d1516ry6Lniosq9MtPOwi6J1hERuusUQ6nQpdKyzsyCo6s57B022kWcWjylmNyk7SqdRT7/TYbca+A8N3ZQKuO56d45XG99NxMfPDwvydxkNHfoI5GpXq2eRMM+6W6piUuU0alE/FAHLukaIANrygT1MniVVHgmL65kmQiWxlGhGZv2jN4D06NN7KWSA9EHQdkT0b0iEuQWzWW2istdCoNkzSv5xXs9HG6lIdS0tVnifjWyfikU3D7ZyPxQTRs7mweWe8evSuQ9/86p6Hvjy/mqEBf/+SGQB/v5n9wc23PllE3+aJuOld0U7ar4LnXRX43sZ2s12Yna16s8sR2onU1/YN5FHpC+DnZcHlDGxO4EuY55vgf1KkZARY6F6Vqnr3rGyNd81KN/W0lZ9fNbDdhoIDmtBn6/zThY2zfxWm585AhCaIAg4IecilCl49clLqaLVYGbdrNUT1NTRXV1BfWUFjZQXtehVRg34aaDfraNUbYgAIFmmOLeehufwSiyWPRawBTnSKPKBYQXlwFINbtmPivAvRMzqCVo1ik3K+sgA5pVeO4tISOHvbOjVi6jE6iG+6xnZ6iWRIccmdk7GdzgmsmwznvlzPg9Xvuk6jhYPX271ZxJlq5iTEwYkBp46trYRI0Q3lFnBCId0sdM4+XZFp4iSYKVCgB7VQdfcFOu+5SrfzlzlnM47WznK1Xvf2Tq6EMaT5M1UtDhwjZYxmXrg7WafUT7/bXYraEft3QhS6T43N0zzpLC80422HwphJZAw44SuuRLD8/+uFV1IjVCsCUiOt28hxemWYkyBUwD1ntWCkXFgbLvniMJCNTW/zb+2/Id8kQ7y21kR9tYFmtSX8HX7An5IhsDS3ioXZVYTFCjbtHE+Gx/oanofj7aTxQM5rfCk+see+Oz733yfxlE0UzOTvQTID4O9Hwjf+/J/1F3fduKPeyl8QR7jU8/xLw8DblSTRwPx805+araPephh/Hj1E0tMXIiz4iIiD30sVfcjK1Xj3WrrH+ky2UWIeupOS6Z8qdnpQyUJnSLwDJXAgagfSp0dfPX1WIow4UIIPGR/gH0Ic+PhRC3GzgXZtDc2VNTRWFvinubSGaG0ZreoqWrUa4mYLrUYNSbst9cfGU1CUQEoQaQUR+EKaAcn5uaWJuvhyPNMYAdT0JQhCrK7WsLS4jHarid6BUZx57cux7crr0SKu9Da1WnWUl30l73W7GNa71TioSQc/CbZ3zmmdnZtNOgoDT469mxeOnlk3POAcsgMS1vuUAtmdiqjL0evQpnpVqoQ6M/tTdWG/56AAvF0HMmG2N8pYvT5bw74OhGGhbIMCiImXNjlytWxnaCTtt6xc/8q30JGD4CTy6XZp7kgK57uDbRW8U7Jqh8wMhr0X64U0nNdSNtdJUsFJeibHxJ6vGnwmdp4aYik5UKqg3Xupyt7cG2WqtNukXAAS+9cwX3fYx/ywgSyVQnxM55lJ1wu5t7KOJNxsCL5ZVwKpRNBkQF6P6D1qJFZvY22pjka1jahF+QLk2ARoNyI2ApYWq6j092LT9rGop7+01I7wtIfGV0vewlem9n7x6bv+6J+umAHKDIG/Y8kMgL9b8c+5/ufKF9zwvp3J4NbrGq3kmriN8zzf30CZ/bVqMzw2XfUW10iJktcfoG8gh3zZpx7gFtakTr3kWUv8Pi3pgyp8zebnVqCJQQRIkZoYPhsLmgNA35GeofxMW/a+FIqX8ALB6aToZT+8b3rc2k1EtVW0VpbQWJpDi38W0FxeQnN1DU36rNlmBS+eufEE2PggA4IgCaPYeYFKIWNdPzWPQJcl9Z7pWgP6vnGLbNKzRw1Q2ugtl7F9x2aUK2UUyyVMTc7gOw8/ioXZWZx+2XU477U3A7kiU52ykrD1366aQ6fCcEIE7Mm4FW4vsPx0Q+z2tz5dLnrQsY/O7GxXuTsqT10x51td6LV73HW4/LvLCl2++dS8USWUKiQOAVhvspOBSGLJjgfedUJunLszk8IxJpy4irkt9jw7jCH9mvOG1ZldiIZ65Z30ufJcECVdBw+Ae5+sB95J2NyZB5BC61wmZ5GxdFfMuNdhwHRNC2tIaaJdahDr17pNijS277xnlL8ofUOcZG+hnBQn+blzxsSgLJphkIS0AiVdM/QZlJwgOarkBBlDIVCHgpqGiSHPSt9wH1hWUCUW86jpWIyVxSaW5qpo1YVu2A9C1KsNzBxfxupaC4MjvcmWXRvqQZCbjOLo/hLqX0Jt33177vjPk089dUczoxf+u5XMAPg7EZqUl4avePcvjQ6f97KXtKPKTe04viZJsCXMeZUkTvzp6Zo3vdBACz5yuRzKJSrrE886NtYy0fTmCOZXnn1L1JM+eAlZ3KzEVbl3evUad5fvKwKQ7k/QgkTyB3IhgpC69wI+xdqbVTQXF9Ccm0VrcRZt9uiX0FpdRate5XpfWVppmTA7M4u25da3XqlZZPhxNR6FA9+q0tRtlfZUFQCFPzRBKUnaqWfFXc+k81mjUUOr2WIDYOfOLbj++stw+pk78dW7vo1vfv0+bDrnYpz3preh7Rfgt40D4SoSW15oxCh7PRW9JEVYOmLzRmSbLm2sishs0QnBd8acbUzaUUhpMl16rrIGd1YzqENuiZMUju6wsDrRAk1Uc71Zm//gaF3dLDWA3JiBvnSUuCJKDtNgWiqZwtZ2iJwYfef7qcerrXSdS0k78Tlj2h1WsYl3DkLS6a2bGnmLFqTz0NlN5/00T3lqKKRGS+e+nTF2rk8ZOLvL8tzxSE+gywS0hoxDRGSOKUq/08ATZMfEO3QedVsV9qWSCrnz1qwt5BCYaxTnArYDKIceKTTJa4s852mCsBgLzJ9hkBTJJ/DRSjzUqhFWF2tYnq+jXouFhpi6Dc3XMHlsnvexaftENDQ6vAwv3OPFzbt6CnNfnn3uW8/c9Ue3rBgLLDMC/g4kMwD+1nKrv2HDieLFP/Uz28qbznlVFPmvjlrJxZ7vDeRCP7e80vSOnlhDtREjzOW4fr9QDuDnZKGgev2QFH9eenjrA6TJe7Ysj58ohflNDT4SfkjJ26eYPCt8NQb4Pafkj3uFh/BzHkID4SfVZcTzk6hNHkN9YR6t5UU0VpdB1F6y+CZM6M/JPxorNMrZQo9GUetrXpCEc9QoUqE1TYgSPDaQs4n3KsuceA6eGCPGsGF0keFIWYj4Ok1lA72mYxEKUG+0sLC4gumpOT7H66++BP/iX7wD9z30FD7+iS9i+wWXYfurfxzttofAxrbT3gTKZqgeuqscFb4+iZnQjft2Obfdb2nbF120O5ECo7xMcloKw7sNdhQlSVkK1Qggw1FXdkFOOuFhNRr0qvX6XG+v21vvMMu0EY0TGlEOCJtoqMZK91A4SY1psFyPopC9C0l3jiPPDTPIMh4dt6eTc8EiK3reqVFgr8h87pZYpqiLMx/UCHHzGJybbz/vulbXAOL3NJFP7I1OuK3r/ur1dbac7qIldkIbndeVWiLyurOawhphJuygCB21CtbB6yDNUkdCn0N69lT5e7TeeMjnTPiRDQFJH+QonpmYMhfF4dDzaMNHMwJqTdPa2PPQbsVYma9jcbaKdpPajuc4P2B2chmLM0vo6askW0/b1ij3lY/HSfuBcqn+xdzSngc++hv/7QSkUqB72mXyI0pmAPxthFbtSy8N3/jGj23N9W34sWY7eQuS5Fzf93vIRz96bNmbnGvC8wMUSyGKrPhNvDOg8j7y+oXQJ02+S2P+AtlL3D0xFQAap1N0QGJtUgpEO0hzAhL4OcorkHACoiaStSW0ZifRmj6KiKH8RbTrq+xRczEPK/vAlg5Jwp1QgMZaksTvSYMR8cSJDITgf/EkdOkNwwD5XA5hjhoQ5VAuFJghjEINxby8H4YhNxjJ53MoFvLELS4GEZEe5fMIA0EnKM5PxgGJGEC0KIl3Qgvq4soa9u47irvvfhCHj07hjO0T+K3/8i/x0c8/gMcefAyn3/B6DO2+HFGVqgecOLbJRNe12XO9NDfW/gJLjH7WXY5m9+/kvK2rmFQRaSmjdfy7FJSjv61HbXZiYWhLC9vt7RovVGPxqoQsBJ1ei32tbWw1s90kotnwjLMfEyjpgJQdtNwqQaFjTr131YlypsawsY+Vm9yWXoeLAsgYCBSvMHqq0F0vu+uRdXpKdBA/OYaTvNDxdI6vdfTs0bvZoKbywaNxkPMRDMIh97GoiSSLOheTGgrO+NvjmTFXRKQ7bKTUvi4S4M4tIQZyDATXejWlsS6lt8JNIefmCIxPHj/95AJyWDyEIdgIyNF6ZPJ02EiwoKBDT0xcBImHajPBWjMBgYj8w/TClEDosyGwOL2G5bkalxT6XoDqSgOTh2bQasTYcubmaMO2seU4SPaEudZd/Y3JLz/+F3/4zHe+859X1knjyeRHkMwA+N8X75xzbs6d9bO/tzlKel7qJfFbE3gXB0Ey2KxH3r6DK97yahuFUoFr+gsln5UoPfz5Iik9ie+zN++U3jHU5tTu02dcxqdxf6Xy5bw5DQek8X3i5A6LoXy/sYZ4YRLN4wfRmD6EeGUVcasuCwEpexNfoMVMWMFMQ3JDixeT185NQ6K0FInqfn1CKwJOAiIlTwq+WMihVMxzy+FyscCvSakz6kFdxEjpBwGCHPUq8PlHkAymJ+LDRpEotna7xR3Ims2I8wta7TZq9Qa3KyWDo9VqcWkgac3B/l5ccME5HAbYf+AI/vhDf4MjRyZxw9Xn4SfeeTN+/0OfRLnUg62vfwe8fA88qjIwC7ATwTDrnssvb/gQzOrMudHdFQDmL13oFXhOvc0UWk39aidT3VVa6sEad1UWfPUWO+PA9qXGkDse47T0zDVMUijeZXXUEITzt2OEaGig00NPM/at8+9pV74Uilajio/NELHbrdEtHUzd4w7F5ni4bhjA9WI7kgPThASbMOcmIUo1S/p9t7Sv0/KRl7I7lynPHUEzJjp5OoypTuQmrUFwS/CcMIZBINx9d9w/2+Uy7SpobQc7ZyQkaCmJuSeCevgyR9IwiBlHNfDc8I0t+bVVtvKs+sQs6qGU81HIi/IvkAEQSgiA0TouSdb1SMJtjDQQ5N9MsFhLUG15aLQTtKOEDYA2NRni8GDAuUeNagsLJ6hSqAXfDxFHPhZnVjB9ZB79wwPJjgu3NvI9uWNJO/p2CYufX338m9/64p98/ESSfKLlZSGB/y3JDIAfXXi1esXNf9g7dMWPn91G8ZVRHL0SnndOIRf0LszXw/2HltCMqTFPnn/8kOZmGyF5uyVSnuYhZkjN78zaZytaPBuK0yuMT0mC6vkHmqHnRZK8l88xfBYEMfz6Ktqzx9A88TyaM8cQra1wrT1Z2vSg8Y/jUXB8LibFSl59xDF2Ojl+sI0XXywWUSoXUCoVUSDFXiyyUs/R56ExBMIAuVzAHrzNyiYrn1qVUmvRVguNegO1RgPVah3VtRpW19awWm2g0WiiVqszj3ibFX+DY/vtNp2XGCCk+O0CRrkBPIIxZ/5v3jyBf/H+d2NkbADffvBxfPhPPoVWq47/5xfeg2cPT+PgswcwcdWr0XPuhfBrbR5sQQ9k0WW4073DDiupC0PLWtmZ4KUqrQP/T7Vbh2cuq73TkU4NA+vhC9pCfyvkrdwrkguhyq9rNtrjqSEi4RphcRNPlxnbeF+iCFII2gadzN8KvafvWDSKK0PEAJUF3hDHcOw3zUi3p+V4pPKmolMp5K4WUCeonn5XTR7uaqdftZGF7gqB1IDo0sPWqNKQkyYGaqWHsadsm2GXbtjC6E7YJ7bQuSYFavggtYwsquIYbjTzFE2z39Fex06dvQ1vaMjCMRo7OP5PynEw1+rwHaRshuba+fBd12w5QIwzQuFFw+GR88EKv5D3UCn4qBSBYj5BngyCkIwECdlpboBWIhGqWG8lWK4nWKwDq/WE/6bqHEUC6J5SOIDPhcMNPtbma5g9uoxGPUGpUEBjpYlD+2Z4Du+6YHt7dGPfSrMZ7an4jS+tHfnWF+cf/PLeb33rt+uZEfCjC4HDmfzQQk/QLf7L/vk/HRnauvvKZhK8OUmiqzzP2xyGfn5yao3j/bHvo1LOs7InxU8PFXXp8+lJUq9RAm12r5aohq1vP334jffE8XAl3CGokbzpfIHpf4P6InD8COqTB9GaO46ouirHCUJ4YQ6+lzdegGDN9CAphM+JdkiQC0JW8MViAb09FfT0lPhv9upJyefFGMibxEGB4MnrkBBAo9HAwsIaFpdWsLKyhpWVKpZWquy5N+pN/rxeb6LZarKxQULGBps/ZliUklhhfjZ+KLyRC5EkxnAxjUqUlyDMDeDE8Wn85V/8Nd7/C+/CuWdtw9Zt49iz5zk89tge7DjzTBx47gCPTfHMC5jClHIBTPaBjYlrg9X1GhELIJImc6X0xd3qU7O6nTwCxy7QjmrWi1NI2OktLAUPTnzdtHFlJc7GEBMe8t9tfm0qFYxC41wKsxDTuRTIMPOBsuchVyDlnaBE6BMZnybPRJPWJJ9DjI46e2oeG7L1JvWH91BrJWhGCdptmjsx6O4xxEyLv4GGJWZMygHIk2IwFZ6S2GoQDWPUSDtaJWBSPoaulr0dRlTqLUumvQ28m83cMj7HiLDesClVM3dLE09tDNwoQntcc5+li6YTJ1C+BzsRlAVR5g6dGz8b2l3QlPdJmCA9b/HYu2AoRyxa5BprNifCsCOuZwgY40G/xrX95rUNA2kirjWCHSIgMx/51mrXZoNu0biSoqc51Fv0USp4yIcJ8j44RCCIpgxGvS3nQ/MgR2WDakha1EmNbBPOYickQWmoiC0DeTYCFo6voVTO4YzzN+HIvlk8/eD+sHbWhv6tZ03srjbyhdzGy6MtV/cved6lRwHKFs6MgB9FMgPgRxLPe8cvfaXY2HT5uY023pgkycuCMJmgwPmBQ8tYWGxyol2pSMo54LaatBCWewSSF8rN1NNhP82W7aX1/PzwGuVvy/cYBaCmQDn4uQBBcxn+1PNoHd+H+swhJLWaGBJhCK+Qo1Q501NdVltW9PSAmaxfQgz6e8qoVIqoVEool8vIUyIie/USmy/kBb4nA4CO32pFqNbqWJmtYnFxBQvzdM1LWF5ZQ3Wtyp59q93qgNcpr4DiiXSNFDPMBfmOtqY6EjaOyciB9D6nxUA9T1mAKXubFlIqIRIkgAyQkZFhPP3cAezbdxin7dyMHTs34sk9+3Do0DGcds7ZCIslNBbn0VheRa7US31ObRMiC/vbO5J69dYn1oxx2w3OFGnrWkuGAQ+yQuCdFQNp3XeK34vHrOCwgXeNcmy2KQySsIInb4kjNhyXpRgsMFgO0FPw0FdKMFRJ0Fv02BPrKfroKXmo5IEyQbV0L3nMExToNylo9eA7lI3+7Xf8bWgUQKAQwbV0Xs0WeXFAoxljtQ7MrRC8G2Ox5oEI3hbX6HUCYoOtVcnrixCBklzJ85U5UCn5KOToNRl5YoxKmENgbGuQqFGUpjJIuEFLSjWDXeFsNijSbd3OmArBp/C5A63zLfVZAaUlqSkBjyQDKgog5yjcEqlBIMmiBqVwvG5rXtgDa8zdGCRmzohSd/IFHKNCQx7ahU8OSbk6cVfvAXMAl7zHGpnq2Xd2urTIlF4qPYemfzZxFpCBSQYlGZ0pYiDzqFL0MFD2Uc7T/BJjT/qO+WjGwGJV5grNzZzmEvhA0zP32I6vHF3blcftGF7oYcOuQfQOF3Fi/xy8ehs7zh5G5XgJB5854dXWmoXTL9q4s90u3tgePH/hJ//bl+5++H/888P79iXNzAj44SUzAH4ooafrhuBtv/p7vdUNOy6Km97r4zi+IsxhOGrDf/7QIlbrMQqFHCeyeaEs+KVSgEJBXEYhB5TZruzc9OwHbjMehvU9zu6WWnpx7RJS+vkigrgOLB8GJg+gPbUP0dqiQJlhAcgXzeoi7mGMFte/k6dGu6JEu0pvL3p6y+jt6UG5lEOB4vGhj1wQIJfPo5An7z7kh56y6+cXVrC0vIrlpRVW+EtLy1hdrfJn7ZYoYQ7jU/zPJ28gjxKt7EYDqnehv3UBFsVvkpo0dtpRlibeVxqDVzbANC7P121IS9pRk3MGnnxqL87YuQk7tk6gWMxhanIK1WoN5d4e1Om8Z6eB7b3waImwEK4hG7LrUVqGJmh1ylBg86nYbkmT+vgM06w8AyOnyWwpDJxeKy2oBIGSl81eNCETBLUGQG/Jw/Cwj5EKMNKTYKjXx2gv0F8gCNZDqUDbJUID7aTSredFpleWhhy0Pjz1Kx2YwizGahiRZ8fOYb5zXyAD8+TnxFyjxH1XqgmWagkWajFOLHg4NhNhdhWYXQHmF2OcqEXMcOkZwqtygZRECkWr8lLEQI1BcwM6SBNtZYQ5RbcUUkvRFPZP8wqcdrj8BTGCbHWKzgelszXvMG9+R58IeSUhFzUl08IHt5IizSHoPP+UpMgYMopWONC/rkRpGaQD85v7SM+EJnCKTZoaKZ1GiE7hzutggjG3+sUiDIbEiBn9NCmQjE0PQxWPDU718Gl7gv3rlCwYJBIioDWCcTdZ85hqmIxbRhFjO50sEhrHaLQS9AwXsWtwIyafm8fazCrGN1WQz496zz87560u1wbOu2zb7lw+7Fup92678hdvv3Piix98/L7VW1dwz22U8ZsZAj9AMgPgBwo9crd5N3/gdwZbI2dcg2b75iROrsrn/YlqtZl//uCy14o8FAohCkWaxTylUS5TwpuBM8VpYbEMfAx1a7xcres0yMgPQpBn0znfXEY4/STaR59Ga3Famt4Q3pormMVJvGNCHCiGTg8Uee2lcgkDA33o76ugXC5yTF8yen2TtFfgTPx21GY2veOTs5ieXsDM7BKX1tWIyY9gejoVk7hHv0v5HJJc4BCLiNcexVSvn3o/6qXpQp4mxWmJlEP60lGTr1wA6V1IS4xcvnpJXKTXlIi499mDqNUa2LppHJs2DmH//mNYmJnB8NAwjiwcQDJ5ENG2XezVivJM68nduLpSHzOiwuWQaaxUlUwaV9WEMwOpyocaBJVQS5Kg1fbYe45jWTzLOQ/DJWBDPzDa42O0z8N4v4exXmCAvPjCSSz37pyUsIWJ5aZvG+g3dRzd3jxpTN8xeDoC5u4GjvFmDmmvU+FxG8ZwzkGUdIxiCJQHgPFBLhIzn8oqTyzRC6shjs/HODYH7J9JcHQBmFmOsbAIrLVjhsopzlwu+iiGVFUiz5D0pjfziy9EjYEUDpfEBDo3he47LssYBTYz09htLh+Fa1jonLVYgUVytP7djfMrbK8xfFHWwsSpVRLaslcVtTVKbLIff9pBVy3nIh3BbBVCmiRgzystE0zj+imaYM6NWUENkRHdMJNwoiG2yMlPEBSAlhyP0SgTSLShCDZac0BvEWws0oeU4FdvG+jfJAfS86blhPrsym7EKLAGiZOHQKgpsQVSd9Ot545h9sgypvbPY2CkiDMKG7H/qang0Xuf7b/g8l0XVvrKY6v18o7TX/fOO/DQF+67757b5szCkhkB30cyA+AHiufd/HN3lzF+1plxO3ptgvjqIB9sWl5pBocOLnGiC0PnuZAVLyn9Ug8xXOmDm8KqVMoHV+EozO84cfx3Ls9Z+kFtHv6Bx+FN7UWrvozYC+Ex8b483hyHjGO0ojZnyxN8399XxvDwIIYGB1DpKXHTIOLEJxiPlD5B/wTprqyu4cj+4zh+fBqzc4tYWV5Fs0m022LhB1S6SLwBxZwcx7gNXD+sPcdtLDL1GLXUyC6m6v24i7PjcZooh11cLSROi4aTkZ+WZ+mx0+Y+dE4Uqjh09ASmZpYwNNCLM07biWeeOYwjh47gkqt24siBI8DSNJJqHW0U4BFroW3ZYCMvNr5s6U8NQY5dZx3FZ1F/5y6Tgo/apPCBRks8RYJA+0seNk342DEE7BrxsHHQw1AZHEs92WvXBMoO9Z6GivVcO5hm06xul85Ztu06xg9aEh0vtvNREENTB6YDgLBerSgwUiI0z9T/tY6omQujA8DoQIALd9onAktrwImFBMcXE+w9FmPP0RiT8xGmGwnannTFLBUJAfEYUk4TTXXfhvteFb1lMpS8mrRm3ihIkwPgIiQ6OPq6g1rYhq7cDH4H8TElcKqIUwWuytxUnxgDlxW6dccNMqYNuywSJiyaKQmQuVZ+z4X3u4wWGwlQitE085/PhQ/V2XdCjXIvkS6BhOrRMxyZTqS0EzIG2mTUxmpwmNYd0qCQhX7nNGRlSgklhEUVBYJISuKta8ilK4DMK4PYBIIUED/A2LY+FCshDj82jUKhiNPOncChvdPed+/fn7/kmtM2DwyXrl6u+dXTr3jdTPD89GP3eLdVf4jZ/qKWzAD4AbD/G3/1v/THG87dnTTi1yZeck2YC0YWlxr+8wcW2YPnrPcwYBrcsOChWDLJNI5FTZn36g1w2Rv35069LP6XtsnlhVpz6QhyU8/AmzsIr7WKKAiR5IrM/MJsbRTJp3I4Cswm4Bj+1s0bMDoywMl7VGNPDxhl6RLUTzDr6loDk1OLOHR0GidOzGFleQXNZpPhPvqcPPtKucAxWU0SpIeQqwJIzIqX1hLr26aSgBc5VY4pH4B1lPU6rTemD31azyyfS/yfoiFOVkBqI2nCpLvwkQEQ5LC8PI9nnzuIa666BKeftgPl8rdw+OAR7L6ijaBQRGN5HrnZSURj2xE0LL1eR+xWkrbM4qSKUElhOLRCol2PDKROyXIUH2+LIUBKfWzAw+ZBD6cNJ9g1Ckz0AYMlnVup1uT4t/Ou9dwdfoIfOFOtojd/u25v+sYLhggc5P+kA6rNlqIk3aQH64s1DmzOmcMrkCQgW1Ni2LIRzdfeUoL+io+zNnt42XmEFoRYrSU4Op9gz5EEjx8Gnp+OMD8fo95MkKc8iApQzElJLN8STmpNyZe4PE4pc/nYbsjGmavqgVrmw1SR8+k7IQm3z4GZrmYfhoHPDpMDrivSYKiI00TC1KBQ+IbP1yAFHeRO1ot3jGgHpXARHXU97J3nN0iZGiPDQPD6fTWOJNlVbhoZ1swrwrkZJmSX+CYnRJAtqtRpt8lgcCpW7PIg5y+JvXRNym5qDEg6wUjvlST2KiohaKjkBnFJM1U111roGylj16UT2P/wCU5u3nn2OA4+O4OH733O3339rpGR4co1S0vB2uZb3lF+ydavf6d8+Nale7JwwAtKZgCsLzz7Xvur9/bmRs+4LmpGNydIrssH3ujCfD136PCyR8lt5CXTU0Y16cTul+daf1lsHHPceMqy2/ShlIeYEqSCfAl+Ukc4uwfB5FPwVo7D47hYHnFIil9cKo7sE+lOlHB2/tjEKMbHRtDf38N1uvQEkkFSLhX4IVpZq+HZ52dx5Og0pibnsFZtsEInKD+fC1DIlTmJjpPpeDEW696cto3Vs7Cj71LFpjF967fbZCL9rBvGduFjOZ5mFttWbfxS+6lTpnq63inHui0Fc0haOJ8ioDDAAVxx2cXYsGEDNm6awKFDx7k3QE+5gvmpFRSOH0Qwsp2T7HRhcYljZP3UGLCuZHJu7O3wGJHxRQlxAjOXi8BwD3DWBg9nTwBbBzyG9iukmPS6GalIFYH14Aka/VtM1FRBubXtP9paZxVYlw2QGm9mlLo4A37wyXUdRcsozQBYw8AoLbZnqZ2zGXe6P+WCj7M2efzz41d4aMcBnp+K8dj+GN87COybauPwTMwdKXsrkphGyY7imdLzpWiUW19vrkiRAO2wZ7PzO/mfTbphWupoLSKTvMnlezZLxZ5/en9SNElj8UI5oAWbVC8vCa9ybD1PyQPQ7oq2iqKLKlgPZytNzf4jx9hQI0NQB7m5sr2ye2o5bIoiScKyoH4he//yOk58tONYkkHbVNsPrDV9rvEnoXleNUmsSkRk8hFtdIYrfThiqH0VpMkTo1dOLwgy7Oz4USfBWhvF/gJOv3Ij9j08jbjVwGnnjWH/MzPew9/YV7royp07xid6f3y1Wh7dtfsVlaPztW/g1tuWcPvJMzKTzAB4AbnVu/nnbijHw2efESO50U+iy3OhN7Gw2PQPHVnzPGKmIxYsqucn77McIFdMoX53ISWVH9nJLNColgZRYh8p/vzxR5GbeRLe2pwk3fghkiBnHoTIlNqRqeChr68XExtGMDo8gEKxJNBaKPA+JfqtrVWx/+AkDh6ewtTMPOq1pkByoW8S9EJODJT9isftKm6XZz314F2jwB0nrZlWsFSz9dONNLaq+ydRiNp6984+yeNQVkP+fpww8Y8kSspCkUKwKTUxDSxVLRw4fAzLqw30VCrYtXMH9j1/FEePHsP45p2YnvRRnzuOUo36lIcIKBhtIGMpiTLjYEIc6oHT+1SC12hRKZw8NCO9Hk7b5OPcTT7OmvCwoQ/oLaTKk70kbmGgNL1msbc6tDPWLB6hO06dneS6ve5uX/4kOt11Zf1trNngfT/AoHNWv9D+fvBpvPB3dZz0DxqHNs3VtihwYZzzcMYG4IwNAW65hqoOQjx5OMJ3DyR48lADB6ZbaHseykVCFAIUCzKO5O2y88uWRXquPHecnIfOa1YEKp0fqRJ2CJhcsiSTxOckVDjPhMsCabAnMgwNApJGKJwOiqnlYJIM5fOOdsBu2EK5GSh0wKVHjt3t5A9oQqR+z3J3WENHHABlFlWDlY0AntsJmtTyt+VhuR5zeahylkiCa4J6U3IBpILAmNia4MmomwS5bBWDE2ZJQ1wmdEhIQGCaCjXayJVCnHb5BA48NoNWrYWdZ4/h4HPT3qMPPp+7+LKdE2MbBi9fW0uWt7zidZNn3v0HT+4F1jID4GTJDICTxdv93o1BcNql26K49Woviq/J5Xyj/KuedtZjvyBKuJNfkDeZu+Yzfeg001/Id8yCT7HIsGg9/vyJ7yBYm0ZCMD8l/bFIqRspamLFIwa9sZEBbJgYxcBgH2fqUyZtmeiFi3k0Gm1MTi3g4JEpnDgxi1q1wQ8Vec/lUp6RAWmsQwk+EjaQkqJOmFiheBsbTcPsnXCmlq3ZLHc3JmpwwA7PMV2FpLxKXktSodT3M/Nfq4VmrYU6s/614SUx8tRGsafE+2p5xElAnACyTy2bYg8iTtgAmp+bx+Ejx3HeOadjx7ZNzGtw9OhxbNq2k/kE2muLiOYn4Q9uo7pG6akgcYT0pA2OKV4+GR0el9jtGPawcwy4YLOH7cPAUNnjRCch2gGqTbn9tgeDG1awOPMLSLfmdNCNdbXqydbYjyxO+LvrOC760Y0L8Iad+znp3Lo6JHZs6SYNfJ9zc87EocxAlMRoN1JdQUbXNWf7uObsAO0oxKEpMgbaeOjZFg5ORzgyQ8ybPvp7yUiWe03wtehvR7m7kL4D37vJoRrwEhTK6ZBoUwmMMSvuvVVuFgUzJYs6rGxYGuWniaVpXN6Mu6Fh5lbJ2gPBUfipQdJ53rqBVfRG6Sojom7LW5sSZZsLYV+Zf004QnIFCYWJ0aSk1naC1QblIEmWv+bzkJND27djDw3i/28BLeKO4H2kxo3k2dB25pzdtt2aPGmQCkmXMGsSo64xcgUPZ7xkFM8/No/aUgPbTx8Fnp31vvftg/6lL81P9A9WbqjWkFzysvd9bqjW+0i+OTV/zz23U0wzMwSMZAZAp3i73/uH4cWXvmN8qRpdEbeTG/JhsnVxqVU6eKTuCZOeMFfRHCLPP8w7LS9JaJITMsAPHsX+yWNtI6HXuRKCpIk8Kf7ZRxGuznB2TJIjBUcMbKKEmFs/ilEsFbFhYoiVf6VS5iS/Qj7PtfukOGfnV/C9Jw/i6NFprK1WOXGOSvqKhdBk5cdcCihcAFryZGpwUx2fvrDbyAYuV7p2a7fxPbNIpVxtaT27WO3Gujf92m1cj66vRfS+LawQ+1+9zsdjPoKeEjZuGsJpOzZh48QoTtuxGVu3jGP71gkcOnwCN7/z1zAwOmEpT/W4GhbQAMveZ/fhvLNPx/jYMIaG+jE7s4C11RX0ViqoUYfDyQPID2xjT4YSJNXbp/3QYtZoCNowWPFwzkYfp4957OVvHkgE1idOhMhDrQHUTXazzXBOkWNjQDlhktTBOXnidb92suvX0/U/nMfvfqHzJOzXXcpgVV683UkYQ9fvzvPteHdd5d+1H8cz1Z3INHTVj6MQdCwMkqYGK92HZpvmWsxNrnZNeNi1MYebr85jdgl4ZF+ER56L8NThFo7OxOw59veCSylpGpFiEt2XFtVREpxA0+nZCIGOyZ7nMj05G83o16Q89q41DKiQvO5LGf8cxSqesDNg7vNlHGMp/5d8CWurGrY9jd1z+Z/SUdv+CC75knIlOB0F+cJ0/LuNTYM6sEEk8Asnd1KSK1cEiMFLW1GyX8r/b8JdBhUhI4BeExLAzH+x+2MupAM5lPPgBEQT/9dQBS+nNnQmOQnURfX0S0aw79FZrC3Use30YcTPznuP3nu4fOl1O3YWy7n+tWa5f9ur3hw++r/+v7tx661ruP32zAAw8iMG9U5p8W7FrV79E7/Qe3i28Iql5fpPFoLk+lYrHnhufz3ktrpG0dPsCYoewoL0vJf4nDyRbK0TVMWZ+vR5jDjII8gVUFx5BsXJBxHU5w09GjH0ST29xEAjUCVdb29JlNdwP5e3UfYsJeiVKyU0mm0cOTaL5w+cwMzMIit4ouAlC1zinhLTd+Pw9J7G9jRrXxW9LAYaf08hxXRiuHzzJknPMtkpwY3lqxUvwDy19D4p+2qtyl49cfuT1u0jLoLeMnbt2ICzTt+Mnds34cLzz8CmjSMY6OvlkMZ6css7PoBvP3YQw2P9aFPGnV2zVFEGqDcaGB8bw8+/751o1Kv4+F9/EQ9/by8uv+IlGBgcx/z8PPxiP/KX3AzfowoHMpQEDCBEZ7jHw67RABdu9XD6BNXhU/dEyXqWGL7kJUijlJSqWQhQurx/pzGKvaIuZL9jAloV9LcX19iwr11lJLe5Wwc7x/7BZ9Ft0HTaJN2oQednJ6MP639LlZUNR3VB9JZF0V6fSfqjJFiqgOF6Tx9LKzEefraNh56Lce8zMZYjD/09Cfr7pKKAUAGxK1PlrYpdX7tcHi6mlQ6CQ03sdDHs8KctW2HayKi71NA1gQRFNMiAQS1SuipzLsZ6c0mHlASoM4lQ4I3UyBfR/adGpSQzUhiBdiOlw0T/S4nFCYdWiA6YIoruM6BGma4PapAQ4kfGNrFLkiFQJ1KpSMoKuapA0RdDL81rp+mASuPN3T9NWSA3TjOth/X6tdLpme/MoroUoxDk8exjcxSmSC65blc7zAWHcgXvC+X2wb+86yO//9TUm3pquP32rIlQhgCosA/vP/L77+7zZnou8OLmjTu35y7O+ei/867lgBKAQrbARamGZSLmSTONLSxnsCp+CJhRixCDMnL1E+g99jAKK3sReTmG+nkB4D73FOMWrvuBvh5s2jSOwaF+odr1PfT0lFEoFLC0VMUTT+/F4cNTqFfrvLARHO4Zb19yBLT1rsbWKVNXsvM53uZ+ZhYEfWAl7KAtUNNYp70uZ3FIfX4xiChEwYlMccSKfq1aY8+ejBMKQYwOVbDr/B045+ydOPfMnTjnnB0YGuzF0EDPeveCDSFd5LmhSERGTojXv+Y63HXf4xgeG6JRc9jPRMijKBTymJycxLHJKWzZOIpduzbjkcf3YurEFAYHRjh8kjSraM3Po9W7ifqTor9EXn6CC7b4OHujh5Ee8mokiWmtJpdPBDXGrjOjoBCqWXSNM+Mkl3MlgxMmlmXbQda71ePfjerXcTtp59azX8+vP9mNf+FYfccmKbPtOh927oErWFjRODGCk47bZQTY6pCTlb/ZqTE+5UOrjChhjLz7Fqsi9JQ9vGJ3iFfs9jE5l+CBZyJ846kIe47HiH1gsFeIiJiNkN1XE7wxWWspgVAaJUpLB1LwxJ6dqe5Qil1WhrRWaAjALXG1kYTUg1eK7vRZ7AzF2HJbDTGkZQrydDvJhBYRcOLrHZUn+r7SAdt2yG5EjM5F2o+SJ09ET2yD24ZUmrsg3nkK85vxoORZQmyoJTgpfmNwKfpvyZJMPwQBZRxuB74qqRRIzS0xPiiqSXWH51w+gscfmEFzJcKu88ew7/Epb8+3DocXXLdjU7OVXJfr2TR79RvesvjJ2/+fg8ZMSvAilxc9ApAkied5t/g//3v/ZPyn33bj1dOL7TcO5HHl8KC38V/999n808+0vFLReM1E7VsK4OcDjuUL9qbd/AQDZmpTL+Ts/TBpom/xOyjPPQIvbiAKaIWxlFfcz55q+PsqZWzdMoHRsSHeD3nQvb1Fzh04MTmPZ/edwNTkLIcGmL0vCAxDmkDy3FzEsrulWfbCMKdwvrCLSQjAKedTz8AkqFmOc1dLacjAxDgZujPvUylitUo0wGscfhgc6MHWTSM4/9wd2LltA3ZfdBbOOG0zJ+idPPbShMjGJm2c8qR7xJ8TM+H1r/qnaIdlJgcxLluaeEWVALkQiwtLePnLr8Nrb7oBe/fuw4f+7NOAl8PFl1yCCCGjBKUtl2DT2Zdh12CE87Z4mBgU4hK2PQxDI7OXcUMmUSzs7XAGc9r6VPj3DQpgSUxcBMB5z8mrMKe9rqyjE3+0Of39HmzVWU6dukVukx/Oe1/33ZPe7tyH69d+vxhBBzLg8Aq4g8LOsGWJcmj/bIw8/cgenZ8TKWmjpjby+Pp45liCux5v4+4nY8wtJyiVI84XyIcGFVDY3Zy/3uvOdsainqyytnB/er7dzY60Z4CF9M31WV4eG5ZQaD9lL7R5Al0TxZIAGYOhc/RTng7Zt0ttnY59GgFIkRemjw4EUSEEgMqLFfES88qsG7b/gSMmXMNJvEGAFvGWcCUN5RKoYeRUsRhP3ybncl8QSQDkRmjactigBIx8GsMnXwjQbrTx6D1T8KI80A6w97Fp9I/0JeddvWWx1Wp9t6/S/sji09/42pd/709PAJ8wXTRevPKiRwBuueUWH+eMln7+7dddPNob//jpvXhpOecP/9pfLQeP721joESKmqZYi1vdeszuR960maSWVYwgMx+RX4QXJKisPoX+ue8gaM4g9nOI/BKbqvTYU2YzKf9yuYSdmzZjfGyAe97To0MlfFSXf/joDJ7eewSzM4sIA+Hjp26CdBwyBCR+5tTZG3g/JS4xDXe0IQl/bvJfdFvb9U01fLpMa3MctrK5dW/Anjj9KOUdlT8VwgQXXrITF5x7Gi7bfQ7OPH0LRof7Thpn6eYne5fucTJ+lMvwg0RRgOGhPrzhpqvxp3d8HRMbxtFsNBzyIbOIUDVAIY8n9+zFtde8BENDfTy++/Yfx9zsLAbHJriqYLS+Hz99xcU2Rl+r+2gailNa8OieKlLa4QUx778MEDfScdjlmMJZk8xdh013oFC2RRD0+jqv9wUc4x9aOn1FZ5+drnXnFzq8tRcODPzQBzdHdcPNqtQ6duds7x7RfNuclwtPKxSfLvzythlb9/hOlz56mxjp6AWVb1J+DIXnuMRwc4h3XO/hwb0RvvBQxOWFfj7B0KDHqACV6HG+iCbOqcJSRKNrCLQKwLWn7F23HPydsXjxuqkiwDFkDK9AWrqnxzUX2ZGwaGrpzYTlZ9fE7c1Tp4+4GWNPSiQ7LBBnrrCRJT0PlLNESIA8xE0XmTAdJ5Uc7KRppf1PSIlTXwgxhtqMTgpKwudGtOckbAGJgS1U6QaVicX4JqOJ26PTNXICriG+oh4DzZgpwM9+yQieuG8GxbCI088fwZOPTHr7nsj3nn7h+Pkrq7hp+KyrZ8+86u6lvZvuqOIOGfIXq7yoDQD2/id+qvjg3b95/ubBwivqzWh3X94f+NNvV/2/+XodgyVidaMapAhh3peGJkzrKwkqXKNKsBi10Q2KCPw8yo2jqCw9glz1MHXmQdsnr5+73Uvb3XYL+XwB27Zsxvj4MNPz0uwtFAvs+YviP4TF+RVW+kUyOnhRaVuSEYEGdaHRi9H3tZlKmljjEuqk7GeKFpg6aUPJKR6rj1yOFhOir21jeWUV9eoqSsUcSuUyf50ohGemp/DB3/7XeOUNF3eMK12nJupJ5z6hPf4R7ouDUmi2sCwnP/W21+Jjn7yLCUg6Fi1zzWTkhLkcJqem8fzBIzjjjK3YvmMLnn32MNbW1tAfR+zNHD44iWeen8aObRuRtFscz9RjCyiRJkApMiFepCEpUsVPwIPxSuyCZe6HRWU7NLFZ/F1F16VBbCL430K6/fduP8epxLTnq++n8ef19vgDzqwrjGBr7p2Dpc2gnHr5rvPqCFN0DJCDWnRYSp1VK+m2ZiP7BdIxCSsP+pOgbHq2evIeXnWJj1ddXMJTB4EvPtLEV/dEmGx6GBoE+iqivImrQJkh06x0X2ruORHPNbZSb9vC2CYvJA0dOFUFur05X7ec0KI0NidHB8eEEIhgzAlFcAKdE39Kx1feFQdAk1aVadDMPRO+0G2FHthM8JZxGrhywSQF22fVNC3S51YYkJkVlRW1aYNO18nui1lwONgRCd14QgaGoU0W48OULyqDooZK6Dkyw6PMnbTE1Bsx+kZLOP3iQex9ZAHDgxWcdt4QnnnsSNDXXxgY2zqwe6URnLjk5p+bX/zT//H4VJJUX8x0weGLG/o/N/fXX/3U+LlnjL+s3Y6u689j8xOTUfgHn254PVSGz8qfrGAgzOdMzbBpY6pwOeW15UsoRavon/8K8qv7WaEnQcGsS4Ipk9dOD+nE+Cg2bBznxkEkxWIRQZjD0WPTeGbvAczNLnKXNC7f43hk2y5wqshVGakyTzud6Wdpir901us2AGQMxHsQ7m+C2ajdL8XfV9fWsFatAlELw0P9uPqS03D+2Vvx8ut34+77HsV/+m9/iZ2nnY65uVncddc3cOMNF6PZaLIxo8r6h/HsX0jWMxbolE9MzmBhcQEbN4xhZrmBgqFfdmFXWTios1uEZ/buw1ln7sD2bZtRKZewOD+P8Q2bGNGgksPnnjuKM3ZtRb3RRERNaEycUTs3UrSGPA9N5CMqZ/IitZ2vZCm7BELGQOikaE8RgS7P/PtC9X/P4kL/VmlagiVVuuvV8/2QhkDXNh2O+TpXfpLBwv+4CRfpPr0XgA3U4JW/nQC2gdIds9feML43gRBgNWqE0AHnbPdwzo483vFy4MvfjfDV77Vx5EiM3l5gsE+0FqF41sc17HqWxMeNUlsKbGOMG2UtibrquLs1/c52lghIfqStrxxXGQ4td0UHa6G01BaoSrsYpp/zka0R5jgU/KFWLBh+D6dChPsCUKc+6zxog6z0frrIAPnW/GiSQUH3gNZSUvLk+Vvef8OnYtpdc6UFJ26KAa4Igu2hYGJq9B1bJWAQAX72yAioR5jY2YvllSZm99UwvqEHyws176kH94W9w+dtLleK1zWSDbNXv+Ynpj557i3URrj1Yg0FvEgNAIn7v+vXfmP8hmu23xAjflngYUcbSeG3PtPC8qKHkk/xeYHZQ0q0Y84+hcUlNhh5BPcD/auPo2fpu/CjZcR+2YQG5EHhUrwoxkB/HzZsHEW5XOHJms+FHAI4PjmPPU/tw9z0vLD4FfMme154+TXxiIwPbZcpH6Q90amSwMYdreYxTXjMIifZ/+aLdk1PO6NRLP7o1HE2Ps46bRuueMkZeMnFZ+Lcs3di44YRO3IEsf2X3/kTrK4sY3h0BF+88z7c9m/+GcrlwvctS3cXpxcS5h8PAiwsLGP/84dwYmoK+547gD179uLZfYdx7PgkFpdrGNt8OnK5ktM61qUwEeWdz+dx4MARrKzUMTQ0iNGRIRw/Ool6dQW5cgWFfIDn9u5H46WXiWdPJUqm5Eq8H0lSkpwk06KVQycK3+p7qYflltPpkmjhePueo/7cxj1/B/L99nVSQyD3d5dVooQ4Qn7TEcNwjuTs2+Wi75oD8pnLUviDLR8XOrfhA3OXFVburtN3clTtdabhAPf47gbpMSVEIC+qdWkzPdzj412v8PHWa4u4d0+MzzzYxp4jbRSKMYYHhPODywhNC1+9/3q9HYQ+DncAtx12Qhsd5YEaEtByPX1mrIKXC5YkwXS/uh3vqetBdA26DsShYxxSllLJ8ZF8CaEvN8pZw57OMfRQEi4gJER+y1okuQPadyDihcy0UtaWw/SLjIqA+DbSUBEtaYwc0ENpuqnxVZpKCI4qGIRBGQ+lbboYP/VGhNMuGkRtqYXafA3bzxqhRmHe099+vnD5jefsaNb9l+XGzzlx7flv/urEubccv+MOPssXnRHwojQAbr0V3u2/l6/86s/fdG6xGL6y0YzPHcp7fX9wX+x967EW+nwqWaM4e4IgHyKhBhb0RYV0yQMIS8i3ZzCw8BDytSNI/Dxiv6ItP1jhRu0IxUIB41vGMNDfa/j5cyiVilhYWsYj330ax46c4JhWsSAkQBQi6HBrTBkQvY5iYcSzFcv8vvLSmwc8SssKdQ/CnifKUmv0rfI3/NuN1WW876dfh5teeRXOPnOLUAt3xO9lAd65Ywsuu/h0fOvRgxibGMdzTx/A/d/6Lm58+VW8aIqX4rYClrOlkAGf1TpWAo9z4OPw4aP4mZ/9V5icmcPk1BRq9SYr4TCXR7lnEJWePoxu3oQwV2AeAUEKJCaaLvCSHEmkQDPTs5iamsH4xnFs2DCGwwcOY2VpEcPlHm4eNHV8ipMsN4wNMJ0zIwf0fVZ+hjDFxGa5JMoMa0filMmzULhVxtvkPqVOmKU8du/sC+nD7vK6H1a+71e+3z67yhRZ6Xe0ie38ogF70znWtd8UAtfvauMg6zuuCyCcZDRpbNwoRaHqdTx8F/Gy42sqWewOHVjDRQ26b4A9VVEu5IUSu12jGiEXRLjxkhA3XlzAw3tDfOK+Oh7eR70/fAwNEpmVsOJJyaCZ8/xYpvwSaRhAD6N4hKvEtRTRtWhkrDtCNgbd04uWTH/Xvu9k1HPzhHSArfHsVBjYec3uud4pMoaMpjXnpuyJoi4l94DMIG4zbUIShqxBwmnmGjR8IdUQJqmYvXsyGAQ6EwPJrEucf6QETSbfwub+GsfFtBfWeIa0MDHrZeThzEuH8fjd0/DRwo4zx709Dx/B/qdO9O06b8O5zar3yonLXnb80Y8/sHTrrVi9/fYfCtY6pSR8cUL/N+X+7LP//tzNG/pf1WxHL+nJY+CJmTj4gy+2UEKL4WxSCJRRThOQF0MzOakxehDE6Ft9BJXlR+ElLcSU4Ke9YIlprNVmT3bDxAgT0TB1sB9y/fvy6hq+98ReVvy0PdHzigfaSs/RegcpzC8NhMSClgdOa3cN27my8DmJgWltrmaymbJA04iEoVE/wNryMs7ZsRG/8otv1THikAVb0078nhMAAbzqFVfjq/c+jo3BBu5a+IUv3Y1XvOxK/g5dtyp7V6g8sNFooq/v5NI/9YQ2btyAaj3CoWOLGBndiMFcCcVimcePegPqosnxf8tkJuQsbm20chFQd0PKA9i2Yyt27NqG7zz8XVRXlzHE3AuU39DAwYPHsHnjCDMQUhiEFhN2yDiGSgaBoj6iFMRj8zg8wIsbZSgbZe+GozVHQBdnGVdzrQSJmjXVRQLMSzsH1lPa/7uIwQ9jUHQq5lTBplWgqvpd99lRHu6+0q+7APHJiICr0/W7zvc6kuyccIQoVodu0TjRmq/h4gVWC6tl4pybfmwb7zjXwPkchv52dY3aYkd4yZkeXnJmCd95LsYn72/h/ucS+GQI9BN0LYYAlwxa2mFtSZzuWWrY3cRGPb52B9SKndSI5v+U218v2sBN9C/n5ur1mNJAMsg1EG8rCAi5dBoa8driGrQaxrCVCRruslRghqFPjdvOxlwK1dM1ahdDzjdQg4gRAVNpxI2G0gZAFIsUFvD04dF0ByJfo5wrjyKqhuFYwmvSqSEwJYJafsuthFsxSn057Nw9iP0PzqNSKmEHUQY/Mx30j/UODA72vATxyOQFr3r3yu1/fMt3gaT+YkMBXnQGwG233eZd9urLC695xXmneXF8fghMBPByv/eVNhZm2uhNqoiaLaoaQxK6FKFE4VtAGVPoW7gf3hp5/QUkHnnubZ6I0ioX6O/vx8TECGej08PQUy7y5H/8yWfx/IGDiFotFElJEmTGhPEk5gFl+CxyUvLMQ05Kx65lafmboANO7WzqY6WrGT+gKVyuK6U4BAkajQa2bx9nr4ByAKjqYL0YvhoCN778agz9zp+hWq1hcHAIX//mA3xc4isgqdebmJyawb79h/C9J57Gk0/uxRNP7MH27dtwx1/9fuoZ6ZXTsx9FPF5v+8k349/+1w9jcHQzozCy+HTh1+qBOp6Tu6prh7VcIY/9zx/ElVe+BBObJjA4NMihi5h6CwQ5hiefe3Y/LrvsAmFb497n6WoYmWQnWayN58GufMJJy9YoM0aTODEpGYvrWXecocWKO5UjL7aaJKZd6zqurPO2Yp33XkjPv5Dh4L5vjZEO7z1dbDv30KmAtLQ/3SpN2FLoWTxZx1t/gaXWhaw7kgitJ5s6rvK+HtwpxbNes4MrOOdjS/s6yJFOPiFFLogHgva9VqXt29h9WoDdZxTw+PPAx++Ncd8zLa4cGB5WY9lQXlOOihLzGGGega4QhCgy42yYi9XwnKJ0pHitF2+b7BijwUH95BipRaC5MfJspA26dB5yArBB0QTll5I7VuQE3RsnhJWwzglag0yvAT0npkLX49N+lJCs4xwNpG8sZKraMfEQu86xgcJ2Cy0MwtapVddUPUDKnr7D1VmBIADMf0JGG+UGmElCRkh1LcLIljIWZ+pYOljH+EQFS9N17H3kWO7yV5y+sZ0k1xRGTp+66urXTk4v/fej+76cNF9MRkD44vP+b8g/8sxHNw6U8qfVWtFEb87Lff6ZtnfnI0AFTUT1qjwqlMSnNe8+1d776G8+jsrSQ4jbVNNfstn9NBuJ5S6Xy2Hj5jEMDvSxIiEyn1I5j8NHJ7F373Oor61xPXyYo/bBMce5bOme1fXaXEez8w0EbcuO9GqMz8uQG3edkWs0i5pUDmlykUsqIsYC9QQQJeohajZw9lnbWMH7lub0hcvxtm3diGuvvgR33f0YhkaHcPT5x/GhP/8b1NaqeOS7j2PPnudw/MQ0lleqzPaVLxZQKhdx4MhDeObpfTj77NN4P26yny4er7vpBvz27/0lkyPJFQiyQbTKulCbk7HefurKaSMWWXCLhSJmZuawuLSE3h5qojSGp596BvXaGsq9A0wudOzYCSwsraKvlEOLE5xSvnTaFRkBtKKE7K2keQZ0FDoj4XF3Mq4ZflbmuhSGtcre9W6tQWfNiBdGqB2DYj1l/8IOvp7DuhjDut9bLxP/JDFWQUprc/LHeuT0M0dB/aAwx3oWgtqBzvcUfdH9d+eYdBpiKQqQ7rprtLsUs0LN+iahRPTOal24QS7YBlywM8Seg3n80ZfbuO+ZJvqGJDRAipfj0xaWRlebW5O8pp8546XVAPSLuPdlDplmPhRHN/uRckb1+tOkPjXwO5LyTI5LSgOk46NhOyf/wAyu9h8QjSxMoydxHZgQjc0dMNfFUL8OPh3D0PfyW2REk0Gjxq52IaVj0vNk42eKNEgcLQV4DEMgnSu14SZ/ysxHQW7EkCDegEYjxqaz+7E8WUPSbGDzzgE8/vBx/+CzM/ld54zvqrfyL9t0/pUnTnzuw1+69VbM3P4i6hz4w9dmnRLK3/Nv/d1fGTn3tPGXxlF8Qynwtqy14+B/3Ol5PtFaNZYQt+tM3cu0vBwny6GQLGNk9euoLD4gliZ5/ZzdL816yFPt6+/Fju2b0VMpcyMbate7srqK++97EN956BG0a1Uu6SPvvt2i2HbbZPhLfJ5CDlTCJlS+sm8p1RHvneE8ZvMzhNq0LYUpKHs/T0q9zfXrVOLERokhLpIFTEvpOCrn9AaQ/RIj4aaxYTNS3x8r1ozkm15+NZoNYiQMEJYG8U/+2a/in/+rf4u//Os7ceDEMsKeYWzYdhp2nXE2tmzbhQ2btmGl1sIn/vrzvJ+UyEVE+p/H2LljIy4+/3QsL63YUIJ41U5uNYUlTBMg7f1uM6K1ZJBLFQPUanU2AkqFPLZs28yGxtrqslCM5gJU19Zw4tgU0wgzP4NpYWqGSH4bCmBBJdM4py6wWvol46OIixN77USAUzWvnp77vv1OF4rzwyjlk6TTRJAYLH7on+49rH+ELuXZ9dLatWkUSt7v2vFJf6+3v3Uu3qWv7SbbcXfcaaZ8P9Pp5H10IwPcpprDTNQMh1CBNs7dGuN335fDf3tPEVvLMfbva2JpRZpFac0/Kz8N6dGODBGOVd7SEShtDGQPaOY5Z8qLw6HzPTXWzDNgQgWahyBAjVJ/pw4C74P1tSr/NPFThk3CfzLGqdI1rr4x4MQQ0N4M9Gzxd9i4MdraGLtcrUPGkBpUHPZMywil2RDxLZBjRHkAEuqTJOqUOVC6ERpWU+c9WRZlP9SpUJA8U7nYpGfdx9gZ/ai2WiiXA2zeMYT9eya9Wr3RB8/f3i5sPnvn+S/pv/32GzTA8KKQF4sB4BH0v/Gsnx/4mZ+8+qJcELw8SXBm6Cc9H/1O4n3vEFCJ5xE3lxAHJiZvntX+9jMYXvoiwtpBxCC4n2a1KOl6s8mKY/PGCWzeMCbMVGGAXD7AU0/txb33PID5mRnO7KfP2lFLYvbMPy8Kn5L2yBgQhS0d+0gps8LXvzWJj99vM4EJVRGQzM8t4NjBI2jVljE3PcnkOJRoKJ6wkgDZ1cUpFxLtRr3tAz/Gli0TMlA/IFhMDzZtc+NLr8DmTWOo1VroGxzFll3n4rSzL8ZpZ56P0fFNKJUp96GAFpGHRDEazQg9fYO4+5vf4nNYL8QgsUMfb3nzTahXa7yNW8edejlp1r/8RwuPLGQaJpaqCdn+6JETvGBs2DCBnp4e1NZWGDXhsE07woH9xPzimYVDGOCoLEy6l6ULqF2/zQIhIyrSrThdn1uVn6PzNRDTYSRY6fBO1xerVM158Y8hhJT30/uoGdLctIggU2Y49F/gx0t/jDFl9IhznbJY848Jndjkr3XkpOjBOpd38ne7rKr14h5dYaH1xksDaTpvXuBgXefaaSBoS9qTzQbtC5EwIrC21sS15wN/+osV/LufLKE3ivHcgRiNuodCQIutKC5+rhnpM569kzSrTHpKqyvzRZ4BiU6lV9RBt8uPc5rUy/eDjVcD/RuDVp0BfazStsauKWdCXtTi1zbxUgQkcM4nbZlNPzRfxLYQY17DA5JHlBInOSCmncjyrglxaHhADXBDQiQGlPmbyq+NccDdwLnNiFKhS2IwP7+m8VB9Lcbg5goKQznUajWMbu5hQ+CZR457fhj0NaLwjP5du888Y/fuAdxqL+mUlxdFCMDAYMGHP/nwrk2jfa+IovjSQpgMTtfg/9EjIXqiBbRXF8yDQ/X+eRQwg+H6Eyg39nGiHDXuYSY/zlURNr+hgX6MjA4j9AN+kEqlPGZn5/H0089idWkJ5RKRA0lMn89DyEjTldvmurgwpNa8SrYsfUKKipvPcDJcjLWVVSwvnkBvOY/LLjgdr3rFlbjhut147Inn8Iu/8luI26Po7x9AvVl34n/uYmJyCQlebDaRzwcYGOiVo3s/JCvfcD92n386Pnf3oxgaGoDvk9Eh/dt1P6KwJUOYYpIDg0N4/Knn8OSTT+P8889mS14SokT09fXXXoLhgV5OGpQ+5XSukqEvaKPhLO88Mz1BU7cv40whl2NHJ7k/QV9fL4YGBzEzN4t2s8V9AShP4AiXB7Z4f0roEnCinsQWI5NYRGgMZ/hTPoZhA5K0gJQRrsPLNSEciW6kcXD+zV9P2yh3w+6SHGVeOPtTJIe5BizBwAvdNDlfRTbIwCHjhhZOWRzTUjO9t1SRQsqfQl5ChSy0rzz/7ORYz28wRpJZdO1+He2fGhHOZ+vqYutyduhqt8xy3e90ofmph7xuoCPdkWUaTM/TPYTuJz1tnZNpLIfJhTwPq2v0jEd43RUhXn5hCZ98oIk/ubONmWlgyyafCaeodFCUnSk3dZ99t0cAu8kp/OEa55r8aqt7eF5oB72U8td68co82HFtaba/9PIw4T87Zi6HgSb4aXF/Og6CNvjsTGhljt47XcsEOBDnmo9jYvycf2DKBqnjod5nWhuoNJBfG64PXbN09tHzyYiFSbhUlEcMKSAg7caJziY/uw2Mn9mPgw/PIZdE2LhjwNv/vWnMzo8P9PcWLorao6/Ydvmrpp+9/dIl9hD+d0px/pHJi8IAIO8fG16Xe+3Lzx/3gJ1JgkEih//jx4AT0230rS5wM50oKSLxezCQPI2BtQcQRjUm9JGsV+k+R9sFfoCxTaPcXpYy34kimJT8E48/jRNHj/Fi2VMumZKWyCYApbTBKXlP6immSksMXcedpGTBKMb05CS8qIUzdm3Cu25+GX7sdS/F6adttte5adMYNm0Yxrv+ya9jYS7GwPAgajUiuuo+RhonbLWa6CuVMDTY/0OPpy4kr7/pWnz6yw8A6Jfr1E6AVEKnNXM8dswGwhn9y2stfPZzd7IBILXDwUnGBbUAvvKyc/GVe76LkdFBseztMqnVytq4RBUDFw11QubED57LY2F+AUuLK+jv78HA0ACOHjuGRr2Gcg8ZaAEmT8xgZm4BY6NDFv6PiIOcF6WTYXMu+1MvhRdX8c7kjLQMLcUoxAvSO5A2lGEDoaNTn7lHJuxBiljmjrsQiZFFNBFrjRhr9Qgra22sVFtYqraxutbGWj3mcEuzRXAohamE54BQDWroQgu1tJ+WxTLtfmdG2HY7DJAjg8BwwROJC0VlekshBioB+so+KsUA5VKAvt48d4krF4hrn+6pi/DIwKnhQYleFm5etymS+ddhJZTB764/SPkZxHDu0uvOnk8uP+1Q8aqyUsXeYR+Ys3CY+DoJfjoRAXp/ZVXKB9/+8hCvurSA//XFGj55fw2lgTw2jgecwCZc+A5Hg2G1c58HnUVQVIuUu2pCc77yqKU0vJo/oFwWXFVgKSo150DUt4Xy3TE1XrslDLLQP81H9dL1vI3a5ZMQo0YNJm5RrHwF3IdBuf5NZYS1CNP1iN7jJECT2CeMq3peimiY71LpJV0XGQihzwYq8xWo22GYgbQBU9SIUR4qoDRawMrROsqDBQyOlfH8o9O53S/dPtRuhjvLm87bMD5+dv59tyG6/UUQCwhfHLH/03Mf/OsPbervK5zTaEebyyFyexcSfPwRH+WFFTSqDcQoIwlyGIvuQ3/jYSRejpv6SMc+KkGTydXb24OREfJ4OQWMW/ROT83gWUryq9WZKIcNd1pklZM7kQlvnxcHT5SafP07jWnzI2G0SqPZwNrCDF5+5UV45zvegKuvvsRQCIt1rAlFZCRcdOFZ+ORf/TZuecevYn4OGBjsZyRArHmztJr+AHRIqgAYGO5FqVjobE36fUST966+8mKMDfWh2WgjDIUmWT1260GwhS8QJJHo9A2M4DOfvwv/+l/9HCfhpUlK9n7x71fdeCU+f+e3uXwyalOoxXhdPHZa/GO8NyfX3C2YVlbAWrXJfAAjI4MYGhnmMEqjuoZKzxAr5mazwSgBMQxSfgZnEhvSH4Y5ORnQNCZxFlHp9pfCqRJ6UNpScwZG0RkOlbR5nVwsx5LJ6yZvO/XmKWQSY7XaxsJyC3NLDcwvR5hfbmF2JWK4mcolG1xAQnNTMs3VG+NST463ytxi48PkfGjOiTtKSjAl50xeFyVs0bkGjGBxzJfmWkIc7jTPGhx/FQY82QddQyHno7fko7fio6/iY7gvwMhAHsMDRYwOFNBfCVAsELW1alcKd6XQrXqVXfq3K36fKiUZQ9dAcgbafCUlvknDL+73jR41m6saV/WYrv+dORlOFuc6dgWHAonEBmDjbKAU4wM/WcQbLs/hdz5Tw0PPtbFpQx495YTRAOHoSjvwmWltzzUtq9O4vZypIJaGelLXF9sF0ElepO+Z2noxYLSywNwFE5vXOnrJtzOz1Cp0YtfU+50uYYlzjrYroTF2JQ5vvuvmLJhrlHwqM7Z0fdqVnM6NEQAxODhkQsmXXCYoayQdQ1k3CQnwKQTAVVTGGCGUjkiaiMOFDVpZ/9pNYIRYAqenkUQtjG7pwd7vzGH6RLUwPlbYETeHLrn4ze96/sMfftezSZI0vFOcJjh8MXj//duuLr3m6vMvieL4ag/ediDJf+wxeMsLCbBGFL0hiu1j6I8eR29yELFXMsC71NiTl5wLixgfG0Jvbx8rd2KaIwrZxx9/GlPHjzN3PtH7KquXLqrysBgczy5sGqtO8Uw1FiReJzX6PMUTYGlmEn/ywdtw40svk21hqIW5c6BpQ8dkOwEnIO7cuRUf/ch/wptu+SUsLXno7e9DgxL2lD7UHJcepmazjomJ7daAcCH5FxL11Mk7v/6ai/CpLz3EoRBKiJTGHmk5liYZkdDn/YPDePypJ/HwI0/g6qsu4WOSwu02Ll7x0sswMlThJD5BWJRMxoynRy2IU8/Hxm7NKi9rPOVq0N8xlyWedfYZGB4e4P1Vq8sY5ERLgW/37TuA3bvPN4rfQNnc2TF1gmS91cqKNMuatiFEQK7Xhb4NYqA8JXSPiFaaIXZZnskrr9bbmFtuY3q+gamFBk7MNzG71MbKaguNFkH4Tl25gWGjqIVWq8Ftlxt1Iq6qo16rMd8C8R9ErQjNdoRWU5JZpQFVJKWqNgm0A2w391byKegeBh55/NJ90g/ptc8hE8oxoX4WRHJFc56qLcJCCfVcHqvVPI7NkVFCCkbItGhOEVLQV/YwPJDHltE8No8VsWWshIGeAD2VPHK24U3M1Rg2SdRbp+QvhX1c1WwUUIq96HvqXeozp3NFFNh667uBr813rQfLv0xCXwdpgHlunaQ85eCg6hHiBqi3mjh3m48P/WIPPvvtFv7oSy0cXQkwMRog5GvuQgJsv4HUMNEVyQ0XsiI09L26NkjbXJMMaMJFOnct6mhDC2JwCjxvOPad8UkncxrmMpa4hLcY8uiIGkg7Yy7vMwEyawgol4neTwdZUWPbePvkuXPioLnHks+jlRUSHmDqgHYM35CWSXiA8npI8VPin7Rfpve0koC5AXpz6J0oYeVwHT39PRgeX/MOPHY8N/qq07ZHXnx1cdNZByuVoaO33YbmCwWcThUJT33v/9Lgdz727wY2TAydEUXx9lKY9O6Zg/+pxz0EDfLiZjEQPYBSex8Cyqz3iiZgpMkmESqVXoyOjCBHLW0ToFAs4tiJKezbuxftZt3w+kvWvS6mEq9OyTz4IXSa94j/o3E6IJfP88LHBERBwGRCWvYzNX0cx48f4weCFDyx3L0Q174aAcRx/2cf+n/xEz/9a/ByOVRKBUYSrI/JQTKw8qCmRCTKrd01huuiAqo8XvWKq3DHZ+8176arje0Upl8wC2Yul0crDvGZz36FDYDu50uNi7HRQVxz5UX4/FcfxPjEKFpmbGXfhL6Y7CC9ImVgM1aWlgxKG1KfmwORwVbu6UGxXOH8AqmsoC6LAU6cmEK1TgmUEkcloh5JdvNAXFAcuyRjxSA/WvrHBgTTnqeeJttv7K0IfF6gRlKUO8WIS4SphSam5ps4OlXD1GILi6sxVhoJmi3an1R3kOKuVauoUV+GtSrWVmtYWVnG6mqN2xlT5Qm1YuYkKLdBjuYJGGVO+Sty+0gpGO/bMhC5qiT1PhlFpYWWzrfF5qbJTqfxqJpKFIVliSCHSrJC7mlRKIQolnIoVyqo9JRQqZQ59NNqFFFtFDG/FuK5ozX4WEMxl6CUTzDYF2DrRBHbNpaxeaSE0UEyLGhpkiwwptvVMrEOa0DO3LLgmQfLqq6uEELiwupdLXv1mXTHwjIMOp9rXX7XrLVT3H1ANERBbxM8vdagNaKJN1wR4Jqzy/jgl5v4zMNtVHp8phZutMhY01bTynNh5jJTjKQVA27nT3vu/I/E4Mn75vi/uW8MrVPprYHZpSw4ra5R7n9rZFulnZL7EMrDIRxt78sMfjZgYyiAuTm5NbhMPEuZydNoAocNDCmWyYWQfAWTM0CvuL+2npA2LHPKdKMEQaidCJ37Tueak74FNvnQlE7S/SAjYHhLL5aP19i5G9rYj6cfOuZNT64Vh8eKExEGt2266ob+2z//T1eMtXnKGgGnsgHg3XYbvPI55w2//trLrsgBlycJNtCz+LEnEm8ZIQbrT6F3+dMI2nOIvTz3iveN8idFTA8TJa4N9PfzxKGEKPJi9zy6BycmT6CQC5i/nxZsea4cog32DhVqNRzyDlOfPkTU8Y96ZB87ehSFnIfxDVswP7+MfCGHqNXmfYS5EJ/4+Gfwzre/CTnSJD9AyAgghODSi8/Gx//83+Pt7/5N+Bjl8ATB3QrOM0YRNTE+MviC+1KPvNtTYkgSwEuvvwwTwxX2RPPUx0BriC2yoU++fI8eVqoa+PyXvo7bfvMXUSoJ34K7eGrJ3etvugaf/vw3+RwCT/kR5NxlEXcX/o5grPXaaNEjhGFpeRGrq6uskHr7ejEzOSO0y5zkFmB5eQXTM/PYsnmcvWu610RAFHsxIhOPJ8xBWPxMa1KmADZERcoXkPdQynnsLdM5Uoz+6EwVx+daODbdwMxihOWacJfRQkXKtLq2gvnFFSwvV7G4uIz5hSVUV+tMqETGnGR3+7wgUkiElLrvkRcuPdZl3ezI1beKUO+F9YkNZNvhRFtoquNNa8AptarqXbEfUng4/SEe/Qir1RrimTUxiPncAjZYi8U8+vr7MDjQi8HBPvT2FpEvFjFfDfHM8QaSR2so54CRfg87xwvYtqGMHRtK2DBcRIHS6JngJmZuCc1471S65lpSlN8qTc0fkC26OAbUXvgBy7yJmqdfOYmqwDkZB4bXqcmGig8srUSo5GP82k/k8PILQvzOp+p45kCMzZtzyOVjtKlDoTH+FfVgLixzHTbgZUPzTlxeQ2FaeieJBWwwcEKyhgl4dw43iAABlrGPPzf5Bm4rYYXX3SeR92uMxpSfQLkINPFVnh1FNXgUmajQyaVR40fDlQKtiSFuOm66DhYb5Q4tML9Pyp/WZEq0ZPIm05GQrst0gKTxLfbm0TdWwvLRJsr9FfSPlLzDT036Y5t2jbVa4aU9Wy9++pzvfbd2862YPpV5AU5ZA8AoWP8D/+WjYxvHBy5vxTgvH2Lg2Bq8u2dDTCw8jcKBjwJxE5FXMLF+Q/3ZIqVbwMDgIPKFIif+FYp5TJ44geee24dWo8YUvuL1O8VgbBGbp8i+Z6BHUmAG/6LJWjAhhMOHDiNEGy+95hL88r/6p1hareHmd/wyRscn2LCIkjb6+gbx6GOPYXJyBhMTo+mD/X2EFlxSHmQE/Nkf/SZ+4p0fwOD4ZjYmWo2mgZN9hH6MrZs3vEBttodDh49ibHSE+xd0Z4yTcu3vq+CKy87DF7/2OEqVElqRCQMYshWG7Yzy1oVoYGgE+/c9gYcf+R6uv+5yRFSKqBCwlhoCuOHa3di2eRTVKoUBpLRR4DzX51XP23LHupNAEg2DEPVaFYsLC9i2YwtGhoYweeQoamurqPQX+SvUfGlqahZbt25gD4GYH0n5k+EmDoR4ELx2MrxpiIECiX3TD10zKcBj0zUcnqrhxBwl5nlYqdF+yHhso1mtYXl5CYvzi5ienmVjb2W1jlqDjD2fFTrlRuTCHHK5MvIFqccWmlhlOVRvJy274rloYds0mu2qPfOW7ROfvm8yupyYuX3brR9zoxtObaNhdWXhxGtFfkyGupYL1psR1k4s4ujRWV7siUOf+Bn6BnrQP1DG4FA/+gf7UasVMDnbxoN7qygXchgoe9ixsYCztlawbUMJw/2mHJfQgZZUOKgBbg1Pe3Wd8IBmpnfYPe664c6gTtffzi8Ldxsjfr3mO/oi9cxTBIIqeMnob6y2cMWZPv7sX5bx4a/U8AdfWUV5sIgNI9StkuagJjaau2ngcAvRGyNDlK2pojEc/5xhrxU/xhHROLyOAe9G2fzMGLrjZisjrF2Yev+a8ipMhBr60tJANdXFCOb1Sh0J/Ycz82lBEISOs/61hFGRHoHarBFjjROFMWl8TQdBQuAoDMc0weT5U9Iqfd/4SzZx11h5VBEzsKmCxWM1Po+x7cPY98gRb3mxNlAp5s/1CkOXD+0686nbb79hlmGuU7Qi4JQ1AFTe944bc4XQ72m2okLO94KvTwVY/e53MP70x9GgGLGXgx+3bXY+ZU2Xy+Sd9EvSFy/6EfY+/RSmThxHPhdwaZmFyEzsjIRBU53hBjoTqE2yWwhCy+WL3Jf+8MGDDIG+/c034d3vegvOPfc03kez1cau7eM4OrmMcqWIuB2h0tOL5w8/g7u+dg/e/va32K55PywScMVLzsdf/PG/w0/97K9jYHQjK1MyAuipJ+W7YcMob+8aFXqMr339W7jh+iu4CdALJey99tXX4ZOf/xY8jKSxVeMt2bgtIwOivcIwh8jP44tf/BobAN112WpcDAz04eorLsDffP5+jG0YQ9w0+3OVoNsSlf8x9KMOCkDbtJptzM7MY9vO7RgaGmaFSkRG0r5J4PoTx6dBfr4kLGo9sbyOzGJMcDe3ay74TMBEC9fcUh1Hp6s4dKKOmYU2Gm0ffkjMgh4bGfPzc5g6PonJ6TksLaygWquzsifYnMYizBXRkycPnzAGicGLV2Yyr00gXJB8jbmmpVjWyzSXy42M3KQ31WC66Kcj7Sh8BzrRahWZCPYbNpdFDQb9bsrWoFZDihxQ5rrxHImtDTljMJuMbuLDmJtZxfTUApLkCPNbFMsFDA+WMTrSj4GhQSz19OPAVBt3P1ZHpRBh50Qe5+6s4LTNZWwdLyLHlSQxWk2pMlCGvVRpO2rNhD+st68D1TUHOwyhjnFMlX+nx68Ii7b8Nd31bLmnc0M4+VNCFytVMn4TvO/Hirju/BC3fnQVzxzwsWNLgcNGTdN+1+bSq15khSn3WT115iYz58FMn6ZMMEUSaNsg5d+3iZBabulAGiaDn5NANXRieDrk2TCQujUs0+qWtArBIB8UNnNKG7WUVxyDTjZDQTbSBD/XWKGkU24eZJKKxQ4x85+SSU2uALObmhCH5FGbXgOS3cj7a9Vj5HuLqAwX0FhooTJQRL6Sw+S+ueDMSzcXGmthz9DO8/LAPTiVJTyVk/9Ou+zW8vDQwFg7ioaKuSBcbgB//cFPoOd79yLqIaL/EB5l6yssFQG9fUMolntYAZUKBaxV13DguWdQra6hSIrfxMtotkuGuCacyYIhSXSG1Mew1dEDIIlnDRw6/BzGBkp4zzteg3f91JuZFpeEjkc/lFz4utdch//4Wx9Gb982oCk9tIu9g/j0p76Ed7z9LT9Upn43EnDtlRfhTz94G37qZ38Dwxu2cBIXhQOoTG50TAwAV1SpPva9J7mFMRkA3YaHhgeuu+Yl2DROJYcN7rJHRoWoJkFCFNK3i0cUo39oFHd+7V7cXm9wD4D1jk+n8JpXX4e//vTXU69LPjQvRSFp33SFsMWW06Ql8kCkPpkg/naLCIn6WOkSxE7XJB0Hc5g8MYUW9QkwqywtHpShTldC5XBU3lYsiNI/PLWG4zN1HDrR4AQ+eKGUVTZajDQcPnwMU1PzmJtdQK3RROL5yOcKfH8rvSWTJKpZU8z0wG4Rl0X6TuyejQF1eSS51FU8vOA7nr8tzaLv2UVZG80oWJDmZ6S6LFXsilTx0klND5z9pF9Sb08NPvX6xW3jvAkbWzbeIXuqUoUgXqWgM17BSehLgGYzxpGjVRw4tAwPhxl9Gh7swfjECIZHB7G86uHR/cvI51awaSjAWduK2H1GD3ZuLvF9Im3QIBhdiWpcEMSGo5zWuOYzbUdrvWx52VEemDr3JglU3WNnDGRMO5tyWZPUIhUmPE6KlhJ9lxs4e2uAj/3KAP7HF6v4yNfW0EPVE8Mh6g1BUGTblBfCDJm9l7aSwCkddUM/gl7pM2O67Zn+E7TGsKeuOQ7m+dFkRK0+0CoLbWik90xQO+mRIQl8lHBqlD7H+aVNsBj3pJBpHohTpGXPtrkXMwqKkePnA87m59AAn6Nco/QiIATAXBwl1XIlgNxZE9EQNKJNnABicFgqbzOG/Rt6MLW4wgRZAxsGMHVkCTsv3JiLfX/U79k2ceGFt/Z875Y7Vgzn+ykn4alc+vdXX/qb03K58Bovic+JgMoH/v2fe0cffgCDQz0cR7TJfqY+urd/mCF/mh3kJU9PT+HY4QPwkgjFPCkpfYylhlqS15WIw7TdJUjLwIJcR10gxV/DkaOHMDJQws/9zBvxvp/9SWzcKEqXErk4oYbj3PLQ/uTNN+GDf/gXnKhGCAPFqgeHx3HvAw/i4MGj2L5980lc+t9PAsozaLbx0usuxYf+56/jXe/9dYxvIcMjQaXgY2RIOAA66oHN68NHiCjjLrz1ltd0ejxmm3bUxvBQH264+iL89Re+hdENFEOn4J5ZDo1yEUhR4qc0Tv0Dw9jzzKO4+xv34aZXv9x2ErTnzK8TDgPs3DaO6aVVFEolzs0Qz8bebUZobAmSejcdeKZ4hXOzs2yklMtlTuSs1+sc3iHXlGiHF5dXsLpWR1+FjJiES7kK+RDFYsD36dBkFZMzVUzPtTlxj+L4ZDCsLi1iZnoKhw4dx9zcCmr1Bp8DJTySwu/trUi2tEnQoiRGgXANyxrH9On8SemT8pdCfEvHauvQTf0070U6IEofeq0X7ww9dXip3XC2S+fjOL8WsdFcFadipcNTpHtk7QFRurZ0TT18XqTTlri06Gs5hcR4JZpr4WZzU4lrIAypsZR4odQX4sjxFRw8vMAI3MhIHzZuGsHg6ChW67148kgLn3lgBjsnQlx6ZgGXndOLDaPSmIoqHyiJ0DWS9EotYuH869IJpyiKSTTUcTJVAJY+N/2Gxkc6ygitgeXGG5wyRE6ACz2s1ggNiPEvfqyEl56Xw+0freGpZyNs21JCLow5IZOmkdiFCqkbamEzRyRz3ikjNAyR0nZXSXlozGnOpfdPefxtfpLxrPXaLLmQzjdbtm+aoNmL04YDpjufBZ80IdqcC7viQusrz7tvCILkXATtolI+MRYlsVaehZiqREzTLPvcc5dAiuWJl88Oh6nMoWlIhj+HBUwbYpJWPUahNwe/5DEx2PB4BZMHF7zp48s9E5sGLmjUolf0775mbtvX/t2jhwRK6YSJTgEJT1niH+wIr7hkx4521LqgnMtt+q0//HT+7q/ejU0bRtA0jWas8oePSu8ggrDAE5U82CPPP4flhVlO8pMuXCaBT61/q/jd+JxiVj6HCaprVRw7egwjgyX84vt+Au/5mZsxPioJdy1TxseKzlj1NJmpB8H2rRtxzVUX4Utff5S983aTwhIVHDxWw+c+/xW8//95zwuUL4lYqN5hUBUjoIVX33g1/uC//zre/XO3YXTDFm5gRJ91i17XymoDDz7yBJfjkSd2Uv6BwZ5vetXVuOOz30wXUnr4NLRsT9U0EWHL30dY6MUnP/UFNgDWE0ZhSgXccN1L8Ed//gVs6qkw5afZU2ect8Pb1BrpdAGm462srmBlZQ2lchmVngrmZhY5U5jLhTygUa1hZWkV48Oj8MlT9TycmG/g+PQapmYaqDZEybabDczOnMDRw0eZZnhpcRXtxEeuSMlqRUYYlK2QVbVPDI5S0yz86YHhSqf3aCFWuN+U4NH7NC944EyppzWi3CtW75/7onZ4tmlWf3eUO32rO35tx9EmlLmJZSapVZWZRRHMORoPzs4/9vzM/VAv1WR3a1a26AQz9zW+bEkylc8+4KqXXJ4UesIlXlOUVHl8P8LweQz0lzG6YRRDY2N4ptWDvUcifOa+VezaGOLyc3tw6ZkVDPRLvg5xK3AimlFunaELE/d24s+WF8OpCEjVjsLKqvMcTn9rdDlK0RgL+nxoubytZacYNbebBpaXm7hwW4CP/nIfPviFGv74zhoGxkoY6SdOkChtqKcJiU5Fg8wfcxTjrYt3nbJOpR0r3fLBNAzC2fzG85fWwU5ogzdIQ3Diseu80Q6MqamlMX0tzrTtgxkJstYQOwBkJCsixciW/jaPktgolHdjGv/Q2s0GkSAknIvChEdKhZwgasn2nNRrygMVpW0T4kpEVoMFrB5vMJNrz2ARR5+dz41tHBiLo+Ds3PCurdUqnsApWhJ4ShoAt99+O179/o8Efb2FSjmX63nimQO5j/zlZ31iemtQ0x8zycl7JUa1Sm8fk/XQRFpbW8aJIwfQblXZ++MkE804Z+WXTtL0PcOe5Us539rqKo4cmsbGjcP4wC+/B297y00YHxskJArVJnm6RLNK8d5Oj5qJKlpt/uxdP3ULvnDng5ZmkyZzT/8wPvfFu/De972bk8peKAuAoXbN3k33zoqeasTf+PqXY25+Ge/7hdtw5ZWXs3HRcR5mH81mE6vVBmZm53Hv/Q/jla+4VrJsO+r25TWRE22cGMRytWr6FKgySLOWdfUQhrIEAyMb8I17H8bCwiIGBwdOMi709Rte9zJ8+KNfMDXsumynsUb1gmxGswvBOl4p1covLy1iU98m9PX1Y3pyhsMg5bwkArbaLcRJDc3Iw/5DyzgxW+cYLXlLVP0xOzmJwwcP49jR45zIR8hBPl9CsZdCCnkOA4hqMV688XK4/I6Vv5/+5lVMjQLx5m3cn4wC00xFEAJZDG0owMbrU6/Sxk+dKr/OpEBLBG+hcYnTd9x1W7miXrnG8sVMprCZVWGCcmlipKmIUChXjJI0/MPHMwaBLNwmDGC+K3C2UUDs8UkNODMuK+xNxwsTlMmgKhGvQYzFpQbm5p6HHxxA/0A/xjeMYnRiFE+0evH4wWX81dfmcekZRbzs0n6cvrUsqBWzI6ZxZ7ZlbPVKmvNoTQPH6EqjJYrKmNCyGxJIv9JhaMgtcLLjlRjKKCxJzhRejJU6Jbw28YtvptyABP/mT9Zw4HAe27eEvEZI6EFOT4yP1JAR0h/D5Efrmq4HxiCRUIzy8+uTqrF1069Auw6SUWKonW3OgSZRmFwHSymt7IhphX8aYrLz1jG6nIoTMTpcw1S25LWM0c7UUBHYX7gAOLxgxoL3HKVIBwNpoSEhM6fA88lBstqtCMWeHJZR43szMl7GwadmvepqI8gTDFWeKOzYcYM/g9twKkp4asL/VxZ+/q27txZy/pkAxv7i418JuKqPy8LoAcux8p+fnUXv4AaOSRF72srsNOZnjnO4hyBhUe4G2jcPlcu9beEyz+OyPSozO3r0MDZPDOGXf+ndeM8734zRoT6efKT4GdYNAv5bkCoTqzINQih+HgQFLC6vYnp2HoMjw3yeysHd3z+IBx/6Lh598lnsPO9MJnuh5DEXDKDzOXpiBls2jpnMWidebJCAZquF97zzTdh34CA+/fmvMyd+Jw4sD/Py8hpfU1gs4o6/+QwbAN0oWFoN0IMrLj0Hn7rzYZTGhjnvQHYlFL02SY0NpYAf6nJPLw7vP4D7738Ir3vdK0/KMdBzv+Tis7Fr+wSOTEsZn9Yi2+YhFqBOyw7tcm5Y1rg0qR2h3qjx21QK6FHyZ9S08CYlXT34nYM4PD+Iaq3FLtTi3BwO7D+Eo4eOYWVlCQkr/SL6BsfTFGP20AMTtxcvX5W8eJDyw/FuYwRwrF+9fV6MhdhIPB5FBxQxMCrZ7cfuNEPi6zbaSWupZbYbgNdFbKyBoCVtHRR55hZJyarWits5YQly1HM3HqAzJTQcoB6l0g1r8peE3YzBpgx0VsGbq+FUAePd2s6K7MKKV+tLTJlIlYJcDh4IGYo5jj4zcwDhnoMYHRvAlp2bEA0P464nEnzjqXmctWkJN17agwtPr6CnJM83ZdsbXNsmxdnRMHC+6i9LpGNKCpVS1yrDjtwcDaMYLzt1bTseMzcnwO5DQtq8/4XFJi7ZEeBvfqMHH/jjBr76WAu7Ts8hH7ZRp9CGopP8OGg7bIXopUeJZMrLGCo/CZ8/NfshJWoS+jjm7qIDJjEiNbQFMRXgw0wErR6wkSelKjbsgBqPMEnTAkporwJjAVqoPu7oj0FoBq1xyhcgjkma8Kq5BfKcmLJPpjFOUQrtuJj4EgIgci+egqaMOWoBuZLPrV7oWJUBavPewsyh+WDbmRtGG83gzNJ5V23d/Mdf3n8USf1U4wQIT8Wuf1t3v2zggh0bry2E4XXH55a3PfDg00FPT49H8VrZKsHxg3u5xCtfHOBEOKoLr64scoyRvVaOTaU8YBZWNQshzWdmdMvnsLa2isljM9i6YRj/4gPvxdve9kYMDvSxkq82Wry4M4GMS7/plFj15Ok2+Dh89AT+7M8/jj/980/g6NQytuw4w8QKJeaYy5ewWqvjk3/zSfzyRR/A9FLMBoAKP5xEejM9h+989wm88XUvZ4/fQvzKHEroRzvCv7/1F+DnejE5u4gt4wNd8VBgdm4Oa2s1zj/4xr0PYXllDX29lZPCD7Ya4KbrcMfn7xW15CSXK6WxJ8XMJvvJMHv5BXzqc3eyAbBujkE7Yq6Ea6+6GP/rI1/mhj7UVVHGRVJ+VBG5nQD1OhgSNQqGjKjaWp09emJ0JD3batbtOVKYgLorlgYX8ezje3D4yGEszK0g8QIUSwVU+qR6wEKU5MUb+N03yl6MALrXaQ91UvwaAlAPn9ADMQTSnADummb6pisdrzUEjCIXj1y8Ne3kJj2BOslxNLYrnO46Gh3p7ymHPC/2JpHS4gWUvZ8qsXQCaT23HiFlFJQQgay+ep6KAHDraUYRRCmxshV3TLFquz09HJ64/vawNkRgUAWf3ECaT9zSmgxHoFzOoVQiQ6+F2dk1TE4+hUK5iPENQ9i0dQOeigdwaK6G0QequPysAq65oAfjQ2l4gNaDtGdDmggnQ2vGxhj+fMYGmVGUK0UNUoTKhhAMFa9Dy6cPj0FqNPNdFa0Y7/lcguVqG/kwwu+9v4APfS7Cf/9chJFNOfT1tLm00nrNXA8pSCbPP+Xhd/MUbMhSEv/YSbCFTPJ8imEjyCM7J9ru16A99DkZ6hGFMXkMTGiPFbgm2xtnyYwHz1UtNVV+f5PN73JJ2PCDSRhOI1kmT0Epo824silDhg17VA5KY5Q/NyiySIHQbuv1wxgDYSFAvieP2lQT+VIRlcEeb+bQdLB51/i2BLgu17v5aE/P2tytt2LqVOMEOKUMAGNte//xg18q9PUXNgXA+JNPHyhNzS555ImTMqHs95nJ51GvLqBYGUK7VcPyYhON2gpCUv5mEhsO2VSBwemExQ+Az9Sr84cPcgb8r//Su/Hud78VfX0VVBPgiek19Bdy2NiTE2Y1dQBMdzZKXOsv5fnZ+t4Tz+DDf/5X+Ku/+iQmJ+cwMLEN23aeaVpqmuoCA+n1DQzjq3d+Df/sA7+CpSikIgHkNRRJSiGKcckFZ+H2//e3sLa6hre/9Q1oNBwjQOcut3n18EvvfztWWwkaUcKTQZKo5aE/fnyaQwAjGzZg/979uPe+h/Cam15qyHWCdXsDbBrv56RH4hug8SJlS/vSWKDCgNzdL4kwMDSGe+57GAtLKxjs731BjoPXvfo6/OlffJErNSyPqXmIlebTUrQ4h6JFShLwZFFbmJvhz4rFApP1RG0yCCQZjZT8wtQB3Pv1x7hMsVAuo9jTy4aBJNwJ0TgvUiZeL4o+rfbo9Owljq9IAJeGKQrAxD4aFjBENZz9b0JMpkxMqwB0TNLuiIQ/GAPEeKq6gNvnwXpSGpN2PDUn7qtNjPTbsonQ+aphpXFg/sWxe+FkkMU9pRzSA1vnzhoAkgTI+zEESB2xZQVstNGNk8MhREQKlcsP8zMwKQ0Z1/Kc8GNqWOBKIVXsJJykeeTQDI4dmkb/QAXbto+htXkCn18OcdejMzh3e4CXX9zLlQQ0xhRj18fcIiL8j2bHp+Mn98k8nw7pkoqNrzsd+tLUfWPk6Z/KaKh2mqXkFtpoooxeXmngZ19fwIWn5/DrH27i+CqwYdzjqglBuoxBZhLftBSRnz8TvpTxlox8DhUYL18mm6FgNknJRpOn+R7aT4ArpsgzF2WthqgiVOxluyRSRmEz3TgZa/zcSU6dQ4/WMS/tmBnkQMNWdnjZqEqTBcWATJOxPZv4SBdvtomAlikl5IoKmKO2Yy4BXE0afL79YwM48vhBr7pSL+VLhfGkPLKpML6jcPtTt6SPxykip5QBoHLVlWdL/1wABw7PsJWrMDDxpy8vTLIC5wkf1TkORH/LYqUBI6NcDARmEWzmoQ6wvLiI4aEKfvG2X8TNN78eA4MVHF+N8fxUFY1I2qn2FCkmrMkwJvHP99BfpGEP8NDD38P//OCf4lOf/iJWVlYxNLEFp53/Ev6M4GpL1qH5OwnQ0zeEZ55+Fk89+iS2XnwBpqoRtvSY1qJc5RNxYt9rX3UDfuqn3sesa6959UtRqzeZF0DXNVaOcYxBYsSKfTQNhSdVZKnML6xw/Tt/LyziU5/5Ml5700tPUtBp3X4vrrr8Inzqyw9iZGTYgeqdWnWNtZo4ak9PP55/7gDu/sb9ePOPvXqdHANJ6b344nOxZeMIppfWuE6cFiBOUDJ4YJr5b+BOS1maLn7kpVNbYDLAglwR+UKBvUUyRFRYsZUqzAUhU4iUvMD7DI8amD+2WfsmqcrE/CV5T8v4nHp+5pQwTXYoCZByQLjcKQ0P6Fiql6YNYNgz4mOlULRea+r0O+EAs580e9/6RZ0Yi1VmapTZWS4Ls1XA5l0nIYzyAfToEgJwo9+mXIz2YmB+8fCkLyvXd2gCoptsyORABmHpSCA0nQs1tEAVGmxACg9zkpDhHnFVglA4SxybfhO1Mxn99LpabeHxRw/gmT0HsXnLOLbt2oxvVSt4+JklnLFhFS/bXcGlZ5VQKHloNiJWuvzE2HHvFDUM0qG0mL7d2LlDJkZOhhPDYXaupndHd+yUFnIsW6lvgYWlJl5yeoi//NU8fuPDTdz7TILt28jIprXMhMLsfTPEURwCMOPFNqUgU4LkGOY+Wm/MfORAgdZEGoRGEQOh6TVIAZcmyj01EQhT05/2/5CwicxHjeVzUyE1iPjRMPThxuvXnCfpJ2DCUA59MHMgOMaZzk+u3KG4kK45XKoq2xKaRYaJNVoYPPTkfKhMsJCDF3rsLJX7S4i8EAuTy9h01gSqrR4Utlzi4S8+0H2n/tHLD1dH9o9Kzgm2j/eWPcTU4D48dGzGo4lnmqxyGVlCsV9eJIjjnOJexlMxJSmaOauKS+tiFaJaXFzAVVdeiHu+9jH89HvfihNxCfccruL4ahOlYg5bB/LYNVhEkdleyYigeHiMvlIOxVyIu75+H25563tww8vfiD//6KdQHhjDjrMuxMDwOFvGlBErkjbAESQiQqFQQquV4M4vfRXlInBkOQKFMfVGqmf+xje8CiMTE3jLT7wXH//rz6BUpF4D7S6HkSxyURsFIikiC9306yZ5bt9haXXbjjE4NIqv3f0tzM9TzawSe6SiqObrX3MdWrWqfdOt74XjMVl+buLLzxXx5a9oPwEVjXsTa1ebPfZX3ng1U/ZyDoGlGHWQYgNPanKSXibX+jMPOrhjoxgAVP1ACVX0d9uMBYUbQqanpc53ZIhRoyjK4veCUJQ0KfaAejHk+DN67YV5/k3kP55P+6W/Q/4b9F6Yhx/oNnnmzKd90X6h25n8EPqeF1LzndD8bV6HzudaJsjnRMYZ7Y+Ow/Vzsj0ZLPSajhm4v02uAnH3M3+/nKv80L7kM9o/bUvbmH7A9vqh7xm+AjlXuQ45hp6DnCNfg/7QeJp98fXTufCPbCf7lCoIRlQIJeHzJXIl+o6coyRKpmPE90GPbfoS8E8uJ8f0qU9BGT1E8BWUsG//FO6+87t47FtPYHFuFc8c8/E/PrWGD/zBJL764DIjPOVSmFa1rbfsOxnuDiaQKn+di5Zh0S0P1LmbohtquOm+U8NLERSP81QWV9vozTfw+7+Qx8+9KsSR/S3Ua8RGacIzDg20evSydqUGnnX61bDTMj9N0lTmQMPVb1EcWzVgCHtMmIEZCU0rXlpb09JALY/WcID8KJ+FAVptAEXyoUzYx5D2aFm1Xk9HCaTdR4oYKDEQPecSshLjkii7OXJE1QB87onkf0WUSxKyEUDfKZVClPp6MHdsgQ4fJn7Yk+vbXN6N3aecvjx1LoiT/27xf+xdPz8+MNBzue/nzgcwSLl3FBaw2bYabTNeH0eSmT5T+LelG5z527RWldcyiTW7/rnn9jOUtfd4EydWKLM/h6FSiNGijyLHpoRpiyYxEQjR9KaSt1e98k145avehDs+9WX0Dk9gx+lno9zTTzn6vNBY651aitKCnhYjG+s3QU/fIO772t0IGkATAaZr2h889cYnJsZw7dUvQdsr4qd+5hfwN5/5PMrFAlu4KTNKunsHWbOfHz5yQrK84xjlUhlHj83g3nsf4s+0YYeKlvBcdcVF2L55jOvtbZmUnL4sFpZtJeUHHxgcZqNoabnKaMNJJY5mpXr1jddSQS97K+rhqweZGhm6iBnqZcPHoFdHPQtofIj4J6TSMlkZrEdD32cF7buKkWB7E7dnxS9KUBQeKW9SZKSACqyE2WgwCp8VrFGQsEo/Vaas0FjBkWITxamKWpRkwIZK0K1IWUGKgk2VtJyTKGOjxMmYYAVpwgusVE3pIRsSHoeHVInr53K+dJ0+H5/Z3FQxm8/FqBDDhLdhJZ0qYs8xXGg/fFw2MEwFBG9vrt0YHPLaXL/5TN+3Ro/5XMZV7gHdMzGEgtQQMfdHjT2+bx5RLRfQ19uPUqUXM9NV3Hf3E3j4vkexNDuD43Me/uCzq/g3f3AC9zy6xscqlcjg1PnhikHoUgKETnYBy26XPmu65ujfGp5RpkBLkmT2I4oy/S4tZJQy1IhiLK/U8HNvCvHf/lkZiyeA6bkQxbysI0Jh7TgxjrLVZEvXMNcjSgVBSjbFJEGmhwA/v+o4MNeHeY7VuDAIB73HDII2FKdU1kKsxUYVobJaCeEkQfJzaL4oTX601FDbSKtjYRJ8jRHCkL/p4plWIihTqCn/NM6NLWFMBDUwxUUIS6GUGVNocrTHW55fQavZ7Pdz4XlxZfCS5QuvG7v5Zk4vPGUggFPGAJApc0dw5UVbtuXC8Jo4ic9pAb3I93kEOnJrWKKhzRWRI5IR7mLmUl2oJa6R5BRK0wxmMhCoHKxSLmHPnifxrfu+jZ3jeYHMfA+rDYlrcn93JOxRU7e9P/uzj+Paa1+FH//xd+Ce+x7C2KYd2HH6OShV+szCojFBeVio7plgy9XVqsBsZoEUpzlG78Aw9j75BJ773pMY6A0wsxpTV2MnGUv29YbX3ciVBcPjO/D2t/8cvnHv/aiUi1ittcVafoGx1JKm/c+fQK5QkIzrXB5BsYBPfeZL636Hrps8daoGuOaqC7G8uISQk98k81iVs2KpUh0gx6n09OH45Ay+/dD3zD1wrAZ7PgkuuvBMnH7aVu6MR0pCFjrNEle4UngGlPechpbqfdWDov4LVN5IijlXKAnRTJNKfGV86YEgFIAUOhl1vPBYT1OUnosKBKoIrSctiki8aFFa/B2ruGV/rPxVMbNyDDsUtb4WRS9GAsHjkkcgzXV0W1Gu5lyM0lfkQJUnv+8oUjVCrNI3Xjb9yP6Eqjg1UJxzNLkK7KGbY8h10v7IYBAvXc5Rfuz5mh82Osz1CFKg40DfFX54exxzHnIvnHHk48r50PUIGiFGgF4XK36DztCPGCpqfOVQKvcwJ8T8XBX33fMEvn3Pg1idm8KxOeCDn1nG7R+exHeeqaFUFBZI20AwdWY7YgO6mkj/Bq2Ldy0CmzqZVu9YxD9NMHCTj+WZcLI0TAdw+s78Qh0vvTjCR34tj2K7hUPHgCIhFzaFQsh2rKI3qfEpu6QBLbTqghuhmVwAToqU9UnDXBxmoC58zF+SAh6azGcrc9RjN1372gYpkBCACVkZQ0NROy37s/FMw0TI4QtDAMLhN6O0xZIQ4yNV/KlNr7lbym7JRgtvQOV/JimRSgGpC2scIyzQXJFqkP7RHjSavre2WO3L5fyzw3zxmsLEzq17cJu0Az1F5JQxAFSuuvKcQuj7vUi8QgPw+7efBvhEzCITKQhLKFYG5aEgqIqa15iYlS19MVmrlkpUaUzNfOKsUnj4xCc+jf6AWtyKl7oWEwc1QelUIeCjVl3Dj73+FrzrXe/Fdx/dg4ltu7B119ko9QwiSmgiq3UsSTfUZz3M5zG/uIQD+5/D9k1j3MaXchQkjV6uMV/swVqtha996S6M9gK1VoLFhm2zbb2GV77iOkyMjaKvbxi9o9vwpje/E1/7xn1o5/OYWm1LRqwzmROXA6AVYXZ+BWGhyFxt3MVvYAT33P8w5hdWpUyy21M3J/hjr3sp/KSVQqBmlaDYZ5qPpiWVZJRJJ8ZPf/ar/JnmDqh1Tz/EilgpF/DKl1/BNfgdCVSJszAYI0AYQtLEK7mXFPtrc+MfUijUkImaQVFL55TlznCXs8cv3qsobVH8CoGrUiLvX+Fs3a5b8avSVuheFLBv4HZmKZHWp7wdKXDp/CfetbyWH2MQmNW/w0smWNxsR6+DHCk/2Rf9EMTJrwP1+Ok9P92GXvOP+z3a1nw/DDhJlv4Ocz4jNUHefJ+qYcz+6DP+Hp0Hbc/HoNfmunifcq5EtWiNAYNUWMPDGEzyOr0PYmwYBa+5FGxwaV6FIgiOotfvWpTAGHcmlED8DcVSGb39/VhZTfCt+5/Bt+/+DlZm53F0JsTvf6qK//mJZRyebHNYgJLyOD7dwZXXmSNg0SmnEsCWDartYOF0t8mOu7+0BE/ZHmXf5jllY9XH/FIbp29o4o7fLOG8jU3s3Vdj1ELyfs05WpgvrTKQduQpfwa/Zvg9LXmWtUeUuC0nNN65VEOcHIoTMrUU5dBKFkkeVCTTUELrNZpEPkUZUu6HFG0UxS8lhlqRQHlAdCwlQ3LXJKHyFsNDnCyixzY5IuZcYjofek10w3may9SPpYVC0UeuFGJ5cjXI54l6ojRYGthcxp47cCrJKWYAnObt3DnOzx1NynoMPNvchKi0ET53c5PM5krfmDTCiVr8QyIxZRKBj9NQnJl0Khzrijgm/pWv3o2p+RWM9eX5ESDlX20ThWwKm2/Zuhm58iB2nnURSr0jSDzxXAkiI2iafohhjxa66akpzE0ewpUX78Kf/P6/xd1f+mO89KqLMDe3wJ/zA8AMVjFK/YO4+ytfRq4RcaLTcoPCFabG20B0GybGcP1VuzE/v4SR8U1AYQg/9sZ34oFvfgtBOcdGACdj2WSdlOKT0Aey2gkuNeF69Pb148iJGXz7W4/ImHVhopJYCVx91cXYsWUE1bU1065WMtnTjGcSJzOdjIv+Idx51zcxt1xN6+ZpjIKAjQ3KASB52csul9i94TRXz10WFLM40uLG3r/Lx57yo2pcVBclQofsvTbtg9nr58Q7gY01bq4evMacRfEYr5MUj80DMPC4eq7M/idGAxE9UWmjKFf6DsHrOf5pUwJoErJBxD9egDZyiLwcWvw39Y4MEXvyOubXAVr0PfrxcmgnAdqJbNeCfK+ZBGgmIZr8d45f12P5qcUBalHIP9VWgFo7x7/XWiFWmgHWGiFWmyFW6wFW6iFW6nmsNEIs10Ms1el3gOVGgKWaj8Ua/Za/Vxoeqs0Q1XaAastHPaLW1yGzJlITLhobqhYhQ0KMHjVwDGrg5DOknr/ch8TmTJjwgQmjKDKQGgzmfln0wIQGbJhAURIKt+VRLPWgb2AIqzXgvnufxYP378HSUh2PHfDxXz+2ij//wixWqgmXHGpyriRgduYIWM/fIASaBe+tGxro+nYH94NZk1xj2yhVndf5nMeEVZWwgT//1z1448UxnnxqhUMkkk+blsEqK45Wh/DpGaTAHsKU9AmZThqSszF382zJqaQ5AZI7hY5yPoL8+XfbKF018K03rwiElnlqs6G0e6E4ESZPwnj2HAY0oQdOfjZ/W44GWh+42sS85mhAbLezJG6J4RNoR2yo0lykA4ZhgkpfAfOzK1w9ECc5FPo34qmnmqcM/H/qVQGcdhMGSsWglcQ+3cyZtQgPPOMDA2ciqR3iBSCJ2ujpHeXEs6jdQNBuwS+UDXNEByqWPnhOCRtzX0cRJxMdfPZ53PeN+3Dtm2/CJHvUAZaawKaydKaiBeyfv//n8enP3YN2LB3LpDyc4tIh8oU8e7bHjxxFpZjHj7/2erzn3bfgissutJf0pje8DB/+y88ZKMzUIEdt9A2O4ruPfg9Pffd72H7xJdx6tlYJUcibWm1zzjfdeA0+8+UHmAZ4cGQC83GCn/7Jf4IvffVvsOu8MzG92sJgmXKqZSVgSk4EOHrsBOZm5lChxMRI4vkch/Zz+JtPfR6vec0N694C+j4xAVLfgT/6i69grNKLZqNh4L7Ug5Hx1LKkBL0Dg3j+2T349oOP4bU3XsXZ/vOzizh6+Aj2P38Az+07hMcf34NDJ1bQ2z/AsL7mdXTkGmjIwSZgabKSWB/0PaoEKPUNc8tnXn9cshPOGSBFRLTQQtdslYeJIQuDn7zmNsYczDXJanQunKQkZX9ymSmvP3nIjaaH1bWEeSJyeSKRyjN1NHUZVKITLpEyfV3ICLL5W0oAazmWpRIhZf2TxVf0Q2zaLEuQU/ch52Jqorkc1OgcDkPJfugSQl38jeXGdQ6syEwNt3lQ2BvkwdZtKaGSQi/SXZPKb2kRJm6oZivhLonUrKdeb0ujpCRmiJ36UtACLWib4+2aeSId7OiKKUvcYbGzCI/xuJkz3igiqzicTDYBxsUoo/0SNz4rBZPjEwcolwtAxcPsbA1fv+txbNw0iHPP2Yh7n6zgiQNzeNXlJbz8kl6ewtQC2gylLeMzdoE5f2MEaDjRrCWpp+0+FyeTBXVXxdpYfprNy04HUQK0V+v4z+/tw/hADX/wtVVs29aDfECMp6b23m3za9sIK2xvH0lD4mOUODkCIeVBpF1Cpew25d7gajujTDkMyjlBKYLKycRUVcHMfDIZ2XO362p6wbaqxpIaqcGRJvopWsvhBDueqUMhvQWcPhQ6V7hUwdBSe6baREmGch7CYohmtcmGU2WojLnjy2jUiXnR8+PCaADsw6kkp4wB4Hk3BDe//6f7/Jy3oR1jKJfzw/1TDSzMraHStx1RrcI3leYRMzz2jmB5/hjCXAtxmxLjzKJt4tIMT2lplVlZlHBL4bt8sYIvfP6ruPHNN8mkDjwstmI0IqAQBLwAnn/B2TjrzJ3Yd3SJW5vSfojXnGhpjx47juGeMn7mba/Hu991C84//wy+FuYJMK04r71mN3Zfchae2HuY2wOr8swXy2xUfPXOu/DLV16C51sxlhoJmPbcWNck1157OUaH+rHaaHF6zeDwBOamj+Etb3wXvnLXX2H7zm1YXW2gGEr/gkpJOvNRQl4zDtDLpEEmDhcnGB6bwP0PfpdJgXp7yg50ae8E//va17wUH/qLL5lmH10ejlMbLOsOLWA59A6N4T/8lz/Ex/7qr/HwI49jZnYRtbVlboJC3lmhWMHAMLUzJg9fOVWc8je3MsAcJ6WmFSVM8X2NEYbUBIiUnKUYln2EVFfOSXLG82ToX8r+GNpnREDpfE2dPm1jav2lzEqVvlwnl7d5AeZW2tg0HOD60/tw7g5qZ5vj5kO9JUrgIsQjVcZasZFmb2tGeFqXKmWEzgibxDLfMSD0HultEuUPhEpSaA0A9SrN5aYgjfOcdb3xAvFQPU+OvZrXpKCoRJYSc2sNYGUtwYmZOvYcquHeR1ex/0QbfT1S4sk5O0oSw5VmiZT5GYSHjS1LVyw1hKa3l1DEWjjIeKpce6g7IH546ZbIZWuW3D5GoArBaO5SqczXePz4Eo4emcJpO4Zx/kW78Nf31fHtp2q4+fp+nLmdykmlWY/QzGvyWjp+QlerKJvlrUzr/p0Btq1uJbfZGVN91lyuDCXOoUY3EhtfWmrgX95SxPYtOfzmR9YwMlZCbylGvUG5SmmukcbdXQYDKn1UQirp3ChJtPwcm+8pwyh78HoNVFlDHfc0m5+UrIHq7XgyL4fOS+H4l2uVChybrmiMI7e0V9cKKVcUdFCSfQVNpfOQZpNqmJjqLTq24Qxg48EgEkJxnNhrEqKpmBEA5jFIEpR68mzAri3Xw1JPeTjKVTZecOUv9Q/e9o35e7jH4D9+OSUMgCRJfM+7sHDtpTsvDMPgukYrOsMHCs/OwvPrdcS5AdQL29Ab70fkFXgC9w5MYGH2CKJ2E1GrKbFuzfJXhjdbOWC8b2odbPrN0wNPyXj33PsAFqeX0VfqwQp5N4mH6XqM7RUf9TZ1EQzxhte/Ev/uv34IE5s3Y2VpGTMzRzAy1Iuf/snX4f3v+ymccdpWvo5mS2h/FfqmyU5JfG/5sVfi27/52+gf7EezJiWN5AGV+ofx6U9+Bv/8X/8ignyIhXqCiRJQIH1F6r4dY3x8BOefcxq+ev+jGBjoZ2KU4YlNmD5+BDfd+Gbc+ZU7cNbpO/n4M/NLePSxPfjKV76Gr971IIqVEo8P7NoZobd3APue+x7u+eYDeP1rb1yHFEgWuAvOPwObqW5/pYZSPm8JXpTFTsuFbJewJMHA0CiefOoAvvO9p9Hb249izxgqAxs5DEF8+pQwqW2ThetcSHlkcUrJciRhyNTgJxSvJriWxlSUtlZc0ApECoDzPSzMSqEiOq/QKHph9BNDwDS1N/z9kpSWNvUR19jE8h06X6qkIGOt0Yrx/jeN4ydeNoyJgdDJIOuIjRj5flr2B6CQHbkZjkvq7s1yCLj7Spnb+K/UknK+aMIo+qrr1Dpz4tIj0E85B2autIx48HHRzh7cdHkP3veGEfzFnfP44OcW0FPKI4kpPJf2C6AEXIatOXdLQzcG2eC5JAyKyoPPStISeGlmPU0HbToknTvFkDMeYaL32jSqiTX3J0FvpYJ2XMBzB5Zx+MhjuGT3FiRnTOD3PlPDRTuaePP1ZQz1B6jXaY2guaiuQkrabL0HJzdA74VZx2zZsSo/pd5OiYlSbggdY5cTglAd+mhuvo43X1HEaF8FP/+7C4hHe9DX66NB3gk58Jw8JwntCoyQ0rfJs+YkXUIi/o7h1rdHZ8dH7ocqd/sZe/PSXI0TQ5VkjZueSe8U2a9yI7jzM02k1Kp/MZaEulj7FZDQ/kWpa1ttU42gOVt8XQ6Fu1r7nlmH9IzJmMj7CMkIiGMUyjkyYrzqQj1f7u85IwnK1/sDZx3DU9/4FnBrFbj9pLqQf2xyCuUAlAsXn7Nll+fjrGaE4RYQPHvcR4G8S/hYK51t4nUUl2qh3DeCfKGMdtRERLwADqSonouFidj7Ty1gEvq7UunFwcNH8MA37sGGfmqeE3FscqYhZ0SWKe3vbW97C0qFBM89/TiCaBE//7M/jq9/8SP4vd/6NVb+tXoLDWpXaSBk+wAEQtlLFLsTI72o1Wqm77bA6f1Do3j26Wfx8LcexuBAgOl6hDXy1k1yDtfiesDrXnMDGlWqzZeHo9WOMbF5JyZnl/Gmt7wdX/n6N/Gz/+xf4sqrbsTr3vBT+O3f/TMcnyM2vxy3wSWRRUcUm5+v4DOfl4Q9edgEMiTFzEYULZg9ZfzYG17O1QBcpiZDn46nJjdpFrdHsf4ihse2YPOWs9DbN840zUHYy/E3YmgjWmO5JmHg0zihrWGOpd255+WQy5WRz/chX+hFPt8jLqDnc14DVwUoNM8KwvBCMLZKnoKpNWbGP0KAlN0vZfijmDGTAZlYtNbFp2V3kvnO2e9+Do2Wh9/9+a34hTdPYKwv4Ovhn1aCOsHhTfA2zZYHqtRstvRvmPe8zt9m+/TH+bud/jTbvryO0p8mvR/TWFBDLEKcPPubbCd6P4oIXhWeiCimBdGXxFWusKBFWF4LDW76W9+T7WhsdR8eWpHP3n+Dfuh8OQwQoVprI0wiNgLe+/p+zFbBJZqayZ8mYpqkSDNnNKdCjS/N+rchGg7TpFU0tmqC76NWEBCjoNxHzSOQKg9NLEzbM/teiP7eXk4kfuCBo/j6l5/C3FwVDzyXx7/5o2Xc+e01FAohijkJgVio3XUktI1uylnVYUXZKIVTtuxuomV2+kxaXn3NJTDWVj4fYH6xiWvP8fDhfz2AlcllzM4lKBWowZlpm61oiKIUnIAnhpAlITP5NfyZU74nERVDd21yh+T+a3hKkwWFq5+gell/Je4v15nmBSlNuqytaUhEOARMPo+x4vRYMgZyPM7n0eRENm7EiVMkignDNBRkjMJYk41tyTDl9wriS8ctUOVHMcTq4ioVdA3Dy52Z6xndNXNkOY9bT43mQKcEAiCNmkb8wb5KPgLyvucFq+3YOzrdQp6QmnYNrdwYIq8HIaqIE1qYS+gdHMfc5GFE+RaikFj6yDROedRdY0BK0cRbFCRPFEGu1INPfOJTuOnm1/Op0LYLTaHWpVlDk2zb1o144+tvxNlnn4m3vfXN2DAxytuucGzJLFyGylKq6bVelZLwcti+bQPe9tY34nc/+DGMjY0iipoCiYZ59iw/9fFP4N++/Crsa8VYaPoYLBhPwljvV111qfQmYBhM4rrNZhsT28/GsanDrPRp0e8bnMDYlrM5RMIPM9N9yoKu0BxBYsMjE/jSV+7BiclZjI5Qe2OJuak9ubhSxcEDhykCzZ0G1ZtJs3slHmkXRx649KHmbmcGhqScAkUPZFlIqXG5xNBSB1PcvigZ3srA5zYlMe2FWcWbRU2gfUIHOvkKeCkhI4OhVrk/4tkbwhrD0CfJgKZhj2X2M8rC0JBStvzMYoK33jCAGy/pQbXe4goRbUlK/4a5k1LI1nm9Htb+Qt/5UcTNVnPfS17g+N1/v0AMwE2o6f4kBppkqHKsWFjayOBYXanjZ28axGcfaWB+3kchNOQy3D2QnxRDq53mJXhJIHSzGid2y+VUs8gDbJO/tARWFIuHwHCAiKLQkILh8WAD0I05J8jlAgwMFrC01MRXvrAHp58xirPO34EP3xXjkb1LeNdre7BxJECN0DpW+GnIpqNngNlvmvRnztp23EuVYWeYLX2e9LM0kS81Mqg6aW6xgUt25fGR3xjGu//DLE60ezCxIcfhAPcuaw6FRS1MMp2SgknsXRwL7VSprIDaQTJNCDDZ/sroydnJYhRRzoU+P5K7IZto7wBDKmypjNOwh+lFwFUEqXGU8ooIe6DmMAjVsJYdWkvLILlp8mCiY8h5MlLRQtUrlBRIpILlngKqC2sUQuBs36A8kmvPT54yjnN4quj/ng0b0TdQYk/G9xNvqeZhZiEBMYJHSQvtII96fiP6mk9zBjW3ox3dirkThxDHLfYCKQ4tnr7yW5vGJE4JjiYVcRoRUekOj+L+Bx7BicNTGB8cw/GVGNUYmGvE2FgOOaZGivd//eFv84QjcGCh1kbs+WglAp17VMNPJT2U0UtxSD9BOU/B/ADfeewZ/OEffhh33/8YBocHWQHrU0vn1TOyEXd9/Zv4tbkV7pR3tE7H9VBiA1gs3V07NuKC88/Eg48+i76+Plv6SPsZHNuJgRFS9GIx08NCi64+PHIcTQqSUahU+nDg2PP45r0P4idufi2jF/uf3Y9HvvM47nvgETzw7Udx8PBRVAa3ordvSBL2Tsp41ofatKA1lKLSfEQMDk4ecwKi0sVMvQ9zP4ISG0KcGkYKmmOYxqo3FLLmyLYcUT0AUeKmDTAjF2kMncdHFyp2dNJuf4pAcI8Bt3Of6RHAvQOUu4HKDQttvOW6XttwSJnhQmMk7DnQYE+YkAdxRk3b1Q483Sg8TZiysXtHMZykbzUtMG3YYz1LJyfOTUKztLxGURMRlo6e7kt7B8i/ZkHXjHVnVdXFmcaTFD2VrNGQ9VYCjA0XeW+Emume6VnpySW46pwyPvH1KspFCvswM4txlxOB9U0oSVE59gCJ0dOgD5JdLvSYBC1rjod0JjT5HnRdFKrR16bXvMbneRxsSZwxNA2Fr7LVFQsFJPkCnn1mHoefn8Puy3Zgf34jbvvQCt58bYhXX13hMB6hHUL447Rhtjkbaakq19yb1+qE2LvfWUIjc7+r/t1OAKcDXyHvY2G5iXM3B/jorSN4139YwInpAJs2hGhQmRTnxNmAjp1bEtrTuSZKU2l6uccHV/fIPdAKBx1nvuemBbHeOu04qA6VnqLMYZ/LDTnR2Chs6TJpsQnpHcJNGiTPQY0DfTQkwdHMTDb45COmDTZNjYTKWKnC5X3J9TKZEGZbMgIEI6RGQT6Wp4ktVK4ZuT5y3XCqyClhANx++2143XvPQF9fmRONaBGdXgEI9SZoURa1NlbDreht7uVsXyL0KZYGUeodQKO2ily+zyh7aVLDYurLNe5vw3B2gUxQLlVw8NAB3PPVr+FN73kbjixSGCDAkbUYG0pi/NJMrzZj5tun5ZPKttwFmbZptNqclNXXn+O5e89938Yf/dGH8anP3MUd7EY2b0exMmAbErGx3Y5R6e3HkeefwncffARn3/hSPDcdY6blYSvfWYmZ53I+bnrlNfj6vY9icGjIdm3T7GSCQyXhSsk6zMNt4UuzuBsFQQ9RpW8Ef/KRT2HfwaO445Ofw4H9z2N5YQ1hqQeV3kEMjmxDoUw5B0Q6ZLjHtUxH4/6mKZAkYZmkZGPCE1mPEDCZNrkas2bYXpj22COncjKJzchDrQ1NDFzI4R3rHUliJR1IaoAjaXDCvPKmDJAqIaRnqU2WonwA5fQn2J+SojjRzCzjlixHYWQlsAl9NFoBdm4KcfZWyT0Rw1FKRatND7f96QLufaIBL6rBi6oc+2YDwxii4t3qZKTcB46WWkNAHRv6TBSjQtxqJBm+BeMl0edCx0wKQtjthO0yhWV1oicE/ZsFUvabGh1iWGlCmlHCbBgZr5dZ1oSdSr4jvdnJzCwEMS7YGeBfved0bJooo9GUeyTVBDF2TuQk7msyEZmcSDZg485C1/wcqedOSIDm+BkEzKJNghKk84s8UZNoZmhihbjOYZQyBoJlmqPvMRBk2tfY5Dagt7eHn9+v3/U0Tj9jCi+59jx87D4Pjz2/hJ95TQXjwz5qNdMNUI02Y4gq8ViHF+7Qc2rb2pSDXw1yzXvR76pRmMa1JcRFSCGwsNrGjjEfH/vNEfzMf5rHiakKNowHqK61Ja5vEiL1/CQxzxhBpjOjGOmpstTkPEYrOYRqDNSUmNQJY5gmaiZ5D13GqBgMVJuhRm5qLOiiGzl9QqSPgYQUFNpnfgGdGxx+Mp0OeV0wqIAxVnmmtc3YG+JDej79QAw+7SKaL+bQqLXRol4quQrCEhkAxDJ/asgpYQCQbKSbQtAidXrLAQcXE1RrDRSTBpf8+HELdW8Ia94QismsxDOjBP3DW3D8wGNoU0kgc7aHEkg2ATq1vBUDkExj9VlIPOQrZXz+s5/D29/zNoo/oE0GSB2Yb0TozVOsVag5W4mBr8kMYOUk6EAuCLBpgNAH4K4778bvf/CP8KUvfx1R28fghu0Y3jwgxDYmQ5eTEInbnolA8tyj/u677sY1r3kpDnjAsRownAMqOVooxBR+2XWXo6/nf0lpDCtBy72RGiPG61DrXcvX0k5iAlvSuA0Pj+P+B5/EnV99AJX+fvQMbMPwxgoCP2/jwIRWpHlkKcyt8J5ZUU1TH3oZWKIek7FlvEhVrkTgkgc8Idth1U0LSiRNlpioxFRtaBKQMhByTXNIlRmRSfyTBS/NAjcl0l5s+wBwKpQ2+zFhBQ4baFIXlZFpV0Dzt9LtyvlSkyUP40MF5IMY1Vpkx5aSQz/4yUV87rEEO8k4iOna80g4P0G9J/VyHOPTBqdMt0D9zCl5sl6lepz6njUZDN+D0XeWoEYJYTrumTmww5opj0ba012Pqz3gpOQuTaqUCUZKXhZmImH74kOrOHLiSfzlb1/CC65WvtB+e0va912IWeR7tH9fIGRD2a2ev3LW81WYOnFtASuev/FADeRhr5nLBKXRkoT3pIlRIpmGGsTmkl0CpznQJJl2EpbgoZTnIZcLMTgyjOcPLOLY8ftw5TVnY39pE/7dxxp46/U+rj6/hFaT8k9kLVElpM14FOpXsZ+Zlrq2k5+99+bZtPF//Z7mCehUkPvGXCHVNjYMJvjL3xjCO//zMk5MlcQIqNKcM4iY8p7wvNZnSdx1Mpi1FTA72dq8xyTidawd+szYBENlCzTPlC8GGSls5U0RY1oSc+k7nN1vmkIRMsCfMcSbGggcqGN0Qe6hVMWo4ZoCUimQ5nAY+BIlZMRBFiWpKgiJV0NajRcqRXZi6ksN9I9X0M6VyOLDqSKniAFwO87YfTeIgo8bO3gJjs/HqLfaoEpv9kCjFpOlLPq7MBGt8gJN8eWegQlOPovaNcRxWbjbjZI10TCzYCoEqxm89ICIIu4bojDAQzhx6ARGBjfg2FIb7cTD8WqEsyijlEoPKU+MOgJyJ7MErShCqZDDWDlArd7G5z75BYb677r7m4BfxsiG01Eo9rAijai8iLKXZQmU+m5TxsLZqn1DuP++b6Ndb3EHwlqU4HDNw1mcmyZlO+edswMvuegcPPT4PgwMDLCnJopR23/qIiQGQ4fX7sZ9TSIgPThjG3cg2EwZ9SbxkDz3lonJG6WodMtpVzqXBtV0iDPeXrvV5B/28hNTfkdx9FyRufnpb/aiFYY0MCc/4ERPymtpmvFLYR3bYpUt/pZFZCRuKUqgHVFHwDT2K4urJFpKDoDJ7ldXQVSB/YwUlYQHxKARGFEY7WjTgT7pCklzRSofhG3s3sdbqAyWkPRQGVMpTayycKzb0U9F2qfy/uRPJ3tK71VaS95RY25KzKxyNnXbLmSvrXe5KSbrESflm79LZDJqNWo2l+zTNtUyi7J44ILKCGplsuuTCBu2DOB7h6bwxLOLuOz8Qaytmaz/2EORWAM1OZTCIoRUeNJ+2MLlltuBWCsS0wXQ2JR2vql3yG5sqlBtUphaDPQ2ldEBSUDbCwIjXrSOnXQc5FwPRbpZ4WiIgCAPDwODQ1zi+/Uv78EZZ03hiuvPw1/eC+w/sYq3vrSCUhFYq5FCM+tKV+Qm6awbMGZHWt5q76UNsZhnQOcCx+gVGXFi6qy4gZVaG0OVBH/xgV6887+u4th0HpvGqEumQnAmhs9dC9McHa3N59UnPZg9H/XgBXLX5EQzU7XzoA0pSsIul8dqGOP/Z++/wyyrqvRx/L33nnPzrVydIzkHQRRBRHEURDFidhAHQUdBzIgBRAwMRhzjmDErKiAgAgbAAEqODXTTuau7K9fN8festPcudOb7m8/8MdP9eGZKqqtu3XDOPnut9a73fZdyjMiRz5AMNvDR15ZEnYIz7QGC6jLvSIf/6KXlRI3dIjl5k1aAIBMi9xWjIeVxdRXh5ZaD3Qsyi8AmJkYZIfU2yg0kltK7yaO0eLERz3b5Y7chMxyw/1LqnicImqIlsWNGblCr1emnqW4D1d4wmt0iW9XShhPFeRQHFqJZL/OkQDG6II6ADauwoOXuTv+9EszIT3xmYho3XnMtVvQBLepnJRLYWu+hLqwl8fSnm6LTRSGTwtJSGq3paXzr69/Ds44/Gaee+nrcdOtfMbxkLyzd4wBkcn0Cz7LThfa71f6VfATEelY0wKX+QTz48ON48J6HMFqUzXmiDYw1NDtXqOvE5xyDanmOqxXr/4pePTmfUCTfuWAvWmMNesr4tp+RRwCdR87aOZArBC1P5ljKcpNqxaAwrLh2SaBt1qucadPY4VQqjyjbhyjTj3RugMl9xu61alCKL5m0yEgxyGymzeN9ab6n0x3LdA/+N7V9It4ARIZkdtCKl8uhRE9LfNwgE2vKOz6AjfoVaSExxFmh4X4nckCBLKUSpjVFkwfpffBGSa/f7QgfhA1wVIOuDGVTVDCpiZj0vi0tToeawPEER/risyCOlPTVpi/qr9K/6b80F4FIlvY7+zklw+Q4mEyhRU6DyQhN0n6nYnSSabTJXTBB30fuv/yViNFN2he5DiYJa+MvIoASysYKAra9FmMW2+wFwk1harbN57tJZE9FC6pNm+Wu955BsszuVxif0QHjWegMA9vNbDANBRruRxsyo6oNc3Z01sy6bjmDtGmEfniSJPsq+zRpKAsJgtYPWzDL38dRFkOjI3h8/Sx+/v0/YnrLOO7YkManrqhjw3agkCdugyEpXiNvS1AQJ2une2a/VfPh8CF+vAusOiVPkzDnwGmtB7UOLtc76Ms28M13lzDQrWLzWBu5nMhp+RrZPsfxUJMA/blzROfAbe02ddvTw3z67Xe+VyX3lyWj9npmcEaH6nPc/moJLa95NhojFEKfSs8btyEU3mdEMNi7TXnA3A+WFEobkVG2nqCU8hG1zaCSYkZnyR0wTiKRjlGrNmjfSfWSiQzi/hgPPhh+ql322OUTgB5HoyNSpXwq1253+qnFWO4mMDaXQES9fupDMrGOskLabGLMdodluDYbRHTQP7qSK89up+a06dZ3FihWoHdXARpz16C4XhKZvmFc/t0fIG71+CajG7vcBHY2SNtPlb/AXYOFCNs3bcHFF38aT3vaCTjjjW/D3Q+sxYIV+2Hpin2Ryfa5kcCuZ80kc9KnZlBvNrFt6ybUKjMyxpY64ukMCDW/8dobMUr29hRYqBXQSGCyLvAZHSc99zgM9pP0UeA6c4+zTUX8D+zfxqKx3qXO0lasUTYdnfWtSYI8mRnlmFGLoQHhrHCtRkO/8WQO6dwQ0ulBpOIik/vEudFudAoqYvJCgV4IidLAFdMYGXXMyZ6ZfgROgEZeY1mXvodajYYtmaeAT+rIG16kftr3183VB3yVLxLhT/kBAgerTFIfKxWODi1yu6r/PknJCQd9g5w9jstJjlWpGijkZ2EJqCQ15X1pZuCmpPFGqFU1VTmWRFnv1XgVJseyhNBdM0bEBYpnJzdmd0VsZ03SSGo9iSUxWRDLz+2/dA7p92T5SxbF5L3APyMPBk4I5MOQz4XYs+oNTfcKW6wEPWVLvHR9ORWG/dAhNLaO6b70SVqXA7Z+Dv4MwnFxks5ARmjST7uW/Ho2x8FgbeV68ONMQuhmESg5FEmU+gbQS+Zx9c/vx523PIKt01lc+vMEfnNHC/kcPVYSO38Xeka/5wPYVDuXk8tpsvvTIG1rezljKI9i+nUtz01Jabnew0C+ie+8tw/FahVbtvWQy1Eb0qYG+tDgkKnAW4mheOVZyLWT4sD2EDHeEe991x5iRMK/Vzd0UJMKq/IlsRBtv8xr0SdxY5nNEdWkfAaEKLdH0T3xMvBtH/Po4KTZZg5A1r+zgdP1Q20AJurGKaQLWTQqLXq7fT0klyeSixYdsW6QJsphVz92+QTgQlyYAEYHekg+KRGlDut2saDc7CXnagmwKR57sEt/yOw+y71R9Lri30+wcL4wjExxCLXyJJOwuJdEY15db02HZJgphyZ+4jEt5LPBkcX4y1/vwV233YEFA6T7JjJgApsqVA+RGqGDwWwS1/76Zhxx+DH44Ac/ii0TFSxYtS9GFq1EKs6r9lr8ulkSSPB3KkY2m0e5XMbWTesxlOnhovPOxBc/fT4qM1M0yJoDRbbUj2uvuQGdahO5jLgQtpPA5gYwXu2i0Wxh9YqFOGi/VZidmRKP9WDsqGyeXmJnn11uEOtHeoSAgwTBZQr3C+FIlQTzdP4qjXP9Y6mExd6NgkGMmCr9TD+SCZqsqMOMGCmmm5SIZLIZ8yvTxkDVfruFRI9q2JYEf75GSt7kviz9zkuIBOpvC8cjkBfKhmOTA81DgYKX7bRazRvhyMiALB3THqlVitQb1UrVB4v5UKlUUTbOtOuGyoSHp02FwL+hKYZ+6JdZWAeJm/T3DUa2oUtqwuTIZoq+WJLByaxCx2Gya4GDgXz53MTZkC1W14L+nj87BVxNFiTY0s8lSZCpnKpBV0leIRs58pkjigVBzgVqDTBSiZs23xIBWZcynMnQGv17Q2NcUpYKEgn/PPI3wSRGDfCSMHpVCL85Hgilf69eAeHz8ZAn0pDRYLB0Bn1DI7jrr9tw/Y9uRWW6hu/fHOFb184xapAh++N5djKe7zEPdQwkjjZEywy1HDKgZ8k93ibteUaeu7/jKIFytYMFfW18832DSEzPYvtOmohHgU/XuCaLZi7kYXspkEyea29U2m7GvdHrbK/rSw25r7WwsmRVCixR/ti96NeFnpB5nCwdymb3k/EoNGFiHoiuCzdWmBMET3TkQxMEx1dS4qV4AYhcMF3IJpq1DlUgI0ikDuslckdNJ1LDF1zwDwTgf/tIHPjyAxNYNDoS5TJP6fZwMNAdanYTyXqjl6AWgGzWKumj+xdttBJZNLpZJJWYRJ2twdEVaDWqaDVrWnErU99kNkwx9v1/Zq5yH156hWl2Euzh6p/9HKv7qeKXccPbqj08NNvGmtkWpts9LFq8EJVOCqPL9sLQ8GJEVOlS1mxVHlWVqQiZbBZxJotyeQqb1t2LlQuz+Pwl78Ufb/kp3v3Os/DCFzwbK5ctRJ08VbXaeGjNOjxwz/1Y2Efs8x5arS5qnS4mydwlGbMm/aTnPRP1al2QBT6DnpXvQ4//3m24rgepFTTvl8IdYLKag8gJCtX58RpszCBIqoQ0YoL300UkkznE6QKz7E1mZKOIud+nzl6WNFCgpyAvb50gf7I31uyf+4IEmbfR4SRO7GTp2lubwFoB9D5a7TZajTorPoQZrKZAVHEg1kChRicWEM0IKqjwnVTQBX3blBWOdf/rJ69ZtUt97F7betl+k7XHWCtCTHasJWDT0oMqPnhe2R/te+u5axNLhzo5SNfw3GA2Oh9MWvWsc98SCT6Pq+o0DVDVgcHWNurVU0iU+uYqevN499IxD+mqM2MwQU9MYPzGnHhCgHdfBpHrJu4WiK51P2bYrpfyeVKhv0Pg7qhIlTMKMjIoTyJUv4dA/cHP44ZHqYFUL8EunjvGW/jFd2/G9rWb8MfH8vj8T6qYmeuhkA/g8nmMPiMamhrAnwfpYSvZT8+jJZZGIHRJpLUbGAExiSwNvJEhQqsWtfHdDw6hsXMOkzPkS6EkVE10zUeDX4uJy+JGKq+gtsvW1rHbxQKz9ui9usJyLZnnYHwdW8OSCIRIiP9daA0sCIDdz16mKCiXuEVa/iCvpV4E/DfBFgcpACjpc1wm9Rqgx5NfSpyL0ay1E512u5BMpVYk48K+PfT6HzxwXnNjlzx28QSgh5f/5IFE/1AmUyzl+qkdT4g4uaqVKzQsRiAiXqa8obMqGIlEBtXusMsQyVin2L+IZ7q3GmW+Qcg+lhZFyKuSdrVuwrqpicudSuOGF+P663+LXL2NxX1pNgPqpFK4a6qL22e6uGHjLI49dF+cePJJqFRJdUCGO3LYhhmn02zru2PbRmx67B4sXZDDFz77Ufzplqtx5htficGBEur1JhsEnfic4zE3M82bTpzOotvq4IZf/w6FZBdzdRppmcKykQiFNPCb39yKf3nT+fjGt3+GwZEhtJrUaJXNguA2g8ylN+vLD28HO7+apJMhfUzql6rrln0O5wymm0cyzcZL6cwQcsURgKbSNcgESTJy2Wx0XC8z84mUR5a/AuWLmQcP5JDeY1tsuLknGPy9BDsiZvnbUmSBlBQIAY+uF107avk0G1UkVPJJz0/9Bpa7IcPrheV+Vn3q+uHntF6jlWq6Piz48CamGn9xyQvZ+J4352xX3QhUX7k5bp2uc0kM9KWM+OhIfubGZz12/eSWTMiydZCqTxZ80iCwr75BnTMkSgrjb3jHOTFTsiRA+6zmBmjvy1zm7RxoIBVKoPyWkAReP6LB03WXQI7VK37Dt4QhDOR6MzpTLnkLPhFziaur6iXAy8P8Y6RlJXbAEvy1jaOcAkME5Lpp0mAcAEOEtMVgfALjFFiiQYY49DnzhRJSmQJ+fc09uPePD2PzXB5fvLKDNespCSDHEn1/jn9iXS1rvHuJnP+lrDv5rHJuXbXs8gmP/Dh5oLY5aYzz9FwL+y3v4hvvG8TMhhk0mknEsSYQQbB0+4MV/kYi5X/omuVBO258n6BxWrMzv0D3FEG+lIxp9t2qHuDJgXxL62Ps/mLyp6/a7b5itIsLOSOnSvUvPBpNQuhJyH7YJNR6PyRsz+I3aYmYrF1xsqT5AGk069SqbKfQS8W9iCbOtaMdD/xulw7+u0ECQMfvsHR0gG8g5nPQKFu2GSWTD6uY6GJKn5EydWLuVpMjQDfmKowCTSZTQr40inplGq1GjYMaedDT4W4eldBZRmvB03bY/v5hrN+wGQ/ecS8OHqWRtRRQRPLSl46ws5nAug7wilOfzyxwl+2SdDGbRjoTYXJiAlvWPYbDD9oT3/n2F3HbLdfhzH95JTKZGBPVFsrNLjJpqa5f/tKTkY8jIZQlksgW+3DdNdchm0zi4MVZTD34AD77oY/jecc9Fy865TX41nd/gcmZukLs6rCtG69N/7I+oW2qbJ7hNg59v67nqgHN5FYIb6Ik4lQOmWw/0tlBxOl+ZvPXa1U06fyyBEdIeK6lorwMCr62AVLgNiIfBXJruxhAzhu1ITwgiR/xPOQONxTA9me6hjRamH7dajZ4zoG5CFo/k6uIBM0eCNARGwhl/eZ5Ei7ZLsIK2FdHOrNcSVH+CBQmwcQzIyS6KiZg6ltbxREA7THB2hRSpUjZeGALfy8bKr0HNnji/rvKn0hhEiABZodNfytDd/x7EJJnoB5Qpr8zDrLf66dz0jUnVZNzIefGECffavLhSoycLDnwyYQ93oKf94L3bQEjacpwGFmrVuW7nonPJQJRh0g8A9dH5RE80egprPbttULvB8cVceRC/ztKhqJ0Dv0LF+HOO8fwq1/cg6l6At/7TRc331FFPidEUnEZDc9POO1J180TpJeeCxK064JVJzydgDvo1CHkE5DE5GwbR+0PfOGcfmx6qMytOdnj5LEi8/MokARwXb7aHtUmndsvrOhnsh+3NKUFJBwTSVAZQTSUgIM/GRCpWRatdTY+Mw2h+SGYGsvaDoYImJSQ5qioJNBaj9z394oXGx/e1ec0crFfENIm4rHeESGGCXRomBLtMskMy813h2OXlgEa+YNkbbSpEIk8TgFT5JdOvvy8odJiosCiJrtk95hoo57oQ7Xbj0JyHN2ezLwvjSzH3MQWtFtVtBsl9sKn6c+ejOTJVQYHO95Wl6b8pdni9Be/uBafPOZJ6It7mNa+GbHlaSjOveNtPOWZx2DliqWoVprI95FZTgPbt21Dp9XCscc9DWe/+bU45aRj+Hkr7S7uGm9gspHETDuBXLKL4xen+L+HHbYfjnoSSfvWcVVPswHWrX0c3/3K5bj15ptx5c+vRaPRRWFwIRavPAD5woBo32nkL1UlFFgd+U/uVgezBR7/VplJpaeoSBDo2DhJfx+nIkSZnMxXZ4tXeiRtlh1U52bQRdvLdHhzkySKh+YQ4sLnUghC3cAhUEaWdp1DGX0GejxxAVgSFMnwJEZtaJBM24aeKOFIIVAaAUwbEo0opkSEXo9koI44x2Q1koLK53OEPt7eROonELP93P5Pg4jrmWtiZfRlqyvM/1yPecQ8g8z5xARwPgdTCfBm0Wrr30o9C5KuneCSAz3/QQUmSIIGaUV6yAzIrrPOI/ZOa7y/h1wGS9p8xeXXjEDRFoCk42KjXSXa65Be5RUoouGem8dYBe0JSSpZRWEtAmdWZKmUckpcUmYSQK0cNUkVLoq337XGll/PknzQ/AIZ/awkYD3/XdIJmuENPT+PF7UqWIOLlqhcvTI/hH6u5EDjEvWA4QXD2LS5hu998y849aX74oZ7C9g+Xcapzyqyioj2EclnfEvOAqoFeGu3yHkzhqhW+5pAOE2+W1Z+jVkBQj8gn4CJqSae+7Q0Lp7K4/zvVrDPATl0aViaeYZYi868+WxP1EvA65mqbOrN8zRA+bz0b0o+xeTHoxL0fqnnb+OITZbn+/TaslArYbu3RPfvhyk4kiS/AVL4CEFRtn+5hjxSW9cftxrNJyLhES93byiPhpOeNhmpxZyItJodRFnK6cjFcvc4dgME4PcoFApaqQqpa65BUjwxeOGA4IhPYtxC/HRS4093F8jNScyAdgulgcWIMnnUq7NsDMQe/bFMspNWgVSilk3bpuLkNt0eSkOjuPb636DZaGGfAZpqpn0t8uZOJrBjronWYAnPPvF4JuNNTIxj59atePbxx+CXv/gWbrjqSxz8Z+pt/HV7Hb/e2saD5SR2tET3PdEEbt3WRrkqnvIvf/nz0axWeXOhzDlbHMbb334+rrrmFgwt2RerD3wKFizbC1GmyKgDV4Y6BUw2edXlcwCUjNdN8TYIU53v6LB/W/UlbFoK3hn2LUjnSizbo4EjMjyIIPsmGrUq34x8rlQ3zOeQXkeJVk7qp9Rh3tR0QiOR9qy2ZLheMEHZ7MnrgGQQWlEzUsNqAe9WptkfcrkiJwfUApCbnT4LEdSUPJSImb1uAd3Yw1Zd+v6qbrzmCueq2CcQ+rg6Ube88Of2javkbTCKbpy8w3vDHv5edda0DOkU8IAVtW6m6l2WJ31uhS+FT6pf1ov1JDHmZyjqYIRAhzRYwFbo1emwnMmP/topCdQ3PuBBGCzv2gLB91bFSUDxZDZmqTunQUWUdCaDrBk7774ylopb80w3vVFhcbWI5ftUK2FRavh2gqxpL/k0DwxuD9jaD7kGLD20AKVSOZUlWqvRSRUJcUxFQrolcmEkkkE67aVSHq12hG9/8248vmYMD45l8LVrqiyjpNHQNlDI+2aESV1IkgxLfcXL9YHWGvAEQDkPYl7Ff+DaO6Rempxq4nXPT+E9p6bx8IMVLmr4rOsakpabnFOa/hcmapz/sGGQl9FKVS9ZjykBTGZn79fPOwgSHJ/hzav0jZtCiYO9b+OoOLoHXftADWEeBY6kqIlKghUBpCDSdoLd11xw6B3OM1ckmew0BU3sRkUyRCfweZc/doMEAMjnyT7XNJ9ArU6KP58Ry6FkHt1oqT1Q7g2h2SUSmlbwcR59IyvQqlfQblJ1mEA6U3BMfxekwhvS7WjCWu3vH8Qjj6zF7377R6zsi0j0JIQ2RgTFRnbtNPDcl7yQ/+ak5x6DX113OX7xk8/hhOMPx0yjhb9sr+OGbR08UiXKYhI5YqKSZIjIdJ02Hq8Aa7oZVFtAvlRCsVTkHhotzkyuhCWrD8aiFfshnevjG42NM5Qh76FF+WLyC+NzUnHTIB6DvK2nLJ7ZBu/SuaLnoyw8QhwRzF9CnC2CJLLMDeDXtBu1hUaj7mSDJrmz6tL64NyjD4KryIBIxmnVgFr36megZIe4ANbTkx1K5X7mTe8gVBlJKp0JmW1OY5HFmIfgYpqKJ1MCW6RbZ9g2CA5Bz9nOm+9Lh31kX5nSwdp864nq380jNakCYF5yoMFPoFKtb+l8tqlaoo1Lp/RREqDfU8XK8idzNdMkSBZogDKot4Do8K2ql/tGLHE9WiEJh8Z967A4EqWa1BhqoORJg1T9SvHBOij97KoEjWW7lwxUkKSGiW3qA2/BI4TufVvGxvoqXO+a49bW0sda0vkEUqChecxlCSB/IRLa82v7J+UnEjJUT8iVkQX1vpGEwk8e5MRH1QFMQtRpkfS7bDaDXN8gfvyztbj95scw2cjhK9c2MT4L5LMSKB3qE8D31o4xOZux2n3gnZ+L+vtXkBSH0vhOnruvJiYaOPulWfzLsyM8dG8FuSwR5BRe10TU3gMnQdo/t/fouDL6b/YvIaTNWoi+uSFrR/X30iby5mTWYrIETRAu6wAa70WKCWs9MMeAkmQ+P/J8zPB3y8xaDvpeFcmwe0LaAZ5UKqoA+orQpqKS9slEDul0gdvPu/qxS7cA7CAEgAOYtovmqpIAyOZJKmTPyjYjmlSigwaymOsOYTAaY60yBZjBhXtidsdjaDXLnARkswVhtHdJe66GEsZCFiNKleSIAQWbCKUifO8nv8BzTnwG+uIEZhXWpAWXTiUxU+1hcMESXHPVd/CMYw/h9zVWaeGxchfbmzSqlUbjJsAUQQ6CPR7hm8lnMNSXRGeqjGu/9zOc9rXvYt1jGzG0aJnCcKI7lyowgFwdu17sLgW2102UM2Hfc+dN0bHoVH9vfXfrMSdTiJIRV/0sfTOHGnI4bDSRIGliMolWs862vgLzy4Zsk7hMQkQbDlXkNpiDCYmOQW44MqkIyO6X0APZ9EQq5iFaw0dJYsSmT9YP5mxf1AKs4qLrQ5tCq4FOizgAQhAzGJf6/+IDYJuMMLHln9r75cNkcvNhZXlXBksaCzqQYoWOiCEJTxMzg8OZs8DrVZNOqvbdkyta4SR7PqFyaJczdNLI6mY/COwtzyVQvmPzmyGLBnszXLKERU65fDrrsfP9pG0Kw9wtIDlonxAW9WlIMelPq0Ttywoo4ZoKahvrB/hYO8Y9IPgs4k4dBiQKtuQeGKgwDGmgZcrnTkx87JxJK0+nycmDBRLWgUIyRCg45/x3WhA4opokKbIniCMdJwn8O2sRCKpALUm+x9SbgeDp4QVDuOl32zGxs46XvPwgXH5jCy8+JsKeSyLMkZQ4aE3bPW1tSWv7uFZFMFjI1p5Piuj+1pMSJAYcYHl7EO37zHQNF51RxMaNFfz+oQ722SdGudLifriTCfPpM+zfJ2TWgjDptAOQuLXnZYzu4oQDnFzPXtt+Dg3zqI9M93MWn2ICxBuCJfzB/dXpugreF22yMnrhICXpVeneI4ZDgpx1EJE7LLUYyeCNnWVjGbUY3O276rF7IACUACgrnb7KbGtpEJjA/m5fs1SXb5Ie5npD7FLGvT+y5y0OItc/ilazinq9wo/NZMk8R5jk4fW2m0eTSj6oqiwNDOL3N9+K8ekKFhTT0hfTAMttw24Xub4+HPm0Q7BhtoHfjjXwu8keNjYkE82m2KcKzXYH1VYX2VwG+y/Loa+8Db/87GU4+znPxUVnvxPr123A0OgC2dzcJmCHT1JMP01B0eMhCo0yg1+nZil0yQ6EVB1rhSObHI22zSCTKfIX9c3Zu58NQWTTtg2Tzi3ZoTZbTfbf1zAcsOANdqXgL5uC9bKFcNTm892jqp6kf+RZx+9dpIC86ZldsR4iE/RqAPOVDyFC+qzZXJF/3qiTCZCMgLbHMHWsRzmxKDv4PJmxiRmLKKzp1pKdzTDguta4Qp6BntmtQ+1tSrU+f4N2ErmAnCekPK3WzdRHn8ypAvwCD9j9EvxNkuUCtL2foK/8t6iWriPtF8+TG+p6cyZKFkiVe2DcMLNWdax7R1jz19sBJ4685me083mwJoFrOCv87bwajLTnpZhuTelj7ePMg5eDc+4qPocj+0rent+jQbT2yE/CiI5CWnOoEEPQhBDIjSGmUimHBJDHCEPzjCSIuyFd2+HRftz7cBn/8eW/MKB1ze3AA493UCqIc6Ctw1DmZ8lWaGJjFbFHpNQV0dJPOwcB7C2VtFXFQsKcna3iC+8rYt/hDjZu7CKXjWVOhjOzCooCawG49aPvRX/PKIDzK1BOgUtYdW/Q9WnvTwyilABrl8stXptZYIZi8p642lf7X/4bJW27e0mTbUEPElLgaAvO0AcjODI/gVFSaVO2mm2xIecTZQnArn3sFgnAwECeSWe2KTYa8+doOw6xg+qk6iWnwFqvD7VOAWRkyjdEj8YEr0K300Sn3WCoOJstIUWjgk3WwjCqHLJfmDJAFl6x1IeN6zfgj3/4M5YMUNUq0jQ62Tz4BmLQ86MNdfx2OonNHbH1zZB/PDmhtWiEaBulUhb7L8kitfk+/Pu73olXPv0Z+PwFF2NiqoyFK/fG0Ohi9si3jVL6fSrJ0/6+8NUUwldzIavMWHLHjoM9DtQONrY+J0PPXaTTOeSyfQx7JZKxynRUfqdHS6tpen0iNVLfn+9Xbp3og1hmZ01pOR+s2+epfN75SyB8Mf2Rykn+zRwMNSERolgnYPubpWgCESc1FGBlGh1LOrkNI1Ua8QWozcOmtbrB03OgU2cPgF4y1kBgUKbv6UoSY1XQvLJMKx/bmP04ac+lc0wld97Mu8g2MHuYGOYQsVGRLW0JOIhXCngn+7MNTNoaPrD7jd7Lnuw1wurfDFZsTTvAWPuuYlDlX9sqfCZwKtJmg1vMBEY+qdMFOhtYUR6IQsc7sqnlsf7XJRuBD75UvUEg0PfhpIJhAux4GxJgfQBXvoAzEBTCn7SO/NwHMoIi2Fc3Djd8SloN1CowyF+eSEyQFJGwZWF8Au4ySPvPXsPbB8tz8QjaXgJDQ/3YPgF89nN/5dkev7uvhzsfbaBU1P0taKuEJM1QoSHIkze8kfOm1W3Qspy/Jg1el/VLxQLl9lGvii+9r4hko4qpWSATiaUzr40AcudP6OR9vu8uAhhh/HvUwRj7Ot7Zkj4rFYxDECQM3K7Stc4qFR5ZrkZA1vJK+HkCNi2QeQts8mP8Fx0zrGsQuqbp9qdX4ufm9qZ4PDCxWN6AthwF0YpjGkG+6x+7RQKQzhdsf+EVRPO3ZbBJUAmFJi06Uod4AJQulruDPKiHuXGtJvoGlzD5r10vo1atsO0p9da9wYmSt/gbD0UJc5gy3QiIM7jip1diKAlkWc7mncZYkkWPj9McrNIqU6N+d7PbweBADgcsyaOx5q/42Bmn45XPeg6++aXvoZsawPJ9DkdpcBESKRpzJH0yc7yTDVO8CTjQW8NU7Xrl5tEhOvreBSGhJon2PPUMETEyky2gUOxHFOXYxY2hXPp7gnAN4jZZGm3u3S6PVqYEQCowCcLszy8DXt354oDB40Fl3K/A0QorM8lPgroQgyQA2cxxNgRy0kAKPPSZbOPrcFLDr0GJQcKIcy1OZKgKodZOt1njc06ohpbVQiBM9jnWP5ucmGWybUaBltzIYmE16q1Rgxa3zbAP1qzY0Iv5CCdazgfAcy/Mf32+yY/xJsLHWiXIaY7vxSu5SRcso1zM3+AR2ZJA8bwM9WAQu2HnFKTT1YQEwDB20A5wXwESIZ/fmcEHvV5+Nd+msB40PW/QZlBGXbBZa5JiLQjnMhOa+ATJk1XxDpkwMyGFuDnq+wRXMgDt+RMr3Dgd+nP5e0VkXEvIEAGTBPphVpQ0eO+BwFlTX8vzAmwBqDpAf0//JepS32AJc400Lvnk3aiVm7jtkSRuv7/JSYDdt+4w2N19dg2kqrSRtkZIJvSBlleF9pXsOvlzLbyluVoHK0fa+Op5Axgfq6LZVsSCNxMHQah0VDZR4QAZUqR+FM7USeZJcauEhDqahNWbkoC5j2XeGYEkVrgolrDJXmZkQD8rJOA7aHItPCF/L1BQdwONun4gFrcLtF3CxYaqBTxxkO6XMGju+hyA3SIByFMHgA6d+U0+17LJSGBg+9fAwMTDt2Q72sFcZwDNboYrQoKFU1EO+cElaNRn0WxUeFBJKp33Y1qDITchq1l8ASRY9Q0M48abfosdW2Ywkk/zFEA3AEQ1szbprU4Sk1YXC/rTeNKyLJpr7sSFrz8Nr3r2C/DzH9+I7MAeEvhLo0z4IuIaE1x07KntgrYPS2VPkLZU/qJF9yYudMggHOuhy2ZvlSa5GtKAo4iSDNWGU1AmuN8+M6sijJHD933EgZ8CDH0+HqzEzHzR+hKkya+rNxP1PRnu1xaCrMRg1KtulPQ8Anmq1lwDPkOanChocNLgL5uTn6PA2v5Ok/8mzuQEO+jQ1MGGN6bRXilPXkTWQdSSPkkTxSxszRfAwdeB5l8+gf1vAMVT8ufSG9/uIDdCm0dvi1Ie78l34nZmLR7dqI3Ux9mA/J0lAfbFlZTr0Wqw5f4lECV6/CUFssn+rCruIZ0C0hE9jp5URwvJm9H4aT1c4wWYH0CYHCgaYHMP9LQISifnU1oz5mZnjoOGChhka5W+rmWFnkUG5lEYg/wN+pZzoORMI6A6IqoG4YA8R/fKfHMnvfoabCT5C9whbbqgQ4PUwtraB/x88vuUVpMOMLLEwQqSYDAR9dgJJSwUsmgnInzik/djamcd926M8dcH2yjmycfCox+hR6ccPhHldpg80CVS1uP2z+H/xn0XcAzilHgEHHMgcPE/92HTBiCdzpAYXhM1G10t18taieqR7da688XQyp/+P47JhKiHsW11DMRtzMw20WormqqLgu9jJ+NUQizNDuH3KefVjH4cqmBIghGMXfEg+xebi+m93WnTfk0Oo2IVz5woa1EEvIFEFLEUMOTJ7g7HbpEAFGjwvcl+qQXQ9hu1J5dY5k8DSfyGkCLzmF4as50BqXZ4PGQbQwv25JujVZ9FvVpGMpXmREIc42zghEGl6hZHdbOmx4VCCVs3b8Xtt/0FywaIse4TAGPMUsVPboH9AzGOXJ4GHr0fH3r9m/DSZz0PV15xIwYW7o0Vex3CA4LcAAuF3hxpy43gpM0pEmyDbgw1vDEYklXs1PZgy0siK4ptB0PilPmmIuTyBXYri+KcJhnSNrHzKhJxldSofI8TiQRN86sx41/MbSSKscMxVZsG6REcr3cWJxRE0GStPp1T8f0Xcx5tHZgLGKSC5+fUf9tMABkERP8lboDexErSIuSBErooJlJfgiWAlJy12zJ2mK5+nCmK+x8HHfJ4J4mPEfoE2vUyNQlCbpM0CZWDpD2j3wHz85BpX73OA2Ctp2k9yICsJP1+4zaY1M5+r1rzwErYDvc79nK3mevEj+li53QbO6damJttolquszlTq1pHs1rnn01MNzE53WSbWPZ2iJVJr8gAKx8VMfAEQSP9ebtWwZR9VuIZ6hrMmdhosHCQOjnYfj7ELafdeATaFnDDqsLHeCc8g17cfap9fG/rq9pyDaNOzRGgPZSsemtnu36EDnjlgeoN/QRBZwrkR/4yrByoErxDYWgd7B0ks/kMkuksJwGbNk7h3i0xbnuwhWJB2nXOICngbrgOCf/AB37fPPBr1Us2vQOoS+xsHgf7ZCTYI+B1z0vgtU+PsOFxMk5Tq3QN/EJ9UKMfZ/OvTHyG243QKiRjOrebx5oYyrTx6TfkccV5RVzwkjRqczSQLXATVSWNPqG4/dmUPybHyvXnPcwsy9UIy21aGujlnCjxVOcCpEjFQQiooSUqH+Z2oY0ZJ3vZlJgLMZJGyVo6xu9/j13+2C1UAI6PqbGnRTia5mkCBfqJYVYZGDGIgj4x88udYQz0JnkboECWLQwjP7AElentaNZmkS8NIpPvQ3mKesfOZ0yDgtnjmke5VMSJOMI1V12Df3rxs5Gh99WjBKGHFgUhJLBgMMaKArDm93/Be772VVx/3XUsYRxdug+ymQLfNARxGTHGaef1BuWf0edzrljsusEL2khrDu5jPa6Y8Eh/zlficZpkLVkd76tVmZoo9dpCumNWPW/+Ztyhfc1UAvU6yfzk5uTxmq4dIgN9tN+im5Zs7vQcXN1za0Slhb22chFY4C6wISUJqkwwPgH/3rTNnG/pe1bLYPEK4O6kOuHJ549jMvCQAVDkBCh9W/JqsJn1afRSBT+lnTc1c3bzkj9veG4VtJZS5k3CLHIf7EN1gK1T+TdB/0o+Mv4DXztz+3M7+bxKSkhNnuRo19cyB+OqMO+EZsBXOmjVmxgqpHD4shh7jAL7Lo+x18IIgwWq9uX90VLbPtPFxFwPa7c18dCGNu5dX8eOCaCvP8uPa7UUeVCzHS+Jlc9A10paPGq76pA3zzkIURDTa88nJz6xty0KF4mdmkgzy15Z4tbiUha5yBOl8refmfGLjOW2boN+IzaRwscwjpCa2XDLTp1wOFFUaSEPwdINRySE/pqwARUFC0cY9GghBzD1wJcAawWEto84ORDMnN47j+4u5PDpzz2Ic84+AN3UEJBq4yn7kDrAetJaMwd6UkMXXUKmyKDN7pDlYq1LQR3475T0a8CAG8yVTGB2tokLXp/DA+vaWLM9iUWjKR56Jqoe2XP50/AgJGrvGd/ISIDgYUPTs120ak287ukxznl+jFJcw9TkNE49pg93rM/gZ3/pYOFgAlTo87l1/B5TcWkRYQOR9PNQYJdcTNEg3quUxEuXg9BSHQBm93fX0CZL+JSTIiZkPgcVzwA1DOKtc/cgAe4WCUCanJp026ANlfSanrBEJjW0EG0GtCc5Gfkn0e2g3i2g0i6gEM2IDKwHDC7YE+WprWg15ri3nSuUUC9PsqzMHLEsEze8SDZkCpCiBvjDH/6E6ckGBvMxNlRafMYXDGWwOAdsuO2v+MDnvoCbrr+Jx6gOL9wTw9kiQ+0USOlw/foAajRZFC9eGkjCPyAXvHTg/iUSO4GUdXaBZspmeZrJ5HgeAc/FpumFPIiIMl2C0Ol7qwiUBMPwnrwnenwUAQ3KWHSDp79VvyDfKuBKSG807axLdm9mPiTht6sncL2Hu+1Gt+spRiT8GvQ3Ke3LMeuaBAME/SjknBTyj7gL0rmJEWWyHPjrlRlOPogcKOeR1AAddJBBl+YWqM2sk9Ipg93IZGE1JT4JKq2jDdZcDh0UbwapKks12Zzr5WuFr9Isq064faPf+yBvyYM5oUnyw8HKEQF4BXACQvLRymQDT14Z4+QjC3jGIRmeDREMKPybY7/l9h21S4AtO1u45o9z+PYNcxgrZzDQl+VzxyQqbrJaj9lL0gyMN3Kf9HONzKetMi0bXf9/XhstsEJ2C95aB1qpOtWCDv4xIz7u9asrkCzAYC8Qzolr3dmoXT1SGgjpWrt+NSe54jIp5EAbkW09E32cWWnL4ufmtlxHbQHxPmGDjwLmvAUs9RpJUsuNgo0iKILAxEgUi/jM5x7A28/dH6nEQh5qduS+EcplStC9ZbK1NQwBMoa/kYHpMFKw5V6eF6T3TtDepO87vN6Ex9TrNfCFd2Xw/HfXMDObRrHYY7USIZ8kt/PFeg+JjrUjyHwNaLaArVuBg1ckcP6ZeRy1VwczMxVMNnroxll2bz1weYzv3eJNfqQFYO0if7U42eT9SROZ0KnVuEN8DwWTExmFCPYnBDwVHijm1UJc+XMSqGsu8iZZuwVsvjslACTJNG0rLcA2LVTO+qkvXXeELrrIERGvOEg46zAdBALMtQdRiud0WEwD+b5RxJkCOq0KanPjyBf72Fxnbnoba0Ntg3I3jGO/UmXbQ1//MDZsWIs7/vwXrH7607CzEWOPRUls+NMf8W9f+yZuuOZ6NNoJDC9awYQ7JoOxbl70vIJUBL1N7qFLD4urJ4bxjWkv/UnR2tKYXYGujBgkCoQuW+GmM8RnkE3bO/nRYhfPbpIqsY2vMz8S2Jc2Xe6nMREHqFXp3JpPqPTrpfpSkxTdgLjloONRLVDJ+zTCn9V80o/jikI3YkJb+L2w3bBUGWSrzO+XbUSlqjNIWjwLzMLYe9hnC/1I0TUjr4J2naWGKdL88w6tFVLcz+OVZdqJSseCcbN8RXgzkfM7zxGQZ4qHfusGwasWO+jUOqWAEqS4utUNSAKWzkQ3oyCdiCgSKx3NGzD6GWVxUC5t1tRHT6A+W8MHXlzEaf9EJk3ynuh5KT+2KsgBGPZcQRuBXmnpaIQzXziEU44p4h1f3Y7b1yfQX4zQZgKh/Y1HKKxit0DruCmc+Mhm7l7UUA0u4rSJZqiAQxZk/TjUySVBvr/tEwWtXp3SxT6fJSOWTFsS5w2urG1B+ZvMn9fAbERKDSCumtYfWWZN1jNCOtYAxPwT4tXY3AKSAJuhjiUmwgcycg5fW+3b0z3GhlQUSjs0nCyFUn8Bl132CN79tiQyyYXIpts4aFUKc1UJ0LyqdM1ZsigIS+D4o06bliyYk6bnoNhciyBhUL8Teli51sGS4Qa+8I4MXvGROrJ755FI0kRSgtb1dGjiL/dlgt/7zskeEo0Gzj05hzeeRByUOnZMUgswQhQpLI8kitmILN3lvHDhouckbHO4Ct8nxWaVLYPDfCuIycPU9tRx8F4tJPexJO4KmSjiYYOoqFgivxNRaYRowe5z7BbJDIEx1oalwlkYwVJl0PAXg/s5MBkrlFm+agBCk98SCZTbg6i0aC6AaP5pOmDfyCp0yDSmXUOjMot8cZClcHY4GpJCXAY/0msQw5w2meuv/TX26UsiueFOfOy003DGC1+Oa6++Hn0jS7BkxV5Ix2Sda5PX5LlEMpQKSEPySuw6Zv07JiWKiY5oiaUiEyKeBhFdtNSSKBRLDIPzBD42YukIocaRAbViMwhRjXnEGlMgSh4jnOihXqtI716tRen9M7mRoVJpFbB0jKFaYdjy43W3o8cy7G+vyQiD9PG5wuTevnACul0avSEcAZ76Ra6IzDcwyY59dqrAZWOmvyPegEgEu9xSofVBREVCc9SkHKBWDZuIdNBK5PzwGD3HvFZstKyqSWQtWRvJy9Wc5E2RJ+W3KdT8BPa8Vl7umvn92HEuTLZk0wLFVVAdD538SZ3d1DmReRK9HqZnqjj35DROf06RH9Oi5E6Z8tTOka9gxL1+0c/si2VQXaDe7GDRSISvvH0R9hqpolprMUoiI4al/WJkPg83q3OfWglbQ8pxWDRBYthWTYcUOPFucAGS5IBy1z4JTpZeD157bnNXtrq1z0jLHRDxzMdeAQRrYvPzMT9G1wEdTBozXoJeXrkPtKWhfgFsYS39L32PXnlEry/3sk4bdNbC4cRCuufJhtpPT+TPzX9LPhxp5IsFfPqyB7Fj8048uj3CgxuTKOXV194pUEx7Pz+zs+DuSHlmsBQ0XfykQP/Hsq4UQSE+wEwXxxyWwHtOTWHtYzVksmkZLGUDdlgFQHNBaP2ksH5zCwctbOGn78/i7Je00WhUMVOh+QOkQDLpobxekcxEW+SBotI+U8ToJD9pC6qrpS4MIwLyWuGJcNr+N3dBrmoCfSYlCkRQ6spsEUaQVI4oRYy3UCYLcr6kXCoLYmQowu5w7BYJAGUAdE1amgBwlezcrzwZkDI+usGY0U35ppJ7aPHKusih0h4VnSgthlYLgwtXqra0jsrcBMNxuUI/k8hYVmVbv0KAodUOra3S4Ah+/5ubcPZZ78WZL30Vfn3d7zG4aAUWkT9/TDbEnkzDgZ/eky6y0NHKGLE2iEXIfB2Gf+0GkFe1wTHyL9KrZrN5ZLI5YeUq5Vw2wAS7fvHmaJAhE89EJiaWv8K6b7F0Rppg9RoRdfRGoxuGB/ToZ1BVgTipirkSZ/JE2NOEQKpbGvlLSAl9tTjJAv9bmOf0MyLrceDvttgQiCVr5PKWoI1Inp9+xyxecgtkEqEQ/7h66RGBSSB5UgDQzc02z626Xn/auOg5BLFJEALgWi7h+Q+GjWgrQoL2EzZclYgJU9jZ4wQulPY0vb/1aVd42A/S8e0X0zP7lgBVhephbqP9KKmjFkinzbyRHOr4p8NzbgIfkS+tJ/9fdAD+5qDXjqMEqo0eSrkEXnt8HtUKSShpU5a1oZCFtjNUpaFtG5EcknrAKwYIYbFkRZjpXiPJSWQgX/XnQpAAJzC08+7gf/EV8J8u+KTOsc8OnTcRwO+hyc/fOOQpp4KDtw0L5LkWGryUa5FOpxDFFng9MZj5B6EBz7zGgw9MkkyIXTXLc20UMT05cQzofk3HiPIFXHzJQ5iZmMWjExEe3ZxAMaftTUUzff7o9yWHVrn/9YHX9gO/N5rDpRIvzddAE8jxyTreemoGzzm0hy1bu8iSbEST3mSUYMRv22QPtXIDH3hZEj88P429FjcxPk6qHnI6VQ6TJkMpYtn3Elg4mEJKzbE4aTIOKSN3pEhRx8bABVFaGC62u3aPe+9O9aTJg0uYe7K2eI/ya02Qm8BHwWSWId8G//AB+L9ztNIa+CUBkM4rHUKqcYxuhs1TLLUhirr5wDOkyzdoF9PNYdQ71P/sotWoIpXKIlcaQaMygXaTfAFmMDiy2FUo4sInr+UIKgrTUsWWLw5g+84ZfO/yH6E0MIKlK/ZCFOU1sEiwZYKMjRnWHiq3EpRPIC0GRQWUKWxWmbz38lQ/QR9kXoDwG7KZHCcAEZsYGe9FNiSunG1crepifV9s/iQ4roo0WNUqZUUdjEkhZDvRzQpiYJWpSQIpCIgqW+WGVMlzT0IrfTYDqksgZqhfgwPJ98jGl3/WRqU6i4mdOzG+cwwz05Nc5VO1RpC3Vb7cZ2fyjyANrUadz086nWduA5k78ZwH2szivPvcXUToRiU/F961dRzYrAZSNg7YBw7zT7BpYrYCuVrRtpCeRt3QLBiEY009cZU+C7tOWpLBiZOeFzZnEtWEJErSNuENrS2JFH3GRKeO2En9/ic3l5xTGjxFicXC/iSiRAdtGrvs3pMhTy02dmE1jXoNSBJjyYCgAAKzesminRxLgumQgO0TYLsW9jPzOfDIla5bn6nJe3fjgC3OBpM8gzaCXAuZjcHIjzqIcptNq2JxWaD7jtZaB1Gqy3LJdjuBuTIN0klgZpYeEXOCbjJBCUSCEhiS4NQ5DgmweyycXWDEU+87QO+XK+44g/ddcD9mxyu4f1uEjTuTKHASECarlnAELYAnJCLy3ggilystSKNdG+UWmMGO9cA1alRrdXz8rDwK3Trm5qTFQQXF9FwC6ze2cfzeHVx5fhZnnZzCbLmBck0UJWHF7zwM9L3l05L0tlrK5teAbckHzSqRiYGSAFvuKPeJjuvt0Ahx4T2JYZkgk5ZseoQN/ov3Kfl7SyqcF0fH82ykPYPd5tg9EgDujQv7nxBtcaqyMZ5+M3dsWd6A+Vb2Sm+1fCUYeK45JBUx3SDtDoYW78PKgE6zivLUBBvKlAbILrjhyDWMJuh7cRAx40Yx+ocXYenKfdhC1/pT3FlLqQzI5EHqNGbUMYHhtcetZhuy2Em6SHA39e4jnuAnRRhVxmlkcyXkcuReSLJF6uurTS7LXAL4k30QMI/NbiiDVPhqlak7SqNecz77DM9TpR0JiiJArq905GayTLzr37tWrOxVwAG/pYmCTSVURKBN0/raoAK+XJ7GzMQOHLDncrzu1Ofgtac+B0cctAq9Zhk7xrag1WggHQudxWDpdpP+njaCJpMdY/Jx6LbQrFfF35vmGCTTrO3ljJ/0/0kye7KxuHoNXUKkz26Byhaeg6TnV5zhWN1wYQSzdtxhUKemqToNUWFbayvYZDjWK4vmWTZBQVgIbpJzRyhAkwcwEUP7CW/z/+mwHr5lMIYKsVKDURtCdxShsX9T0sccEs92Z+a+XiVBO0QaFjoH6sfWvwn4BXpPWaJgbTxfUWugDQa5OLpBkFjoq7vrJPp85VXoeGIj3NpUSonB0qZiBViKkLUUKhVgfLKH4WIKxx6cxSlHp/G0/ZNIttrYOUF8gjQHdZP/uT1I+/KiZLD36QMiTw9Ux0EJvjJR0PpbFJjzuQyavRjnvf9+VGZquHNThInZJLKxKi5c4uf9QZzkT3Bz+bf1+XU4kdxBfs6FJB3KfwkmItLkwFqjiyWDDXzirDQmdjaBXgabNvWQrrfw+X+J8PW3Z7FsqImJqZZMVjWUxapqS6b1EhNvJZ8FsukE6g014jF7aUaYlENiNsRq4mNfdm29sMSKNL2H1eVP8lNBba2Vxo8wKSAne+aLrMmgyQJFWBTMAti1j2h3aQGQ8o+VN5wA2F3unaGYDU6BhzNZgWupUhEjUz+SlALiXGsEfdF2JJNUUTVR7FuAfGkh6uVxRJk+VMtzGBhZgtmpMa+f5X62Bm5dgfysdNNYYRd6b1M1YdUBE6aUqW8kJoUfJTEQkx5CLsgj3/rSQnQT+RIlAdmYWP2xG0HLPv1seiEjVQVxkKpQzg5VL20+NwLliimJIA9aiSm8RoGT1Q/KeGdZIMsEZWaAfD5BJWSKl2TV8h6tL6wSQq4cRTVAfXo7+wYhS5YubP+J8e1YvmgEl378fTjpOccim5UlS5/lkcc24gc/uhLf/f6V2LhlKwaGRnhjoql+TMpikl0XucIgnz9CA9qNikCczOOg5IXeZheI+4CI2iSauASjau16GnnIpEV8BFIv29x05c2Deh3XwU2l9MHJoFgZ1iTT72SaorhZCrdAKhmXZphUSc8rIQSyqui/1AZoodpwC29eAPxvHc56XXrdSWq1sCeDDFCSt6/visi3AfnTzqX0+H0gt34rSyUDBrslWsyfYYKWSxfkMUwc9TWL+Lmr4Y1LxIyQ6JngXLKZq5vLiezZdYgPs7z8jUHBn5N65/lB+4WMKp6r9tCoJXDwqhRe/ZwinvWkDEb67F0CG7a28dWrK/j2L+soFmOkUpIwCWKn11nHdzNwpmRF5gtyW823J5K0RXcN5VMZYlIIavlcGuW5Jj544b245JIn4fbHUzhuP0JrOrwHymUJevl6Mi1Zsp/LHAyD1D1sbriKtGT8aG0j2PL44NkOTjoqhX99QQYf/14DZ76gi/e8Iovh/i6PFqbn0tzcv35AAJX7QKWtvQRyaaCY6aFpQ6B0bK/B9Ywh6UhzWj4sg3YeBt79UlJCh+zzXihIjrQlzeocpvrQhED4Fn4ducBvyWYw/nh3OHYLBCCNmJnNzU4CTUHDbe26pW+mMpZNiyRQWgFyTQ0F6KHRzaPa6WNnQHMtW7DiQHSpL90sozw3yZByoTSofWqt2XURii5W4NnQPpYNJxj606qfq/+wZ2lwnyfpUN+amOzcRzTpjlrIMlExGbGCIJ/vl3kFNpwrmOBHvWHmF9As8mBgiEdHjHmtSYuy/ZnNnUox36HdIc6DcgW0j2+wtZj2KcqgSZfNXLfMnPX8vNqk/98jDgDzB8S1jzkB9HMiJqrMcmp6Ck854kD85vrv4sWnHM8bZr3RRr3e5nkJ++69Ahd+4Gz88Xc/xXvOPR1oz2FicoKTIFZ76ES5OF1ilIDmE5CzI3MEaMKXBim6rt1UnxBCDfkhuFGTslAwZHuXeZyHKg1rvoYdXondFvC0orTXsCmKbtMSRYBB5o70ZkZWKumUtdVBgjYtbaMwWkDnj+D/Hrk2tlGrewTg//3wLpPuf7pNfi3iZbBToCIAfG3VttnY7kwANMSHfm620ZpTCDPbJyrsjWBTAk0Xr0mDR6l0H7apcrqN2XoWKaA9Tt0wTNJptrx8P1kbx8YEK19A4Xe5B2kdp5gHQUyGnTMRVi2O8dlzSvjJR0bw8uMzGMh3+VxXqvTVwtIR4KNnDeKz7+xjYyWSFXs0Us6pjQp2kkDlKCmk6McbWzLq5ggQKkBGXykuePLFLHZMJXDRRXej2QP+/JiaCvFlC+ck2GGcqPnXWJIpJUob2jWPMeIRPnMfpfdHJltz5TbOOKmHn16YwCVnxSimW5icIZmw9PodT8Yq8SAh8Twb+Te1VEpZgvod7uMmQxoSJvW5BGMZJubtzkOJJkmG+RksOdTBWDIASAcJmTRXRz/TUmRJtLaTiHfA3AOCIpX0O+/YxZOB3SIBID4GBX5CjWqtQMbDN48EKO5TawNL1pKyuDmN9JJAM36Za49wlUOwG/WdioPLketbiEZtCo3aLGq1OoYWreYK2npHJp3jARLODczepMF/WnFw1smkBNdPNl9xJ1Ni0pGyjRUCc1VoIoFioR+FPHnXa8LhnPKUrc9SljYTiFghQeMszdFMUQLhF3R46BH9HasCdAgP/b7ZqIlrno3X1arVJrtxJs3DfFTWx8NhtIempD/uhPNrNNDtNLRatr1Y2gmsKSdymHqyVaplrF6+ED/9/uexYtkoKlVJtMKBLY1mB/V6E6OjA7j4w+dyovDS5z8DU+NbMTc3w/3IOM6x7LHrFAWUiERIRqT2sAmACXTTgwrPO/sUuVa2QTlHEIWcA+KW+971oyUwGTlNzJzm7aXOiYytSk3z7qKdN/sRFYZK/TT6CVSpZDuF4iUIU1Cmf0uCVaOb4f91j5pHAdFWDr9vSTrEXpleh5JDUltIa4fehyXcksTMtwY27ZafcSD/9r14MZ1ytT/3+aUiFgdKmz1gGb5v7/nqXwOLIz2GNrza56dbj7lA9jTSm+cxvgFCJiOkE5ipxMhFWbzvVSX87EMDeMFTRU1TrZM3RYiAURGSwOxcEy87voDzTy9g+3gH6Zjo7Wo17KpyDTz6umbd65Akvkc0cHJSE/AU6K9pYE+7i/7+LB5Z18RnP3EPr5171iV5cp+8hJdaWjIh69UmJJKJkQV9/ZnC/mKA5WckuASEXEIVLSReUrdHUr4Ojjuki5mZFurtCDGZhNgraBXNAdQ8NXSCon8fkucSWkBKgGZTrjcXMq795r1BTEViaic6xFbcpJs6ZVRVYVLw6L5k5N2ESSaFr+XWjI2G1tZuKmKidI8LBN7SenE3kU7hiPK8XH9XPHaPBID6001KAoQDQEQkiYPqSkescasM3I1gjFc6QmIKjc3tMQJQ7YgrHPcpuymMLNkf7UYV3VYVtfIssvkhFPoWodWk6ljdr5Q0ZCRBoyPaYBnR65uDdyBj0WrH7bwcTOV7IvJR8kJf9DOWA5GuPRkz3C32myKfs+l+pp22z2VcIiHpSS/Tbia2CWbGrfcPZwU+j+UV2D/czJ0DnUMKlHSnTNt57BqW5EmSJJ/TvLc7aDXrHKjE5pcG/MgXkQTb9Tl8/pMfwIKRfg7+1OPntkkSyKSlJ8v/jmj6YBu1WgMHHbAPvvftz+Cqn/4Hjjx0H4xvWcfnO0pn0KbxxI05lQ/SWiAWr82yz6Cb6uexw9KflN6/g5JMex6QoeaRqmwRuqCj5C0dlsODoIJDVpmXLvEaUPRBqt0ANXDJmp8BIJP5hLsgg5Ko4pdplja1j9CUBo0v/X89XHvCtmc/MpZaDBT4GXHozn8fTE51Vb8kgcL4N7Klo965Hr9XuRj5TLXZ9kaM1s5/ZIYvhsz4Xq9zBgyvhwU99yNLrvXudNdanaGB9wABAABJREFUK2CFllkhk06h0kxheiaJ5x+ZwQ/PJw07kSC73P826S/9YS6bRLEQu/5zOk6gWm3iX19WwnOOjjA5o4Y+iUgGYLEcUHhDQgLWdlTAWGREgImCggxQ4ipSZrkQzC0gZKKTwMiCftz6lyou/+aDaCQiPLCB+umCbvpVp6fLJTdWlfu169fvE8iChgBQ+5SVR5SEBAVLL4VKgwjWZJnupbJ2n4SIhtsdQiKMrgUiCfblqIgKyLjahjB9vkj7CIBSJC2wJPbsHOUI2LAyHfMbmiR1mTTo25T0e5baGtjAczhsH5M32+32MgkkhqN2c9HK9kE0hSaESXa5Y7dJAGi/oP2OUABjhMsi1sXBBb7KagyGU9hNbirTd0qnibT+hAIww5zZpw30ja5Grn8BanM70GqWWQ43sGAPJh8SHG+Bl56eEg7vEijtBdvkufJ3QzmUmKJMZHFOU2kX9zwTLmBm0ln0lQbZ054qQurzmt5XvANkxKhFDlr4BMNxAHbugGy+r2MvZXKeMPgV3dXvqbpr1is6Uks5BSb54jdOgd07AzLUqhWiIOsafFTiJtJEqR5lC5ZeMhEB7XeUwMTpGJM7xvCvZ70OzznhaFRrTbZDpetLVrTVZhd3rm/za2XT5sRIcr8I9UaTEYHnPvtY3HT9j/DJSz+AYr6Lie3b2AufSJziNSAwqUgU20A8gERcQJLUCYFcyqpxcSBTWZp1Fx2T3wx+dHNxbn+edBXpCGOzGbWqw/VXA897f651QzMoXFUVXO0r854Jd8QJMZa9kgLpM7abLVRr/4MEgD+qZzCYdY64MDbUsVHmM9C1ZqWGXn9BLdS4yRQduhs7fkow7tcFeX8H+OTAOSh6HoWTd/FTGtlXUBIJ6FaRB60L9XRwHysg4skPjewnbPxmJ4Wd0wnsvSiBr56bxiffFGHFCLWfBKMi8IAg5mwmiWw2hVvumMJ3r96hfWMvbyBE7ZKz+zAy3EWzlWK5rPWZOfkmCW6wBqzaV+aafA71zleLfCEE0l7CwGWS4WlCIRYsHsJ3fz6Bm27ciNl2Cuu3ExIg3ieeJPEEToCaStkgo7AhacmtnVOXg3kywTyS3Dzkxl3TYIKqvb67Dgrda0vE0A9OANyeJOQ9JhHz1FL/CoaMsnmUIbvqnsg4XDhAyxwkDVGwe6srz0VkYFtz4XuWwWoyEphxwC6yvW5vVbPVOSgTDS864sw71Ppz1zx2mwSAKv8WDU7RMZTWb+Pwy6xaWqQyf9uGbkj6LsYbDHEpI5+zawC19iDa3axsepyRx1i06nA0KjNo1iZQm51EoUgogCgCDPalxWr2mmFqaMGFB04EZi4CX3ad775sXMKSZ//+ZAql0iDyWZKp0ThhUwAIiY4WOm1GrkoltEAn8VH7whQR/N5aotu3zFcONZsxSLLbEqMfCyyaPHAywpC1/D0zvG1AkQ1lYd4CuRlKkO91FSpm8pjo+ok3QXI1CfwStOgzkcnI9NR27L3XMnzgvLewNShxHKgfTC24iXIbb/rSLM78jw7e8MUGfnVnE+k0IQLU7+u5wM7tgl4X7zz3zfjNdd/GK194EKa2P4Cpia2cYNDsA8HR9dykF9BsZkZ+TMHgYH7nv++laTba1Fv0SnBRAEVloFZJmC+DWNnqQghexyMqNsLaGtiOTKkBVB6vsjsbg6xJgARkUQQQGkBrh0a5/o8O+7zzGPniy0CvS4kH9/7Vj0D4CCYB1S+bK2G2xywP1IqM20WG2gsC9sT7xZAD8zCQRF3XKk/3VTY7X7LALz5I2Livr9We7f6U2FtXm42QyDOCksReEttnIhQLET70yjR+cF4WzzgkxT3+eksGKzGJDD3kszHWbizjzIsewmkfG8M5n5/Auz77KA/KYWJdkkyUulg+nMDF/1pEudpEnE4rchD05tWS2EkFgxHD7POhbUAZGxwM2iNPE1YKEKeBXjOBgQVD+ORlj2HtY7MYK6cwOUuJslTrNujIzqNxjux9eHDU246H65X/wtQDjvCqBFat1G18sucv+CSZ0QMj1VkSEoI7+t+BEvGWlL/E97UlCkHgtiaK3lNmaCYFk/gIOASD9yz1iWCegD5HQl5PCjK/1qiwYbmhcqMkVOg66vXS3V5iYa/T3juB3uLxNfcFjOBd79gtEoBms8VOZxTrqA1E8JENsyEpXpeHd8j8bUoA4kxaK381u+BKTIg6suHKz2k0LPkCpBKkW6cKsobS8CoUhpaiMrWZ+QA0KXDBsv1Ur6rVvwZn632Jb3tPtNO8QYrrHWuiGUrTDVLJcryftcn+M418XiV9yVgIVrpxyg0lU/xSsciG+K1zj2s+xCfj7hWOtY1Wp+25caz8P7KpUt+fR8fymlfwz1nVind+t0eBXeB6+TuRh7E0jBEHNf7RIEdByab+wU3xUzJgu8F9a9KvpzoVfO3Ll2B4oCC+7AyVShvngz+oYU25gOWrM1gzHeHcy7s47bIKHtjQ4kqH9kl6izFlC5TA1epYtXIZLrn4HfjWVy/Awfsvw/ZtW9DuJpFJZ7gyB7JIZEfZq9x6xQbNBsR13XA0ISByZDAJzssEtYviYFRPTOM/DTZMyz8d8qTJm7OSpeehhMDmBbvKXxwRmXxn8k7Z0TQRkPNM12zz9ln/5v+bh7eBUHzDBvzwMpO11O1RkinVPiWF5hppCJyhW7JmDUESoxsm+elGPq8ic8lBMLrbvRMLXXJRTBXhVA42e8A060G/2Exx5JrIOeaZD5oM0MS7yUoKnV6Et5wc4xfnxXj9CWKcRX1+08fTfAVSojTaPXzuO+vwwnMew6/vjtE30o899xrCj25q4qs/3ox8PmaiKlXFRJI7+clZvOEFOWwaayGmgKzB3twADeaXzynInwRst/jm8YQYUVRXUJs+SJ+RuWq5AXzoow9ykr1xIol6i1xJVeKo19ZLgTUKO+Kkb026dewAK0+ulFMpj5X1a2Q+88gQTpWXEKp/ieNCheOxLbkU3v7CIbEDNm8Cj4J5bhe/NifMRqKVN8YokJMXSkEoBYQU6ky81TWScAibnzXiEi/nA6JIXIJ1VPRcyW4iUUAvMdxDr2+k1EwCF/6jBfC/fRAjloI/8QC6HdtkbZOWG4zJLrQwgslu0nsjiSA9i2fjija/h3JnFK12GklQFSs944V7PAn1agWN2gRmZnYgm+tH/9By5gLMq5jUOMLBvn6nk6zeVVR+iqAxprP5EgqFAa6AW42mjNpVGNhVQ2Z7qjepye54UyNYkIfjUH8/kg1YWdM8EteSAWbS+k28SRyHDo3KVcBVR2DRY0TuqIQaCoKkKqB+nxrRiF2v2PEy6UvJfQxLs1OfjPW1xMDse80ueHpsCz528Qdx3NOOQK3eYvMZ2sgzcQpfv7GGmx+PsXxVhNRAB0v2TGDlvhncvj2Nl366jo9+d459yklHLExzaQs0mi3U6w08+1nH4qZf/xCfvfQ8lHId7BjbyglIlBtEIj2kA3YCL39XLRlJyU+QNPKfbBcByzmAMg3OdJtd4JPvg9p8qJoTwyAh89dMGVKaDDg7YDVd4orH9dptXFkX03MyqOl/clhFbWgVnSNOryjImxOhtq2UKiK+D5wMGPKhJlk2KEuhV8G0gxdz9rwi0/XNGEvM9e8UYraqzFWwer0cgG1VqcLY7uJadZhIMILUbJG9bQ/HH5TEj94R4z2nJDBc6KBSk4SeSa3tDsP9uWyEG/8wjpee+zAu+X4FycEhLFycRZLMkdpNLFoyhM9cvgOPra9wa4B6ypQEUCvrvNOKePK+CcxWkrymbQ0YcZd7+mZAZMFSW01sAe5aF7ZuNPgb1KnM/1Ixi20TKXzogvuRTifwyFat3I3pb1JKNfsx4qRwUfScW7B3Scl8i2xb0zaDxPEX7BTrPeirf7mHxHVVE4Oe35+9L0APpQJtIHpfWeDXct3UIMI9spaSRy242DGyKI/SlhNDyZjK/TkhCDkB0Hknri1lSgLtzEjiq0mW8FyjXiKRIXFIq5FLoHfhLtsD2G0SAIopIh8y0oif6GW6eemRCwFHMmu9bnpj0eZBwdIbidCiSGOmOYJUkqB4gpoaGBhcjr4FKzE3uQnt5jTKs9NYuGxfMYxWeNL8yKXKEw2yTMKjTFLn2WtAZtiJWd5JpDNF5EtDSKcLYvZC5j5p0hJT309Ib8ZSNSc/kV219caTKsvc4SgJEC2/3OhuZKlCZf4c0U3XQZeGEeloVQvQQlBU7TK3CJTvQI5brZb4ZNPrMnohvX3hAJgNcFgV0sYgSIBN0CPEZGr7Njz/lJPwtre+noM2VfF0w5IpyMMbGvjKDV0sWxUjkemg1ugw4hOVethr/xiL98rj67f38MKPzOCXf6pKXzajbQHqW0cRag1KaoC3nPVq3PLrr+FdbzkZjeoUJmsDiLL9TgbEUtDA9N0H8QAKNQ/3oOL0fVxrlxga4CVoHlHQ5Io9ygOoW3ZkPU9qb6rWyMIN8BU2j1IOHiuJg6AD/LhEFw2dKPnfPcJerxGobKOVzVPNh8JZEarPNrdCDuBBzmtwreUyPlBbievvR6v0wgqRn8sMep6QXLtxyuqlYGvaPdZu8yBQskN0L4GdE0kM5hL46Guz+MqZEfZb0kWlTl70wncglj3d91TRr1lXxdkfeRxv/NhOPDZXwJI9B5DOJdBsif0yBfuYEopoEB/43Fod1iXJPX3mXNTBx98ygCQjeEIYZLmhGu54ZrwSA5W47DoFdp86/pJIFE0VIxMrhdE+NFzC7/7YwOe++Chy/Sk8tg3IZEzVomuWCyG7SJ4g6VeBn03ibK/NatiGLeljHWLklAtmuuY2WK+YCTgEbuK1JcJdSgCSnPwLwVLJlgrlOzMs+5kVWG3q1cuANE6klSBoRZXUdkZkNUfGRLDq9Vzz5mlFlbQO+J6kaym+EDq6QizV+E8v/AcC8L96MBCp8D9t+rYZ2JQ+c7jigy4+zZwPNnO6icwRTOx85Xd8cyV6mG0PodnOcCtA9j2qQI9g6Vxtbgsq1XGkUhksWrYfms2aI/RR1eCINlrZ2+jYXjCWk34uzP4B5LjPH0nFrxCYDe4RaNTYrh7ml8UtGXPEiYLcZFQB8zhPrsA92dAm/3FA1/m9lEA0ajUl8Hkfe7tZBDKkEbvisGd+9FYdcaBjv39tCcAP9yFNurHCzQtPXPqIxNhBtTyDxYtH8O+f+6g3VpL9Hs1WFx/+fg2ZkTSKgz20muR6p05yBO/1uigMJXDgkXnUBkp4y3ea+OdPTuG+tU1mZtt0N5YrsX1pEyODfXjvua/F9b/4FJ573AEY2zqDZpu4AZmA+Caf32BX825wCYDBnO6wPq5KyxzM7zd1G3rjuNUa+0RVoLPiHR9AfCQc3ionzbH8HexvK8wsgxVZoYA8U1aPiv/u9uSc+3StqZ5e3wLfbELSIld3QRykIjMkwpNiXTKs0LJ5M9jh9uBAsmctM/68mniY6Y/9qbRpNBE2pE/Psix/G4ttA7SsHScBamKGeocZ/OuJBfz4/CJecnSKmf0E9xPBT4hnPWb2Ux//oq9sxvPetRlX3JVC/4pBDAxnuN3UaFDwNzIZDaPpYHhhDjfd08QXLn8EhWKWq096zkqtg8P2SuKsF2exdUcX6YwMC7P9yT62OWtaG8mItcYbMQthaRsKQuRIdEo4bTfbGF5awje+swXX/2onaskUtk4CmVgMd1yryZEiJQA7i14XtMN2UIBmBrwX5/7J69DaL2ZHaIZachgqINdeYHi5bFrBd4F+Hm5ELV1rdSofJpB3irpGiYI8I0KlgKQH108hk07V/p2UWVzx++dLuH1ZuQPmnMnTYKXtSyinR/08GkZjHnsGj3wYu+yxWyQAdNDlp4KHVACybwopjGc72w2kWlDOzOkrYB5LRh1Ud1rG8YxwFDDRWMzOcsQpoKq3VFqM4aX7Y2ZiK1oNQgGmMLpwT+QKA2w2Q89Blec8spfp/NXxjkfrJmW4UDpb5N+LlI+McNQqmHvv4rbnslvz1Kfqnit1y3atXyYLtdWiiXiCDNAhTmgdXtxmVsRugeiy0x8Fa282ZBu2Dnhhxjy1HyS4y/AfpdAq9CxqBe1P83sklYH0iW1mgLjIBZPrEj3UZqbwsY9+CCuXjbKkj99nr8es/y9fVcF90zEWr4g4GWDYkMfyqsCS8oGWjLgdXZ7CfkeU8KcdGZzysTI+cvk0D7EhNEA4GsIPaHU6aDSaOGDf5bj80/+Ef3/f3ujPA9snu+glY7Z5dcE+NGwxclNQklnVZD1RPs/O9MUG2vhGbqhjt0l+hgKEo5LVyNy1bVgiSXJLPd+C0FAgFrSFeQHcj6f+v1Sttfr/AJnUDNOMe7jyZ1RLXHhYHON8CnTYjwZtoZfpGGndtG0Ii503Zbyo3b0iIC5Z8v1ozz73/V/+1zyDH02IrGrlaW++h22yPzKlqdSTmJjs4Rn7x/jmOzJ4yylJdp6jqt+gbFqD2WwCuVwKV1y/A8970xp87mcNxEODWLIix9K7ep3aZcTjUYWPJhg8SrzdwqIVS3DJdyZxxwOTKBbTaCl/ghLQs08t4KgDUpiYJp+KYLKoWRMHhDz+j8L8Yh4mckGraEWbb5W32pHb+uwCpeEBfODDa7F5Qw1T9QTKTRokFmaFvt/tEBOFbFwV720JNANw3X9HpHMtGn+B3fW20dVecml/Y74HyXltg758AklGKpNMzrSk2bgAzEXipxElD0P0unYsQZECywoFYfJbwm1oRsImPdI5CIymuOCh4UuKfDkptSlMHGyhCcMF2GWP3SYBoEtBxSEncQzziBOcb5m5mgYp2uA5AZC/dRs9y5y88YXMF5ekYbY9jEqnH6RGp42JWgHL9jiM3ffKE+vRqE+j2Whh2apDOTPtEFNa/0/6asokV9Y/aXrTmRwymTyPA2ZDITU8YS+BoEVBiUQyYDpT4OcKwKBpDSamszdDIKv2bfM0W1+66uLNr5OyWk3hAWkPjg+98ayvTNC/DKjRHi9P5lJSjQtm3tGNEw8ErHW1kDXDGApmREya2jGGV77ulTjt1aeg0WjxBkd/SpXKnQ/X8bVbulh9QIQW/73n6vD2bx7hel6bzR56UQJ7H5TFwv368LkbEjjp3Tvwqz/WkMsQ8c/Gz8rURdLJU7vhtScvw6+/cBj+9UVDaDcb2DlDPIaUrBM3sMWSRt0Egp6nMNGt8g82OA1SjnxlAUsJgSzn0g/ket06Cc2GmAhZUs87DykRTwUJtlr5M5uezmvbOfRRi3m2QiY9wqAX331L6PTLTTP0hwUAI3c5fbVSC6TTIQkIrQdjQxCnxIK/rAWVBUpTVs+Cwri8z6proBG57PXdRER7ZlVJhMiXkb5cRyVESfynsOsQk+VuN4kd0wks6e/hsrMK+MKbC9hnaY+rfiKcRXpPkISvWMhizboKXvvuB3DGx3dgc7MfK/buQ76QRLNF5lOUeD9h+qeN59a9KJMB0kOL8Z5L16BWpzaXn39AVr2XnlNENkWtrEgqVEXiJKirb4cOFJL2VA89ioYsI1Qo3h43LyHV1oB6i9CEwkYPeP/770OMHrZNebTFrUqnobfhOp4TYEPBPMQvbQMXFN0510AeKDnmp2zWmw97YUrm1HvA1ml/KYF0LDJja+dwIFbOkrWIGHXSz81oq9Yj9uJEpPbtXSNEW7KgahLlTDnUIkwwDH3R925kw56f5oV2c3aXhf93mwSAakz2eicjIJY+W59LerAWLGEMfXZ2ok1B/L5l4I1MbmPPZ1IEJMhJK40u/5eAzizG66Pq+S9Stky2D4v3OBRz45tQmd6IufIUcsWFGFm0N+q1WXa+o6BBB1XtxGpn9nEyRjbfJxPqVDJohiJ+4zepk7rCsRe4VaBKnLHFqkuQKhfWBeuoWdtg5W5QoxabEcB9ZRZP6+sbP0DgeUtU6H3R/AHJhm2Ij5wtT/xTJq0OgZEhPzpOWP/NdsT8Lgm2p4oRKM/NYt8D98Nln75InlMrEDpls+U23n95A/2rskjnuyBVowV/OY+qbmBLXY0BjAb00Gj2UBpJ4dCn9WF7pg9v+HQdb/joBNZsaDI/wNoCNoWxWm9hQX8SHzlrFa775H545TP7MFduotIA0pnYEYDMtcxJtVy1YZukToIMDKbEOtUSNfsMCrXqWFxKojwkK71zuxZegW3VlAVyS7hEDUA2x6SkoJVM7Zwo1cPE1Cx/DuG/SHIrChX90kBBB50PdtAMAr69pv98OkeC14dee/OrUE95e69ctdlzmKrBBRMlaDH65H3cDTXWKK/LVtoeRqKcF+itxWDQd9Arpx+yvC9KYHyOjb9x9vNi/PA9JTz70BSq9Q6qdSUucgLTQyEXg3izl3zxETzvzY/hhjVFLNt/MUaW5pk4zBbUVGXoBFF2yVNr3rBooPfT7nYxMpLDfVuK+OR/PIZ8Ni1S12QCtVoH+69I4INn5DA51REUgO9ZRXfUFVBm4qo3gV4zKZb9lEezpHbyPPUP4GtB7bdOB339adz/cBUf/MjDKJYoESJ/kIDRH/IjggrZgn+QS+n5DVekpa4a+W0dOzTDzJ/834oDa6g0kN9I0kIGRl3ESVpj3gDI9kXHR2BfACMthioc4UbxmtMWqy0ulohbK5bN03r+b7SFKhJnW8c2GE2NqXjd+/xydzh2iwSAMgCK+xT/RAoY+NIrWUlgM5PadZEkz0nS1DNnQNis1OcliJkSAKI1tVVGSCw3WmjlziBmm4OIaeIQEmyUs3D5QciWhjC57SHUyzswN1vGomUHI4qyaDTm0GjUkC8U0W61uBdJkr4MGfnogA9RA4icj25ebhtof5mlM1qFk7+92+BMS2u6V5NgUb9f2wJPvJlFl+yrV5MfNpoNYflzsDZoUDYaYfD7ZIJf27mqSmAzbToPO+GWBYcCF5G9Pa6409G/+ZXZ7x/4ypc+hdGhEhOphINBfIgeLv1xDRuTMRYuS6BWl96gfCwJ+MJDExSAuWccS9T6s9NDs9FDJ+5h1cFZrHpaAdc+nsSz3juBj393AlNzbSVEyd+SHJCKhWqthf1WZHHZ21biex9chQNXZLBtksYKZRGRi5szklIGtONg6IyEv8PwF3tpnTbnnO605re/CXTz3v43/JlIKv28AJu5oBsa+SuQJI+/pA0j1stNkCNro9XFlh1zeGTjFO55ZCfuengH7n1kJ9asn8T4FHFWKCAk3Yx2IaTK4WO4yKnkH1T5m02vel5Yg8MCN7cNbPqfBjZrEZAtNa8F8bCwzyJJp/RuO/M4EPYUcj7CzVmugRkOeckqafppaM/0dAcnPymJH78rh7c+L410soMysfs1Q2m2e4wOFXJp/PaPU3jeGffjYz9uIr1yKZbtTQTRCI1GFw2aq8CtBVODSLCXiX20llLoctvMw+iEiixbNYyvXT2L3/xhG7Pz212R5NHMgNc9N4NTjulibGcb2bQ4XXKwN95NiuB6Qp40K9J7TxAC/VLlicj4fGXtRg3TjKN2D4OL+/Czn27DD3+4CekCJUCEsgWql4A06ct4M2X6m1UdGGGZll8VGoFKgX+n7S1TNThzJzd22N6zHLQfl7I9Hgqk2k2nshGNfie4J9RK22zIFdVkzb8VMzoB0L15/SiMpEH5FuSjwgWKH93ttP8aQyhxs/3Gu1Tu+sduMQ2wiSZiYyhzNWUyIj2sOaRwFA/ToH46BzqquOyqUk+L7hj6L/XvxTdankNuwJ3NxSjEZSRTpIOnExhh+X7H4pHbrsD0zscQ5RYizi7B0tVHYt0DN8r+VRrBCSe+HL/99dXIZE02ZuOJTU6j1S0R50yyo1PB6Obm+dYyXd4pHGixMgxrLmea6EQRaZDJjMePIDWoy4IXbdpsxSsnxCkjhCDjjchorh5n4Yo0yJwDJaOZaZGOX263dGN1yZeQDwU1MTJYl53LprfvxCWXfhjPOPpQVOsUqMjNrId8BvjVHxr42V3AXk8TYhbJOp2KUjXiQupS+VzgJmLaYUYamgLHpksR9n9qH8bHcvjoryq4/PfjeNcLY7zh+ST/IwSgw86NFDTqDXqfLRx3aAFPPaCAb940i69eW8dkOcJQf4Q4RdwKgeQ98UkUba7nbDpp3bjJg0LIw4I0hY6BYpbjx67Y+RTFiMgnbSOUKpsyH62y1f5ZfPelrSI8jQ7iVBfNbg9nfvgWrN04g+0zFUY6GPwhJ7sUeHQscR9WLs7jqQctxHFPWopnPGVPpNPEt6AhVB4eleFPttF79YpBt2KZrQmAa1IrdCoUfg30em70fiVdvfuZksIcYOdZca7yl/Vl8LcnCwrpV6SptUYP03NdHL46ibe+oIDjDkoy2lCuii6f9P9E3CPbWWb3P1bBpV/ahituKyO9eBCrjxjg0ojWc7tGyZUUCJzYEKJokjiHQGhSqB4eQnikO6eHONVBafEo3v3Jx3D1XuQImGeCHn3WVrOFS87pwz2PjWOqkkU+TQmJGHhZu4QrU7rV2OiHzkEHyR7xknTSIpP/tC/PE081kVeSYIJ5RvTeEiiMDuKjlzyOY58xiiibwZJSF6MFGaD2xFaQnWNDYYxsbPHa9gpj1Xsrc5vE6HkFhlqJYZDsfSZ9dq0Hay12aSJgCv2FFCaaPRSywVh0LWKk3Unoi6w5j7D5Sae2Fk2Nw4crhCKXPPV4r5f3LUiAeD3QejHJotzTknwy4VMzNR3J8A8S4P+Fg/rGRASjLz/BzVyk5Db1fTaZYsVDcuQnuqql5zZPIaCcAFoMUQJo9EoYbywSMJj+XatgcHglFqx8Eqa3r0Flai1mpyZRGtkPwwv3Q69Tw5aNj/B7eP6L/xnjO8d1CI++lvIVRD1lObw6mnGf1LTAymBl1r0Y7Tjpj6IavBVRa4NwTHeQjTER60T5wMGFSHa0UTChjw6Bfy0g2c3tzTJcdFJJk4zNNI8Au4HZZIt5Bn5mvANpbfhQMomp8Z048Xkn4V1vP4PleZLI9NjRb8d4D5dcUceyA8XqtN1USF01ywJEGFzncg2Xmcu/tRpRx69mo8P8gOFFEQ4/uoS5fB/e+JUOXvCeLbhrTQV5VQuw5ItbRglmbNNnOOvEPlx1wQhe/+w0Gs0uJudk7TD6EejW3XvUjr70hw0aVuTCwZSWJBiLWd6zI8qZ3Ek/pLRRjIipQZkIgGTFyzC8Vf2EJEnlOT1TxfYdZfzxro28iZ5w5CjOeNFqvOM1+/DXv7xwTxx/+AhKmR7+cs8mXPCFW/Gq91yLU9/6I/zwqr/w9DuqSltNaQdx28WWlIMx7M2rdWsAjzLCpK6cNtvAO09qT7cnyawNwzKEX+Rp3oglAAF0tRpiYMlFEjFfjyS2T3RQiHq48FVZfO9dJRx3YA+VShu1hvT52Sir20WpkOa20ie/vAEnnvYgrrijgdGDh7F4T5oKCTQqLbQo+AeEWBsaZlPxaLQ4twBYYUKvT61CbQ3oPHlqBZRKEbY3S7jgs/fytDt5xz1GZoYKPXzi7H5Mz1UFaXTEPgk+gk56l0AZXibBXlpTunfpORNTINPa030qfCf6XaEvi7mJGGee9Rg27SBOj+WWtgs62NCdf07wbIaK88HA38D+3GoN9oggN/PIQpA4eJDAjz+ng64pdUQIlekw2dAjUFLkyL1EKC+PSOfkRhFPNgKTtpIbz22JsxIIeSy8tkY7nfmoFCcgbCdt6gU6311ugTpPGV3P2qzErn7sFggAHS2OMQmGcpV/5KsO9QUw7aoY8ZAjYIxmqymDb2z35o1bq116CpNtcXSLkEIbk81h9GUmkY9m0E5EzKBftu/TUZ7ajPEtf0WufxnmZvqwfN8TUJsdA3rT+Nn3v4i3f+AzOOHEl+E3v/4ZRkcXaB9aFr+oFegFNXC4KXMSrJm1z9P1hIzG36vrH7cQ4gidJsFayr5W9QFl1DT1jDNavcGTZJtM/AQ19OFK1fquwVQ7I8mYBbDIhhXg5IeI7IneO7U4/MAhtbDlJ1EIThOPWq2GJYsW4Mtf/JhaumrvUmeSf+w7ZdQHYgwPJzFXppfQm06vJoMiZjKilbF3jNMEga6ds+m1RKDLJlEEie+1f4TRhQO49eEmTjq/irNObODtryhhoC9iwhY9OevEAVSqbSzpT+JDryrhBU9p4rKf1XDzwx2UihGbDhFqwfNjma4cKDGMvuYsTP2oZGtF8XXn96fwvtoFOw6AI/8J6U+SQRm+o8WZJhEtpFJdNGpNzM2VMVpM4UXHLsdzjl6BY45cjtH+DEtC/95Rb7Tw6OPjuPb3D+Nn19+HW+7ehr8+NIEfXX03/u38F2Cv1Quxc7KsLXl6DxTkzKRHGNScgiqxz9YuWU73gpHQjhbhkh/ZkK0Hb8kRP4OiUnw36HhaVn1oNSeeFeKUSHA6kUZ2zpDOHjjtWTmccWIGC/p7qNWI5CmcEnotqt6KxZif42fXb8Mnvr4dD22OMbJyCHsuL6KbitGoddGpk9WxserJHtgY8nI/SuJslbcQUgX9UfKk7Tfalmi0O1iyfARX374e3796PV79gtUolwX1Klc6eNbhObzlZXV84cc1LF+aQZ08hw1l4Pte1zdbgMvIckeOtMFSLKglWFwTFd7jYubbGOl5x5Ye9t53COe/cyFOPkSS+GbLuxwa1C7WxB5Jk13JB27Xc+eoSUmQNyNzl9lBdh69kbBpyqH569B4COILAuSyPTQmekBOWkJ27eVZhJhN+w35L9h8F58kiH6fzZ9s4KOZ/Sj1yaEW3W5AGJfzZvwBcZr0wkjpp8i9qPRprwLYRVGA3QYBoBhDU7Eoa3QEFv2eDrd4rL2VElMdl5bSoXaYXpdrmTT/MPiKsaO2hP/LG7O6ky0/6J/QatYwueUOdDt1JhmtPviFSCTSiFJ1fP2yj+D4Zz8XBxxyNKampmRTZnfCYJQlbziWmVJLVxdZoMc2WSETfXTIEev6VcPvkgkiQtnUP/M2SCbRatXl74KhK8J8VUtQ4xcoK9mSA5bTEKGPJYzUsxfIjPX+PL3QExINkTD7VRkW1EOzOofPffpirFyxAPVGW9QFnS7DfpdfU8FvHk9g2d5pVCqUzrPzlso6/X/FzdPklDpOlx0gNbM38QGvCfkdb4xEEiUToXYXgyNtHP6UCMN79uEz10U44dwZ/OBXc2w8lMuLiRC9FlWWxPsiL/jD94jwzXf147Izi+hPRxiboqBKaACtF7mO5i5mzHWrgF3Ed+Q6neznWM1KSDJYX6WijkxpNssq/2PSX49If8LEHxubRNyu4W0v2x/XfOEUfPXC5+Blz90Pi4cLvM7pHNtsc9o0CSVgx8lMjIP3W4z3nvVM/PJrp+PlJyxFolvH/es7eMVbvo37Ht6MUiGHJvmj0wRHCuz8noUfEjqoyfXw/Btu15Cs1dQhbpqbMbOlcjTyHFev3J4QlYaY3ujmzbpuZY0rGYweM1NJYudUAicensaPzyvh/FfkMJjvoVyVDZuCG91CUZxAsZjFH+6YxqlvewBvuHAbNjRLWHHEAgytHEGnl0Flqo12TTkrvGaVtyETA0Q/r4HR/ksogMDH8wdFmQUuvWVK6ojzsGD5Enzsa1uwflMZ2VzE54+SABpg9Z7X9uOQ1TEmZhPOyjq0L563eVklzUFQ+vymFvCmVDLTJM5mMVeJMDuexDmnL8QffrUPXvOCAUYmCBWztpPtD14xFfg+8LnX5CukA7pha3p/8ik3TNEMsjwHQM6IsUUCvoCpRxSJpOufy8j37B7pcojw/dneYpJqdW3U6yFzE4yUayoCJSYG8ykSmhiYysAhHyZT5lkR6uRkbS4my+4eRIDdKwHg3rbfcEV2pVO+LJipJpjXCVUPVoGoTlUcoiwBSP7NYAsiBbKpR7sPO+uLkIlk0dC42eLAUize95mY3HofqlMPodWoo9XLY/n+J/Nc+umprbjyB1/H299zLoZGlqFcKUuWqrOn7XVF768MfobaacM20orNhqfDpEViiOP9vAOWuC5+c7Qiu2JHfnHJhEkATVbnpVfCwlWVgsp/jBxDsC8TvYyjxGYbStAxv3gNFBSEytvH8C+nvwYve+k/oVJryaRC7vsncN+jLXzm6jZWHJpDvU09OK24jDmu/g52QzOoYNfaDOjMsY4Y7TQZsg7Uqz3UqgnUyj1U5nqoVYBquYu5OXqHHSzZo4MDnpLGWFzEGf/exUvfPYnb7qqikCfZoMCkvFRSNNilh3qjg5OPyuCn7y/iDc+KUK4Bc40UfxZnBMStCkEjTLYkFYSuR+OimJGLUwj4LJWr/q6gPmYEJSdByHNE8osooWq2MTE2jn9+zkrc9LUX48Kzj8beqwZ5Q6SWhhlH0cZHhLIoUACYPp+uYZ2MYwaL+PxHXomXP3dvJLpNNJLDeOtFP0e11kCaktVA5WDbuMhTRbpoieIT+Q10yBx2n7w6kpmLb0ad07kS2lpyw+tcD1r4O7VWEhvHO9hjSQr/cU4Rn3ljDnstJiIntUbkelkCVSrGmJzt4p2fWINT3rYe194bY2jfBVi45zBS+Qyqcy1UZsgpUtAHM2SSTxgYEjtISciqgoqF/HhBA5zWltFEKTLImC6TjVBNDeJDn1uDSEk2Im0D8lEXn3xHP9r1OjqI1ZxM/tbuexfcVc1kygeZHqgyPEpGk4JudpJZjG1qY++lKVz1raX43EeGMVDqYrpMbTp12rPPFbDlvdmVD76aT7ikxOB1Xxy5boDj5RjZ1ZEE550p7who1b/cP6JYobYVT7gWzx3/eo7db9yE8L4TAx8nE3WJqb6kqgeMLAxTp7hzYHMFdO4FcyqUnGp0SGcvTPslMRV33ep/t0kA2GpG5wDorAcn8aJDiB4KfysPgL7P5tMOIqIbymx0nTOWLkiZJChuUvKAFNKpBCbqo6i0hxCBCHcJdOtVLF79ZPQtPABb1tyATn0MjVoZUWYYw8uegkw2xs03XYvrr/w5PnTRB3gSbb1RcQiEbZg2dMcHcw2CamohG2cQ+Zz9r8D1ZL7D7GEN3pJha9Bu16UHxn0ts/U0dnXQUKfMWr37GbLWrJj4BdwTs83f9avFmMh6cOqAywcFm+pcGfsdcgguveR81lKbgQ4NYqFe7Ae/2UR6eRrpPA0jsrfhJ+g5JzjnS2/kNO2fMzQg030bDaBeI34G0Kwn0GokUW8k0agnUaumUJlLYWYqgZ07gfHpLtKlHvY4JIE9npTFDRvSePbbpnH2RzZhx84Gm8G43qAysKsN6t128YFXZPG1c3LYbwmwfaqHRockpgINSxiUJEA2GK+KcAOYrJeoz2+9TJb1sbuZBm8LlmzqJGgABZCpmQqi9iy+eeEx+MIHn4lVy/rEklY9IUh7/oT49DeHVWg0LKXVopG1HXzw7c/H8sUFxFGMDTs7uPFPa1DMZ5yltNNm27wCNd5yPX6BqrxjotmpWvVo0wG1AnRac62k4zjBBD1mxDNcK60CCgz0bndM0c86OO+VefzovCKOO5AQmi6oZU/VIz0J9YgL+RRy+RjfvmIMz37dQ/jKtU1klo9ixYHDKI6W0Gr1UJmoo90MkSspJIzwaKRZ+aw6VpzvGwnO7jMrd0gkxfpFZD0Gnig4pdBsgVtPN9zTw7d/vgG5XFqsvlMJVAhh2juFc19TwoZtLcRZGv4lCZBNA3SGCdoLt6JGVADmIQCkMgnsnALaM0188JwB3Pqz1Xju0wuYq7bRaBHCYJ9B16ViF97L3wie83Ivq6rm/Z01Cjxn0082tL/3yYUN0wqSqvC1PdkIhawYfFk7ghn+di206GCXU+I7uZkUagXsVifB+IqMqtTWzqEBcV17tBEN1T3S+atYchHyc6jY4L/6hxHQ/4mDvbRkkJRUhe6i+ul8AiVp5aLIExG5qD9uC1OGcdj0Ky+lMbIdXX8ZymEQXwqPTy9AJ1FCioYFoY1us4HVh5yIRFTAloeuQibdQqveQP/Ivij2r0I63cR//Ptncf/dd+D9F7wf0xNzXC3bZmKLXCpwqaIpqFg9Elp4MrzKwdgMZFpiKKRTBS3ztfNAsjDGC7WC44TBwXPaq3fQmAYeq+B0Ezdvcjbh0N61jQd2WbKy//myMMGvTQAqvvT5j2NwoMhBhvY0gaBT+OyPqnhwNollKyNUqxToAhSHEyIj8ejnse+pyrbKWadAtpo9NGr0X6oG9G9p1jcpCbpWnafQaaZQL6cwO5XC2JYuv+7AkiT2f1oa/YcN4N9/l8VTT9+Kr35/jE11eLCLyoAIOCLmdLXawdP2SeIH7yjgI69Koz/TwdadxAug0cIyy4Ben8bmynVQWZU5m/H+IVW1bbpW8duma0ZAzAdQlj85JG4fn8V+w03c+JWT8OJ/2ssFflrrT6xK/6sjLJDo2hIxLZ+LsHCkhEqNhjklsXnbpJA+uSL3wcER+zRZ5IFPwRhgqcDVEtiSND0PbTKfMmtX1xSWBJiDfYp4L1J18qz5KImZKlBrpPDaZ+dxzUeG8NbnFfi8VGvSimLPCpqiSXB/Po27HyrjhW96CGddOomd2SEsO2gUI8sGkEqnUZ6qo04eCeoA6mB8FwTlHrRWFp8fJhNYhWs8D8/n4CWr1SG1DTosD4w4AWjrV63VxeDShbjo6xuxYesc0hkZ1EXbUL3Wwttenscxh6UxPptiDwr6YEzAVPTBJt0J0iDfWdVOn7vZS2PLhiSO2TeD335/BS46dyG3sWarJGXzVb9P3L2RUBi8WWnkrHu9T4CzCwg1/Fpc2b4l976x/N3qctwX48roaQ6e25IoYOkQYSf0Fah9NNF0MlUnSbB5KIp88j0kCCUfarCm9C/XVutan9SSbJf/iOTVlAqUZDjwx8kSzfLpHwjA//pBFSTbkhAEpFCwt1M1KZLd4PQXvpEWES1Xf+R09gyPmdGLEpFsfKcRZmhwUDKFdi+PrXNLkMv2qyc6mc2UsMdhL8Ls7CQ2PfhLlPrzHJyW7vV0FAaWI1+McMmHxfzmHee9F9vHxrVVIc/vArtSac1L3xz+uBelw4PIN8B6xrxRGvuVmbJUrRMjkoIwjdulvrGzTuFNlV0L1VHLYEbW4xv3wM1l055cwpMSrYKjQ55DDYxc9U8JVgrVqSlc8OH34PjjDsNcuc7oBFdo2ST+cFcdX/1tG3sdQp7r9Fk9fGhghAVe/p77+SYHlN4dcT+omms1E4we8KwhHgktBCrXGuD2gDIJNeFDK4FWLYmJbR3s2EzSTrpOEfZ7ehGT/aM46zNNnPDPG/H7P07LyOGI5hNIckWVG49P6HXw6mdEuOr8Is59fgy0E9g5TbPadcQ0fZ5AKeA2ErquwchRWVjqjGewv7BC3CAgYufvGJ/DYQs6+PnnT8Iey/q4r//fDfx/c/R6LP0r5WPcevta/OEvG5DKxGiUJ3HskXuxhJCvM/fFpWrniZK8IQsaFErJpMXgJWTsSGm21axqEVYXwbsWiKR3LiRPquTZmyBOctU6OQMcuVca33p3Hy7+5zwW9yd4+iNV2rQWeY30usjn0xifbOH8jz6Ik97wKH6/NoclB49gdHUJcaGA2lwT5amqJHLmkml7hAVDkQEFpDOTd3pim6+KJQg6Qxpl37sknrghlARwQpBiHwBKJmvxIlz4xUcVeTSfiASibhuXnl1CTAqMXsaN+jUehBF5Df5nWkSSWmwJTM9GyMwBX3rvEH5z+SIcfkAaM1Xi7YgboiNi2p1t5kmOl2G/8UWIa3+6n9vn99Jb4Rj5JMIhr3KpHXkwbJsLumIKAQvkyqEAMFSKuY0n/BEtwOQPhcmv97WRbmVfEjTKWbnrBTQInwqBcCYKHfI8nnOFwIeB1RZM5LX5HOJtIe0tKdt29WP3SADYeYuMe2QgEFV70s+XqGZQNfvqu5nSktGnSQzthrbYYpeVwJIcGxvMU7dsjrf151KIUylMV9PYVl2IUn8/B8dGo4LBBaux4qCTsGPTA9i65joMDpY4KO2x/wko9S1CFDfx/nPPwZ57r8I57zwXY1vHeEpeaMJCxECprAJUw22g2hNlox4rF6kCkmE8AqWmhMCinvzSxtCH0qLnoB30tziYCqnMSH9iMqTQdNIMfBRB4AAmbDubESCHMrxTCcxMTuNZJ/4T3vvON6JSbXCvnD4CWX1OTHXxnq81sPCAHFJpIiWF7WE13gjIc9btkFaIbtj0uDZVlAQZihxUyFtGFFDI0fp77AamcDTTJrTS6CXRnEtgYmsL0+NN5PqT2OvINFYd248/TfTjpHMncc6H1mLHziaKBRkSJUOGJPEkCJo85c89JY0r3pfBi49Moj7XRaUSM5QunYrAt8B6zdrKsApKrp20rLi16yZGSpU4NVvH3gNN/Pjzz8XwUI6DsASy//5hrRRacxRsyQznngc24u0X/gqtaAib1z6G8854Oo44ZBUmpir83okDQY83eFqeR1sYCqGykQ9rNOVa8hoOqjYJLIJEaQcnIHhJ66KQTyOZiDA9F2HRUBqXnlnC99/bj6P2Ed8GykfoPRu/JZ9NIZNJ4dtXbMIJr7kHn7+mjfQKgvv7UBjKMjI0O15Gi4mnwoFwygNtNXHepeiLJQWeRKxysSCwSJGgUxKdFbInuZn+3ZAFfj6SGLa6WLSoH7+8HfjelZs5aSHSKV3GSr2Hg5d38fZTYyY3xnSjMJQddNrt3tdvKfjT3x22qofffncEb3pdgbXs1KrKkL8Yb2s6q0ErbodiaMnt2f26Ht2IX7ujfW/fgQjW5goMGn2vXq+p7lVcSGlAnfcHzivAE4bpg8k95hE+F6TZk8Q8SHROis0bUN6CDaKS96MkUu3rGFHQisQe71OKMqhNMPEIZAGoKZZmHpKE6/pNpnYDEeBukgAQGYOY3dp+dj18RYf4sMrW9fFV2xsRG9fGkrsBMMLo5lnX9D0tQN20BBGw08aG3cjEaWwcS2O2uxhDA/1oddto1stYue8xWLj38Vi/5rcYe/xW9A0OIpGKsfehz0Wpbxj15jjOOf0NOOzwA3HO28/Blk1b2YRGTCZogxSJiixgnfvuLHalJ81VvVoFC5FRxphSGdympiP7VUvf3/VpdcgMm2LoSZLJWTqcRdmu0v2wMbO+B0bvg9AFg0hsIpkw1T1BkQbu9A/24VOXfEDMlhzcSAYpSZz3pTqmCzmMLKbA4qVERryxufGuejfGPEtxJAlot8jQSBIAdZaVdo8jrNk58y0KbsczQmAtD0kSCD1JdpJoTAOTGxtolNsYXp7FPsdkMfqkBfjqLTkc//oxfP47Y5zw5PNJXnfSGkqg1SF+QAerF3TxqTem8K23xzhyZQOzc40nbKJG+Avm3DvSnDySPgMPhjJ9PwVf4k405vC1jx+PBSM5hv0pkP13g718SeJIQTQdpzA5VcanvnQjnv+GH+C+xxvI9SbwtY88H+8449kY2zmrWn1KdGi8tKw9S6j4+YNeuHFPmOPhPp+vFK1CpqUSvn/TvNN9NVNJMZPvzS8q4Scf6MOLj5apfBToJJCQrK+DTFoSl1v/Mo0XnPYA3vKJnZjKjGLpAX0YXFFEIo5QmWqgWSEnTkEi5P41aZ3eM4EdsQUHC1Y2kMlCn107U+vYoB7jdPD5CXwNPOHNXwcyAVqwZBE+/B8TWLuxilyWJoCKjwe1ls56fhJP3R+YmCFvALX/5qJDK1zF5WxaZ7XWwYfOHsBeq2NUal22RSc6hCvqDZZTQp4rc2wcsBXAbiqjoVJ232jbNBih62cQ2HW1O9/UCMEUSavE3RRoP3zINmp7bVpL/UWV+iluL+tH718jKDIpRz6JoU30fOSqGu4hYl42n9wtngBJWXdslpRy7UsWcggUFdy3QgB365mSXDsR/+AA/G8fNPVOmeDsleLZn87CVheKuENZX6mHKBPxl/m9y00gNrziFBgjmUoHc7gjPwFM53F3E8S6TeOhtT0kCqsxUBJYttWoYJ/DT0T/4sPw0J1XY2rHA0q26mHvQ09CsTiE6elNOONVr8FTjjoQb3v72di0Ycz14/mm0TGrBKUbL8FMP3jD1E3BZo97yNtkK2IiY8Qds1cV33EJMrRZW2ZsM97p99Q2MCtlmTIn548qNEEddFiNfSk5x4Yw1Wem8bGPvg+HHbgKtRpp1WkSH1g//73rW7hhHbD6gCQz830/342a14pfKkm+obV6l2yeEAyg3aAER+xOpfWo2T1D6D3Wj8uIUtH3SxJki8VkeiYjkL0pokmO7QQqO1qY3FLnu2R0jwh7P62E6aES3v61Kp515uO44c+zKBQipNPkPyFbMvEDqDqtN7o4ct8UrvpoCS8+JomJOd++8dWltSW0YgkqI7b3peuiJ4TW78SOKVz61gNxyN6DLMezDezvHZZoWMAXUiDZ/YpigQL/XLmGO+/diPMu+jmO/KfP4F0X3gAkY7zllXviN997A175kqMwNllGS5Mler7ZckOMqJgDYhHTOSC5zZE3W+dd4Mf+utkGrFNPImb/BGv7iCXx5FwCJz8lxvffW8Q5z49RiHs8ppcO+sgU3GgqYTGXxtiOJs750EM45a3r8YfNGSzYdwB9KwvIDfejXu+iMl5HgqRlNgPeYfde4S2EUk0EA0mfJGJ+Fr1MxVSrYzeWWStpva+sYrT1J9fCEEUX/Vg+SCqTWtSPC/59vdhtWwDs9dhu/CNnxOg1Gmi3005eaO09xz5gCJyeK8LORhLlOs00EBUEW1SE7pgBTd+FNm0/OBKkJSr2vh0i550f3W9dde6vvwT9wMhKDznlIWk4AAGML6DnnP6eJgJyS1X78GHVTq/DrUAle1tR4Z4jaHPy2rOx60auVYVU1/TCbp9VwzhtKzB3SD05xBzILNhlDsbugAHsNkZAdNA6pM1BdJqy4CgbJGidgob5thtpRoqNBBtlNCp1qQ6SsR8BydWvQrbSNEAvQZVBLNCmjuFla0mG6Xq444E6jnvyKgA0HKiGLBI48Kkvw12/LeP+236Cw55+GtI58hDIYe9DT8GaO69Epbwdp73yNHznx99DNno7Pv6JT2LFiqWSyTK8Sgw3ZcHKO5IKV2p+qeDZxc7GWIpNqE3643PDftnymdysdIZbheToJmcFzlq8HemsAbmpVMrVkYpXoDevHDComjb22YmdeNaJz8KbTnsJavUW8w0ojuQyXazbksClV7ax6qBYNfzaxzNWtW7ANgHONkW6HJbYUbXUaNDwJzX/6Smkq5uAVGzmX+9ZzK4S1YqEqwxfvLoxvPTfmBCfBjgRaOaAfH+MJfvE6BsZxP2bW3jJh8bxmhNm8f7XL8DyhVmujrlHydh9gm2MaSM+6al9mK22UDH0mKOhn5zGiWgqCRKi8ZQ8TsCUwUwJF1lQ75jDC58yiH9+8T5c+f6XsH8Am8ZE+QYwM1vH45smcd+DY7h/zQ7c9/BO3HP/ZmzdPMG7wMEHLMaH33sEXvWiJ2HvPRah1W5jbKLMnBqB8eXeIe8GyalVqkgDZyipTllQCCRicpNw1Da/AKqaEyax0nuIN1xl+1drwJEH5PBPT5HkgMb00kelpFMSux5KuZjfx1e+sw7/9o0d2NosYHTlIDIDKUR9GaCbwux4VdapnSfHtZBkiAnDbKqkth/yZvUxAUIgHTQnf7U2jgyuMXhZkwFH1HdMQRcVBYkyLY4kfvVOFyMLc7jujjK+f+VWvOZFS3l4E5FOyYny8D0jvPPVKXzkGx0sW5xGq9mQXndPxnnzfqQSYiL63bW+g04ywqJMF0fuk0QpBzSoJRY2q424528zjxKom6fjYugvHVHQwepqM8wxUfY9bx5kBmb2cjqOOUBBvHeAnHxOcm06nxLwSgVSgJC9uA028uurlxRvfkZheJ6K+D1YkiCur8QTUH+Aea0Hu5ZyjaXtK20sx2fioWqi/hIqALlt2DnzMxncsQuTAHeLBKBJLYAuwV46slRhHrvB6RD4x4Guzj872eshV8qgMdtwxjjcmtUby6patvdk4pbnCJiTHlfNCRphGbPt7J33V3D0ocvRenwdatUKsrkiDn76a3HXTV/Gg7f9GIccezp6vRxSUR57HHQi1t13HWZnxnDay0/Dj6/8AXLF9+OCD3wCS5cuUFMf6U0xKiH0d9/zYhMgkvS55FfHCifQbjec/a4zt9BPzw8nkxSdk203DGnPnYWmVn0S3A2GM0Kg8gdoI6QoYd+TwUi9gcHhIVz2KcLGbNgS3XQUzJK44FtVdPoTKPUnuLKjCo0ON2vGKgQN+J51Lu+epX51Gvykvb0QmjXTD92AbbPT/oiOz+3O02A7kpfaK7uqR50PKdlqV3uYqTWQyadQGE0jV0hhZkcS37ipiuv/vAEX/csAXvf8Bfw+aNoby7F4sI4MGqG5KwN9edapG+9CXlxd/rRHKXa/pquXJIYG1pSSTVx09tF+g/07hD+LPdTOITMZCn533r8N3/jJvbjjri2YmmxgttFEoZDGguEYz3j6Khx1yLE45uhVOGivBchlM7yuJmdq0k5RD3SXk4HklMKetkCve3ggJ3BeeD66aGbmibWiGDDYVjZocWKj5x8ZotaK2OiS3JH+mlo9uTxBsEncdOsYLvnievx1XQqZxYNY0B8jLqYRpWM05lro1pqOyMUpld4PvANIiepaRbKg1CPejYn1qnUzvhFehszgEORLA0dw9iWoaetAn9jP9LBIamu8y06JZBA0tHgIF399M45/6gBGia/QommORDBt4y0vyeFXf57BgxvT6M8LmdfOt5goyRmnUde/vHoG2RcMYHspi3vXd3Doqh6O2DuJUl4SATqnloLI1fWDfiTYB2TAIJn2SH8w8c8eY/cYPyBYA+rc6GWS/rPbZXDqF13TNg2QgnYhQ0gctRkJffX3tjD+dU4B3TuaXMk+oL4ISmI2zoDsHVKYCK9J1lqP21TePMmhcMqtYgxWHTAlcTCUTh0Nd4Nj92gBtGjuuWSiVgWKpt8zrNlK1xmT6AAT9a4n04xUmpAC2/+FySo3hZADBb5T/21nDCTMWpkZoXyAbAbjUwn89YE6lq5cwj+rzM0gmy7h4ONOQ61ax31/+AG67WkhX6X7sGK/Z6PYP4LZuW148cmvwOLFi/HxSz+Mse3jPNQnnc6IXaXC8wT7E4xrRD6x7FXSnk4IdHptx2bWfr0+lrdcnaLlAo/Bdzq/3TZCaw+IRFJ6/wLtSpLgqn+FqhszU7j4ox/AgfuuZPa4MJ177Ln/zasquPXxNlbulUST9Ndk+mOtG705CdJ0rQyTd6gTGVX+RLgjwqDQEPTzmQMdBRS16+T3rTbA/P5May97RwDv6nlVUp4hDpaA8M/oddoJVKdaKO+oIxGnMLIyh9UHFTGbKuCsS6dwytmP4U93TyOXi3jaYNvJLAWdSEdUlcXIxsp2VuKktHz0/GmlZCY29LdT43N49ckrsdcq0vlrBfv3Dh1nSsF/5/gczvnAFTjmxE9heDDC5z7+fPz4W6/Gnb9+E+6/8Sz84Yoz8P3PvwrnvvHpePJBy5HNZFCuNjBbJqMoDQYq86NrR5+F0JoGIQBPGLpiu7q9Z9dPVpTAJlUyZKs8FVMGEGIl713U84QU8WuolwGfQ/Kxz6exdt0c3njenXjpO9bgrvEcBvYsIb8gjexQjpPQ2o4qehUa7EQughpcNLlMqo6bky3mC5lJlcoVlQPDjpwuEbVyVVtTavxjyaXB/vPkuQ7G17kNgeucf1JLnsiZsY1cHpjoDeADl63ldpKdTzrfmbiHT7y1hFS3gWQkU0lNYSH7mCQy1E4ol3v4xnd34sbf7sSG7S38+t4ULrs6gV/+mQysgGI2weiCIxL+J2vIKn75Mvtfu0xesWJ5qFkUeCTNgn8oZ/WIiJ0nvvZB71/2aUGbCrkEcpGMypaWkd/LnQLBvtf709qPfE0ZNbC2j29VSOFEe4e4DAmqYy1X1+3X5/USUJNhCofIqxV29WO3+BSEctt9JjHAk1YkEOoGryQW1yNWj23ysk5lbNqWQFyOR2AEFoO8xHfT9fLolVI8xEOYxZQkZHM5bB7r4eH1Sey1aik/rjw7jsGBJTjkuNegUp7Gg7f/GO36Tg50cWYQK/d/Dgp9I6jXx/D6V7wKjeocLvvCJ1GZa6JaqXD/3Ow+SSbYbLY0QBMcZkmJvFv6eaNZCyAvb81rBBhXSWq7A/OActkgxQBcv+dvDUukM0KJR1tuJNWGEww5N7EDL3rFC/HmNwj0L4OHZLjHoxuauOyqBvY4gCrNBDok2ZN2WkDyU7MjCtBK6hMJPBkN9dCsi9xPCmU1AjI9uhklmXxQ+7CyuYitpyUF1gu0ysKUEbaBOMjQXG0pWerJ6OBeEyiP1VCZaqE4kMGqAwtYsnc/bnoAeM5ZG3Daux/Gg49WkM8Rf0SZ5UbQJHkbq0lcN8pBN0Zyko1ONiKSS/ale3j9S/Z0PU+3lwaH8EWo8o/w4JqteNapn8OXf/AXNKIkT5k76sAFOGSvPiwazCATSTLMlsDkH8AWz0KKshnuxgY30ppxY8SyWt4jJRuuOuPWmARImW9g43rl8yZD3bmiA0JK9K20QjbmJEnWk1yLQo4S8y7+7fP34lmvvB3f+W0TmSVDyC8qIDVQRDrKoTVRR2e2xYGfW1OKoLhrrOOFzWNB1oJO87Nx4XwSradugV3gYOOPIBhHG5p2sUGSdeYVgnbwuVXANp42+Fv7HSX5ixaX8Mvbu7jium2M0LAqIJVEudrFEXtF+OfnxNi2o81mYvS+mbCq7H6ZztlGFHcQp5O4494KfvCTjbjxhg146NE5XH9vEp+5Crj2r2SWJCY7WVGoeuJtsAPYsnQKBv2F4wk5FCP4C91w/ahyT1Y0ubBIF9XUSKkjsm/5wM68lW6P/UFyafGlCFu2sva9FbAQoxV50fuDDlF5mB+F7uOqcPJTGyGXRq8fs6i0WOJ/q5ma7Ae2t6pXgeiJ5Qn+QQL8PyADVI94kr+4Xo2R/p6QwUqvXAl/alWZJcyJD7WWlFqFf0JVGG0uHj4TpYD8tXgEOOccNQkiac9Da+vYsD3C6tVLWe88O7kDo4v3xaFPfw2qlVmsufMKNKrbtBdfwqoDnofSwFJkcl2cf+7b8OA9d+AL//EpFApFTIzvcGx8cwM0DS+59Vn1JZV9kzcEid9WSerG7gYFyUQ5nzgEcLsRa9z0Nh01y3cp3VDiSCcbvjwPwfvVyhyWLF2Myz51kWya6tbFk8J6wEXfmkFqURbFfqBZE9jOWP0WbImdHxL+BM4XrT85/DWa9PkkJbcgLY9Re0+7iQNI2lV0+nvjP5iGOChi3c9kYwmITEomlLaRGJS05tqY3FBBba6DoaV57Hn4IPr3GMJ3b+ni+NevxaVf3ChWx/lIAUOpetnYic+LDnYJWh4y51zOLZ23mZkGnnxgP/ZZWRAyUlD9hzkAbXJEoFu7fgdOOf3LeHysjCWLikgm2tiydSe/Bo0x9lppfS8a9CUAWvD3p08CgVxHIrDKkvAnzEu3vK+6Qe76kZmfItU/PWknuCeppSX3EU0eFGREEhkyIyLfhSuv24RnvvQPeP+XJtAYWYKFq/qRGy4i3VdAp9JCfbKKZFt9B4zwZmiQwXOaYJhSJZyrYOiPk44Zh8GAfNOCS0nrzzp/FEsc7DW1UnUsViWY2jXmx+veYuiC+5s2twI+/o1t2L6zjnRGjKeosKg12njv64s4YGkDlbJo+h1ipcRfZ7rT67KELp1JY+36Bq65ZgN+f8NjeGztDH59N/DpK4Gr/0RTLXsMs5PXkM08sGBun8n/y4K8fe8r/3At2HpwDpBcYvukwnF5Ek+0WPZJrRRsCeSySQySFwCZdznLat9GkAnTmjhr8mEJvSmHRMbth5vZwSiuSoW7qgAwCbTFCEkC/HrwY80l7ItN0q5/7BYJAKndOCbwhTfY3vva0yG9ysB6VL+sqoqyERI0NU8nBgqkr+YttACkac4/FwMNUQIIzOTbAuI/QH8boVDI4641DeyYjLFk6QL0khGmJndieOm+OOS416JRr2Ptfb9AZeZxndaXxooDT0ZxYDmyxQif+fhH8d1vfBPnf/hDOOjQI7B180bu69OIT3dr6p3IZEeuRqgqpx6ieRZoRaSGGkaAkU3Y9zdN06wQilgKd1pywzL3wBi0BOca6U/Or3n/N+o1XPrJi7F86SjqdSEq0cZK1f83r5zGn7ZEWLo6hWqlozK84Dpw5a9Mfibpa1XPSYAEf4L9vTeA153TwZwEff/Og974EMEeJV7g/N08e0+Di8XCWDZoaVtKO0Jkh4YoSEZJVRghAvWpNia2VLnjO7KihH2PGEJiYT/O+8o0jn3xvbj6+jGWqhXyMScv9DeSvMh1cJJHl7RobxwJ1KtVPO/pizS4PdFP3VdE9Hsixp35zsuxZbqFgf4MGnUatdzD9MSMa+E48usTD8chCat/b7FqHv7VilAVHdnNJH+OEa+BQdeRg2mD+RIOHdBZ63EqQjqmSj+JTCZGsZDFfQ9O45VvvhOvftc6rCn3Y9H+C1AcySA7UGQeQHOigq6uMf78xh3RBJfPn30Grbzd+3FkU6/bt+fxbQxJLFUohjZJTZRT4BnxAvWb06ahOKIYsMdIYupYAaZKomd2Ft+i1MjlkthWK+FjX34cGT4fAvET6FLK9/CBN/ShPNNCHElL0Cp40/AL10dVH8SkL2ZQKhWwZVsbV1+5Eb+59nGsXzuLG+5J4uIfAN+9sYOJWaAvD06+3Ehwg+R1XVj7w5Nsw9VnFXnY5dBejxFF7dG6ZoSMHZ5DM8jyun9qVWQy3oGUkQ6t2u2e55aeBmwhRVsL31pSknhSYswGaYp28LwAR/SBpSH+ntfJscY5MOtuz42y5H3XVwHsFgkAe2WojbQNN+GxkhH1AlUzSze4zX9m1yjKEIU9SjAfWQKn82ltAyig50aAehtMSQx00EdgHiT/VWa3cgYoMcjm8vjLg3WMz2YxMDzIM7+nxscwsGgfHPyM13M/csMDV2Nu6kF0aQBLo4Ul+z4Xgwv2Q6Evh1/+9Du48L1n48QXvBCnnHo6psYn0WxUlRBoWawQzUS/6o1M5kl3rA+mWa9l6QThM+xGf+8ep8oDrTZFRihPyjBZpyXDXZSDQO50c+OTOPUVL8OrTz0RlZqMOuXqN5vE/Y9UcOkvKli1TwGtehe9ljD6JUiIfwP1cC0IOnhUkwLiCpBPvUk9w+SA36H2Gt3fOQTAPPeDMYK66TgUxUpcSxD1Pdlz2ChjCwa8AWmyYBAuyyJ7SVTGG5ibrCPOx1iydx/2fOoQ1jTzeMk71+O0d9yHR9ZVeSJdmsyQGOlQNbeN2qVKtE2yTIHTG60OhgoRnnXUKL+OoTgOl9X/0IZPlfy3f/gn3HLnVowO5NBuSnAkFGGuIj4EITv77x7u1JlUUX4s7Quq34m0SdJQ1cZrOeaU48FmbyWi+zejOFK1SjuK7kVS50hVRWqFoYECZqYbeO9H7sQJp92Lq+5KYWCvYQwuyKAwVGCSX3Ougi65SSrMK8mEBH7f/jGHOEOWLNj7vr3jrfgGv5xj09orZMT3CskTdcSu5WiUaNugK4eO2Ue3a6V7ia3L8L6USQ8aSJiPQl4WbSxY3Icf/b6KG27dhr5Chol7RISsVLt47tFZvOi4FLbtFHWHMzXTSpwTBlqLNANCRyDT72iOQ2mAZgx08PNfbMLvb1iHrVuruObOFN73LeBr13YwOdtDf4F4KjbdVNFR/VhmAW7kWPdJDQEKrrm0UXzvwBENFUGQFq1XGFiGlAjWSSpBrQox+XLL3vEHrCWribSheqwo8Eko3RNiWe6J0VagOefGnvhJWHLqeWLeQ8Rzxiie0LX1Q6529WO3SADsYCiLWOy8USee0N8NCDq6URlcacEtnYsd9mkXWPr6Qc8/3HuDBEHyCiEC2iGZZBKDA/2oVJOYmk1icHAIURxjaudmFAeX4sDjTkcqU8SWNddjbsd9vHAb9RaGVx6L4WVHoTg4gC3rH8BF7z4dfaUM/uXs85FMZDEzPaHjM20xSuVLfv90c7TazUDfL4uee2QK5dnnNwMPTpDUHMgqGpE2GkHKbH7NmlNITPS6jVoVIwtHcfGH3809a4P6SIFVr7Xx7i+OI7OoH7lcF62GyAhN1odglK/73jgBPRpBSwgPJSqSwMFp+zVbV7TVBM9OW2+JQPAzCfiiBJDEQYcqWXDgzUL/raiEKkEdWhRWxdZ2kCSCJH8JoNXF7I4y6pUWCgM57HHYEJYcuhjf+V0LT3vlfbjw84+h1k7wkKFqi5Qnwkx2o4E1gNGGSyzwfZamsHxx3rHlfZzR6klHys7O1vHv3/oDCn15cTJT2JKcKmcriuT8VwmAPa87bZoMGkqkLSear+A2eCUdWnJJh5+zrutF6zHnqGYkOIXJ58oyaTCbTuJrlz+AY1/2R3zqp1X0hkcwsiyD3GAO2f4CGuU66tNl9vrmFp72dE3u6T+GBndKUIPkzwUkk6oyCiMEE4cUcCIgvAY37cP4DEosFca5BHyblUGIhN0flnQ77om5k1nS6XmAPsHUay68jAbyw6P44Ocew8RUnYci2V5DSf77Tu9DLt1CrRGLWZix6909qUgEw9+qFOB130VfIUKpP4eNm+u47peP4u5b1mDHtllcd2cKH/x2Fz/8fQeVegL9edr3SIXhA65Ltp+4YGyKn3IqwgTVtQh0DQmBOUgKeQ0Z0UfPBRNjqTUFlIopJv0aqiKou84pkcXv2jLOEpgjtBRmtJdQEch7m74HQ0oMoUlQe1cltzJYSZBTlqwGHgQ2Kti1IBK7hwxwN0kA0s7wQtaQkk8s8zebS+0FyrXTkaj8vWjJM/kMmwIZSYmrFR1vyuQWI7owy1heQwyEAoMR9fS36YG0PSwcSKG/kMTkZAvjk2309w8jk05jdmIz0tl+7HfM6cgNrMTYozdhevOfkOjWUK/MIT+wNxasfCaK/cuARBtf/8wH8NdbrsTLX38m9tjncExN7ODZA0wM5BtI+5tMICIPUN/uYN921ZjTZ6Ks19ABIQkqEUZthQWW7ji7UdvceEKgVnCWatfLNXz44guwz55LUWfWv/QvyaXtc9+fwMOzJSxbEaNWJQMZTbBcoLeKW+RSjNJw1SXtHDL6aTWJna2vb20IhXjt8whiML8Xab1XKy/M8EU2c3mcMHptxLLqgp1purUnfHJgcKOXKKrtrW7iJP1L9RKoT9cxvW0OzXoHg8v6sP/Ri9AZ7sOHvzSJZ7zhftxyfwX5vjSz+sUl1yMXFnJrlTqOOnCIIUzzM9B37b6TTSqBm/+8Dms3T7MlrvmV0/PFMc2Yr3A7wEhW/9nhgJMgGRD2tbHCe5ychn0IgbKtevMjmd171N63GbbwCGn6wCyx7WCwL4M//3ULTnj57/GmS7ZgKwaxcHUJfSNZZAeLHDTnJmbRbba5CudhXIxYyXq1wMH/RwoVq/A16FlibJMYjago611bPVbhBoiREMN0fGx4rm0vsACua88KYdtnhIkeRgrfOpAEwb9/RuLYsY4S+DaKxQiPTA3gS99fh1wm4qSagjlZIK9YnMS7XpNjS+ooonG02j/nzy+fz049IwHSEeVWkFWz+XyMQjGDjRvm8Jtr78eDtz2I7WNzuOY24N9+3MUVv2+jUuthoEB8AzXdCe4pKyrso7l141oS5jjo0VNeK8bi078SPqCiq7aHWpyn95kh6aIOGnMvpufWGZ2Fb0Bn+6njJU+AdQReeW5BLp+AnHR9cs2tWL32ohz3Y615BJMlnGoFv6sfu4UPAB/awrY+E2WWHODJ0U7JHVLlOgdrqfDU0IMc8VKpNKJMCg2FT8UbYr4BhmOgGomM7zfNxPkOEKIWm1AgwbKe4YEUmo0GBvoLmJupMOt34egCJHrbUZnZiWx+APs89VV4/K4rMbbud6iXd2Bw6ZPR7BaRiPowuupZmNx6J1KpjfjT76/Amof+iuNPfhOGFq7Cvbddh1p9Bplc3vdr2bzEYHsPBYqhiZ4fs+IUPFMqG9bYi16WevruhnR2ulLtSWAViG1uahLPPvkknPmGl6JK+msb9JNL4E93V/Afv0lg9cEFNGnOeVuJdK7XbImFvo7O6hZmAUH/NKBG5oFTD08LBOOcCaTM0KxJ/aQvb4OgbHKd9Qet5yubVcAB0D6qBC7VBuvccXGIM18JCTY2C0H81QME1BjgSpij91eZqKE+12AIe9n+CzAwMov71s7gJe94BMVcjCgjiY5jG/PnECkbPfn+ew34Nf53g7f88IbfPMC6edl7dTSmrvlypYZGs4Vszoiuf+fwRG6vnX7CC7IKQGV1dhEENSKSrPkB+F+bFbMhcDJASx7HPe9iFp/75iO44+Fp7MAoBldSYMohXSjwWq1Nz/KGHKUi5xnAFTpdF3429beg68EtGm0SG9/FesJGnLRxr274jSUL1IJSRrdq1+kvbPgVSxL5+jjpupAZKdHXD0v3m+jMhWFukjX+Lz0f3VPmNWMQc0DKNR06vV6zVsPiJQP4xi824IUnTOCAffpRrVJineAJjWe8KI+rbmng7nU9DBSFZOmDsSRqog9SmS/PIJCAa/cJfZ5SKY9WK8b6dbPYsG4Oq/fsR+fIZZgqF/CnB1o4an/ghMMjDA8QEbFH4BZTpMO14Sths3j2+wpjF5oUmNOi9P6DfVXJh5awcqKue3hfUdqcxlkyF1cBMSXRIv8SLgjId4Ok0SFXgflg0kZUygRfB7MG7hp5UtEZmwjo1o3jIFnRYHAjmVjxCsGufuwWCEATxA7zRZRU/Ukxg9BJUd7dz5NEzEBCIEFxyUsXaVi2MtGVVa9L3U+V00VrvX9Ggh0tVmQvtFDJmGjBQAqDJZGU0MyA/v4+NJsRxnZ0UOpbiEI2h2ZtFp1GDXs+6QVYuu8zMbvzUex47Aa0qltk4+lEGFlyNAYWPAXF/qWYm9qOn3/rQmzdcAeOeOZLMLp0f9Src5zEKJeGmfksf3Q9EE12tBIx/auR+RxUSHR9+zkPAiL4WIh/toFo0wPNRg0DQ0P49Kcu1MAlGTlVG7VqBxd9q4K+ZUWk4yYa9S66NJ6XJFlU9bZNj03wPv2OqnoNFARitKT3T49jrrwiAwzHcqKgmyhV5lylSf/eubI5j3/dAI0z4CBoUSYYS5gZ2grxK1dUJF/6eOkl6uwELTvEtcxr+G0BEpJhc8ojev5mB9NbZzA3WUNuqIQ9D1oA0EjamkC0DG7wJiODnDg3YavRBBaPZnX1hYW/D8wid+phzeM7GVUyXoglqfT5yKGwXGn+V1mEQ0R87W7Qrm9x0fPWatS2sBaN+RzI39ogK3ksVVKi57fBTUb+YlZ1q81k1l/fW0UtP4TFK0oYHh1AJp9FbWYO9bmy772zLFWqeV7byj/hYVQqWTVLa7F0FbKIKGBU668TNY0cPJ874vtI9Diz+OG1oioBqTitDaDqGVaLqKLAPAQ0qMtOoAiXEZL1PVn7jdecU+SoGkGfI9lropnqx0WfflAQFn6jyl1CFxeeUUJrro4uqSjCBJ2JMzKrQbxL5P5nK2jt41MwFJ4AJaox+vqKyBULWLt2Dlf/9CHcefsGbNrexDV3RLj4Bx1cdxuNOk+gLyfSQ7nFlCAtfaJ5fX5DjP4mkeSF443GXDHmMmhJXm0+xGCRuDLiO+FaXozoaMvEhgTpfcfkPkXQPEqgyTtbYqsM1K3prvANKHsNiZtqQU5TP3ntWhJg6Ibyrv4xC+D/ylE13pbMf0fQ67Yq0/W86QiZ0OpDbgzadD5GMlYPacXPOM+f5zttDHxblrRo42BgB91hMl9gxUJi7FIvKkIUESIQoY8kTJ0YW8aaSOeGkM/l0W3V0axWsHTfZ2CPw16IZn0GO9behMrE/Qz/NxtN5Pv2wsjyE5AvLeNq7qE7rsEtV12GXF8Ji1YfJgQmhSSdikFnCdBGyLPX1LffsRpkJ5Tg6obmGJHQ4WscnDx5S56/PjuDCy54Dw7eZ4Vo/rViJtb/ZT+uYF05jcULe2jUaFMS2NTZ8HNQEBdBNv5R33p6fSI+1esURAWC5dHEZu5jhkPMIVDFAov+aVaB129LrAkJc165wJm9S3I04GsrRNoBOtfATU50dGBPrNSek/Sj6fe0yRiJSNtQRlKi0bOk6a/UMbVtmhGShXuMojCcQ5NGNrPWmYSFrrzkt0dWqPmMkdL+9jDfcoKNybM/FdNoaHGNtMFVtGM3Gl1MTdHAhQDef+KhL+D8DwxJ0mrLSGAMydp5DE1wzEDJaaylIneJi5lN6UGBjlQmgyM5jCwZQrG/iFatgfqUBH7xEvBJhiHJovaQ5IgTesf6FojW94u994K4DOp51eSR1jMHftWAOxUILHHRz0lSWRsSE3gGSLsg4EMYJG1GNOytYMmoJp8aHM3iWQi55vooY8etVUGSzZEFBfzuoR6+8cNHUGRvAHFGJJvgow6M8PoXpjG2pcmkUmulSYJr8ljpufv1YmQ+TfE0GaA1QtbSfX15xJks7r9nHL/82QO4+4+PYNtEHVfcnsJFP2zh+rvonAF9BUocnjAF0CWLSpZ17Te/vsTHhEspv+YUEZBTacQ7ed6RAe9v4loFgYDf5rsI6KPnVyeYCjLQRatJXChDw2SOivF4ktRSIsSShmzZCGGVGrIyjMi6XWqfegWU4xITKrkbtAB2Gx8A4xiJZtmtKOepzn15k3exCoD+UkcF86YvGSBlxulCrJCULDCBr/wYSPGR1uRAZ3VLJkv/lsBPw2EGijEWjojneSEruuZ0OsnEHoLfoiiHnROU3peQzdLUgC4a5Rn0L9kf+x5zGjKFEWxffzNmx/6IKKqiTf3+eBRDq05CbuAA5PJ9aNV34t6bv4PtG+9BnCvy4CInk9G5144pq+k292K5qpEvvn2VBCj9Uet7eUKg7LFanSSB8vQknvr0p+PNZ74alXpDJX9dFHMJPPBoE5f/ronlq5Jo1CnAeVc9GfAj55b632R4Iq8nNxXB/aS4YlECDw9TYxE/1cR9Nql4vAZaeBneVEiQoHD8qHMSUUMd3SQNxncMcf28DvHxP/f9fs8wl/fnkyPX/3Xsc9m4qJqNu0BtsoLZiTLyQyUMLx9h1KXdbAbn2wh8SRSyusm4hCw49CM1W122GDZFCqMAej/QOaGZBOOWAPx/3Uyub60IiyXQKpCosbRQYGaq8kNyqOtvW58/qIZ9DSdWrzRWujg6jNKSxXyayhOTaNE6Il8CbsF4hzhHjlTCqww40oR0/pB5B3EbD8JLN2Vt8CwC7fcap9LQG1Ony6wAk/PZ0CiPBEjAkeeVcduSEJvKwGpV5z/AKKNNsQxmXOhkUWeAZY/X+6/ZamFo0QJc+s3N2LhpjvcP+lz09sgI7J3/PIDhQgvlSoINoGz9cwtA1UiigJJiQK6bepvQfkgqKTK78ZYnjBL09+eQyWSx5sEZXPPDe3DPzY9h/foafnwzcPH3urjmNgqqMrAnSgnqZ5/ZiiJn3BMkCLYeHA8rCPwmV7YkgX7VVzJTKEO1AlkvL4zAaMmpUbQ9SIgiffqIUu9g0BiRCpXD0dH3oruGH8DGa0jshOXU+fTG26lTiw+7/LFbJAB2yELxPAC550TjzpANbUpMRPIjKqXPp8x4JYBlihnHA2OiH8P8IoPixcGxPxh/yVwDkwcmkIgiTgD2WJZGLttFFKdQyKeQpQQgIwxwsu6kfmcmW8DUDM0Iz3IWTjdvqzqNONuPvZ76WozucSwmxh7EjrXXo9vYgB4I9ovRv/RoDK9+DvL9qxBnUpjd+SDGt9yDWnWcLfRk/KX0021gj8GdhgY4XwQ1uBCtr26qTsalREKbP8aEQur1Ax+56H2IiaBGVbxOaiNI/yPfnkF6MEIct9Fq6A0cmPvQ6Tf3OUEFfCXEA36oVaDwu/dskJtV1AKajctFnzeFcB5Ua9WYVmLGHPbEQYP9vcrBBWy6OYzY5VQH/jk8h8GgUEEBHNPe0AJzKtOAQZtNTMyqRhcz22bRbvRQHOznio/JVvYZTF0QPJ3811dMVmFRhdJhFEGTGu1BcyxPJdFotzEzV53/RH/v/nF8KtlsZWS0Vz/QNSOSpwBNRpDsMAJCSbfIJAVBogrRKiaXnOl9SM81uGwpsv19qE2X0ayQrDU0djJiqM5rZ4KeV7PY5E5rzcgl0ftbD0v2zd1T2gbyPpyLn7b5nA+DEsIEdu7Mk14ae9xIoYIuamvBWXGrxa1r82tQ071C+EKmHpDfix23J084KazK+ohDNNntxyVfW8NeCdK/pwSgi0WDwPlvGsXOHZKAMzH3CYmi+TlYwmuJABscyUmVZEDlg0l2iSQFT4qRynSmhPvuncE1P3kEd928Fo9uqON7v03hvG+08PNbm8zR6c/TOGW19A4AN94bA+jKnRMduxRAkHJeVd5nUHwuVqJvcI8bfM8k5nmEk8D3xekVRV6sZ8IRwi3pSJK9Oo8oluDu3FxteqjKBp1ugUcGK7eBUYxdPwPYbRIA3ny4P+gvsE21cn0mR4CTv/Gbta96KSskImCUFfhH+up+YITMjTYWrAR95xegMsB2j6ZzActHpWcXxRFSMdjespBL8X+zOUEDcvksCn19qDZzqDWynJETi77dqKLTqmH5ASdgzyNejmanha2PXI25sd8B7R3othtIZRdhZPWJGF11PDLFEXRa06jPbUZ1ZjMa1SkKDY4UJw6CyvRPCVQswUSY/q6fq1BvWFkRD4DhwkQCcTqF6uQE3vzmM/Ds44/EXKWOKCLEBDzT/OtXzeLPj/ewcEEStSppbIO53FrtyyZq7Uqr6IhT0EW76TdSNyzESfkUgrX2jEJ/HoL2Q4B8NWqQr1SNblStM6nRytIMfkySxQmjJA42pczIlA4x4McSgiAB23EN+HeivBDZk/Eu5I94PG0qiXSUQLNMJMEqUkRYImSEvwTKpr+vNwkKsc9kV8QPq6H3lI6TyKRlvcrHtx6nuM7Rmp4p1/Qv/+vDPa8h3PpzmXonLHWpdKlXrls5a6mpItc+vPbizaRG1pAllj2el0Hnqj5b5v4rwbDGJQi5OtKv9Z4Nroxz5DG9ftbz9kKcwAzKJ1WSFGnvXb+f1ysX3aA/1xzghUdkctiwvWSfjdei8UJoLTM3wVoevYBjIpwRbnVpm0f4ATJ/wPraRjSkNkmz3cbIwgH86MYKfvfnHSgVY5bn0Tkjmejpp5Rw/JPy2D4ORGnvLOkSF01IvJW59wbhU8hbmC5qrWGYI8BQPSEcSfQPSGvg4QdmcMMvHsCDf1nHLoPfvinC+7/exlV/pPkRQH+BEoEnqEjc2vWJtZPW2UAusybXx0syk2BfAnKG5tZMoGCxos6RUI1noSw+44mYIkJ4IF7G6K2YO/766FqxtcburzoJ1Zj/poQhJJSQJNcB+IcM8P/GYT1mriiNHWx4kmPa0iPVQEc3fZF8+BYBZcLZvgzfrBSMjR/gNLHGL1DSH2XL9EXJAcnvms0EFgwmsXAoxZr/bJaq4RjpTIQsO8Kl2fqUXM8ooFKCkC8U0UsNod4osjiDBrokuh00y1PoG12F/Z/2egwvexImt9yNnY/9Es3ph9BrzqLdaiJT2gOL9j4ZI8uejCjOoN2cRbW8DeXpzWg1ZpHS8Zly89MG1WK7gjDIG4TdpiDpet3CF5DRv8IrrlVmsWjZIrz7XW9hoxrauukGzKWBdZsa+PRPyli2Msus8xb1ZpQ05xQKGvAtKfCD8ZJotqj/H8j09IYUWD9wAGNPdmXlmv+6GxikPdXAz91J/fg5KdCq0ZHJ1hSudzPcbYPU30uyYZW8lxJ6aaT44sun1YEhjoxpm4uURxYUDE2gni5xGZqVujqbeXUEDcWZmuOT6KRR9r9hVZ7NxhgeIEa3mJR66aMnaU3PNv7/uYMc2c/aGf61qS3TZYWMpdUmBbVgKCxtrySQICiPMVtW+szNahW9ZoM3d5eXO4mlcDscGVM/rB/Aoxm+kTwdahB4DyjRxDqBYvpF7DX9Gbcv1PGQK34JEJZksE2yEsfsfROj3FACSSaVkOqMtcLsioyh7LtwYJIlnYZ2mJRWHQI1MBpyYXA0oXXZ0iAu+fIj7IYpE451/+q18aE3D6Fd66LTS7tAJXueSqPmcZec447q3m2piFmadDYJCdCLQ/JB2geTPRT7ckimYjx03xhuueYOPH73w9g81sD3fpfARZfX8du7m3zNaPqgdVH4HBjnKlD/WAJvv9dTowPHZOZCPhYCsCCFKlfWIkbWmhVl0ooVtYZxcxSNC5JFuVY2E8S35jxKoQ6GvO48muDfqql89P13NAP4Bwnwf/+gTYrQHk0GHaxvN7YxQu1qUmCXtaEBSRm59JNmo4VsMY1krMM+mNgkuleR1siKMZidl5O7k1Js3XnAHgVk8wSryeS+DMP/EWfuFPQpEcjl0shkIyYG0lcum0OUHkKj1YdON3Ks3VZtjj/HigOfi32PehVLeravuxHTm3+LTm0Luh0a3xohP3wYFq1+LgZG90cqFaPdmEVldiuqs2OcCAgZynT9IoVzlbLroZmBixKqtFKg76nP2KzU8MEPnodlS4ZRt34wQb5REp/45jRauQwK+S7qNT98RappP13ODUjTf1OMoDGwhBYwahMEY42988hUVpmGsDgdQrryw4GMXe3aGgEyYPCfY2IHojcnSVLlh7UjjF3sSFTO+lXZ5HrubDCREADnVx7G+vaGMt7URAKWcjWYodzD2I66fUj5jyY84k/RQ4vkZ4kk9lrdj3q15maY64OdgcnsrLYA/pNjPjLgZkD6yk3NUWhtG/nKMhGRWkqf3UPx8jNmWDsERCFvTbgdjyPgSnCCqnp9OS2UZAp5VW47Ok/Sm3UTILXtYMYwhrgQ4uOsefU9WSXPDT23V1gVLteHK3gNJtaPl6l4ZutrslHT3Uti4p9Dff8Tci4MMeJ5Aywz9XwRGzlrJEn7ctMWO5QUt9E/lMXtD3dw+U/WI5/L8tqgc1slQuBBMV73vAzGtnaQzqZl3zOLZGXUOyWHq2S1paF5gpEkLQDy9WO1APX2aM/TEc7JBEp9RSSjLB66byt+c+UdWHvXWqzb3MX3b45w6Y9buO1+Qh6JIyB8LGe6w9c98TczAXySojkHXYMecRFSjJIZi8T2aHs+425w60+5OeYCy0meJmaMauh9KsmT57XAiOG6v5ivBam6xGTNWmK6Q/A6kEKxQ+qzXfzYbaYBCjNTNw268YzgZtmt9uOExCU3ndzgCh+ZOY5u2NQLy5WywaQowRgls/S6LOvvWYbd6iRQSAN7LE2h2e4inaZ+f4r7dxboY/pvhhCBFPLZNPL5DD8mipP8c+r/t7oDLBcU+R1NhWuhVp1BYXAV9j/6n7Fg9VEoT27A2JprUdlxL3rtGXTaDXSTfSiOPAmLVz4LQ6MHI4ryaNTnUJ4Zw9zMNjQaswLfagR1fW9TA+imJsFTZEXMuk4lMTszjaefcDz+5fRX8uhYQikIjiSP+1//YRZX/6WFFSvSrFl2hZpW+7YJO7tNtWxWAj8z/i0ImG7RTU7TnnDYCnBkIJbp+EpUZIBe5iWBQCs8x7CfT9Az1rbnDYSucGpYokYgakbuWOJhcHMSdCK6BRIl9541QbAMSGB1ZTsqOY4NbriyowCZwLr1026du96/4wL4WQjHHr03b7oS8mVzI56GOTdOjs+6M/t3D8/SC7gf4q7JPgW0tls0VralQVX+SPZuaTdYlcZzKCx9tB6uzTdQ3w2rzHizDwZUWeUv0zppnep1YuieTIj0HlcNtwRbaTeIsZc/J9zpMZY/v2dfEYqRUKDx1hNsunxL0Oz3fGp1UBNfe+MeKDoRCCbldwpduz1Gg4/jSZjLHPOQVJFg1sRGBFQDHkOOhpcswme+tQFbx8rIZKiNJ5+MEoT3vnEEw4UUqtWMFjc6mc/NNaGEwav45Wl9u4oTHCbJy56GlAZrQwmS8hg2FAK5T6ZR6h8EUhnce9d23Pjze/DwXZuwZTKJK25L4/O/6OGWezuIk4YIWEvKajD/2uxRoEmJHySVQDpOIKYWFqszAo6P+jKI8xvxFYToLQiTb7lZMSDBQY2A2m13DrqskpB2oEfeJEEL3p7eEoImU1H2BLhnlz52iwSAiCh0BGgPS2qYA2vZfQDN8aZDHvi6aOi2sIpEHiWa0rgQc5+Hb2oed+pZxxzwtfp38BpJ4+pdLBlNYnQk4uqfKn+C/yOWAVLfP9aJcPI9tQGIHJijOfG5mH9Gj8/k+tGLF6LeKjLblDJwuhkbNYL9W1i613HY+6jXIj+0Ajs2/BnbH7kO5Z33oNscF/1+chCF4UOwcOUzMLzwMETpPrQac6hMb0F5Zgvq1XH0OkIesvGrnW4b7S6NGVYClp5N64VR3/qiC97DWbn5IWRi8ofv4OKvT2JkWR4ptLmPb9C+QPA6l103NXNvM80/+QNYZeUkflYxc9ItwVLIZsZ0lirZ4G5v+ao/cxJBgtq1+mCfJg30pP/VvjE9lkhMFHA46FMAJd4DmSH1/Jc4EPpJiGIlKwGgzTMVdH2YJEmdyazt5CpyRehtLTFCor1GAzkoQKWiGA89LoHbgqNUOEJoY64Eu8h1cOxRe2GgFHEwEK9zq3ISvNZ2js/ouv2v7iRDNoIwoXA0T9okfwY1k/LIkSgO8AS3TWPDO5WMaCMDAp5vCYXP56pDlfU5FEfXot2nJreU3Eme31zeRPqna0rvf+G72eur97uiXMIp8VWg+QDQP4UU5nvNxgrnYKNluhshbcFeEwEHM6svPz82bCVqki0FpW8tMblR+RzyGJKz0bjfLrZVsrjkCw/wHtHWZKlW72DpKHD264rYuZ2Y+TmxJFcdK78LG3Gu8wc4sKsKQdaFDlDT+57JkhTstSXALU71DhDqk6y9NCUCA0V0ExFuu3UjfvLtO3DbLWvx6OYmfnFHGp+9sovbHm4jHYEVQrLupZCyfTQcCcx8EE4KiTOVRDaTZmKxOPzKtRCTNn+e3ahlS9jsOrrZML69I6ZCkhAkDLGywGEcErMt1vcoSaBdQ5keyxwAO/7BAfjfP9z8Fhu6ETCYLIsLh6nYGFTZfOXGc05SOpM+lUkhzomjmxiuGGFovu2l9IBlt2k3Wzh83yxKxPSPYx6UQ/p/ru4JDcgQ1J9BjhAA4gFkI+SzlAQEXxlBCkghEGcXoIWFaLZyAieypWcHjeos0rkBrD7kxVh18EuQTOUxueVO7NzwO5QnH0CvPc2VRaeXRbaf/AOejqFFRyFXWMSVVL2yA5XZLaiVd3JiQCOEmfSjhCirVHnTS6UwMzWBfznjdBx/zJMwV65zNUG/I+TiM5fvxCPTaSxalORpcVapMheDtfyBdt6QGtXSUl+Z+v6uGrGNkaonp0CQ68T/JavOsOc7T5alLoxuqIdptsXZj/3hnVueGq9Q0Ofq0g8WEjje+8CLhZtqvwMimtkH83pyUGtgN2wCI1YdBOQ6QyEsmVRY1NgD0jYB8rkYDz46h8npBktHZZ0G7Q0NmpVqA3vvsQDPPmY1KrNlTjQ90Umg7MkZkQH+Z/MAwsrQ+C72E9og6f+oRcNr0NjtWvn6QGxumRKUTVLq7sGAHDaPz+dsla3sst/JeRGpXXB/G/L2hFke/HNDJpxEVD8ZJ3Bq+KU7ve3hZqVtLQjjbbhRsgpXm2SYLIcdAuPMjzwFns8JZ0p+PbNvEKOOOl/Q8Qk8iVWeP1DdWELILR9KMjsYXTKMH1w3jT/8ZYyHBTXpPuFhQS2cdWoeB++bwuRszO6JruUZyEn4s5pTonIJxPlTHkN+JU5fTwootRPmZEk5AjZEjXOMSPZAQjj7+mlmBXD7nzbhJ9++DXfc8hAe39bGD25N4fNXtXDnmhbiVA+lvJcIWiJkCaKtRVZAZFJshWxTCq0FYOdLY78jWDokR+8zWRu2RpWArLEhlF4m7LoaWukSZT+1ktNZTRQYbaIPv+uLAHaPBIAAACFhS+ZoRCbH9nee//5i8yIztrn1ejXTM3Yq/Tc3mCcDLt3IVPPKbnmWtUs/k24mqpDy+QQO3junEh7KYCPkchEyMbUBCA0Q0w2SgtHvmA2eiRkByGWFF5ArZDgRoMdm0pQUDADxYrR7I2i301JFk4Ncq8YOgIWhVVh16EuwaM/jOdOf2nYnxjffjNrMw+h159Bh1mqMdGkVBpYeh+Hlz0Df8H6Ioyxa9SnUK9tRr+xEozaFVnOOkQHhC4h7WK06h2UrV+J973krQ8A2TIOg/zvur+ALP69j7/3ybFYkXQM157Dpe25oj3p0Oz4AIS1CUvOOfZaw6WbgDGQ8RGpIgV1HZ/hjJD83bZxaJwKv2gbPEJ5N91PvA30h5wPBFZiNP1ZSoU9agklzGpWc2oA3IJWBmTuc9SGNq8DDToyJbFalQWAPXofUIpt29HD3A5PCWTBI2CbMOVRANtE3vOrpSFDfmyo8SlYV8qb3NDMnKoD/rAkQCAzmpQPGBmDUrNNhS2srrbnGtbYNfy7fBnBtAUPHbBplUPFLELbA7Ym58g6UtMsIh5Xy1hyyJEGDhtv8A9dLI484+Zhdk2CzN9RAiZk2pc4NDTPPAFfZS/JtntS2pqzKJxWEOP3ZsCida2H09kAZoDuWuA+qOsLakaZBlirUPDq0yEAHcf8ifOjTD6HaULkv7YG098QdvO/MIrfgkslY9j2FyxLs1SzVtkNlGMW0K+3VP3wdrRVgiIGNQtdJgwnyEIiSkgRwx0fOPU0pJMvzZJTGbX/cjJ9+43bc84e1eGhdG9/9XYTP/qSJW+9tKFlQPidvZ4HqR853gmeJ5HM09VCKNUuK+NxqIsD2y5oYCiKr6jwlOxlqI3FAmrl83+jLQZFBv24Dp0gd726kP3c+1fF0d5gFsFskAHQoKVcmQJG0iMXKoTe1kkU07RRPAF8RCfuUvtNcmIJcp4t0NkaUI/2teH07T2nTHepfsOVqo4slQymsXEKe6wmWxVGFTFp5Dv5RivXRhAJQcI8jCOyfIZ6AIAK5HAX/NC/+XEakgtQLy1JrIDOMXmoJep1hJBNpZ5LTrJe5pTG4+BCsPOTFWLDHMfy+psbuwsTmW1GfeQToEgRMG1QPUXoEpZFDMbLs6RhdfATy+QVIdJpoVafQrE6gUZ2UZKA2g167gdrsFN75jrdi2eIhZqYLXCjVyQe/sB2lJXlkMz0efGMBxFWQ2hu2it3PbQc6JPlzgzaM9WRaH6vGAoc+IxPZpu6eS2RBZs+qL6xhxAqxgFOgvXuzqDV2v1V0Zh8NrT4tGPB11nVh+mAjfknQNvvkgKmu1YghUxILLEkxFzM/3MTWLLuZ0djRZBK/unmLnhqfcLjPrstwaraKZx13AE5+5p7YsW0ScRQ7siFtfNNzDYaR5w0UfMKhyKhDFlwywmhIgs1nSAZI6Fl4buXwrn9hNW/EUk8E886KZAXt9ASsu9dz6v5e0BDXilCuhjHvTfbnJFzGaXEcEUV77L2YrbBCzb769fCvS/S1F+1aFe49miRS20HcRjAZqRWY5pAoQ3zMRVBkkJ7oZm501su231kriXv5atTFSEyngxbd56N53P5oCpf/fCNK+QwjM1RIzJa7eN7TIpx4dBo7JsXJzu4CIb5admR5shJaFd0wx0eD20XerLwEcv6zS21zsU0xoKqBVCSzUAgtIARicIjamFncdtt2XPnDO3HPHRuxZlMS37kpjU98r43f3d1CFCc4EZB1aYiFrFHyQCgWyKlPERZHIJR9XFAgbe3R3qxOgG7Ec+AAazwt5x+iL9LjdpsldzoTgDkslhfZ/BiLF0aYpDW060MAu00CQPeiVBIW6M3fPyT3yEVl2JdvYqkgnBmIkZWcTE0y81yfGAO5vq/bdGjkqEKESaBWaTD8P9iX5CBPQZy+WPevwTxD/40TigakkKWvNMkDI6RZLpiQxzM5kIyEqGUQcSZMiEE2TXLBJdg2VkC9HrG7HPPwaXOol9HrJTG45DCsOPiFWLzXMxHFWUyP3Ykd629EeeJOJDoTSPTqPPykm8gjKqzEwKKjMLLsaegf2QfZ7BCT0Dot8iGYw9z0Fhxx9NE44/RXolJr8MZJzPNCPsLXfzKJPz2ewIqVadTK1APXa6HQrJ4ordwVmVHuABHKZMqY78s6Yp1pwRUitOezwMd9cA7UNhHMxqqaRa3XanM/3HrobsytwfFqnuNmfvNPnWzPgg0nf/x+zN3NO7uZNI3JfDae1D6D9EH0c0krxFkFayXCELJ6BZhtsx1EWMoXIlx9wzqMj1ed1t+pGZytrATrVrOBj3/o5RgtJlFveAOsKBlhdraG6Zmql4D8J4fBz5JsBIE8CVRrDfEBMJKcfhaD9731rZEIO8wr4b9XJEEmtSlj3pj7Rsq11lMwgtk+m7MR1rYMkdHYItoSKOcTYS54+qo2LtvNv5DrYlwBPv/qBSHIgYeFzR/CkgGTkwbyE9GEM3lYjGmkNRMQXzmRk43H1pAZU/F9a1MN9fkEMbB/iumYYTG6StBq1bkV8OXvj2HnZIONwARNIsJcG+8+vcCIW6MtlbvefYqABpWuQ6IYLvKGRZoE0sEJiuM4UaAVwyAJ/mp3bRm6JgT04jRXha4ZyVwHhvLoESLwp4246orbsOb+tdiwE/jB7yNc9rMW7ljbYRVRKa88BCoO+LYgFEzaYfKmPG/G80YI3dQ1S21bRSiEy2Fojk8qnWrLFm1Ckgcxd5In5nklauUssx/UA0ITJkuahEW0ax+7TQLAh/oA8KG9Lqc7VUSA2dE6UpT7Ydprts2CmcR6s7MXNKEA+TTzATycpONwFVKm56EFm466OPYIkvBJb5zc/jhoazJAFT21Avj7rAT5SBMB+2IVACUEeUECiC+QIUQgQ94BxA/IoVbrYGq2ic3bOtg5TlU9EEU21reFRq2MTjeB0uA+WLbf87B0n+eiUFqAufE1GHv8Rsxuvx31ynp027PMB2h3EkwazJT2R9+CJ6Nv0ZNQHNwHmfwIkIxx/nnvQjEbcb+ebpt8JoEtO1r49HfHsff+RbQaLf6dts30Wvhqmi1+uY+n/UydBSCmfT6wO+atJgVmw2r+DF6S5ofXuEEphjAY4cxIwDRj3QgiukaMI2BTDiWBCqveAKo1VJmgYt3cjRTm9hAOLkY0svesvUm1YnVVmDrRuQTJzSwI17HyL2iqYj6DzTubuPr6R5n45UxkrO+sQZtO0Uy5jr1XjeLSD78EE9u3IZGScbE0I6BRq/1/SgHtuoXXwZsYJRj9kWmA+jPHe5D3a3C0750KM9+urW3Ayp81uEATRD9W13F3VL/vZnC42R6SPAqRzXMwjJQ3jyehG7uhB54D4V0mOQjyEtLNw/lWKBCs0/6kXaODgQJ+EaMJ2hvm4BjOSDD7aG1BSP/d8yxs/LbHEoPk0rAikzoq/6fd7SBfSGLrdIwvfnsd8plY3PtoWmC1hyftm8AbX5LGjh3Sm5cK3wn+55HpKPjJS6sMj37PRDx3Zd01s3aEKT1MDUVPbT4jzK2iClp/3iP5IKE1JB8cyPGIqz//6TFcd+UfsP6RjXhscw8/vjmFr1/fxl2PEdExicFSCtlIODgjA96zw4jJYQuOExBtN9L7IZ6ErDXz7hf5opgheXmqm/3RC70ldCyw7uvsBUEDqYgXoa0ZHzDpu10fAdgtxgHTeF3KxRx0yQ5fAluagY3zCOZpVmbmIMQqufC8itEmoxN2JvNEEvpVtpRFdbIs7T/d2GwWPJNwam3suTSDfVZkMFuuMDueTYJ4PdJjUjLZLpVEs0mkQs0sY20r8KS8FLpkAERZeos2KxHiJiPJkClxmBzvYnJqGlFKJCxTs12UKx30F7soFoF0TFptWdStTo1v+GzfCiwqLcFQbQfmJtZibmIdKnPrkYoKyBWWIC4sRCpFTN6YR3n0UiXk+oqYnM7jBS97MV74/GdirtLQ4RgkbUzjkq9uwlwqg2X9CczNijzLSWpteI5VWM6LWwIXFcs8AIezc7qBjeltG5WvcIWh63ty5sxlMx6sqhPYzzO7LA9xZiBWLTuymsCeBrf7JEScAmXwEH8amQOv6BGvGYafpR7j743ErMQu/n8bm6umJhz4HRIRVPGqKBC42KoaUz4Tz6OFXF8fvvLD+3DqKfswitRsCYJlG50B7bQOt++cxmte9lSseWwrPvLJG7Bo1TI0G3U0Gi2u4PUt/R01QIAquCTAe7DT4+uUAKiSYb5gU76ha03rlE4I31eq7ODzxoOipGqXqlQZ6pq88LVgpY3g03y/0JqgxFKrNsqyOXiRzbCqSbjva4z5gM1O14wfS0gBB349V8r4t/kg9hlYdmkIgMrAbLYCBTAmvTJaoI6Zzupf2wGmfFAeCH1W3iMMTSGnR53eyPJCtcSVBFL7/Qqn8/PRw/W/btaInmtKNlutJhYs7sO3r9yCF584igP2GWJnQHr+ZqONs1+RwxW/KvOcAKqiqU1ghbq8vkcyvUrBzNLUZMehY/7FwwRGOAU6oMtZjcv9Km5+uq4UdWA0KoowMDiAZruFW255FPffvwmHHrIMvYOXY9P2FK65tYoj9k1g3z0ipOa6uPvROrIZ8ggRaaXcv4pOmDW4tXF175DJ7DrSW/0XaFYbo3K6f/N939b1pBee3zt3ooQTRi04UiDQpNJej5KAgN8CdejcxY/dIgHgg2RyDKPKAqSgK4YiulE6hq30eATeNcN1PZhUYqxhcwSThZwpZNAo1wEeJiHwLAcs8o+OEqg1O3jyQQMY7EtgtkyBmDJpcgWUm4Gkim3V0hIPoEFSOcqkIzL6kBufTEKkWI3Zva/bjVBLynx6ysrbDUp2GqhXy2z7SbBfFP3/2PvPMMmu6goYXpWrujqHyUGjUc4IBBJISAJEkARCwiRhY+MENg4Yk2yMiQZjkg0YsMFkk4zIGYECRgRlaZRnpMmpc3fl+D07rHNuC/x+778XzUPhsXqmuyvce87Ze6+99lpQS9DZxTYWljsYGUlhuCxEQ5+Ek8qn3dRDLVsYx+SGSYytOQWNygEsz+1AbWmX/snkhpAvjSFbHEMmW9ANiuY0XvOK33UYTIIdMFjO4hd3LOKLP6rixMdNoV5pmMGGXjXvmdJEiSYuCf9vec/ivkWiU1BY1PEu67OSpe3dmwQjPZL9Ajyrh6wJ+sghrfecEYu3NVRjcWZYHkFClOHD368hKS5JyupLT8k4RWBrjNKqEb2IDHP7XOqPwNdweFoPLhdV4VSAPDSZ9EPGEgi7ngODRdyxcxqf+NIt+Ms/egIajWWzbeYUiua3/gYyaczMLeMtr7sCtWod7/nQdRjftAG1Vh/VKuWAE2V2eET9dCP4OcpA8p26CpobHImzpP+nUnI4uvKftj7kHkoiy4qcY5zmTWGJn+sA+P2zdly0rA62zi7mRdKgXA/3TQy3mDLFsq+J4th1Sbh/6keOo4vWDo/kQnEmFBVP1Qeg57y3NayyFP5EkMryiZw4/U9Ag718TRw12fFEQqOSnBsyXir/Ju/VWhdBW8Tbk2Su2+c17pGuTX8RnWWXClxstjMD+Kd/vRmf/8jT9H5JYdFs9bF2qodX/V4Bf/nPyzjmeDEIa4a1TLU9bRsEFjwFdpghW+A21IqUGk4qED33xF5/nHP+9KKIioOy59TEiGCDjA9mciiOFdDodHHd/+7EvffN4LHnHIN168fwxZ+0kflZHwf31fDg3g7GJmJLytpT9hZVatvPbSVFS2ElCainp7F95YZMYd3TBTTl3B5eD/8J1VCIUx/qdcKJIiYPopCKR/7jyEgARJCpZ5ZWwsQlRGx9nTi6YepbLntN6ci0HRoBkg0HC2eXnTCYcRRgpmqiINrqskaALoV+H487uaRZo1RBQYykkNbsW7wBJO61Mjb2JqQdgeykF55J20EhLyfVuyy+liYA0q+Q5zN3tUoHWFicRz/VsUPKg6PWU7k8ev0sZhfaWK50MVQW2055biM9WXukZcE6lcHAyBaUxzaj3VhAffEgqksH0azOor60H8VSGcvLVbzib/4CTzj7dFRqDRd3scPhHR87jNF1Y/q+a804ERH6bDTu4551chVdU20ulwTuIJMWNpgSfBJGLpQKNXa1b1oR5QiWpO5w6AeCIifh4UmIh9lIcHMYV3uNbqTib8UEa6xHH+b52d+2pwwHpQW8BItaq9GErak/v/+aag10qSlO6Vr/bhxZoz21PZeMlg6PTuJ9n9yGy59xMqbGS6g1GjaelJjH5zWVCYbDswt411uuRLlUwNv+9Qd6qFXqFMz4P/ZRIpEJ61+fz/6xIQtYZa/FAMoTJN0/TnIMPhJUX4uwf3DJI2TLg5eqic50JwKjCYGr0cZ2g8vkemJv1bBT5By6XcEOZ3/f9zEtipn4kURGQqYY+9gZkhh5I3nQ1zjXgL5HtSWO/8b1ZZ9bUEhDffSaOJIRLr+TR601KSRBEy6ir5T20BNcFqu2I/9AEoNGrYOJqUH8+MaD+P6PH8IznrwFSxUR6BK9kBZe9MwhfOx/FrBnPo3hwTTaMqWg4zi+3nymXRMBrm2XD5b3HlVPWd1T0CfRgqJjYyAUypOIsoondH1LdOy8dQXIvvBlbM8Wc3kUR/NYbnTxgx8+gI0bhnHM1kl0ellsf2gBQ4Md5dcwuTMugqBwrsngeJQhbE42TiSHZvbj7SyKDTlq0A/TYl4Yylp2ISkbl7TsRt5zVxFamzSzXEzU5jKir9IHpvFIfRwxHADncYZArguSwiE+m62Iofzd5X2tumClFn2y4znPVoEdIvlSHrmizdfSBV6+32wDU4MpnHas6LH3Ff43sp+RAW30L4WcWA0LB0B6/dLnFx6AkP9yaQwI0U/6/sIXEN5AMa+SwToLO5BHuSyTBTnMzy0YShFGdKTHLNWW2BTLpEEO3X4BC5U89h5OY2ZeUAOpikW218hTsgHb7TpajTr6qSIGxo/G5KazsPaYx2PVxlMhNi+r167Fa177Cu3tK1mq38NAqYBPfWMaP3sghfUb86hWZOyPimgRRuTXdivc/tV7/8Ikp3gH7U9JDDOo1Jn0YRadI4OG6EQBGEo4m3hPog6zJNCO49Dn1RihAdhVxPw5rOri+KeRmggMBYU2KrMFbwEPWmE23GWi6Ubnv6N90mCEE/0QbCLBxrq0x61Ca16VhnTAn8qvZSmfwaH5LN707uvUTMcOothnDkYyfjgLYrr/8Bz+/jWX4+1vfj56lXksuyHQ//UIVDGHeuNBb/dSWld22bz1YhvNe8PUkGVrIkoCq5eEJ1OR5R5Jl5pb6n6NhD+NQ86OtzaEowLUYdfns8qSbTlO+iiEKyTXJNdC1o86yDHAkisQSEMB/eFtIKeg27bxvqRoDPkcygnwJE4Fp8gZ0eLA+9CE9LluEu2wCKWbBLQmKa5gGN0q/TTiqDJHFlW8qony1Gq8+z/uRr0pExpWibe6aQwMpPG6l41heb6GdDYXyH9GjnbWP9EHD6z8Hln2+jtB+jwTWgBM1nmNSBYM64Drwxm5+no+caGW6gJRarfHLlghl8XgUAmH5xq44cb9uOX2vej2G0hlorES729wWEy004JYlC9Ba/tYBkkeSVjcft17XhBKr5/7lMiBOZcmxKrI0qC0t08JPdIfR8anYPZNMReOviQIYVzwSswSeCdhAiSPCDHp3/znLetkBSCLX6yCdal5cJNqv1bt4qyTh7FhdR7Ndk8DvlSrAkdJsC/mzPhHg76IC7kgkLD/RVVPgryQXyRxoBiQCGCUiqYUKBoBosNfq3XQqNeQycn7Musuzuia5Kd8LUqD0kKQfn4Ry7USDs4WMT2fQ71m2HZa7IJFPUEg7W4LnVZdZYTlOQbHNqAwfiL+9C9eibWrRtEUn3qV5Uzj8FwT7/7kNNZsLKPdqjtM61MTemCR3GeZM2f9WaULB8KqDfo02O+x4rakwCH8QKSLcsXW2I+ucbHH7Kx9egE4/GujWtZbV9QmOXfPaoJTTc4vIKfDgn165TgZ+6dOJrXAwJHCSDjlKWQOeYlRrzAWaJWosdDdPc8Rg5jErITphX0/MTGKz35zNz7zP3diYmzIEjvvU4cWQ0IyVeLv3gOzePz5j8YVL32BTQH8/9tHDE7+OQKJNpXWKRDjs3iLwElZTG7Ixmf6kgpQeDuclysaM57w0VKXI2iRiJgYHSQXwBnasta5z3WUL4jpBDFYdxmMc90Gfcd7EAmFArMbbGhjYkZqFDVQQuYxgXGEwccYpTLlWKAaVIXWQ2yTBEOoZCKZUMOT12FipQlN4F3YZ7P1ZVMTcarJrJZb7TZGRvO4eXsfn/nyDpRLeUURpR0megCXPXkEFz46h9mZDgqF2GoI+gZE2JLjmy4LbBfY76fT8/WaMoFwp9GAsmgBRm8BT6aDnoDdz9CZS5gOmZ6AnNeinZJBeTCHYlnEhqjqyN+NaIQihn4tomOfF4GecJn3gu13JRLG7oUlIWnTROD9CmcJ2xfSAnZlwpWRhu22R34T4IhJAHptG3sy1rnd7LDZAgEoLhoNQDT6sVPT+0vRAIKVnFVA9lxZ0QWQ/rv05nxWttMCTtk6oBr7cnDnlbAnwd37URkRyPB5fhf4kQTBJgXEDyCrTF5xDSwVZUJA/ALShhDI5EBBeAZ5HJ6uauWeUkaLHDyi2pUT4wLvw8rfBVJUnzkVA8nm8kini6i3y5hdKuPw/ADmFwuoN2RO3GB1k7wVyFJgxWWMl3N4yYsudoKbHa7CJv7XT+7DTD2HkRFxqmtpRcUxrRC64giuxWyvwuRnTXVvpYKaMaajjGcgoyXNVYI0rAVg03AgqiOjmLH6DuN2fmCbghhJftFVLlTa1POXZFCrPgnsIhPdMSEXWtt6UsIqVslEbI76h2VlyrlvfX43NiJywbNQvSpcwz5eOx9t04PH9PQjImCff2xyEn/3zp9g272zGB4qKZfEw61JCCcCiFx3EWbZtecQxjccjeFV6+wnf5UB+HD8P+4rejagj0Zd+uAiMhTZ+6yGjVWdsHRlpc9WmN876h2E7rnmg0yGPIHQSypJqvN5yOYOojouh9xtB+thC9Q2K68Vt8EY0fLVUT7qQES7I0sSJJnjWrR7ES2Dgz8Gxxfd/VHeCyddgsoo77kmNm72lDHiqCRCpohl5E8bY2QR4gZFTkAJSYUmmZ6E0OfAK19V+ux0lSi6at0UPvDJXTg001TTMUm0BSWS/S0+AZ1GHd1ezhGVOHFBLQW9J5xIcD4HiQ0k19kP+0970FdRIU/CLKDG6j+msMkJAwv6ETWyH7Lft58TjoNpdPi993FscknMnMsNgJgQkN/ByREG7hCrozqmL2xwlNgauXHyyCx/7Y8kZ1ynBrra+tPn1dt7CI/kxxGTAMTxM/t/lshFqJ7fI+kqCD6Q+OKVA20kQyHn655nvcBGwgXQ2W2BAHsS2Ps484SiVgASKLXa0FGZtM7BSiKgX4szYNrgLgoESaJQyKVRVOlgQQEMCbC5/5TO2w+Wsmi0sjh4YBbZfC4Geq/8xTQzlZZxn4x/LSpgauNlNA9pDWTyyGSKaHfLqDSHMLM0iOnFISxVS2i1TGVO0Iz5+UU877mXYsum1er2JwFAEpQ771/Gp769iI2bS6oGRyKfwece4BVidbtU9sxdpU4PhOAASFggirowQJurVxzXoUFR0lvd4Rj/PolZJOwxIHmlHfgcHjSUmJW0Y+X6cUU2P2yT5UIU/CGRS+bbRRjfe4krmMhkjzvXJNGDloe0VGKsTYws0vFQuYZRgyCUYn0hi8o0SAqVVgF/8qpvolrt6GRGS1jKpDKGsytyMmStLSxXcXB6OW6RX3nEz8zYbm2baPgjUwCWP0dBHH6Y8Dlo0ew6+jHhsbYBoXfeS5q6UBqXb85sq6Mugv2em3np8wkPhup2CT8OJwApmz4gNyZF2Zb2k/fUg+qi80qCHCwdCldks7E3QlTDPCoe9n0moivGFvvougCTWeu6J0KCG6HolTtOhgTYW1UGdZt6JmOyigRRp94dIUsyFlhJ4yOfuQ/FvJBhLeGp1rp4wpmDuPiJBRw+1NTzKY5WOnfH0RG9nD61aeqmdnbGdkAU+FLEXw9GW/SBZ6Fj0UZ65HMwgiZJm5S/1oQg2WagOFuA6mlvbKqkNrGVsBd2tJH7mUmAuSr6defIny9uJuppqiIaScDbS/41vUPIKdGf9ZNGz4iMeRVjNR7JjyMkAchp/ix5ukI2zm6N/vCRAGIZro/waYbuYyAhu05WphLgjZnPLFbH10TRryga1R202j2sH0vh+I151BrmXqZKhNLzl8AvPgCi/qfKf8Y6oxCQrCcZ65K5f00GhDcgPgBe9VMFUHq+h2eamDs8g2wup3P11gKwqt8VOrwX7dqckgAozKWC3ZoYGCogNsPSIiig0x3Acn0Is5URzC4PYf/hFIbHt+DP/+S5LmErm9MO03d9Yi+6edEm6Olkg12TCGty9ClYnHv1r9WjVCOdlRV/0MFn2KGZSuJApehNIB47lMuxI7INzQ2OM90u6+pVYLL/rhs/mPCEUz3YvdKW13wBIlEwQNsUjPHPbFauUSfeWiGxwqOiW3AnS8jghqrLgwirEDnYeUCpBn6oSuygFBBlZHgAt9y3jD965ddVOVIOMSGakgAVkJeEboKsg4YoNf4fD/b6g8ui/ycwxPtApdoiaT4mLQ4N82HxQC+UozXOEdH3ljDC8ZtPRc6ARwftgUi+C9/zxcVJDGv5GEoUUBedIjFEye6h/bs6LHpvXZ+Rng8GKwWiZ0AL3S2OwSMkIoG7kOCoJOzGo92tvK61pGxiI6710H6gPXRQiYziRvoKvmZ0bTkHwPaPEV5DNS522o0uJlcP47+u2o/7diyiLBK6hnXr6/zNH0whp2TiXCDpsuevqyZAAQnInsGWjPgg/uP+D86wN/TA7h0TeXMSXIGmhzKaFbttuNSvPAdbEOQZkIirLRmflolrKia68txSaPEMCb4tWqDE+0U3wV5HXEt5z52X46icxAgpcqx1ZFwPGnax/aT34NBvEYDfgEdbP4hoXtAMJhBbvNozT3rLzk1YItCsnDXCAJXYpOoS5wQv9y0nBFkaLqk4kDhxnbgli8lhgflMQIKVv2xbUepjXzOTEShd5IBFNMgUApUomDNPABEF0taBegA4OiAJQq6Ig3sX0Gk3rdL3Baq0I3X2kiRAPnwGff2vZLWGAPR10MMSBEUOlKEriUMOmVQO2XQemdQAUplhVGbT+MMXPwsb10nv38YchYdw7Y2z+PYNTWzYOKjzuBz70/M4wNtUNuvEf6PzmxOy4jiCHfoG9Vn1iiQJJxx28s6dGxBU8vygThAG5d+k384DQw/8hONcPJgozRoDhiZsJBRR6Cdlh41VXs5uFjhQPgdn9r2/TJlRCzheOYVA4TPStCj2Ksp6ysxfEmiH8ilcT1770U4SVLa/VL12EErFPzU1im9esxcvffW3UB4oab4n1swGrtAxwQ5bSS7lXyo18y//dQ2A8G88+0MRZu9VKkr5fUL3flXtGoZ/9VaZH5TWPzXWP50TFT533geCha8hLOQuhHYOkznnCDD70OvnUyOWOErC17HRSuV4UKI3qv9Rrpsug7oONEmJLn40kLLXZpLB0Tibv6fqI8l/+vueJBiHxP7Y8WMJf4Cz9XPxjzsMqrATnSA5Ksf3G5Eccg/Y4qEBmQ5dChLXN3GexfYA3vORu0PvWoqPRkvEgcq48KwSZhdkqsgmeiwZW6mzH3IzbwNQhMl0A3yfhnaBj3161S99fJ3+cN8BIjFsHbDqpyuhvW40xNKEw8ewtS3jLSPjF/lkB2WkHe2Lq9GKDEUmqXFAIh/FuxxlU54SEZa+tI/Z/om8HHlb2oYLZ4+3iVNp3ak6biybdvVvEYD/zx9tSB9cbpgLV5DIkZgKCDrY7ggmghQKEzoLOPR2Q6Bw/W1mfRTjYH8rlUJpqIRarY5Tt5aQy9tC54ytWv76BIJ+nUkhmzbYX55bSH+yUYTjIxWCkAKtVSAmGFnkMpYElEs5NFtp7N05jUy+YHBVCPqs+qXCl9eS1oB8ndNEQEbl5E8qnfefkY2YTXAGLCkQrkCnk8bQ5Che9Jyzoxa+VxBXXbOAXn4IubTM2vqcfLeHDnu2fmAaouJEHM4cs7IkLM25Y2k5uOJYOFsI31OlsS8jk0aQolcDeQAU0DFJGTvodJRLPOP98FYtfZ0SsAOfB7cSNB3ylENZEhEmhBqOfNwplNMPM4mR9SG9WT38SUxjb9knEpKfNRKZ/P0n1OmolBfsZJWYGpnu1gqQn/XQ5WRUIQWuWTOOL37rPvzhK65Coy08ESF++vrklELakky5n4tVHwP8dRlAaKaQ4GcfP4xzIqVeAtQ9MMll9k3Jbo+f1Q5ST4ASf9SXPi0JsolKsYVk98vvcdDL99SCwcEhYmvjrPRv0B6yK/ZZFc5ExAOescFC+4FMdTnptZ3jcDSRH0OxXeExtKe8fZRQxLMA7/A9SYiJBM8esc9s648cA9ORUB5CLJODdokhaAnehKv42ZSEXRtJCjU57PbRbHYxMTGEr31/FvftWFAuEbEHeT8vumTUBHVkz6tbYGwBGHqRFGfyv9u79nPHkwLC9zKKSxUsVViNfXxLkJ1lQaTBuRcSWJncUFY4EhMtcQnyyyT00vnReTr8GbYkqPLImX+uc10butYo6btS3yPl6o6WIDDhZ8Hm4VEpCKbZod4mtr9Ftq1vCMCbfn1X7RHwOCISgBWSlbqybLFZhuyPILghM8wkG/l4R1Ke0w8HQnJhdMnHkdSn2xdeWqr1PHDacQOeURox1OCrvgZ56avLAcyAI88n0wD295RD/lltFWgLQGB/SQS8ZSCe2NPTTczNLiInkp9K8GMLwEb/5Gup6LUdAHIDBP63wG9sXCMMSoIQ2wb2b+lMDo1GD6eesAHHHL1ax71I5pHXmhi2TLjbSqNek2AppMaMSnUaw1auNTXQ3RnPlQGN4ezqXB7lWc3bYcwqOrJ8I/HKNmtEGIzgl83mvFpmz589UjtcwmiQSjtLQNfxBL3edAMk94MHXZB4IRxMeDipI65v1qsmZUPbSCn7igzgNj4YEyM7VckAd0dCr14kabIkyg5p6vfTlMYe7JPLbXNER9oqXWDN6gl860cP4iUv/zx2H6ij1TFeiKBJckmEN6AmVOk0luvJ3v2vPgKgHfrwUWFP3o8gD9picpU8IgR2wNKEJaJogcvh7RXC3bJW1E9drpugE64Sx32qiIMHVesKeDXcE9JbJ1r6OuFL14VcR+eJsH1PBESFc4KBiwcISjVLMp4V0pyLhsnPZOWMEIlsm+LQJDLwSiJhzCp6f9vOODdUxIIHfS1kTZJ8qvoBTk5k1c+vuZ7pFaC/50mRrSuvRD3IBYVKvbpiWy4WunksLGdx733LodVihLg+Tjt+EOODWZ1UMnqJBduw152Yp5WvLwLyLNg6DbbXYYpA++GBc2FLwpsdid+VKyWjfzrVEGSFDamM3AIqhzKBINxvyQdlsGnipaqT+h7DyILrKfjUlreXSFYO/hsJ7klK35etZbZCuN8lWeK0hrWCyd/RNKTX7aX6j+wGwBGUAKQVIXRdf980zEhDH9iDfsb90vX3nPDFA55sUVs0dgiGfnhCQ1sWkPzI5FgRx6zP6+GoOtiKLmT0jz6fE27k3+V19WDw2Whh+ps+gAR76flbC0ASgZKM/2liUMD+g3XU602d5bVRNnpwGunPhDfif9OpnPb6mRAoMVCr/ZwhAP41f0YQAkkihoYHg4QnKy/57C++dDVGc7PYubeuKoGNehuNuugKSHvC5tiTVbzBwDE757x1MIRhMGC1z/Eqhe5XGjhR9zu0BjxBYMHESlCgQ6mWNEDYi+paICGRPVet9kNL2SHpwCpmgHS4mlWDvk/+PR7+Zt6TOLi8SmAFbBWt9ze9wg0GNAytPoNsAcmDAJMJvzbhsNbDyV0PXU5XdCdWr57CzXfN4i9e/SXcfu8Cdh1sYO+hqq5PRWl8g1Qbwhi3RPX/zcPuid1Uea75+bq2GbR6dCVHeUTmdPxdtnPkoVMVgaNhqAeraZFZxcPuM9sCutcYeHXfZTQ4R56FBVjjcpIcZgm+rT9XpXSk2ex/TSfAiJt2jdk+CnPfCuvbJEaU4Y1y0FZg+L0LWhAW0AKSQwtj9Qlh75h9FboQUpkvmtEkuUrGrXFtffEscQ8TS3ns/qgqokt/yx7f82AVWzaV8Jgzp0xULCQQwOFl45BoYaNHWaJICi3RqMZI/inbWuTChITZE+GwWiQR8AoonCN6BtvIHS2FA2Ew8GFsikDPTyKsnsDZPbCvJalVkSxNPiOKQ8VF1eYJrRvnzYR9E/0bTDRMVQB8aoTJaRzXtP+LqpQBATTUSE8TWb7pnAgBPXIfR0QCIENx8pC1KNWXifwQ8aeeNtW84kY39yyDDwNPS1naJP4wCSCZ0BWi/MATUtSa8RTWTRXQaEoCkFpR6ZMFrVWfTgGYOIxUz7KY5WtFAVQcKItcWgyDRDhIEgizEO6m8tjx4Ky+XY4dcv6f8L/qFdjRqZwAJd1ZGLKK3ycCtCWgAcTaAF39b16YCsgUBnDXzh7u3F4x6MvPTRkzO3pDGV953wk4dXIaD913CNWGJCJZ1CotDSjZvOlkmyuf9XdtiyRw5ERQJ76ssF7o03pQ9NEqBkXpz/H7EZo3KU5WXDGbj57mgU2uM/dRwYwws1SMWlWrhLAdwAG6dzXGoK8XWPVRD4BscHuNOA/P9pMGoi57mtZXpFqhHrlsdzB4eKBi794ONUsojIDF8U67t6E/r0JUXYyNj2P77mX83Zu/iru2L2H/fB93PbiATk+QgBRanb4KxbRa0h9PWLuuePj7Cp0PYjZAoyU2tBOYmhxEdblqh7kp+kdUhex6n94Qpn7UlSd5TwK4jFj6FpT/FwyYHCaXcTkf/zIejo9XcmzLkzJCuRTpkakMaw9EmDo+r+9ft4SNLopO1Aufn8RTck8McVASmo9ohjPG2yBaIOgkn72OzqU7h0g+Z6iaaY3tfABV23MdCHIWBG2wc8f3krjd0YhIA7AgHX1kVY+8pyqR8lrLsz3M7O7hqY8q42sfewzWrCmiUhf7YPucM5U2fnxrXdeAtBzZhgpTDcEW2eW4fUaehE8t6Dlax4pelfNcn3NFi5SJgon9mFZAZOnba/nuonUnE34vmJRQy3XIoO06C/Z3n9+XX5fWjSak9kftfT3J10IuKI9aIq9FgrZ7Up642L0LkD9bEpq/i+poTNhFodEXYaeXIrP5Tf8vU+rfvMcRkQAgb0IvJMrIw7JMBSijOIcvRss6DaJjT43BXbNzh8YIPfKwsgBHhqnY/7Zw4qac6v/LKtLg75CyQK6SvZJrYIdK1Lg37yHLlAkf60iMjg3K/H9Ox7eqzTT2755HtmD9XYO7XPhHgr0nBJoU+PcE1s+k8oEjQPa/ogCBKCjtAEEEhC+QQ6E4gH0H6vjOz2awd7oZNoZ89Gq9jUedOIYffe4cvO+vplCsGxrQRh4tkSiuNDQQScJi8ChHluKcfIr2vV6JW//PoEa6whuszX669/vozeAoAoN7Vtof7FUr3Ne1OX4SeXx2O1A/SPx06WTatxoCYONhHHvTdkaoMiMb3MRfzPZXD3B1B+OIURQsCWz60Kfm2vOD1RMV9pV56PJhBlQOIQdPBYpTyU/4vVbEyRjJrWYXQ8NDmFlo4K3vuAp3btuPSreEH990APfvWkKnl0Kt2dUA4G/zVx6JItCHFsifEaShg0y+iEsuuwAbNoygWq2q4JQGMzU7slBAxvsKdncQ5DLuhn1Wt3LVBN2rYh78XsUFsqEHa7ru6X4KOgrWrlF5YjcLMvjWEZmk/S/lneXdqWufI0mJ6j6qgSbshV3winwP2UNCDrYKOqGFoUWCfXa/AtG+mT4XTjwLCaWLEym3wq9F4Ai4ap9NiXgy20/rOu80Wop61pb72P3AHDYNdfGpd27FVz95Mo7aUsKhuZbuTXHCbPe6+OWDS7j+loYiQsZJYKJGQrHzOlxZVNc9U+zEGKtV/i6+ZBclJAI8I/l3cn8i5ESGaWLu33UYYsMrMvjJ/ueAQmwRui8CPSu8pUTSr5q5UfLdE2xDb40QqEeKJiNdTyC9wKN2iBM8xWRO/i7CbSK/bimJYpTdFLrtdCbziHcESh9pMgA6H+ttV4V5NEun7KUtCHpkE+2RBasHqludRllJO5CCPjQ94fWwyqDdauGkLQPBVMRaTyTreGbpW0MqeoO4bFNLgiA9fiHC6X+zaW0FqA2lfj+FgYE8ZmZbmJ5eRL5o8L/Bv0HTMyhuWZUvr2H9fQ1XHvSt+nfSoCYBEvgFlssilRFCkP1dFAd/dvthbNu1jPv3LZjZUFrmzzuYW6yiWmvij688Gv/7mUfhpc/IY/7QLA7N9NTrW1oCjUZThWfyolXgfvaBuW/Wil4v2EbUg9UPNlbf2l/n/LTO8npyFmRL3a9bN7sdwgye0pozBrgr9fksvbl42R+ytLUlYy9uTGA3YWECQVlpudt0giOhzIKTTwyQOKpGTub6p2uIZFRnHzMpIaOdjHPnkSWczCg1yraIoxFMQv2AJKIVVOPSQtLroVgootfP473v+yZ+fPUdyOQGsXf/IlqNJurVprZv/q8MwMlN8Q9Z/apB0Mf84jLS2RSe8/zzceJxY5ifn/Uq0a654ezmjiH9eo5DBpKcJ4Qkv9l6iD1aBkQlz4ZqmqZL6ZUqeg5L20VxCJxryBN0alIQCRDBHDv4rRUUXBfd1dMSMtHLZzYUlUL5ukzabP3FxE8TSjXLCTTM2B7oRZ6JJTgOr/ue0NXk+gCmBiieC1SzdIVET5CUfNoWLgSw96FlpOuL+OdXbcX/futcXH7JBPbOtrBvuqlGObmMvc71983gB7cuqQx3Me9kdoJyNpzpRYkr24W2HIuUqIQaIkYU9Ix8gTCyZ+Q+6/NH7oeqJoYRQ4Ph+XcG+NCuDYkAcXvv9fNsdWhCr40TrukUaGqOnk4kRvx8cMgmJ3ycN615AYXjOFXkeKpwDPQcMsRAzmffiu1eKlPvt3qtTK7S/y0J8P/rR0sUwexLXUCJbJ6mMsY4Zr9WDmrfAIbkRelgRQy8z+hzpoHF7TOj8rUExaIIAB1XRr3RDgec9qxoPKEHFckuqRWJAAk6RA0E5pQWgRAAlQ+gJMAcdu9eRKvWQEY9qV20lvP9evB7lR/6a/QH8CHcdNZ0wDUZyKtHvPRw0+IVLxMDCtNl0IMo/A1g1apR/NeXt+P+gw3cvH0Gs5UWSnk5lPtoNNqYnlnE8ADwnteegGs/cjwuOK6N/dtnsFw1o4zKch3tZle964XsyAqWUCNnwW2TGYQaRm00gHjAdwnf0Ov1e6iB2gNs0qs+YNfs5amFa0qrU8KxSWYvx7mMHCiTf130O3Ifu3FyQHvFpixH4x1ZQ6FfSzKY8w1M8Tfh884KSqcRTG2RY2g2I66ZB9KsiLXPq6s4fF45eMgF0KHIwDL3HqxWW9b2sX6zrKM8BgaH8YXPX48vfvaHGBksq3bE/HwFdTGu+PUAgD8iCdBOTwtnUg0pyTXVRbNZxx/96dPxqFPGsLS4gHzOEj6b6hIOhqnaUWjJ0F+D5uXaShKkMDpJe8GOVn5dxvks6baEL97/wAVJcExsbVlg1ZfXBI+kPfm+vw5H0vzD62Ee0AX3iKDErSG8ngPE1k6QnGUh4e0KBj5ZA5pYqIqhqj4ZUtFro+9f2xpQR6ywxmRaRZImpe7qBIjeUZXsNqMgQ5x6HZHl7mLmUA2L+6bxR88exy+//WS85uUnYrnZxT27a6jUZH90Ucz3MF2t4yu3HMS3flnBHbct4/nPGFLnUrUL1+seixLn2YUAy94+PVZ0esPH/EIvnToLdvxEyCbsW3p0UG4lkiblHzWxDqO6PlkQDmZ3XQ06EYagkaAr99X2MZNqnimOKfjEiSo8sqiTs5EGYpp0wZMQNg988oOjvj5dwFagFZD9bjqNRirVW071OvVMYfwRG/yPnAQg8ZANQsKWEf5oD+mCF4GAlrCD1SoyIS7h/eQoF+pytHqAWUAQyHU418XmVTnt/1MvPMyFJzyykxuHLGL5eZoEadWvwkHW+9fZbUHHhdSzZ3FFf8qYu9EHwA5+RwCkutcs2/6QKBhIg8oHyAdhIJ0AgEwP5JTc1+lncOzRq9DolvAv/3E/brq/gZ/et4SbH1rSKmGgZNbHlWoTszOLOPWYEr72gdPx+bdsxAbMYc99UmXk0Wn3UVtuapWSz4sCoQjVdAxaDyIovEXcuLL56AVgY1OGEEjlZf+mB6iP9KUEPpbD18QI9N/19wKRz4heJDhFhTBLLkjY5CHmfC0fK5QWgwQCE+Ox89EOBj28PQgEmNo5IjZOGGFjIwnaYc+DS0fM3M9AP7NXqmZoFEe+Ak/CLkHow1ryQZ8LU4EUJKevrmvSF5V8WJKeNMbGxnDDDffiP/71S+hUaugih2q1wY3yfzzcRsnvDfeFCg31BWFII9XroNNs4G/++lJsmOyjslwN5FmrqEi69fsRrklk4zNB5xSFtY5YfdlmEbia6HNS0jceykRr5GFIkCFs1r+3iQFLmKJXg6016+fT8dGqXAkWeg99koiJekAagngDE1VjjdPwR5JN3b/OLSBPIMgie3+fz2dkWV/zfmZo0qeFicD9Ypsr10i0NTqoV3o4sH0JTzh1ENdc9ST8x3vOxshEEXfvrmB6vqZJSy4vn6uLW3dV8fmfLuE7P2ngFzcs4glnrsXYeEkRP22JZ4y130tqD7gAj7aqPCLq/dJ/T7RGvKUV5HzpraUtLmcE022RZ6vSRKgS5tcsjFfbz9vII+2E4xQC+Si8B4EUm0ww6SWhibSR9uT6hbawGw8R1dP/l/ZEw899eVhLytZV4OG4ZLzTDORF6/1OdzGVS9XK0+VEVvPIexwRCUA70T8yUReHDzkKEpzcfOGxj09fcoeXeRBFohclZH0xei9JDgYhXo0MASNDGbTJtvXxLkpgRkazZbZa7SsRUJ7D2caKAESdAvnaEACp5oBDe2c1hsexnZCqe+vC/2iQN1lLY/yLbavpAlgSYMQ//ZPKIiNIgIwOSkKg3gJZTQYa7T4e8+hNGJuYwH9+fgd++JPDuGNnAz++ewG7Z+oYKIpioQmDHJ6tYXZ2CZc9dRWu+dzZeMPvjaJz+DAO7G2g182iWW+juljXz10qieDQCtG4OBrFnjNJYElRFoeCtapypi9RADt7fOzQBX5CkKQ5kB9OxsCXc89ni93Ix265z//K/+Lge9LQIPAALJmLhDTqxZPjIYe/Ig96iDr5T5emHUbWvrZpBZLILLgZzE3ZUx0J1GQusqctYdDMUPnfVvlLFeVfwxM7SfB0IiGFkbExzC9U8fPvfhfTD96HpYonAA9/+KFrAk5k6MW+ryQV8j1Zm4PlPPIZYGyoiHe+9QrksKzJnfXmuYcS9y4oN1K613kVVEBMEO9owMV9ZEJSUYlRA7NM07Bs81RdrodpKnjSwaCVEKRiRW/VnBNc5N/dtMnagWk1HrIkNeohMBhqokkhHKJPSYRLqmsn9gUbZCI43mtf4fTn7SHrV/edKyMFhdmNS1LRbfawf+ciBhpVfPgtp+D7X3wiTj99DPfvr2HPoaomFaUCUCgAh2Zb+MldLfzwF11cd00FM3tquORpW7Bh8xiWGpL42tUym2MXpSKU7vtJxuLsWvC8M+he91HibEuaFhlkLtMhtnRM9yCOC8ap4sgL8SZN+DqM1+oTRKdLjslyAstx2kBatPvuyq+OAMt/O6IJ4l8L4VqTrURbq+/JtLUK7XPIiLFt51gsGtnaE7tUv9NP9xaRzh5Mob1YKs0/ohEAU4M4Ah7k3jiv03u+vh79ILBxGy67RN+KUKCPowikJJV0ILNJtqz9aGGwyqhLCrV6C8dsKWB0MI1Dcy4uwSBAyMrnWDlqaAUDVeXMqKXV6SCjQdw2h7YrxEcgm0FloYkD+xeRk8advVkn7dBwIwBs+pCAHzSQgoY3VpB3bNF71i4Qo8LKUjT0kZL+dloO+zZOOXEKqyfLuPHOfbhj2xKecM4UqvU+9i+0ceLaAkYGsqod0Or2sf9gBQMDOfzDK0/A8y7fgH/64P34+jUH0S8NYWwij4ZLyBZLeZMtFSa6E3nYH0wy4gkH+i3V1gLbAXItdf7Ze87BnpMseqrOhcrA60PXgbBecdRpt4rSEZwwMaKvmniOBBmLs99yXbuxV0+hIoWv1cGQCAFh5+idrsFS1pdbIBMxMj6ARASfRPB1ZzHGKkLlEijHQ94Tpylc08EhTuuFUlEvhVJ5FP1eDTM7H8LsfMXeTnKh8GGbxZCIQHi1zyYBUsdbtRfaRzGfwsJCFeecsQFvftX5+Ou3/BTrNm5Au9ny5CuOgYUKX/q+MtUhxFgn6PFCGSmTQdJ4AISJlDWuPXxx7dMBLJ1osb0pEx2e8HU5kmfvm+Q5G2n1j6j7y6pHuwSpxPeNU2JCVG4PTDIfhWYYuDR5N7IZ24SW+8g+8nFAvZdGMra1GTX1zf3SJ12U3S7IlgiFuSqiTmsAM6LtUKviJb+zHm989aOxcW0JDx6sYbkuQlo9FHKii5HC7FIb2/d28ODBHu64r4b9B2rYeFQZJ52y0c6SagfFYVH+NGIgk2ImUfZ/xPa99RW+Zfc/k8vaew3JKo2dIiFPyHhU0Ov6FBU5Pb+y3rg2eG28zabP7wRhTbhdzti3rY36KcfJHUUD2mBFnhQcNiFgXwshlBMcAfkidAd5HnKVPTEN9sHRXtt/p59OoZlKpQ+kM9kHy83m7M3HjfVw88M+1yPoccQkACQUyYNz5YGg45imEGOCFKv3943gZdm6wj6sGmnPmjB7UcEIXVhpDZLHbhhFRg5aWeQsbfV37ZDQxStiOJSTZdVLQRJnpAaJTCchSu+/kBeZ6Trm51vIF2VOn4HJNwQRAW3AxRZ4gN6cPBawEZKnqJWt0w0R4szlC2r+0+o07cBYbmJkuIDHn3UUdu5axHd+uB/33lvGOY9bgz2HUjh+bRvHrito5VFvArV6B9X6IjasKeJT7zkTP71xBm//0IO4+oZ5jKwZxeBwFrWluooeFXMZdLoptJl52xu0HeYOjKaSZwkR0RytqH3yRsF4Ta6wYsxO2eBexdr1YZXBQBTJbkK0VEKgtomIDjkxyPUIOC5F0ZiQtFBFzOHS4G7oZL6kymSAu+X5taL3xIaHr46KOYwq0K9KPHvC6QeRKpH5KJv9lru9ORfA0Ai5t4KUSLuH7QqzQs3lB5Eqj6AeSID/14Psbwtsci0zwhHxal6qVGlViax1LpfCoZll/OnvPQbfunoHfnLLAsbFplgrak9oVR2y68iEJ8NhLMsMpQwSdotf3yAKF3csadNrq20yu4e6fuVHqQroAclex6pIS+pcytW1PzpiyiO8FOdy6ISJ5gp91SMwj3pPXLz9IevInBl5eciedylfb9l0uwFqMqtacoo8CTPujpNCE2tdE29VHRS+iklaS3pXWQbmDyzjnDOH8aa/ewzOP28NDs42cOuOZV0rInuez/ZRbXaxfWcbD+7r4oE9ddy/q6ZaImc+dhVGxoqoN3vIdtIYH5bEvqWjy0WZWqKyobc5yKUw7pBcX+EliaaCJSIU2FINnKBtYcmMBmRf4+E8lUAs1bRLfScJgjYF4EiPr2b9e5AjtjNa9TkkuRVejlb6Zlqm4mc+w6+JoqN+VDJUXQdHMORz2Xv3PZ2Yfuh7LSRFmrWw7MyMdu+OggjNtdftm9AchHA20+/3D2Wz26r4n08mRD0eeY8jogUgj0AlcVwtbE4P/qpipRs+wpv046Y6FxWiogSmZ62EqPw+Gwu1h6PW5BNuZRFiNtTLRtD03zjq5z1LOm/JHzECkg1tuu8WwCRwyHvdt7+GRrVqVU5425RLleewA0uTADX/cYEYDwoGFHhFlZF2gI8PasvAeAP07M7kcqg3U7jlFw9i1apBu6beu960aQjnPHYzFpeAL1z1AL533SH85J4+fnh7AzsONMywKG9BbHG5iem5Cs45cxTf/sRj8Ol/OQajnVnsemAJvV4RzUYHtUoDmVQfBVETTBDAGOj0GtkNiA5fKrwTNQTCiJ8L9hA84AiZmUJRh4B2tAb7k1DGw43uYdY+ofY7RWucGKTBgeqDdMJJaEoQjQnCQi5lG8bKEixz7w/TWEZIYEGOlB4GyqT2RM9hTOuXOgHQE0ElhHJ0i6OhQsPrm/qjGUb5/UYay4v1X7+Bgl+Ru+OFGX/TqxAnQJuIEN0KI6mKXbW9FvDOf3gyCpmGtq24R8y/Ppo02ZSEJSbs6UuiIvLNHJXXhIGz/d46oOcAiX1x/j+evSFtUUJfRH3I1dAxQJHh9jVFYyC9xj2Kg7l0MaeANKj4lAqhoDBezNaD97GDGFIUKaIFeSBx0Dbbx+zUYc65JkIm7LZbOqWxZ8cCRlItfPTdj8KPv3kRHnXmBLbtWMT0fFMLjmxGAxLu2dPAtbc2ccMdLVx74wzu2rGINeuHcPLpU8gVDKGTDyrrafP6LH7yk8OoNtvWwrIFGtYuoX2OKhpaRjEjoXV65R+EdVzgWF0H7d90ukkJxtaC0n3no82J0zQw9eNkD881Jx8S5fN2gE2G+P2hJkgo8ti/dyVSGUl1lc4wLaMb14u6oDoaJxiI7oVdHCZAxOq95c6uqZQQoXWKOpNqp5HuDN48+IgN/EceAsCg6H8NMDmtRwN5xCsz76sKY1iCI9W46KgWlKq8klQiiM8r64hNzwiAcuCpDr1rpAeYyg8h9stCe0Cz0HjQ2oFhYkA6u+yjR6IfsGuXEABtckCrQXtGD+4+hytBywOFvW3P4PWa8B/NuyBUwUGFyw4IdfxLpTE8Mohrr74fo+ODOOMxR2H3zgV0O94zA3Dc8VOYWxjE7XcdxI4HZ3D+44/GYrWAPTNLOGlDAVNjRVWMk807s1DXDfT8yzbgwvNW4Z3vvxcf+9oB9RSYnCqhJcYyondQyqObEcEhCzBB6jP0Bi2Q9h3uDnPdqjMfiTxRUY8ETwkgBu3GcUCv+DhB4EcSx/doOBNMWOIwUSQXOps5+N4nZsOVUax6DlEaN5MQRrHXpxGMVbSqK0BZVdelMAa0rDkPhpJw6nMaf4W9VELTWukKNKsVr7ceguRtTyc/UhlBubI4eMhaAL/yCKIwJKMlQmu/7/LQtlbU4TJrkyuDpTzqzS5OOm4Sz3zKUfj8tw5gatUguk2DkK3YJ48hkq1Uf4OjtQEidqEtvw5B9dF5Axa0je2gyI1cP0pEc2wyKBNGTRCdACDPxDMd1c9Qsp0R12hqE8d9PanoyX0yQyK9r560mZSxJfyBZObrzS+nLUvfm4E856JP1obyqYdeWz/P9N55FFLAX/3BcXjNK07H1FQR9+9ZRK3RVbQqk7PkeN9cHTv2NnFgBrj/oQoe2reMkbEyTjp5lY7y6jrMymSPJTsnn1jGXXct4XvfW8DYRDG0L5Kqe3TpY+vDpjOMSCc/JOeRrW/3eAiuh+5r0e1jcbmtr1sYzKMwkEav0UCj1jXzs4Ib+YTz0NpMZP0TUWMlb4Ha95uvaf35REEm/2sr8mVQv+4H3ugQF+y8Vh6Dkzbj8dgPscIIrxQtcySyJ5LnWR2B1WRIa4BHLtx/xCYArbbFAUsio3qb7gD9hL7IVPXPfcItDNsmUCcx70ElYKggySmZpevZy/qROD1UAjavGUBbJIC10mFAdjmBoDMQhUjUKcsrE1lYQavag5K2ziQwpFK66PbtW5adF5dc0vs8IXARNqxXnJEvZbvHZuulIrQKO9lr1zEzz/QlkJQHB/GN/7kT83M1POH8YzA318TsbF0/mbQyhgYLeNRpR2Hf/ll87Xv34pSjx/CEJ6xGtdPCqpkWTtgwgOGBHKSFKXvp0GwVg6Us3vOm0/G7L5jH371jG3500zzGpiYxNJxBrSaQZUEPrmazY3bLfi/tkHd3Lq9ILEhGopj04ankRzYxq2+d1dYetkO3Vi7EoENNcCYDocJzZEgnEXwGnWYlPpUUpG37CSg6wSrWlpDCmEZEsoPT7KLVXEUrJJrA+ESKHWGOPtgtjw5ovq6ZIPhZFQKpBn9/72Ya4J/Dtrg64GVyej9+7YPJK/XR2OpwIquO7XXaKlBFQZ7hcg6rxwuuzAf88ZVn4Kvf3+tKkG2xXHK4li0oSyYUkUoKNoXWFvcqTb0ih8daccKG76Mv0yvO2TCrXCNf8k4ahcOCnH40Ty7suqmFi02OeHVMHpBk8xQjUqibnI1gcmVJosrR+qsF8Rkm1NrXoSKkTkWuECAy+NvWkUgky3pYWuiiMjOHp12wGm9/41k488Rx7J9v4PbtC3p2FLJANp/G3HIbD+6tYNfhFnbu6eL+BxfR7qWx+agxjIwOOPwtCZoE5DbWTBSwcVMJN988j898fA+KIyUzNyJrX3k/bCF6Ep2osIMAkCNfYTSTAlyKqqRQrwuvIoUzn7YKxzxmEKWxIqqtNNrLHVT3VnHvL6Yx/eAiiiWxbeforjKfvXLzNS37mG1Bg0UDf8T2QtSR0Ofghdd7ZJM99PTgUtIkzdsNhuoQbfA2nchv82z3thzFtgwZjIWI3ntTJ1Pi+ZHwOCISAH34QRqyUj25felwk/qEgMJuzuTWfw8bwMa9pDoIevaJGVBm/K12HxMjGUyOpdUwJFjD+sy09vWdbav9f5k7FoMRD7RBHc5ZZiSssDcsRB1RbDtwYAGZnJGFCCevEAJyKVjDPRKJj28q+3mB4/orA36iDWIHbOxxirrb0HAO1139AB7afgjnPul4jE+NYmGujrZKtBr8vnH9OCbHB/HgQ3O4/3M78PjHrcbZZ01isdHC1qkujlotUwYyLQFUa21Uq02ccewgvvup8/D5r+3AW99/H7bvyGHVxlVIiZypiAhJcClktNrshjl8ZvMOyznTPvTrel10Wj2FcPn57WByHhi5IeFrRw78+VYIj/gy0ETJZXg5669feVlsJL6oSc/+NBEAY3lL1SaOjPZaqnkvegA8l1w4JvgfOOIRNPSdh2gIks3NU0zGFOi8ReDOcApjp4Vb4epsmmjEBNAkoDNYrPwfLYBAnHTdCnmv1M7PW7C98Zqf4tKnnYliPqdtgbVTA0pEE8KfTMKc9ah1OO3oQdy6o4LyoCvOqK1qViFrbd1r0BVugSES9rKJNpu0LiRC65imBwZn2uv+9FESajEwsSZSx6TC3YP83gp7i0p73B9OFnUlOZsctERTL7++9ShAxQRGmfl+F5PqoZrvMdBw7RKa1k6AuV9KuOm2hBTbR2Opg7l9TZxxxghe984L8dxLNmKp0cVtDy7px5UYKC6h9VYH2+6dxd6ZDvYdauGu+5exsJzC1OpBjE8MaGtDbpNyZro9FAfSWLe2hEqlj//46EO47cZFDI+UkCuwc+Xto0SSF9alt540ZdReun92OeN8jDbYQIgaaqWD0dVZ/P6rj8IJJxSwSm1ygIOVPm4+mEN9agyrTxvDnT8+iPuv26djjZrQOeIQ0Qaar8VkKhRqYfw1HvbcI4G74C1V43mRt2MtK+NiSnFnG1xbrAFpQ0AS5drIvwsSK/GBzoY2GMTii4IHFKB/ZD8e0QlAWA85uxkcxeGhR2WyaB7jrF0PBrKYhfAW+almcctqnlMDnF8lLCn90NVrMhgspVGrZ7UnF2eMiS9Zlah7SVTahP0sJBYSS2TjZSRB6Kg1qiIBPhYokH+j0sXcQkNV9bQS0cNZGlD2yeNi9BfTf/bxnb6M+5FQ51eKDmrySK+UrrVKh/4HVk2OjY/g4P4mvvDJm3HMiatxxqO3YGS0hMpiU8lUsnFz2SyOP2415hbquPZ/53DrtgVc+uQN6PaHcHCpgWNXZTE1mre2QDeFmVnhC7Rx5bOPxsUXrMe7PnIvPvTfezGTHcXqtYNo1Ot6LWRksNvLqqBQJ4zYsaryCXAvgTX1Iorhd9JmeF0MJsiJCgJCRMBGyyiyY8pz7vBItj/7wLoOBK2xGWWB4klGI0Kkh4poEtirK0TdZwXj42ChZ+DcFAYIq0Ic4wy+COQMRF0DCaKUK6VMsM6K+wFtbGiOp9GMx5NEL4sl4NZqVrsQ7k/uJgYEfstkpm1FS+W/cHABt/5yG170ogt0DHCwKC531gMW18F8MYunnLsRN9x6C4aH8yaKo4FEDly+fyMrmv9GH11tP7ENQNMWN7lRUp8lVPa5LInRwOSs/WSbzkb5nLin44TeHnHOiFV3rimhJ37HphE0kpAEJ6N3FgTJfrfbZuPAKxEZryjphEdxJ0IXCh9I4HcHP/FGkLSi2cWhfQuYyPTwT699NP7mr05ErpDC/fsrWKx2kU8bp0bu80MHa7jzvnnMLPSxY2cNu/fXMDQ2gq3HDmnerr1y77fn0j2sWl3Sz/ad707j1lvm9e1MrBrwhCUiZOZWSNTMlPSIhhjLXloOhlISEdLRPh9PlCcSI6p8roU3vHErthxbwAnNHsbyKbQlSS4BxRRwz8Eedi32sfUpazRJv/eHezAwYAUHWwD23LHVSDMubZGpZ4JWZoH0p1oK3uPn78sP9DzJCi2glLH/NTFL6K/IOiJXqB9sqh0TVliNqJFoQwgZV1pNPU1yA4x7hDyOnI/ijHYbJ/K5bap2UXnPGcFGxnPxDz/YqRZIIxy5/yolTIjShSpk4Qk8v26qpFr9JA/KIxhjhZyaRDUh7rBDGWeG1TJYGNVpIxCZ0qVsqhSWltqoVLrqASAPq8o8wKiqX4Lk4hA/OQbGEfN5Xf+vQLGs7iSghZlsJQLqRbLxMjmoNJPuo1QuYnh0GDvuncY3/ucW3HnzXg3O0gaQzy2ZsniQS3A46YRVyKWL+NQX78env3AfHtrXwT37Orht+zKqjY4KyEieJpXg9PQyctke/ul1j8L1X34CLjkTOPDAHiwttjUoNypVFZoRlrlWTcE8xaE/h/Ktj0jSVcJeNSRiCS6BrAdr8lmw1wrZoU1vDdnTx0OfEqgC1erf/V5GC9/oKEhkSRnLLkrU7YpKnJmPWHyPhjSUKNYkwIO/EgQ9cMgkAIMXRx2pKcHRSUobW89cDlUSWL1K8akFfV1PIuoNeg78ul5moifs11rNmtIpJW6mikX89Ce3azthpCwiUl6VexCXxxPO3oxcuu0mLDF4GNfFldyEBKYETFMMjE6MNqdOrXaO3pmGgxvntCX4W0vGkJaYtOk1cic6Cs0E2emENDO5GIYW0IvA9h794CUIMok0BNGlel1VkhwPU5SMvAHydExPwRM3J/nJ780erGF69zyuvHgdfnbds/H3rz4Jh6strfqrjR7KpTTKgxks1bq44c5FXH9LBXfe38b1PzuMvQc7WLNhCpOTZbPglvFH75eXy2kV+rn33io+9tEduOln0xgsZzE8nHVYnYI+aaRlhMDPNJL6LPhaIJR5fkphM1O0Udi0kmEFGZFzcmmpgWddOoGzjy3gtFYPI4UUhGGy3AeaNgGo7YiTVqWQq3ax5jFTGF4/im47geaFtWwoGrX7STCUB2WXA2EwQLvO06FLpyNDxgOJ7q78Wb5eSPZSnrKHNePchoQLJxMnao/wrD1SHo9oBOBXHgkzDzsI5YCwQ157Xzq3G2e/bfHTwpOqYF5ZcgHQFlITQ0saJKucGh9w+M9nlj2ka4Uhf7EJJP/ayUkm8a1OXqZIRW6Am1cIENCTBCCNQzOivd/B4Fg+0Zc2Fj8huIhchKZtYOqSaKa9fc2AdWg9qp95H53wmea73pIzhrD9eLffx+DooB42t968BzsemMGjz9yItWIIU2mjVWsr/CjV6OR4GWMjA9i1fxbv+887ceHjVuHsc9ZgutHEuuE2jltXQqGQRrPVR63RwXJ1EccfVcZX/uvx+O41+/CGt2/D7ffMY9XGCeQKbdSrbRUskrEzO3QNRiZLngRLm/f28U6VObUDz7S87TCIM9+IiRJteVVjnZJ7dmX1iNLeb2Qx082OPXtJxEyu1+6NJgWug07Gux6oPuUR0Cc3r7HK1XuxskYoTKXAFZMXP5y6bRfDSUyyII1szvrz2kISIqIbGxHmNbVA9trTqNdbYbk8bOskB2RC5W/8AklIl5Et5LHvwAJqc/NYf/Rmm5BIkO3kap500iRWTRRRUcTLSHZUmNO6nhwcmh35JjPmuAQ1eZ+mi0GjLuoE0O6Xlrs21WJ7ifC1GUmZKI0lFu6l4M8TsD5vw0mVq8kKW3N6P10DxK+MvF9loSdU8OgqSTibojKR08ARYuvzS+I1O72Ix5w0jLe97nF46oXrcXi5g1t2VPRpZDpRpirqrS7u2L6EXQe6eGhPA3fdM4+5+TomJocxNDKg11J5RwIr9PsoZIDRyQEsLrTxwx/uwP49LQwN5TA6Lop/po0gqIauApkEUiTMq2k17zJ0Q425VLtBMl5vcZARH+KtJU6KHnSBwQHgnAsnUe8DhWwKVUEhkMKgeBCkgAL6qCkyAZw8Bdw8D4ycOIn9+6vIFbneDMGze+L9fxEf0qkW68EHvX6X79XWjJ9tRC2lNWsppaMYlG2nIZSbC3VEGlil16VtIvvG177nxSodrAqqFEISqk7kfNitfUSL/x15CYDI5JjJqTwiSSTMkvkBJQclD1SF41k9+nI3drknBuL44Brv9nNcKD0NFusmpDK3g4ivoVwBP9Clcm3p61lmSxY1dew1vsphmLY+q5/3FrjSKRw8UFFzF6mIJPhyr1BUiGx1BjWDen3enVdB45+JIJkpEEOck66cgWtkMh6OzjpXwRR5QyYvK0FudKSMRrONa655AOvWj+CU0zaof8DychNNGWOS3m63j01rx1CrDeDq66dxw82H8OQLt+CEkybxwGwdx69N4dg1RWRcuGdelALRxzPOX4MLH78W//mJe/Dej+7AgUNFjK0eMZ3veg+FgYK2HISHYARHO5xWVKs+f82PoiNlgRToRDQl5sV1YGQmGwuLHF+KgLjYjh9Ods0kSaMLmTDseeh71arSv/obCYc/Tzy0VeHQuqMW6Jv4kiR+kVyV4Kx4tclMT6sc/aZD/So6JJ8j4VmuazaiIcF1TUTMm2202z1FVzjlFR+OZnhQ0N91VKFaqyuqIaJOhw8cxuDAsWg0WxAcwFNfDUyCDk2NDWB6Xw2DA+I0aaRWRdhEplsXujVedW+5HwbNfDSoy/doDhTGzu33JMGmWKPNfZMPYPyW4PpHGWnncpBmoP9OMR6Z6BFFSOUeOBrGiQDuaW+paJLlovdWscr1lDVgI8GaHAQzKVcRRAftVhezh+vYsCqPN77l0fjD3zte3/+2XVU02wJzCyE4rZbN9+6q4N7dDcwsAPfePY+Hdi2jPFjCug1TunbE2jcrfAxLSzA4MqDku1/csB/b75nTBGtspOgB3kXAEpK9uk5dWEcmCsJUQhBrMoRRnpsz9SQqG6rheimZNCrVNk49sYijji4irwmsFTyFdB93Vfv41L4+NmZSKMnIYh8YzAEnjvewZ0sZ6dIA0BNisfsFeOWhkL+P5Dr7xlt/CZKlfMpg5mZCS2YaRbVB13IJAj5cAyJFzkrfGP3yoICb8YPY8jKUkUqQSoDtZ5HO2T23WdIj43FEJAD2cE8rz+KF9KRa0LpnrZKgCBCJViwISAI0YpWLw0iASJCx5GHElDTyqTTWjWfN0EOCuRNNlMAnC5AVaEJAJKeVT2I+KLhgCeSWQoaSlzLmlE3h0KGGo44hJCXY0h64nJho3AS2GIgE0I7VYG2yo1VkJowqyeaQFkCCYKM2u/K0PsvODaIHuGj751Ao5HD4cAU//sE92HrsFLYesxq5wRIqS3U9BVpyUGUy2LJ5NaZnlvD5L9yNrceM4okXHIeZahY7p5dw5uYSJodz2uWVfXzwcAWFfBp/9bKT8KyLN+Ft/3Y7PvOV3cDAJCanBtGoNnT0rDAgVYwFG7ZzTDgkIjUWuFiwxENEUR0NEJb8cezT4EFDRrTNw7nk4Cni7GeZC1YyH6sKN5sKRDIPdhQActdINSVRUZPIVtfjhoRGFTqxN2xKf2Qj8tCzmx3HGO37QszSfrjfPA1Slvc5oZAaAg7lZzKoVJqo1VoYGSkmEI/4IMJiKykaFlQrYhFt77veaBqZTe5zlrxrY2KXijmMjRXQ2bWknIN+W7gJRK1c7UgTFNcEIGnPV7C+qlZ5tv5UedODuGm5G/KSJG7a+nXETtlz5EAYY5uSeybO4+RBT+4twHsFypFC8nk43SH3SVEBjs46mdaNZMhIV3li9zyQInp2fxX5Tg1//uKT8Oq/PBXr1hawY38dy3VR/xQvELt+++eauHtXHQem+9i9p467tx1Eu5XG1JoxFIo2eijXhPyD4kAW+XIeDz44j3vvOIhWvYehoQH3JYia/mnVgZD3bucDyX1ESxSFCvedEzD0rWCB4JNGSqy1MVN57812HU+9cA3yhRRG2xbkc36GfGQ3cPNSCpvRx/njnHwC1hV72HRUFg+tGURvdwNpWYI+eWXrIKFPwHtJG+aE0FoQAJJ7xSSfCZuPWSsxUjkoxp1CkjwcFEPhomHcKHFNabGo2io5TdCE+M2g4XTCI+JxZDQz2okgzYzXFwXJVHHai/7uUTFPCGHyX4WafeyDs+P2864sJzJQ0v9t17B6QohqEUs1Ni3lSBL612TWqkiGBWn+18RsbK5ZqgjZjkIAyqaA/fuWrHWg/UntZmlSQ0hXHuz72yLneKDb2QQyGb213c7GHQ/tWvmIlgvIUIudwkLR5ztmxqYO11er4sJADg88cAg/uvpO7N59CIODBXUAVH5AV8iSbZQHijhq41rs213Fp/7jBlzzje3YubeL/723gdt2VFSWNJ8XQqEwyYGDh5YxNZnFx95zLr73uSfgzC2L2P/AbnQ6hqQ0aw10Wx0UxHbYe5VJlCfcZ/2AfoiH+WV6DYTwFljgJizjh6ITOOkfLr8l7GLK8qq4k5P8TLTJBITkwDEDG/tdNwaOpjSeRNogh0nFagUUqnCzHtWEwMVySM4MpkX+c3pGeqVkfWwhj0qw9N64zysG8RRnWi8tt7Bcba5odax4BKVD7h+RdwUOzyz6vGNbD8BCzoS1gl6+/py918FywVsZPtKo5MvIfeFYpqEgccxKIXQaKCUIlgLLRo0EIXaJGJuLBTlpl66S9hLWlrH97X18ve/RWSlISbvRjq0D8gb4doLUjLUyVIfBXPs6bXHmc3Kwk+isUuxieamNA/cdxuNOyOHH37gE73/7Y5AupXHHg8uqmSBjfaWijZzdvbuKm+5r4O7tDfzkJztx0y/2IJ8vYvW6Uc1dhGcj00Wa1+TSKI+UsFRp46c/egC3/Xw30v0MhoaLNjzqqJpyJqh+x+AeL7GdHRmZGIkGS/o5tK3gvKJESyjJwJffb7T6mJzI4exzxiDKz6OZvhL/Singvmof2yvA5kIKyx2g0gGKPmko3z9xEpg4eRDtDuW9vYXHAK+S13YWcu0nH9aSsn1FTf+A+inn0ozEOjIb7kRu4eKYRbDsZdufXAtp54gZimD7je9FJ3s6gpiZvDVRsSMlbB4xCIB0NdXyxtm+8ViLZDCStJQpmhMmsahGcerHfkskJFnxqXSoMEgdNTDjFqk6Uyjl+1g1XtAgZ1wBekuLGIwxl8OcutuEUhPA3Mr8NSmioYHHFhaJLNMzogDobn/+fOyB6qFEbfPQ+tC812f+Q1GTwD59jj0gCW40o//iGgE+YmZvlboGsacZRhZdbl42V3mopDDq7bfvxN490zj22A0ol0tqC0xJXtmoq6fG0KgP4Oc/34f7796Hi55+Ehqnr8XMchvHrQE2ry7q+FC7m8ZSpYOFpUWce9Yq/PiqS/Ghj9+Jd31oJw7MDWDN+mGtyhqdDgr5PAoq3WmkxdB/9VE9rfJo2+psetvbVlGTOBiTJTkE7DAPPUfXiqA/u/6szkRHideuahcYs58HlLwe5Z5JkAsiQB5I2JcMMsMhaJs0qWipm7ic95n9/QaTmaAXQCJdlEClN4JZ61qSIa1WqWRkIsXWVFgaCQg4trPsY6c1YTg0vWw67+kOJieG0FFUIdqnBiEmuRfiWd8X/QPzsFDzH33vVGTzXj5xK9lXjnzxYftAntYQNiWC0faV3hm6xcTul604lxVWTQa34PbrqVsmk4tqcBLIXX7WkBi6iJIcJrmOeIJEeJzz/Ca3bG0bm7nvoJfuodHoYO5AE1tW5/HP7zobL3nx8Wj1+7hrdw1NRcUEQTPgcPd0A7sOdrBrfxO3bZvF/fdNI58rYPWacR/rc3lap8SVh4qqP3LXrXuxf9c8stk8RoYHFZFRuN+5FVQH5TqRc0xRP7+ugbMSrLH9LJE9460xckAijE7iqQXF+cUGnvO0YYyszqFXFR6FaaPIsvvZYgr1Xh9jvb4m9LNNYGMZaLRtna3K9rDhxBIOXZdFv1mXDtiKBJjoiyXKltiZBoGbdfmasUkaVy8kEZP7yXk42grQgo7P7TmsCwNBc0YfdaR0NAWJzCvYJ0a8/cRkXCVc5TmvwyP9cUQkAHysGMHTkS1+J6p/adLpintGhLOFZFWTZ4yycAxN9QkB17qWRdXuY6AAjAyaxS115sOByQpSGd4cJ6HWBT3jfQ6ZzGGFLH3+tm824nMLbUUKuGoD89R72ZQrpi62fYuIQNQBIBlQf97ZvkbAIvfBBDnInI8iQZxHt00RYNqEsmHsk6cxPDyIpeUmfnnT/Vi/bhzr1k0hl8+jWW1Y9i2jYJk0Nm6ewtJiBV/43K3Y+sudeOrFp6DSHcehShfHrUljdDCFpsSnbhoHpyso5jP42z87HZdfcgze+I6bcdV39iA3NInRVWV1G5Q3k83LKKYdhNaH99YIEsz7IAqz0n/cGMUeVDX5s8DDn7PE0ASJOFKo987jv3E+vP3k/19tRJVrIPWGSQxLgmf3jaRFqjV5YpKQlCb5jqxnczrk2GF0DxT0SEf/Qgrrla4+pyMGHDl1ZEvaM4LM/JrNswIRYNtEzJ6Wag0sLDYNfs4CWzZN6bWmEmVoSXgy0Wq1jCDoCY2JqcjMvwkUxfEr83Lg+J0ezOoot3K8Tl0vCfOS+6IVna1H1UhQJzkjuwZJ3pAMGHQtyYLz9kzrI4HkhtExjQoeNNzaOEzthFFOd6CTqrHb1vUxe6iBwUIBr335CXjNX56IkZEc7ttbRbUuFsFC8hMvkRQOzNaxfW8DhxfSeGD7Mm67bR9qjR7GxkaQz8teNtFdU5Dso1CUllsee3cexoP3HdLRu8Ghsursq5+Ba4pby4+24O6P6ImijSf51JG2AwxpMjfRhLY/VS0VDaSulKtNqmmYfC0FEHDJ08ZxoAGckQOafZWKQL0H3DDXx4CecXbm7a4Cp01akiEDKKV0DxvWZnHfccNo3lhBdkhQPO4h5514QqDqi+7+R5K2/rvzEgyRi5yYyF3xxN8nR9RYyFuBQRmW0s36YOHwcMVYTqF4QaHrRZ6rbagzzscj/XFkJQDBvrdjRjfa7CZzN/b+VZ9a2cNWRWl/1jNE1Xt2Vyo6oVEZSw6VVruHkTxQysvzJXSufeHYWehuWxSVoN64Hmheqzsa8fCAbps2hVrNlbEC6Gt8AAvYFrgFcjVHL+bF3unU5/L3RbVAp/JqPyxh5qHXTQliAe9z+Nttczm3rdeBjOc4t64BTA9Ksfwt6u8ePLSEudkq1q6dwPBgAf1mF21PIkQQZ6BURHnTauw/uIiPfOBaPPqsjXjapadhsVnEuqEWtq7JoVQQ262MEp9271vE5Hgen/nw+fiD6/bire/ZhutvncP4mlUYHMyi3Whq8iSMeK3FY+/DA1+S5ETiuR8Eav4lRizS8+Nnin0ES9A8eJNIqO0TC7BqAuM5k4oWBWkGu34ZCXw0LnHhHkscnOFOvQm/PzzkzAyFQizeh2aQ1cPZxlepeSFVqK0vSThiv1Q+rFTkgkbI+292+mrcFPbMiq84+mQPefpGu4vF5RZmpufll3Hyaatw0kkblAAYhIt8DapIVquLSrWmzG+7fkwqOEefczSNPeY4XUF2Os1gLHHy8T8NunZdTRzK94dO7NgOMX0AT6rZNw6TMV4eaCFAtIJEPzfi8skCQ3posOSFgusAyPsxnwlrRczPNFBfauK5lx6NN7zmTJxyQhn7Flt44IFF/d18Nq0jsIvVNu69fxn7prvYf7CD224/hEMHahgcLmJyouCtHHstef9SuRcHSlhcqmLbzQ9haa6CYrmMYlECZhxZs26Wa9+zJZjwMzHlPkr8evIo0uc03lLbaA908nz0wiBpiJNCzrORUd1TTyhi/bElzNT6GB8CKl1pAwA/XwB2LPUxXjBRNFkDM3VgqQUMZwTdk/ZmCmsLfaw+fQw7bz2scAinX6z9TwtlVwskg9OTNPVzoYYGxbhI1CZzxeW/dW852kG1P/tIjo712ELzBCLkd9aGkKkJeU3ZP1IUptOCINnI9JEhA3QkJQAhm7deMfXD5WEQWJztZk82Eui4yJzsRgEZ73fbwe3Btt/HUDGjo3qtpiUd0velBSU7jFaJUXNbjM1cazqMk1B729zDmICotGYjhXrL2hAaSIjzB5nK6M3N8RxzxYqTAGS00ibTSG7OF9ADzF+byliSJRNwcLEM7ceZ/2poMdiDlamwtXyyQclDdj3KpaI6wu3ZM43yQAFTEwMo5HNoNJoWnB1VGRkZwlB5ADfftBf33LUfT3v6iTjz8Zuxb7GLLRMpbFld0F5zo9nHwmJLA9ETn7AKV5/7VHz4U9vwrg/djV0P5bBuwxrkUn006w3kiznktX1jrmDyebMaRGgHbfeEug9yLbRi996pK/g6vOw9Rg3mcS5Zl5urAirHjJMEwe0svoYiBTYW4JkHPSCM/2GW0RbgHf83GWNZo6z4qTngGgZc7FadOZlTDr3ETDsTEnqsm/St6TAIVG3Pl3xEDwzLRVIK+ecKBdx734PYt2cO/VYDlzz1dJRLeVTmqsj5GJkuNVe7XF6q4+DheeRyOe2fipsbkTYbY7X5flGcTK1Q06P+fhRlsTaHfZ+tNiruaSBPKGvqtIwmFmTyGxNcUQEhiimhi3C/XT9NwDzhZiKuFzSBDylJrSN69pJguitiv4ul+TrmD1Vx2gmjeOuHn4BnXbQRc/Uubt9ZQ7MlP59CqZBFrdPDtocWsetAAwemu7j7njk8cP8Ccrk8xieGXODGIHwVbk6LfXNRA9gD9+zCwX2zyGfyGBoZUjROV09iTzuhJAjj6Jy6TlJYAqfCOJ6I8QAxd3TX+pfrR0JdQJmiXr48jBdjhNZWt4tnPmUUzSywScb9HGGU/XHDLBeerWuJ1Y1eCvtrwNSYoEnSqgNWZ3pYvbGAAxuH0Nk1h3SJ8syumshWhvquGGcqtN9UoteQLRv5dc6D260bxG9JtVm4s4XJMU3fK24BjiABz56Y3Xu1cXc7YxPhsuJopfjcb1sAvzEPns0UkiDMGFjW7JXqAR/7W7KYJNAq6Y+a6oEzbAdScArMZNBqdzA6mNExqkbDoFKDy1hhOowYtM0jvB95/7H/qv/iWbrpeqQ00FWX28oQ5sK1sRzC8zEz5uHJP+YO53K1qobmegCaJ0Rmu14bH42mRXDwP7C3GfgFyub2KlS/JeYoPhanjHo/xKngZZl6RlX9RN9/955ZHRcUprIEvXarZX3flmmnT01OaEX5pS/cjp/97CE85dJTcOiYKTywv4qT1qexaXVR1RaFfLT/kHgHpPGXf3gannPJMXjXv9+M//zcdqQKUxgbL6NVayjkl83lNCCJ5bCR5DhnLEHZr51GioQqGkfuVCzJ7FltdI/ViHFE2ErijaQDmfXojSHu83zBPMb4AUJIc0IilQfF68Hhbw1stmKc6GTkM2OcG0FJKYmW9QUZVJlnttQsKXrjBjo+HUPhIUmKajUnATIoBMJbbJ/Jv8/MNTDXTOPrX7oW7WYPw2MZXPmC85UIa6ItUYJa/S2yGdxz/zSmZysYGBtTrkEfIkQja1gY6ZR7dfMs915XXrVrPMh9U0QumwsVWmjpCdlOLLk1cLv8NhO6oK4oh76vaeGFqN1zzqY12mJWk02QgE0ES8cxnbVr71UCgJhZSEKeMT2JlMgxt3Q9T++qYN1EGa9/8+PwJy85EdkicOfuCppNOwuKRRPU2nGgih27azg831Hd/jvvnEWrAYyODulzqoofJ1j6fZuwyedx+OAs9u2e0fHfwfKg+RdoY8CFaDJyLRPBX4MlkSiSgr0gSKA8ek5RWCfM0PMEjV4MhnjaPTG0y55DEseJqTTOOWcYBxp9nFY0WL+cBg7WgeunexjwaSfC+PKcO+aBM8YkuQGELiMI6pohYOjUSczsnPOJPJ6ZkYtEHoQheuyY2TkUnFt9bSdNhASJsuKF3CdrE1FjgMqSfd+DdoYTISJnJJ7WJkJKnosJfbk22CP+ccQkAPrQO+hyoy7YEnq2IfDJ38UL3rJOqUSlV6v9f3dxk4ew0xX6Dm142wXS7xsdyivjOlSBnmww8HElUT+aJHXru7tRiy/4KENpEK8crMuVJhqNNrLDwqamOYrPJPsmYVDXA5XjfuxvBsiTjlrOB9Agb9mu+SEktOLdhIbBySYHvLXh44LkCYQDxnt2kRdgZDgbmbLny0pfswssLNaxtNzAyEgJBXE31KTMbXkly0+nsWrNFGamK/jkh36Gk09fiyc95XjMVQtYc7CORx0zhNFyFq2W6eDvObCI4XIB73vL+XjhFcfi1W+8EdfftA8T69aglE+jVqur4VI2a1LKVHUkz4K2efaZooOi9UhdeMQPvshOZ8VhgZWQvdEkfBxJbX7t8PUr5GNVnizqjSLRyCrOsL5C+8WJiewXuYqbVNSWaDBZtX6A8ha8pRGnILzK1aTD2e/+mrVq61e2DQs/ckSqtSbSxQF84wvfxwP37gaqS3jx712A445dj9nFmgq1MPjzwJbfv/HWh1BrtFHWZClWbXK9QtKjkLplnzb6Kl4O2aA/b5WajTcGvwRfqzRnkc/MHnVy2kNvl/w/+hK7DbQm2Qpm0WnQEBXbDCQK+4iHC96ofbCwOLrGKJ+frgO1Fl7y/BPw5tediXUbZKyvqvK9UqXmc0IwzmJ6qY1t25dwaLaLvftq+OUtBzAz08bw0ABGRnOuFeHIhu/5QrGAWrWK7ffsRq3aRHFgAPmSGVpYwilTOeItwTl1f6+JpF2vayLoWxvFrwjJcZJA2QEQzHxMfMnOA6qo2uhrdGqU/Tlba+FPLx9DYSSN0UoPgwVgoQMMZoFrp/uYaQBryqYjpLs/lUI+08eeagoHasC6ElBR2k4KG3I9jBw9iMWpMnpzFfSl2PG+vr1lm/c322A/2/Q92/eM5uGtXUX3uH9IjnXbaJ9isCIrajvYHur6SLBPrDBD8kLR9rWfG6m0ng0OCh0xjyMqAbBDzIOdV+aq4y6je07m0d6qiPkQRqWWOoVk/CRkSCWcTzlSmT8fGIga6ZxHlQcXE89gjhNa5WPzuJp9unKdBSRaUVpVKj4AEigbrQ6G09JTT9b3Ts4KToWJwK/iRlT+SCIRziNOVHuBlc53nrTKdTIQ0YY4Pmk64LZPjLRlB6VB0MFHnmJHnjBZlZpW7QD5vAvzNeTzaQyWcs61MIc3007ooFgqoFDM487b9+PebTvxxAu24vFPPA71VgVbVmWxZd0AijnRAQAq9Zb+OePkCfzgqkvx4U/egXf++z3YtzuHqbXj+t6b9Rpyhbybf7iYict7SnVP2J09SOVVuOWv/l104bkG/IBMysWa2p2LriiHxGpu9QBITKVEtn/UPDdSlctDsvzgQg7jgQJtd6NtLQVu/D3a9TVdE/05PeM84CsfIMFL8c+/sLjSEZA/Y/wJYLnWQrOfwy9/eRe+c9WPkE0XMTqRw9+95gXGaXHZ7WDU4rwa+dzX/+/9amBjySZHFK1dxIQ6tMdEyVCmHXynKRzNfhf7tkQvqNkekjWba6dWvSksOuSfUJQjykG2t5Fw3RtCZ+voninBpqPLPJsveYDsqRfF4nwNzellnHv2OrzlDWfjwnNXYf9CC7c+sKjPV8hJ8E8p0/3OBxaxfV8TB6bbuPPO/bjvgQVl94+PlXQ9SD9Zgq7aQSOFYiGvdsC7duzD3MwCcvkCBsrlqOoRbHuNrGtLwkYcrSL1vcoKVtcpJwGcQBrOR7MeFXTC+gKScFHsKIHqET3QeyeJfxf1Rh/DE2k87+IJ7KkCZxVTaAn5L22yvz882IfkK/THcs8hvT4C9N09C2w6Ckhray6FNYUeJsbSWDxlCod/KC0RCUWcVojCPAy2ur7Ev4MTMJ40h7FANw4yflUaXbJ0XZzLxnCd4E2EIEOlSWubaALpe5Gogr22tIH47/6GjhASwBGRAEgwUBpN0HD2m8fRLY4AqkiHDXREyIdub7ZeWCUyuwyMd3koIaSNAXG58NfjwuNiCbrsrilvJEGHczUX8I3puv8MstaftYSiWpNwaAecjJhJdRR6fDwflbkqR4hTvkJ/y4ObCyARAZGHbWwjkEltQ8ifhyc3P8l/1ls10Rw9iOTzqWIR+92xLSAWOGEkJ2TWct3jPLr8mwiHCIqyWGmgkMugoEmLkGy8ovbKbXRsGO1WE9/+1j24+ca9uPyKM9A/ayMOLtRx7LosNk4VFd6XnuLB6ZpyMl7xx2fiuZceh7f/2y345Jd2o5cfwLjoprcaEJBc0ABpC8hGFwVGFtcq9eotmqS2uFZQrjnvN9f17A01kKpPiGBUFJQgxQSCFYUFF1sjStwjzOnPoQEvgSKxkjZYXd6XBVOK4NjUgQf6YB4kqIhXSvr79pz6b7o+qXhpyMLiUu1X9pA8nxAuK7U2mp007n/wMP79vV9AbmAIjV078PaP/w3WrRvD3FLd5sXJGdDAIVB1Hjt2zuLnN+7A4OCQXhfp/9sojukd2A12dMRJjkGWutNDV1np2qCNEL8Q+2QNdjquUR/n2s2ASXrYnKiR62oz/Zp6aeWv+toBFZT3ZMYzrsQhJE4d77UgkMrJzxhqIm245QPTOHpjHq957+Pxh39wmpK/b3+oon4gUhEW8jJql8buQ1XcvaOKQ7Md3HXfNG697ZByhIYHB2wfS5vI23Py9vIFc1Scm57FoUPT6PcyGBgoGUnS9Ty05aEudpzrt/ds6Bwllb0dwCST7oXkUigXRfIc8jBiEUBKkpHvYhuMbpimiNhVBc6ZmTp+/5JJYDyLzHwPU+UUljrAUBb4+TSwfRkYHXBSYiBDG0IjZMAH5vs4d31KJYMlYRgupLAm18PsSWNYvG0QvUodvZT5JSSYqY6iJjg5idZsOBDZ4gweMFHHQK6htB60xRsKROMiZEjz0J/1fe3cJ04QCNFbZhW1aHQdkCMJAjgiEgDNxgK3isYR7J8nYFSFiCR7psyje8Q7oc5GUVyHnYIoZDkT7kcfI4Mrula6OFTGMsDJJJDxIHeIkr1yh6WSfuhJKFPGgiTT1APPK6hgHkPvaiGmcBBLK2lm70xu2Hew8UXLNTyjZXtEZ9x99jUxGsif8b0Q0ABlmNsYhY9wZb36dwiVPUp30+LEgs30unStK5rJ/ao1OxBNOamgLJDRZKePrpQNSGPV6kksLlfx7x+4Bo87+yhcdvlZaHTz2DdTwfEb8xgZyuvriQ/6rr1zmBwt4t/f8US85PmH8Y//9L/43k/2YnSdTAvk0Gm10OukkROHRTffiZs5CkSJcI0dhgkJYP0GYXZv5ejMOA1CJCCJspsx8rVa5yhhck2y981iVn/AZ9P1Rdx6WL8hh07LIUi5Da5aFgyOrJJV1Tx3S5QqlkmBJZiuD8Daqt9HtbayBeDfwMx8A51+FvsOHcbb3/hhdFFA4+B+vPQVz8SfvOQpJiCkgaL3K5M3+UwaX/jyTzG92MCGdaOoNeRnHV1SDglHHB2B8REvU9F0iF9kfl1IKSXJg7eylLTnxLdUijP+vq+Uo2HtJIODTQUuuEN6a8B4Ht5i0SDA62VXW8c8Nflz+d6Di1gzlsPf/+Nj8ecvPR3D5Ty2H6pjfrmtlbsE/mIhg/nlJrbtrGHXwTZ271zAjTfuwcHDdQwOljEsI27Bd8QCVTaT1bG+Zq2GPQcOodFoIVcoIVfMh2ke9mQCOU0SI8F4HBEy1NLQTd7TQAjmTiRvSNUlqYzoa041HIQb4fydpEV5YhxOV32vj1qljYnxDn7vsgnct9THeQOCShnqJM/53YOi9y/Kq5IAU2Ip8pyEvzNXA+6d7+OstSk0TTAUx4wAO6ppjJ6yCgevfQC5ko97hiLHR41Nq9y+Fwzd7MGkmBwAkrvjlEccSdQ7TZlt191IMQFQ62D3aHFSqSWePTSUsySkVX/+I0gJMHskKQFqsi9/Tzj7KbSnvSSTpzUiGOVtnZDlVZrBZ760QlZJhqGb93REB8D7n74oWX0H6J2ExOCuY0FZdOWlfx2ydW40Jh++YdSDJp3VrF/EUYyBvnIKwB4R/qP0bxDQoESuSrWGZvavKAdG8xLvHwco0Y1OXAKDkC25EGay4SCtQ7wa0ygAl9T51uTJ9d99PEnbHX7wiAGKEMpz2lcWGJZGSR2F4EulAkoDBdx44z7ccetePOOZp+NJTzkZS90O1g42sWXNAIr5LFopYHahjvnFJk4/eRTf/uJl+Pin78bb3ncTdm7PYtX6KeSyfTTqVVNmzOftdQQWDfIA9gFyopTWMaYP5+752V3IN6jraT9ayWNm0WvwtWEz8XZ5ghRsZxMWxmGG3tdZcD+jjbBPLHgVH1And0OkaqCuX/1N42JoBezrWg9KpYZ3Ua017HP54ShtiwPTFTS7Wdz34D689m//DbOLXTQWGrj8irPxofe+DLV6Ey21yaXKlCewogBXzOHQbAUf//T1GBkZRkuV0/zaeBLtWa8rMspYoiSPlixx/9BUi4p/hLhDI67f8Z+zUThLpgzhYx9Dr4xeCjrg2T01eJfjrMKnYIvQ2hAyz99udbBweAmdagVXPvckvPkNF+CYzWUcXu7iwYeqOu0j1WSxYPoIt25fxgN7mti1r4HbbnwAD26fQa44hNFhgfCl6neVQj8XZBJG7tOhfftRWVzSBL80UI7ujf5fHVNUfQ93hFQb8Aj561GgUzs22WNSxXEKIIwB902WXNC5yA9x3kZIqPzS+brXEocaC442zM1X8OqXrkV/IofiXA/rh0XsB6oJsbOWwk0zPZQJ/7PWMk0l3zcmRXDH4RROX2PGR61eCmsH+6oiWD9pAvO37UO3WgsJJkf1dALBETNbs1ZMWIuAOKbrrNAkKgh72Xo1x05W+fYGaebUD+1Xcmhtb2l7z6+vrFXRXxBETYWXfqsE+Bv4SNwTLgJ5MNBbQLF/MxEMZzE7XCqLgqxTwpoqlKGB1Uw/yBAdkBWsT+4M/4TITBD58aBrwIH7DMgMsfT/pOfNvhSdTULGbNm1Zbx0vPIZd81Omc06y98Dh9nBJrJmkoC80uQBa+S9OFq20mEt0Rrh9XNtcUUXfDOaBrqxj6NWfYQlWRGb6Y2WZIYUMOA5PKkDmrK5hYikGgEUv7GRSU8D0GvbKN7ExIjKcn7lyzfilp/fj0uf/Wg87gmbsFirYfVwGhtXl5EtZlXtbt+hqiILf/QHJ+MZzzgK//JvN+Ljn38QS/0yJlaPaDDpNpvqBqfkKY7v6WfWmjpWVjpuZ8kM/8tJDx0PFZEXhysZdOzzklyW1J13xMTbNITmDaAhlyThQ09LXFI4zOs59tbd0IotBPudh0kBk/CmgUAsnKWiEatWS94Oz9YxXcvgmut/gXe89eOodgpozNRxxWWPxec+8XK0Wm2dwGDQsOVh60TaOWNDebz9vd/D3oMVrFkzpD8vsH7ghfhh68CTJhzcm5Z0Z81+VwtQ19OXH3CODMUzVFchMZJl18IOfXJNLEmi86Vf04A+uDVzOqv70GbkbeRycXYZtelZPP7Mcbz+9VfgqU/dquS++/e30NbiQRIdYeP3sfdwHdu2t/HArgbu3bYb99y1FyKuODw6aoRT71VzHQgxUK7H4twclhfm9WeE9GdBnkk8x/mM7Ge9guRsv1f4Ks8dYXZWvBz/VS0F9zSRh5A1TdwsuuQp2hmY885SCdfc0APbgD3U6j1sWZ/BMy9bixuW+nhWmYWLYhL47l7TAZjMWR3GpDJWEbbOitk+DlSA++f6OGUqBaGhDKeA40d6ONDMYOKxG3Hw+/ciLb1c+XX6GgTuR4KRxXarOk3amLfC8/QtIclZDz4Gf/sdEguZ4KRS2SCfbbP+ds6Gs09e0QsEfqzekUMBOEISAL0bBgEEiFS/Easl9kdNxctn3h02ZG9MNqqKpuimsaemUqARroxdXHIEILBxg5IYDTu8laA2xJFiLYvUHl7Z+E5RQSGfzZeNJXa5Vok71Ct73O1RjVuQ2F2Gjnmf2A46woE89GSDKLs9YXZhOv8004l8brKIbRaX1UQCHnSxEmsfMOiT1W7jcFoN61nio3bhQCb06ugCR9bsDVlA8fGegD2oFr9dJxGZkS8nJkcwPd/Gv3/gB/j5Tzfgiuc/Hs2jRzG3tIjNa0pq1Sw/Kwfhzr0LGCzn8K9vvwB/8MIT8aZ//jm+/oOdGB6fxNBQFs1WQ9spuULRWxsUSLKOqwnTsOqItqKGiHho1cTMZuttPtmh5oTYklYa0iIQRzGq6LnaHXuQjnSGXqMtZTt57Bo7HKpICg/iqF9v1bUfbo7SqCVsP6GOh567VAIHZxqYXuzj4HwTn//MV/Hfn/0mUqVVaB6axXOeez4+/6m/RLcnREvjtdBd0F7LpGNHBku47a5d+MCHvoGRsTVoibyrLlipSunVQBlqUykkIzugViH5NN6CJt6+TAQhMLhb0Du7ZhxLo6W1CXbFfceWDQNetB62XjrNbdrNJlqNFhb2H8aGdQN4z/ueit998Rla5T20X2d8NVlRJb98Drun67jjgSq2P9jEtm2HcM+2nahWmyiVB1Esm2iMJsIuAS0IpKj7Neo1LM4t6GfJ5/M2xscrQBEogyN8vxhJkKO/ti5sf1CkTJ4jWDYR3mbR4OeC5UdSbCQmLphsJCZ6CJPb2HC0aJbnWlys4q/+cBOmyxlMzPewKQ80VPmvj7km8L29wJBLATvnbsXZxJeU6yjH7i/2AcdMiDkaIEKeJ02kcMvBHtonTiB3+yhaB2eFVWnnDNuofh6EUT+fANFRStf6oJspk3Rt9ur6QNT1V+4Mzb64tcyNlePcnDih4JfxerqeKES56yPlcWQkAIrUWl8sSRghYU4fHGcLSnYu2UtIVg6ftmWAUf7TqqgQuGUBdLs6ZmZBMZLGQiD0AMKK2zJvfQORVKgHG3WlDSLUCkjjG8eRTMAljECR6COCJMre5UijZbEM+PquCes7C9rmrSkZ6pm0M4GDILCLh7DSEoEfnksKM3JGXY1G3KojSZT057HPS+EQz8K5sRK7Rz+3XFaFlKMjl/kfsGfpn5vjk47kiE2yBNLh8RHcfPt+3HbHF3H+k47H5Vc8FsvNFoYP1HDSMcN6QIgoUKPdw76Dyzjh2Al86VOX4Svfvh/v+/AdeHBXFflSEb12C612A6lcDmkxKpfoY+Wo9gLtXtmcP2FmxQCUZW9cggCretKnh7MSCN3IRkeI3AeA45Neueqsvxv5sB3AOWaFqrU9boHeXPR8lIvkVtUL4Cigz4vrmGVsa9k1tUmC/TM13HzPAg4s9nF4ehoffO8ncevtu1Aa2oj67Bz+8U3Pw5te/3zU603UGo58OCmU3aR2T8hhJkzzZ3/9QTTaOZRUz8DJj+GzGueGYlzkA5j4lF9bpYsL0co4GWbKI09jiTptq5nER8KaJTvGWOfyXDlBEOs2nwHvdNDuiKyxBcdOs443/+O5eOlLHoOBkQIOzzV0b4mCn34GEUPKpfDtax7Cz+5pYWm+jdtv2qHjquXBAZQHB01USpEF7w/30sgqz6SNucOzaNQayORyyBcKbnds+0Jhe02yzXhL8SdBz8SUzAl0tqeZ0PM8YYsvFhds35HZZ8VJPAd51kguTsxJ9yhHkb2i5jSLBMRKpYPTjs3hwotX4X/ne7hy0PrmnZ5U9ClctbOPQ80+1pZNwyRcaf86oADCA8gB+R5UFOjumT7OnEhBzEPLOeD0qT6+sy+NoccfhUNXzSMr3gr+fvX9SYBW3Qkmi/b+xJmTCAanpMzy3faSkT29naDniyOlPnoMT5LZJggy3G6yRRl0Q+Qc8QteLkfG48j5KIEcRcvLKIdJdT8LSNwoTvxh3ztArAzCvnpDse3M/15P9el54oQ+Y5itd+Z3YjbXYE1bZEkOQKCqOAs39uWNlUJimAVX9hMd2hM3NmlFcNbVd1wYD2S1Lv+TgO1GRJ4nB1OfIDDkUwOGMhDZiIpgdrbQYMaSn8AXSLQq+IfEQUL9KrqSEZa39TMVHaB6IRMCPxzVpTCTQ0/+aHJj/VCFJin8IazcdgdD5RLKQ4P43jdvx0tf+EH86JqdSGXyOq6pJDPx7ZDgms1ibqmlScGTnrgFUyNF7WmbnGqcuVeXPiIeTqDjaB3zl4z2lM21jhW8rRBK9XLeP0qsel2XOMDYkzQpVK1O6J7nh45NRNAMxRPG0FelIZEb8uhSt0POSFy+eN0kyBCKrq6b/YeqOFDN4vobbsEr//pfcOf2Ob1m+eYiPvvRl+HNr38+qtUGaiJs4+RWawU530VJen2MDxfxF3/zPvz8F9sxMlpGp202wSsMXULbwitLDeBGsgounc4OlakKA7jtZ8jeJ3JheZH1YsmFYNgJPhbK8ems8G0g0mbmN6anYGOVsuZySGdKSt40NC1l60Wlk21UT9ovZ50yheFeBV/9xHU4cLCKsfERg551LJKJt/WsRVistjyP2f370G7UkZcxVBXviUJlpv7jPhyOvPHf2UbkbpXk0ZTxvN/vHgmqDsAzzgOlJXwkq9k+pjYJx1cToGQYKw2TJl4UyVtoVZr449/fhN25NDb0gLU5U/YrpMXkp4+v7+ljuGDVv51BCQXBZBLg4KG6aKZSuHm/+wdkVFYBp69KYVT2wtGDyB27Fv1Wd2V71EmMdlb6Oe+TMyQq6vUnckEegrfPdK15YWPogE969b097MTT5FFv552JcNnv935N0HzkewEcOQmAy9Nar98tH8lG8b4je0o8skNl75WlVU6RPMRFRwhWsu9Oq6a9ZQ3ohBj8P6Y4Fc1mZCSMv6eIQDajAkJWuNO43QUu/OAPpCky54PNrwRyfzNObBJuglTC2v4PTeIE/yGYl7jPvPe0rLKIREBPVfza8cP4jLcfTIHM5BuHp4hJEDPeR1ESfRYdXTJkwc7IeIBZUuJtATcqsvKDr6UfSgNTP1MA0uIsZ+6IlkDQQbGLmQNzGBvK4nV/cwFe9QfH4aKzpzA+UjSWso/zjA7lsGbVID7939tw8lmfw49/UcPA0ABazQ7S+RzyI8PIForuqseROpPWNdQoBh2K8Chy41ayylsQ0qBA+WJXq0HX3cRkDdCN0OYKI7HQoVg/o4KZiYyNsa0UiFpqRWtBTt+j/pshDKyCuGBpisNqSQOqEgllrDSHr1z1Y7zrXz6HTnEcnbkKTlxfxrVXvw0veuF5WFiqo9kxaNn2DHl/NsIpNrKrJwbxmn/4CD7+8R9ics0qdFrN0CKgqFRyeiIqX0ZRJXnY5zA0RXXXNVGht7sHfif7mVlQRIz4CqryFgiWPurlY4fW/pMkqo12s4FsIY/B8XEUywP63NlCDm94009w1gWfw9Xf24HNkwVMjplmhe4KhfNTOHrdMN79urPxhY9fjE1TGezfu6QfSPrbCk0jjXwuq8nFwswBVJfEsS+HbLagwdv2mY3saTLMhNhn0BUj8dYARwDlZ4RVbyOLflaEn4/JOGFP8w6Jipd2rU3IJtkSpGgZFxc9Ucwh055nabmHxz92CKc/cQLbp3t48rCdZ/J+ZKxPqv/DDaAgqI8H+UC2Iy/Tjx+T97WCOpc2LsDd032UC2IBnkIpDZy7Hqo1MHj2RrTzRaSVTBtJ3RRKU46HM/VZDNgRbkmzcY6FLNpJTIgIsmRIm55puh9tnalxVjDU8oTT37B1Vm06SPlUUhwEkYMjQwrwiEkA6CqmX8smkWDhWtE0lyA7lExr6kUrOq4zx3Yoq/JnUGdj0uBKY92Wsvm5GRMdBn9Oh+8SFb5mnt5rCgZAbNJxc7Mi1mTFaa1uksHKXhc7uwE+3igLUxL8nCQCYk0alBCZZMSwYNU+ycJUQ4v92WDC4toA+veEnwAREuUr+KFjEGxiXtcDOmeV6VAWrDqdPGiIB59HYF9PDDhZYbWPP29WEwFkCujL10grLLu01MDcTB2XPesk/Pg7L8c73nYptmyZxHLVWOZS1Yke+9qpEdx77wye/dzP409ecT36g8MYmRQBlh6KI2UUykWTkJXK0IOOVeKCl3bV/UuCCB3ulLkuiYKMsrE1oUIz9JQ3z3hyJ6xP7W5y9KTXyQ7OrAsk6c6SLvxCBr2R2KyPbyNQSkTxpECeM75fPdR1rftB5z1PlTCWRKHTVsb+A/fvxte+cg2yuTKqew7gJb93Ln56/XtwximbMLfYQI/irBREcdKX8DNkD6ybHMJb/vmzePe7vozRNRuUN5OEe7kpuHr5d1ZcrMp1vwT1Qa9qndioAlEcZXT7XtWLUCtjGtZ4MkZUyKcilMjmpmBmNdx14mEXzVpVR/CEeDowMoRsMYdVW8YxW03hypf+CJdf+SVsu2MvNk8VUFKkT0b3MhADxaVqF89/1vG49qrfwcteeAyWZ6tYXGxhYDiPVKanBL/l+TndmoXCgJH5EuiY+go4GmabOKIAlsVb0kwUjSQ/S5AjUhd1/E0QiHyHgEX5+WLjgKyM7T5qv5vIJ5v0RABMGhX9bhqFTBuv+rPN2Lbcx2k5Ifn10eha9b+vCnxxRw8jBXm+OGpHAqDzLn2MNgBRJrwl7YA08PPdXVS7NhFQaQKPXpPCxnwX6ckCCsevQ7suo6p+3+VJVKo9ohU8m/k1CZ4UBoroHUd6nW/FXhHPyL7cEZfMVtdD+3cjVjty5Ys7ag90PAF45HsBHDEJgLeafYrLqm59uCKYwUJ2YGg7wE6eWBnTYEJdvoRAZmN5RuyhMpX0hiVIsEpmkDU+AclwSj7SCiwRfBPVsfbRA8GHi4usU2PN2r9FnoEtWH/f3hcNyIGeI1aNFIqig594bwkJYSNTGfOZF4eqdDFf8UBM8MA3imq/B/SASouRcETSWgjiKmDi1Rg/oAY3SQZINoxtABtrcnNw/Rkxb+H3XVAmnVNVvx7ymD6UwWknn4jvfPkl+NonX4hTT1qF+aUGajUJ1kIIS2FseFAFUP7hjVfjwku+hO//sonVW9cgmxVNeKA0WjZOQbMZyXNyRLtIk9FAvKfd7fpYYOSS2OV1VT4NUp5oujFJqLT8GkrCwBE/0wLor3hNTTb6XXQ7Lc/bvM0QYFtDPewgNIla40qYQY2lmZ4AhjVjlrVOGlBJV5k9nz8wgzUDwE9MWBgAAQAASURBVBc+8Rf4+EdehnIph7nFZuhjR8KfrTMxd5L3u3bVEN7w1k/gjW/6FAZXr9Xn1s/JDEAOfUfBOJHC3j3Xul1WE4xyzC4q+oX9YCWksbN9nDEw/L09o2NZEuDt4CfXRKs6P9hVkZFjgFolClJTR7O6iHazjmK5iGypiIHhHMbWDOM718/iwos/h9e+4WqUsn2sEXq7XzdJKGcWOxgcLOD9/3QuvvPfl+CUoyax8+4FTB+c19cRJb+MIFZSgGi1LkmAtbGEFKnESJ3e8TXtkw2h5+znilTb8nf1h6Buv6Nstj7tXtu6jQmgtRN9mkLWsAR7LwKUF6GW5rauXL0qtqv8c87P1HDFRaMoHVvG3rk+LhxLod2zZE6q/89s72Kpk1IioCJyes9Z+TORiOOAAYj1659N9XFYxgf3dFEqAE0hQaeAi7cCnVoP42evR69cRKrVtt9JsAttT3p71M9m0/mP/JTI64ocEE3wWdW7yVRP9o9wGkLiELVA5LyWhCJkM55o6pndNS+A637bAvjNedATJ8D+oTS3BWHWqV7taiUTdaVMzIaLiw54cSERNrKEgIdNFOwIxC2YMyD74tQZCPCdlpCRFW4/RoidY2JSPXgg9ODCKpxwvcDuVhmwYrfMh5m+WePK4ZHQuSHCztd2ZrX2B/VZ3dfdKz9OE5h6WRRlocCSWQgbFGmICy1c/XdVxcx6qQIpyswz+5Lxudn/N4jU76QHfR5iRBCkos9jdiaFVmMAb33DU3Ddty/H0y/YgOV6G9VaR+VEJfCL1PDIYAE/+vEOnP+kz+Ed/74d2an1mFg9qJ89Vy4jWyho4O/KTvZZe6I9HQkorIzoR67JCD0ZTIXOlMcECXCZ3kQAtoPE7Us1KlplYn1XY+Er0tMT9TNBocyCVAK5tIok4bAKxk5W161zYSj7mmQkI+gl1qRXPCTuKfPdmdjymwuHDuOySx+Fn/7oTXj+7zwODRFk0tE19kUT/VvxeW92VGdheKSMv3jlv+Jtb/0sxtas036uecq7MI8gXGxduR+9vj9q9HPGOyhkes/ZyY0UPNJ+vY/0sb3iNjYewNl2cXKp9ut9xC8wwmOyQRTNuCOW6CtBt91AY2lJ74G4Hso6m1g1gvLkWrzrQ/fgvIv+G9dd+xBWj2ZV+EdkkCUJaPf6mFnq4OyzJvGDLz8V//g3p2thMD/fRi5fNI0DDf4S9IVjkIntMM3WZd/lw7omy1/PB21lWuCnoA+JnBKc7b7H2R2y35klUoDKNPSdQBsmaSK1gETd6GBq16ne6GLNRAfP+/1NuH6mj2dMpDCQlt4/UMoA9y0C394DjBa99y9aA8FYLUylBtjfwa6AAuia6PfVD+Tnu/qYbUgrAFhuChkwhdPHumgPZDF+zjFK9rUinHwcMwgy/qsliPGsjWJHRv7zveJjsNwzwQiKIGrfyZFOWrCzn2qnXjAl7JXpFSBp4SM//B9BCYA8VOPaD+oo98vlTVjQRUPoBy8Ly0lv/B6lX013OvbmTSucanWeGHCBJUw5orKWb9TQfiC5MCHgQ7lYD7bydbFgpBOyfUObL4zy8APTq1sqdDk0LGAqRJ+xscZcQWaeLVmgul3wn0+whgkpRmIiRxHDS9nDZ5WNwUwN8lB2BDfFsDEDJuyJDuVe/Ws1OLGr7X93xrMfhPJHeBPNVhqHDnRx7mPX49pvXIzX/9XxSPXbWKq3DQqVg6jbx8hQTtnLf/2qH+Hy370a2xdyWH3sJLL5PjIivyoIgvh7NxvBRpcJnB6snphYBW2nGiVrWeEbyuyKcu5pz7YKOQx+VW3mWA8t+68ZLEmLwCBNPdC9qrAxTjvwep48mPSvJCkr1fe4numeFmEWH6mj8IsCC9bjrVRrWDp4CP/4mkvxtc+9Eps2jKPeoCaGf44EKiyBqV5vYWy0jMXlJi6/4u/x4Q98HaNr1+l70pYWA7o69WXDepTkRbgCIdkLo2cenHVMTmER7dcz8Guf1pMBIgSU3FbjLmkBuLqkEQq5OBkM6eron8GnJ0IyLw/VsfA9IWORjQoatSVtoeWLJeRLeazZNIF79zZxyXO/ite8/mq0my1MjnDUT5wP05hf6qo76OtfeTp+8d0X4OInrcP+/YtodbMolgas8lfOigV9XVuajGUSfX5paQm6RU0ATuGJCJgpCWrrwNuQZsLEE429z7CNAwlaLowGy+C+6PdFk00rdDRJ0YvJdZXB4kIVf/WyozE3ksOqdh+PHuqjZjYgylP5j3v7aIkGgJOC2R4K4njhjcWvIzvJPpskUfJpq900rt0uyaX9TL2ZwrNPSqPQ6qB8+moUjlqNft1aY+QwhFElH4nmk5pBl6Mczq2JhaChCJwe4ZtKedtE064wWUJBtPjrltT42a3JQUR2H+mPIyoBUPtO3Q8x4JuoD+eyE8xXPzjIiNVDTGDuMHrjzm5UlSLT2AOAfp/wvB/4sW/kUJ0V1taHc82BMEIXTItsc0t/VdADGaeRDRG04T1o6FO6FCVHuqPwjr26VT+xItP3LJ9JKvCcoAICQfqIUIIDkAz0TE5sFIkIhs+/0xfc56hZzTMR4ARB4BU4j8DG+aICod6hQBiOVSSvi+o5KPvZkpVDhzoYLg3gw+86G1d/+ck469QxLFZa6HQNeZCWjbQ+RgZz+M73t+O8p38JH/riXgxuXIPSqMxd51AoDxrJrNXUgEPWr78bL5zJFXHmu983uRZUTWTl6YvGyYEyE2+9ZpMXjWTSoLam91OQBan+ydPgHHZk/5PsFnr6qkPhXJRE1WsjfZzNNylcfhZ5XhuHskUqiMJyrYmBdBdf+cIr8eY3vACNZlsre+oJcP3YuhbNBfNnWL16BNdcexuectFf4eqrb8P4+o3WytCcj6ckWx7xD5noFG0xff3khIBPPYRek7ctHC2RSl8RBvksngiYG1sC0nWyl7YA9Jr5/VDSlrfMva3HmJHsV3HywwS/emjWltFsLGnSnC+XMD41hKHV43j3R7bh7Av+C5/7n9sxPpTFQEmU4XrIqYNdGrNLHZywZQxf/ejF+Nh7z8dQsY+DhzrIF8vI5Yy8quJDggZIwKdsLwNz6Pv7xJBPw1ivP23tN+dIsKdviRWNj1jlOimVBN9QjMRynMmpJlje9qLWyfx8A08+dxhnP3USdx7o4SnjKT2PpMIXpb/v7+3j+oN9jBWDNlNg/jvwFM/FRCKZpBpYlW2EZhklvG0fcP+hDkaK5hS4qpTCJVv7qLb6GLvwWPUeEWTM0JOoY8KzmVCDBWtX4RQ7aSdgKzFb9qYr/nm+FK9b2tp7hkxFMiqvnSR+tp9tTQU44wh5HFEJAI2a9HAJFZJDgon56ii+YkQhruZklsezLUCqIRsUQyCbE020+P11rdUglZESDD0wBCEiukv5qKDOPLvblLF7DTmQMUOaFxH6J4EqMnrtNaU6TicIgloputOV3d2+Bn9lyOYyyBVzpn4n0mZMLMIYpJHPghBPmBRIqAcGGNzZ+s4pCK5tfvCzbWBVin0GQSlCO0RgTvb/SRDU39DBK2TzWVTqaczMdPF7lx+DX3z7Qrzsys3qSb5YM5jcxhHFmyGPfXsX8Ad//l284GU/wYF6Cas2jSKVS6FQHjIpz3rd5u2ddGiGNo50JOyUfwWydr2DoFcfVNcchiQUS2Qkndaeos6QU5I3Eci14RJG2+yedoKqn/e3fR2b/7vjVC5IlJQ7DSqAbt1sQ94e7FQPX0bfgMXFRawqdfDdq16LZ13yKBWvsdZNgqQXOCB9tNptDA+XtKXy2r//OH7nuW/F3sMVjK6aRLslrQ8jcvK+BdIaK3xfSzqWFqZpYuVvaLVLSQclSVoj+zp2hrZ9BlNna7sJOxMkmv2RxGpjmZZMaAuE4126uI3kKWuQnAS9uyQSiuVtTu51C/XqPDrtBvLlIkpDZazbPIU9s3286E++gee9+AvYuXNG0QC6MYoRVaXRRbXexUuecxxu+MZleO7FG3HgQAu1bhH5ASEEunSv9QI96bX2WzhmLIO3Kj9wc0hcJrpG2ego5xuiv0DsKgnsZD5yLBJKeIZo0WnS8yEIxwPI57r4mz/bgjsX+zizCGwoADUZ+0ulMNsEPnhXFwM5jpjadEQ8/H416D/8DyF3LSK8NSbX4Zvbulb4ZFNYaALnb0nj6FIH7akBDJ62Bd16M5BDo1BRnOLyBqZ9RtU88furwZ1EW1cRVITJ23F9Zyn6YR9MUB1FUpRKJ61NCVKnjmR5Zo8cL4AjJgGI4nh2IzlZ5jig/QwPmITZRYBrvY9txhMk5DkT3Od3KdoisCghf/ZNbfzPlMaiZGoMblb92xgbZ8MtRBhhMea2RuSTyocZbyBjaUXkbQZ/DUUWHLq2w41jduJSxiDL4ObWmGK+k01ppZMTW15BCJwsxJaJCl7oZ2G1EoN9qPZ1T3oWHSBwkrhcdY0cg8S8v/mW22elboIdduawJ+XBgYMtbF49gKs+fA4+9d4zsGo8q9KsJh9sm394IIvBgRw++ulbceFlX8MXvjuH4XWTKA9lFerPl6zP3xJbtji56Ba+RsKzAEW0KH4ene2mI6DjgUYe8p+lIAsDHYltopfvyUXsSVoQ50gR9Q549lB8Sn6e5FUe3sZd8VYF+/20nF6hCBmTQxsXNKi1Uq1j3WgfP/jG3+Gxj92CSqWhLaG4rjhuZaZW8v5WrxrG3Q/sx7OueBPe/6/fQmZoFKVSUc2UojgNG8fReY1EV6vMopuieVl4O8A5EIYqJdtlVnmZyVIM3opwacIVOQoMmRYA/D5SNdBHNA0hoCqoj2nq7whxkmOeTMilKyAogmvhCwLSWEZtcU4T6vzgEMZXjWNq/Vpc9Z39OPeiT+Ij//kLjJSzGCyLZ4Qnluk0FqsdjI3k8Ol/PRuf/8A5WDuWw/6DDfTSBRUHoi6IIQFZ5wOYVLCpc3IqQlpfVAx0aXCb96XUkzP6LdnWZImjxB7MiBaqBHi4v36tyPh3db3Z6Rr+8IWrMbi5hJmZHp48ATQ8L5VhiI/f28PeegqDyomMgT/kFYm/B0MjfyTrJB9qsesuCXpGxgLTuO7+jroJdrpy71K47LgU2stdlM/ZgvTqcbGqtMSJviTUMEnwOxQNSrxwUAl0EaHQMuWmTJHPZJ+ACSn3eVB21HVjvCBbn0dM2DxCEoCWD2s4C93EHazyVkjIhVI4JsND2+a9KcIiEK5X12oAYWprxpq3A4lM7XpDzFTs4LJFEaH/MLPNBIACPz6Tu6IZpgxX/a3wP/m9gWJWN10w2nGCXUgSwuiU96D9oYmEtx3I+idPgcmBmgtZaNEqVVsDhTRypSwKJWHZZ5DJy/NSZtZHzliVJsSEOLJHjoT9AGeUE17uDAwkMlIJzYMrJYclYC0s97G42MTLf/do/O//XIDLLlqL5UYXknPJ90VISYqckXIet9y2H5c+78v4i3+4BZX0KKbWjyi6kSsO6Gdu1hou5RtbEnYAsYqhhnxsBJhfjsHEYV1QcZGDbSoU2FOJUGoG2HW26yV9au3zSx/We9osjwxRoLmNw9BeBWtg1oDn0LZD5SG4+3A17X+Z3NJqVwSKjBNgpZa4mOW6S/ifT78SJ520Sd38lGCYZPn5l1Jdi7vd0EgZ733/1/GUp/0Dfv7zh7D2xKMxNiKJVEvFlPRADP1q42gQuta2VpiIoS9G1JwX33s9kDUwObdCiY6WEARJa0dOZA3qyK3J14XWivImQrPcxwGD2qK7MKZFKjYxBaPSuravgyCT72fhMxiIYNdakmFTKWyiUV1Ao7aIdE7aAkNYtX4c9X4Rf/aqq3HJZR/Dtjv3YmwoZ8p0na4S9ZrtPpaqHVzxtDX4yRfOwz/+2fFId9uYm++hWC5rb5+0zkD8c5QxIAOCJLmNnfkq2J43O2lLrK2gsMsgqIEW/45mhgkL53JwAoOtLOVT+BTU4oIo/mXxuy/agB8+2MNFkzLuJ71+oJwB7pnv4esP9jFZEl4Bz694/KpPSjLoh/UVQB/SU2JLQF1BrRU4UMzgugeBPQtdDJWAhUYKWydTePzqPiqpNCYvPFnVB20Cy5Abm6IhJ8cS7awmV5Kz2blqZ5V4iZjwU0BPpD3GpLEjLRNLOvXoZILgZ7glBc6tCG6ov+UA/EY9FBikn7yTrgwhdY9ntwRVHfJQOdkhwcWj1Z6qgfmm0azeAr997brJKelPySu6YldAEizACFNYLW+VAW8iOD6AEA7HtugNJKolGxuk53sfw0MFFIt2UNu8PMU9vH+mn9qQCjEVongHK36D7x32kr9rde93W5/EIDgTJRIfTDUMRz/TV0QgV8yiMJBHfiCPrKAReUm3bQSL41kGt7nqmOsCEBXgGGEYl4u6JQFl0JEbR0BkJK/bTePgQeDskyfw48+ciw/+4+koFayiMpKfQMBdjJTturzuTdfg/Gd+HVff1MDUhjUYKMt7Ler1btRqaEvVL8mCvC+/XnJt9eBjYPKTSb3ribJ4DsP2URyddATJDxFjZZvkLfuLXEec3yf8yHE4re79ZKIPRWituG2sJQWEaK2qicI6tm41KWNPV9ewtQ5kesEUC3ta9S3PzeDdb7sSj33ssVhYroUq0Cbi7H3JuhPznuHBIg4cnMHlz/kHvPZV/4VKo4MTzjoRFz/nEoxNTaDTbgdpZkOxzChLRWqcvWjkaXvvOqkSeq3eQtEkymfG/JpYculkSRIDOfWg1axPQgiE325F3YW+rAtTJLTk3p5XgrklQZJgiCmR97v9fJDPYWiDJXf0CCBnxtjmMbGT99FuVFFdmkGn00C2XMbI1AQmNq3Fd38yiyde9F942z//QO+RIALqF6ftLlm7XRTyGfzDnx+HH33qXDztceM4cKiDNgZQKpWVE8C2kYgA6USOJ8qy5kV/gLwhJVmqj0FEYAKS4f9TvgopOZ70JEZ/wrVgv16+FuMsQTte89dbcFs9jfWZPk4fFYKeuHXavn3/rT30MkDWA3vs8du9j0l1gqSnbzAJDTyMJ0DlxEJa92grlcVX7+ir74K8z6VGCs88KY0xcQc9agjlkzagU68jnXbdCxI/XcNFOCaa9KgloQttqS5GHEM15I77zveZnHtKwPUkm+tC20L2SWxtmpx1doUfwG91AH6jHgZ/8jDlpjcWsR5KFLrWwGrjbXKjbRTO2cF+w0Ng5WYJs8YZnTW3qjySeWJLgRW6VZeG6PoQl5fvdJzSwOHfl+AtyIOQiybGShgaLJgcvX82jqMEVq1LtCrC4O+fynFMYUnaI2pgCIDoBMgsso8NehWuvX8qiblGkfysVtQFQQfyKJQFxhRZXde1NxX6EJwiITFBbEpOR4QEwdoAGiQyGczO9ZBq9fGOVx6H737iLJxzxigWq221XM3J3HJHRvxSGB3M4rr/3YcnP+MreOcHt6MwPoWptcNIF3JIZXNo1Rv6xypssp5tbMjGPv1CeAvI2hPe/vHeMZM6a/3YzeQUQIAOHTkQlrtdV3dIDNVD5EuEviKrCu0eeJ8y3C+2CIzVHgiCKi4Ue+dm8SvB3Q4wShZzCt8OfYOFZ2dncelFx+JPXnIBlqsN15E3fQtCwe2OJQ0S/L/93Z/iggv/Et/7xq0YXLcKT7vsSbjgGU9DOlNAq2HaCgHRMk6197Ldmjdo0+t8Q4DvLRlxDozM9GtSFLURLNBL9ZaKIksidBRKRrex0OeOkL0gCPpHXk0SdD+4NfhrEtXWNlcgBzq6E+gOVHr0ZNDaNzZGGB0WrR/PhK8t0wLVBV2/g8PDWHvUevQHJvCGt92AJzzpP/HVb9+FYUHS8mkl9ObEgKbXx8JyF1s3lfGlDzwKH/nH41VJ9OCiIFWWBOhqdTvfIPyDh7n9JWIpOSAk+pnkNVtFcd3Te4IRWxFIP6e0Ak/JZM0cXvzcSax71CgeOtTF5etlzNHOgIEM8NX7evjF4RRGC6RKcSGvhPlDYybZ9+eXD+cHkPZBx1LR5MgB982mcd32HkZKQghMYSCbwu+clEKl0sPoE7ciPTSMlPCvfCzQVPmceBvI31HIh8lySOad9GiB3nlSLvNNfQ4r3izI6/np7TTyPexsTB8xfoBHVALAnc3ALQE1jEw5ESn0e5xQReKdPKySs4WhyKMS+sy0hMx6OX0qVScjOYQbZF496CeZ8sbUj2x5Pj95O0GB2kpNBTcHBrIoD2bVPY5BK/kcRG9JtIvSn3G8LxB0HJmghKgqYTvrVyBnfS+qJ0D0wFy2YnLj5EC5BlkjERYGCigISjFYRK6URy4vrQPnEnjFH5XIyBGgMYdLa6Z6qNZ6mJ5u4hlPGMe1n38cXv3HGxW2nlum4Y0F2eFyDtVKA6/+h5/i0udfjTsf6mLN1kmURkpIFwpa6TXrVQ2YwhRXeWKv9snx0PFI11k3P4YU2i2xxaUFMCN7AtVRCeXIbWBLQ41sqFiovWo5bCWwOuzq46T2vDGYsQ3FNgAtW1klh593+2EGSp1vpweDK0rKGzOlO0pYE9Y2mHaw0MI73vh8PWtbbZ+fdjhYkttGs6XrZniwhHe+67O44jlvxd6DKWx5zMl4zosux7GnPwqz88soqP6CcTYMirZAavPpPtpnN9yRDid86ax9YkrFpwViBWutOqvO23GdMeiF5MYQGhP6SuxlVaRMOCmmDD0gcZKJnsnDOuGRUrCeLDFhFlKcST67tHIIBlFNTlssmYyiEI2lOdRrMi1QxMSq1Vh99GbctaOFK678Cv74z7+K2ZmKogEmdmRmQrVmD0vVHl50yRSu+ejJuPIZI5hf7qHezmNgoGifTRX67A0G18KktXdo6yX4KX7N1MpcLPYoSBYORargxb637otMCgvzdZy4NYeXvOxY/GBHD09flcaw6P330yimU5iu9fEfd/QwVnZ/koDyPCyg87kTR9nD/y38nW/D8zn52ZwgjNIKKKTwg3sBUVku58VvADh9bRrnTPWxUMhg/LwT0RILQU8Q2Spy9bfIBWFLKKwjc5k0ZC+OzfZ4b7k+wn33li4JliSPh6/THv8f+UoAR1QCwCzQhH9cGazrmS97Oi4BzLlVk7IkSuCluyIBBi2yt28bUfoAWSwvtaIJi1S6BkDqz3AeX18/sMud6BeIuKKpbduARCQzURMGdlfZyMMDIgbjCnwJsqGNKjoZijPWInzsFbWJ53jF7xwBHYUxQoNbIVOIx4IYR/70ESYUojkQxYJ4robTRVGCFLKlrLYLJCEoDg+gMFTUr0VrvzRYUkJeoVRUFb/SQAGlgSHM1/I4etMQPvOu03HVv52BrRsKmFtsaT9REnNRnhP/9eFyHld97V6c9/Sv4X0f343y6lFMbpTXGFCUodOooyvQsG9g7dt7D5zWobHfbT3PpFCMXI8AD3pPOfw4q0pfN3Tfo8GO2DfSkESCnSY/oS8tT8I10F8p6uP9ZnJCglKbwPf+HJKEWQXtELcb8JAPQmIrdQw4By395bmZaTznGafglJM3YWGp4UtakilDOKSVIolSqZDDS//83Xjd6z6LTn4Kj73wLDz7hZejMDSK2ek5rWbPOHUdSnlLKCPj3yY1yK2OSE80qyJBlQkY15TcHyHc6f1RzQpnwus1NVEm80FwQypyNHzvRCInbV+l909IPKp/an/ck0DjAXVWGFlRQlguoAkvuaStcn1iMJAXMxKdjdix5dVpNlBbmkW328LA0BDWb1qt4kj/9dkH8bgnfgqf+OzNGBzIajIvbUEVYsoAC5WuEgM//JpN+PRbN2PtZBr7pjvI5otqGqTqf6oNQH8AVwz1D28kQvM34PQPUQC5bhHn8jYU26EhENsG7nXkv0286R9OxrZKBhvTKTxmFKjLmSPEvzTw/pt7mOumlI8krR5LLqz6T1b1D08GfnUM0AuS5HsIGin212xeWmpiEpTGt7bJiKWt7fkWcNnJaayS0dmTVqFw/FHoqXZFVrUITIbDpbKd/6LWwwn7dd2XXBiJFluf019hysf3kqA9OnFiqJ4KVGki6fwWvRu/RQB+wx4OS/rBocxYP7QtHhgMqTBOEltPpLBm6WlwTzLzi5WwbWLRoDeSUoTnWOkrQUsOE31KT0Sc6GYLySA+OVQ4Thf4AGogZFrZY4MFbZUauco3jJsNWc/f/NGVAKQGPT6z7055QWpYDlB5TtlR7tSm78X158PpwImJMOLn0KIrkjHx0AM7MeftgIMK3ejlFwEjER4SJUJpF+SyyBYLars7MFxGtVtCq5/Ha/5wC370n4/Cc588hYVKG9WGjTRqYtQXp7kCHnxwHi94yXdw5ct/jr2VAtZtHUNBqv58Ce1GC92GQNuGe2gApNKeKz8y6WJlyoqMfzgjzI9OlTBrAcRRH1bo1pN3cqmvG860W6VFHQBnvgdJXPdPcFhcIGteaxqo2OcgNCprMVr9BlQrTHZyQoR6//QIEA5KF8VsF7//exd45cPg30er29PZ/1KpoGvl+S96Az76n9egsGo9nvqs8/HkS56KpeUGOs02Tj5mFS57yvG48Oy1yLnss/WWLeHV5LIfg7/at7rLZOC5OlfErgO1/yWgGo/Dr2ACoWOl5b1451xYciebwTwXeH9sqiAyuZPwuZI/k06Nbshj6A43tHODuAbcYk4RFvoV6H42nwdDEsh3MV5MU6YFKvPIFLKYWD2CTcetxUKjgD/8sx/jihf8N7ZvP4SRQdt7sh5lZLDVBZZrXTz9sUP40YeOxV8+X2Ssu1ioZjRRluqcQUdvq39O0y9ZGWk5m87zjdfOJpNIBDROhF63Tk9bobOzNbz0DzZh4uQR7Jnu4fKNQFvWCwz6v3p3D994qI9xsfrV2yevnwjkD+MC8E66PEi8s0wEeM2DeI8jRf4zqoac8VbAdAo/3d1ThcBaFxBh1CtPEPvfPgbPPQH94hD6nZa35hwNopgVWfxu1c3+P7WKuY4ENUQYq6VpFY0raaFNng2nVCRxsGTuyHACOEISAOZiNgLvsqJSnVFilzP+DIycjXU9aY4HaubIo8EPLukjkh2qnl9C7pGqyg8sgaiNe0A1PpvLt0plpf6/9ZQiRmaEMqlknJXrMKn8ztT4gHrBG5LJ2WiH4ZTY5rP1tA91UqJuBFdkUxKc2pBSxMYeeqgGu2RWxjYaFox82NOjKEakFoRAK3wAVRl0bIyCJZYYOMfAE4RmF9h/qI1Tj8rii2/dhNf97ipk010sVDrGBUg53D+YRbmcx/s+fCee+Kzv4KrrFjF51CqMTg3oISuVdKtWDzC7HGjysEovfsJAlnSInIQpF4tMBFK2WRL64X4o+I/4BIO3RDhCGs7gaBRl42cRH40CTj7qptyEyErnC4RpgMAT8HFMve1x1js4uyXY1klWslz2Wr2JY46axJmP2opqU8R8+miLdnlHCF+2/kW97vLnvQZf/9atKK8ZxTN/5yI8+rxzse/QAiaGB3DxE7fiGecdjbWTA2hUG2iqGAqrvhi2w/v1zxiIft5Wo/UtDaOCXoW3suQ3NVAHrwNr+5B9rZ+JSa3vVXsf1FdwEh/JpYnSk/cyKZRDv4G4jhXzt8SOhQITEh89lPWmEwGuSa8TC6GCtP66tDBqS3No1CvIlzKYWjeMtVvW4us/nMG5T/k03v+hGwzNGhC3QEONRElQtAMKhRTe+tK1+PK/bMXxG/PYd7iJDkRJsGD3mZMRnvRzgkbXfCLS8owLGhZqWObtOKohOnq0sNTG6SeV8KIXb8b1u3q4aE0KY1ko619ESBeafbzvph6GBPpPrPPE1GgM/n7msref0HVaSQhMtgfYA0gAivI62Zz9niih/ui+FA7XpC0ALLaAEyaBC9d1UR3Ko/z4U9GuW1uMK8xGGnUMLOw5noFEnzT5Vh4N71/P0TkX8aZ2wMP6Fmz3ec6nr3lk1P9HSAIgD3fUtODrbB8yY4MTVDBKkUd0+dMRJYET6TUe+u3WQpC/0zBCNPbnFqoK1RspKq5kCWBSgcmrycFrM92sFH2jCAzq3uryX6p9sY/KmeJVUwMK2fKwXPE/ioNoj9UlPdlPDsIn3oenYpZDbqyQQmRmh9rn2vm7dsn8IFVyYPSDVyOfhI2oarGLiIqOYjk8KWN9ri0wuySjcT383YtX4RvvPg5nnTSIparMY6eM5Kcb0qr+2+6YwyXP/QFe9fY70BkawbqjxpV8KO+zWTe4X4OJX1RJ0Czz90/s4zwB/XFWt/HjfITPxz05NmpVSAweHgI8uBhkrYx+HQOyQ0RhbAiUbtUVuXpG3KZDn7tMOjM9qth5hUJ7VhcEsJl/P0V9/QbLagYuXSYRntazTQ1Z7PDqNJp4zBlHYXCggFq9HRT6lO3f7mJiYhB/+7oP49rrdmB4fAQXXXoRjnvUY3H/9v141PGT+L1nHo8TtgyjLb3ulsj59pQrobK0bD8ziroAkAXOhLS1L9vgOBuIlwazms+B9/1D+uXSv4Hn4gmCV3mBN8PEmqNgAUGwwMxDXV/Pe/6G/PAZvSLUQGCtCG6FTkc4IUzIIvGTSUloH6g6IdEdH0VL9dFs1rC4MIdmq47CQBYbt65CtzCOv37dT3DRMz6Kn9/4EIbKwva3fS7ER3mLy/UezjuthKs/eDTe/Ker0W40cHi+oy0B61ZS4NbPMxp0ecGSnLKw8VW2sZwFn6aKqRQZch0beMurj8YDjRQ25YDHjVmlLcFNzH7e+XNgbyOt1fiKKp4BP6Hz7xfBkbbk951blSQFPuzn+bWuHx+QkSkAGUqqNVP4/l19bT/IR59vpvCMY1PYkOsideIUCiceh57wAdxfgqZGOlbqo7/K4XLCoHGmIqIbBJR6lNP2VoK7TZIMqjEh2FfHZObIMAM+khIAfhgnDoVDIPG/UHkHQxYaprjMIxXdApwvgd+qM+vFQ4k2C9WmHqYGA5qAh6x1jvFIv12Z8loV8dRkF50EKFPGM9lZcgAdTgWwbn0pEMJW9EADScjVAx3W5IigXQKvZhJtiaQbmwYgn88OVVVgHMfqyyb9qN9uBzv7vnbRaeFrfvbmImsbTmRSm22x7M3i0nNG8a13H4NXvmANWs2O2vVKD1qeX5Km0aGC/vxb3n0TLnz2D3HdHTWsP3YVhoZLCjk3a3U0RXshoBhO8JMxSNe5D+giDWI8wbO5b4NJCespaqJzyGZDzDHK0AKxuVEl2RkZSJI6+stbwM9kohwtx9QyGasYTU3R2hL6HKp5TzOfOLdvKpReNftYJQ9uPYxcIVDSL3leOcxUICooB0aFQRLder0WHnfmUXqVxOSnLb4HAv03WpgYH8J3v3cTPvvZH6M4PIITTj0dJzz2fNy9bQeuuHAj/vDZxyOfA6r1tiYMrKAlKY58CveMYMIVpj84FRM1MYwH4MgIy1QyuJ0HEZj84aD2oOUcAtVG8KCXbMPoXhWyqr9HI27ZezKuRpwPj9mea4D4GmKLIpmcBM0HJ8vxDwmJ+jk8qHI783scB63VK6hUl9BL9TG2ahgbTtiMa2+t44JnfAKvff23Uau3lB9A8q4kypWGnDV9vOK5U/jRB4/D089I4cA+8xXI5woBTaHnfdjHmoB4YAvzxilrM+kaFHNnWSNCEkxhfn4Bf/vHazF47BDuPNjDM9ek0JIWEczs5zvb+/jWTmCiJHvT+QIPD/rJFgBzXeXBcvYmQRJ6WLsgmQSEM83/q2OBcoQCKOeAbfuAm3f2MJyXBCWFdD+FF5xqjoFD5xwHDI8A7ZYVMOLgqu59niD7PTUDJWsh0c3TPoxME7hNtut3GNzv6K8m1J4USKLIQ1rfcE+EM46IJsARkwCoW6ylfZ71J+wjOdLBKir0vCNhWP/jMCsrYj3stOXtokEC/eQLqNTNNUvJfkpqorKYIRCaEKiYjEP/Xv2buFwUnmGQDomJB4BWp4eN60rIOaxBz/T4nh3adH4BoXqedkpq8qxX5Xc9eyVMKMGOsDarBj3wNCni+3KtdyVuJQ4/Pg/JRqpFYOk1zWvk6/2HmhgtZvGRV2/ER1+zEcdvyGvVLxWIxFqBQoX9K659P75uJ5540Vfxxnfdh+KaKazdMq7jUWJb2qrXwwy3fjqKckSSRqJ69zYuPxd7wTLr6wSvUDUnLHb1f470qA2Pjt/Z97RX6AI7EnhUtneFson3XWXErtNW4RodQ6NRj1OdOXJGf3tbquQMxN5kSuY0VATIPOypCGkEMBOTMolTPp+ljJ6LIoMuVq8bQ6snB7ivZZ8YkbnyD3z4W+j1yygPjeD0Cy7GfffvxRUXbMALnn4sFitN1NsyKpq1BDOTQbPdRbNlkryE8wPL3K81x2hXeG84nM5Kymb7bXjRWiA+eqc99oS8MQO897KDbC0JmJ6oMngyKaBYl7V7TEjJBF5sDFFtlGV9awB3lUB/j1ZhR2zbqn96OnBqhRBwYp7c2z1EELmPVTug3UClOo9qbVmD76ZjVmNg1Ub8y3tvxmPP/SD+52vbVPBLWgNd7cvbtVmu9nDcxiI++44T8aHXbECh38D+6a6SBIUjw6gb0QyXk/YRP016yJ1Q+Nquo1iFixbE0584hCtfdBSu2dXDpatTGM4ClW4KxTSwr9LHv/wSOoanx6i+SDKgJwI3gSpW8IQKbCDGoPJEspCkXBHkWoEK+O8Zp8n+PpBL4bu3AzPLfeUBTDdTOGoyhSdv7mM5ncHYeaegLQphTq4NhYs+j+9TuRZK3kyZrkLCvhvxjTtfgEphVjiQd8O1LeecDgXqFMCR0QQ4YhIAjzuxl+2ZORMB7f8HONDge30EDwBbFDo7HPqsxgphH1Z+T8h0tUYfiwuNqEXOAKosdKptRZVArdxUdIeugqzI7ZCOLnIWjOXAXTM1gFLO+AGhkuU8fRhN83zbT6fkuI8xsO301/focr2EycNCVwY0vcENMSD6ESB1Ys90mSNa4I5gHB/MZTKoNNJYmGvi9586gW+96yhcfHYBy/UOKk1PRvx6DA3msTDfwF+++sd45guuwz0Hi9hy+iYMj+SUYd2qVdBVMR+bww39Y4Hf2jQCMXSCiYrldt4r9jtsio7Wv6VKpPEChPxFwxx2Q/y6aO/X2hLRL90CbLBN8sqbQUIvh/sjEKLVtcdrre/RxW00IbFRLCMLCtKTSA58kEO97P2UFLGUKE/NPrYFVnkdU4Hr6oz52EgZjaaP/Ul11+mplO/9O/bj5tv2qNvd8MgYKs0UNo338KJLj1d+QKvjCFTXfsf09zvotOwA1WudNHzynr0lYXSvpLQ2R9ci78FQFJ9+cAdAO2AdZfKRSl3azpUJcsU+AmctPXstY3pLBeeYH1tqTvgLImDaRvAxMEUzXIHP+ifhMxlCYPeSLod2nd2HQyWMOf0Ye8YxkJEnYS0L+f1mo4ZabRmtZhNDo0PYcPqx2Dmbw/Ne9DW86CX/g/37FjEoEz+qXira84YGVGpdvPDi1bj+P0/Ei59exvRsA/VmBqWiqA5GfgsLFv9raHEa892um3zUZrODDZNd/N0rT8QvZlM4aRB41AiwbOaKyKf6+OefAYsd0eRP9HoC7L+S+a+f9tchAg8T/EkmDEnofwUikORkextfVJIlxNY6aXztJhmltLczX0vh0jNSOHqwi97mKQyfdgJ64m0hvyBERSaPwc/FJgSsJeQJoK+xPvk4Ou7J5MFHqv2D0ORLWwkBDZUxpSNhCPAISgDiw9Sh5EHihh3Gsghch9+V5bhRbNF5gFChFT+BKCuqVpgWcCQLrzeAA4eXVZo29NxowKOHuI/osaqXteRMaKvknTTn6l7ao1U1KvsdaS+sXzeIwUERFLFRw6DdnqjY5RFY4jQJIiHMRxEtGWKlzOzB2P2h+vLAxZMkiI/4OJo8rBftGuQOuVpyJIE/jU4/g4OzPRy/No9P//3R+JeXb8BIOY2lmlnFytuSZEe0+4fKBXzu8/fj8U/7Oj78+WlMHLcBa44eQr/fQqNa0z4/CZKmPkdYz8WMHHkxxrmHSK8i9RBPGBZZjIzjYEbycVa6qBFqdeABzK+oJVU+FRKCm1uo+pifyamKsE2UCmY1xqCh//HYQkMb5ZjQBc8V1Agja3BLkOV0Vl2XkyACdp+YrJCrQSjD1qBUKUCjYzKvJvhj6pSi1XD3PbuwtLSsqEK+VEKrtoCnn71W73e7q6lc8J8wtrvI2nZ0PZITk0yOWcnzUA0TF8Rm3Fcj2Gc7EmGfi+Q+S3KUiOtSv9TwNz0NHz/zPmxQYVXXNwm04tbiaA6DukLCbe+PG0/E2iyutGiL2G1xLdFSnQay0UySI4E6WRvAuDAIgTpoC7i+hSE7nEKy3aJoV7eFZq2CWmVJn2vd5lVYtXUDPve1PXjChZ/CR//rJuTzaU0EhBtgmzCFxUoHE6MZ/PurNuFzb9mIDRN9HDjY1iJEq2TL7G0CwEcp2eKgv4ghE0CtUsHr//pEzA8XcHihjydPSnCVNQKM5YDP3QVcuweYKDui59c5KSHwKz3/hwX0gMk9/HtMCP4PLsCKSQFPOHQqIN3HYB6473AK19/Vw2gZaMh67gHPf0wKqWYXQ+efjNzqNeg2mjqJElCohBugTZ34deU+pVhVR+6r+bcogsTEWlFgE4aSkcNgla7ZeU+zk0d+A+AISgAC58uDIHui1rv2jaEz3SQBma2vQL+c++V4oBzsphXgFYT7ausRmUqh0e5jZr6OYiG/QuwniSrYeJ9d3kxStS9l9rVEHQyGNj6AJ+wqzzk6msPEqFTDVgHLQ81CEplz6CSolbGPOXlPW4Od/1uoGn3GX37NYNekrKWjBiQEplcSiqghz9luG0ywSurwosyop/H6K1fhK287Ghc+eli10Fsdm6xQlCPVx0g5h3vvncVzfveH+P2/uRELqTFsOX0DcsUMmqriJ+x+z9IT2KFVcj56EGa46arIvjptdBnwnePg68FQE5l/tueP1akhAVIdMNnT0ToR+3EY0COQEtdEMpSv7VNjdu3keVkR+rWMtq32fSVIUpshUW0wyGk7QmBG+dmE8Q3H5hhsyX6PkKWbX8m17nWwsFjT96DM/05HpaflSuzbe8jWu9ictpqYKPfw6FPW2dpyhMKSURNLkucT98VmS0iMdl2tsrdFzqSTayvCsPb7VtUmXNhY8Akpk5Wz34U40seJm2iPrCNYHqAp3hJaYjRYCgQvMuZFZtfQGLle3Y6TR3WM0ce6nNthQdsCO9t0nGcz/k9W7wGNdPRa+KgvG2N87/wdXiu2miRhEG+BemURjUYdhcE8Np+4AcvpYbz0tT/FJc/5PH5+424Ml7PKhheUS/ZWrQlNBJ722EH84P1b8dfPG8fyQh3LVeEjZd3ThPC/y5hzukmLB3HUrOKyp6/H8Y+bxE939XDJmj6KqR7avRTGCsAth/p43y/6GvyDNwb7+7+mwk8g555Y+aHn+gBsT/y6gM/fC8/Nx4pxQftatAHknwYH0rjmHuChw32MDwCLjRQ2jKRw6cnAQj+NiaeeiZ5bOpP/xeIvIL68Ef596sSk3TiKe43IihQhpu9hkyLBWdGbK4JOnH8EYABHTAJAKElbAIk5abKQ6Yil1ZcaysiCcbEcr1DZUyWByG51dDnTKQCR90ylsO/gkrtwsWJ28xg6bXkgikYzVAmU9pGM6VkgMBdBe3CMT/4rGuLrV5fQFBnWwPCPsHSSrBSrT6pjycMXNsed/PMlpgnDa5kDnqEG8jDGtW1jO6fZNokcCkE/pF88M9fF088cxNffuhl/9uwJrZCX610l9dGXXlTRCtks3v1vN+P8S7+B7/x8CRtOXY/RNWVz66vXQg+VCYidJH4qcKTIK3mez2Fe201USIbSjZ3Y7CRHUd9BiV0SFP36cGMzKFulx5lnr27dHdFIUUYcUmldjhT5a5n2AM2XLKhwXXh0cdzGJyYUaTAUgQCPokJB3TGOr9lB5TyToG9urQMzHZJkq489uw4EkqW+X4WKTfNftrwgT9XlJWxcXcbkWNnvq7ew9I+NZMoaEOhY7IH1IHS+RHIdRPlkomXsqfq9cZINjaP4c+auFm21gxObH97Ka2DR5VMfVO4jgZD+AcEH3uF9jiES1rUEyVUJ2e7jiDD3nmvEE+kgf4394tA2S3BfFEU05mAg7JIXod/3sd9cLhdbhekeuu0GGpUldNp1jI4PYP2WVbju5kVceNmX8bK//Q4WF2pqMNRJKB7OC1aPPv7hT9biS+84DqdszuLgoTpaXREyikqhyWRZrs3yQgNHb8zgxS89Ft/a08dZIylsLvWx3E6jJGOjbeAt1/Z1isfNusO2C+fqr6nerXviCBu5E4nqn4E+qRoY/iQNhRKywOHfEo9Mzu69GJR9/Rag2bIWxXQFOG9rGqdNdFFbM4yRcx6Fdr2t14ot1sD05/pyrX8G/nQCnQgBPvyu7cleVxIBKRqcWGo7SpomOBIeR04CQBaxs+ZN+pbkJNeC11XJCi1Cqgovhsx+JaM4qaltsdyC+b598yY+pK1LZwr7W2H2KwcAg74drhwnEhTA/86f9fesKoGSaGRT2LplRCVbyV62zxKlLGPW7f1L9mVJKmRVkpgwCNCeQ+Ph0GPl4GKIwSwnvG6EneUdHJptY7jYxQf/ah0+9uoNOGp1BpWqBEUgKzP9bWH6Q5X8fnbjITz1WV/H6965Dbm167D++EmF9xrLFbQa1eh0Fw5XuidaWA4WuOyNJ+b82RdXuDsx068BkZLICQU4Tk7YMzsKQLIdnf+CelpCq58nGWV+HbVJVhCcsyafhFUGnRgjUZPXVA4kga6jiEv0oWDO5m0jKgKqaQkDn3/twUlYzplsDj+/aYeiSPLP0tuXtSaJwfoNU0DaWk2Nah1TYwNO/gzK6VbNUq8inUaj0TbOBVEKf0/6liiMQx2GRPVrKoZWHfL+UQODstO6PwMDP7pE2n7yLM8TW0uqCWu7MI/uF7mSts9MU8MMYUwwyKdBHNmw++4jY66mF5/beSQJ/fxg06wJoN8jUiF93QVPA70Ihk5QnCblZ5IZKdn9sipTAkoX7WYVjfqSTpRs2DiB0akJ/Mcnt+G8i/4Ln/nCLZo4FwtptFo2pSTdgenFLs44qYyv/OuJeMufr0O6X8Hh2XogOdsos0uU99Lotmt41WtPxUOpDMrtPp440cdSx9ao6BO9+4YediwCg/meQujGA1oZxIOsuFf42krtxZ8L349aTitI8wFBiGq9IegnEYUkt4DPITm3tPeFBDhXSeGrt/RQzJlg0XIT+J1T0yi0eyg8bgsKmzeg2zDL6mTPgcTrCNLE0b5+olBURCgoh6vxcFAWjaO9gQX02ymA35xHO7H4eFO5kT24Kh5EuVLXxReiEw8f/W1PHrR8jKYxxhD3HqeaBwGHp5fC79pZaCI49NcWsRVWgqakF536JFgZScirkfDHD2LfPUdtHkKvHcexqFsQCXreF3XWe9AASLgMsqqUQ8gCmT23VoghXMbXtAPd9fI1gfEZalVBTqFS62NhsY0XXzSMb//zVjz7vBEdG6s35bNaJSzBRsyM2q0e/u7NN+Cpz/0hbtnTw9bHbEZpMKd9/mZ12c1u5B1Y0E2eFEGFy7P1EJ6CvXK0OdV7FnTUSfIx+06x1rVg4c/rWu+xb21VgaIvwskIwjOuxR9U6nx8LxArnQegiYaILxFuJvQbeRoyHbCCUOYSwzYOZ/PoNjJIpTz7vExEtYUQyKvqah9OZ1a2dpj2MFgu42c3PoSH9sxq20YSgFQqi0azi+OP34SBghGaapUaRkpMp3yCIoyZGkIhX4oNsHxGgcFtLbnaHoWJwmyI7AFztgveAOSKeGvJt1hQYOP+svPakjgzRGJq5iNYybYDx1vp5sZxP71QTtZVdEXeRyTCBrKlt3PELMiImN7y4/rQz+q2sr4Ozb6YLH/5XUcvNCiY3bO0hjhKaGvFkmcj78aWHfkOJHC2m3VUluZRr1VQKudx1DFrsG+2jxf/8Tfwwhd9Gnv2zGFiJG++CnL2ZAUN6OmfP/2dDfjWR87EUx4/iEMHF4PQk9VBWSzMVPHyl5+AsZNGsX1PD1eskxaRiXJNFIHv7ujj6/cBq4YpRe6jvrrc5fVcAloPCA/+8t9fNxIYvr8Caf+1XIEVKMHDUYOHJQWaBAgBUKyJ88BtO4Gf7ehibCCFhab924tO7aPR7WPtxY8BCkPu6Ok+FeTMBETN13piHDRj8JK1cdysighSThRNlbTr44J6ceUXqr/1AvhNeihAzf4wV2BQcIvzyDQnCf1MJrdOxrI1EJ0EqRuvtYmN+aNQzOOuB6dRbbSQkzKXxzLHzNgTJfxKhUJ/DZtdZrXuUq0KA8tzWJCT8atjjxpTIQwvZu3h/WyLhVT6skpSyCr6Wbx8NDW2iDAYEmBcAwrmUDvBpidcN4CiKfpfE/SRg2Pf4RY2TRXw6TccjXe/fBPGhzNYqsiGsffR7naRL6QxVM7jm995AOdcdBXe+V8PYuTodVizZQLNagv1ipD8mqGSWhEcCP8rOTJh3BSqLSfnecAOY4feNw/Vac+TOGY/TK4c4bCqwE8qTgYY3uPJGat1t6nV+SRvBfFk0uox2gObymRMwsIhL0FIno8wta+R5BQDgykDYtB0T8vXppFPdvpKqNJaLPI+pB3RaXeRz2Vw4PACPv/FazA8Mop8oaDysjJ7vvmojTj55E1oCmGqI7Kr8cqzB8oklMlwXeSWw+QBP5+3yzSh9Srd7x1hVv6cBEC73o6eeaJpiXHytaPVdRC2UVXLjM94u+ImCZc22xh+X906ZV15IKeAUFcEh2yJmyOiTlzY5zPonshA3GNGGLaWm753ba/IZ3KRGJ0GsUkGG5AxZEjWY8Zf36KZjYZSJyJ4Szg5T22o9eRqo1FfxLJ4C/T7WLN+HOu2rsOXvr0T517wb3jv+6/W3xkbzrtxkZwZKew+2MFgqYT3/f3peP1fb0UOdcwfXkYmlcHMwRqe/bRVeMbzNuPa+7q4dG0Kq3yefjCbwt5l4J0/7WFogC20OM2Q3I8czQvz/r+uJZDojiSr+uR/E92T/8ffCYloWJieBOQNxR3MpfCDmzs4MNfFcCGFg8vAaWtTOGOsh8VSCVPnnYF2TSTCPcmnO6RnIKb7ZFM1Kb+3yitJ6Eaot4pPXXVaLSWU8j3p7wU9kt8iAL8RD93iQcM3ogD2Fx/foDzviu+TmIcVY0TGoLcDzv6NpCv7d1kc0wtNVKty4FplJA91S3MjolgpuRmKiqUb+1lZ+DTd4QHmftqGEvRRb3Zx3NZhlMtGGrS2ngWroFOf7MklHOWMuBIV08iD0INaoS9PEshCV9YwNe4jfKeTD6kUphf6SkZ8/ZVT+NY7N+OiR5ewWGmj0ZJgSeJ0X+H+6ek6/vgvfojn/tFPcKA1imNO36TiMpV5gfsbJpCTGHskrMp+tRnAGPRGcyerxrxXLOQ82hHre7bXNm8FSvhaX53VvSFB0X42IAwJIhqNU/TziKCIJ07yvLrpyR1gq4Iz8CQJMbGkl72jANpeYl/RYXyO9JltLmWAmdix4jS7U2tBWEWalGGLrxE0bky4qt3G4NAQPvPZH+OnN+1BvZNFoyM+AH10emn8/kuejV6zosxn4aJwHfFsDgQuvyf1ep0+sAEhsC6GJ0NEBfQHeA383koxSv6DJy0mj2zrTFg4Nq5GWerYXiApT3UPXFGS+u7cz9zD6gMRRrhNRCmZ5AUVN4f9A8HPR4cjwubvz1sxoWrXSt8STkOVDFGw1zSkj6qN6hsgCYHfv6AHIRPk/jvB4Im8Vl+bMi2wvDiLWnUJ2Xwam49dj1Z2HH/72h/gvKf+G679yQOYGsmhVEyrWZYgbou1Lh7Y08QTH78Ob3/Lo/G4s4axb/sBbFqTxp+98kRcu7OHs0bSOGUUmDNJC+SzwNuu72Gxk0bBpuecM5QIwl7Ns0W54rxhpZ8M2kloP9HHT/7+r0sCkmdYSBZWjuh78miTAXJpu70cvnaDXU+pvw4vpXDFicBIq4vMyZswfNwx6IoFtvpvhDw/tuBcZCulff0o0qZ70c9YJe06EZpy4Ya0BTjqtwjAb8ojh5yK0IUWj/f0DFL04KcPO5hEEIIkOO2V+eiNEsk4Ny/P4yQiddCThdcWUYke8tk0FucqOHRgQSsu9n9De1crWBvDSzqisccvzy99VZKu9Nd8EoEQaLPdx9RkAVNjRe3DajJCoqJzG6xCtc8aCWpxjp+JjRHV7JA1yJz7gNWoIRFh1FAYuBmZdkjh0KE2zj+xgG/+81a86sp1eniIv3lgu3elisigXMziU5+/H+dd/G187vtz2Hj6VkyuKaFRqamSn41Zuee5T4uzX0zDE2VhB/tT27xMtsmKJzvL4oiHq9D2iFMNrCpjw44MdzeRkQpUe8UeVJ3gZsMbZKRL79xFY5zoZ74F5hMekBYiRSs8BNgO8OYSg7WO6rlaoOtLMABw/jxUzJ70mPCPfRDzmrBk0xAaT4ECgbKPYr6I+cUWPvmJ72Lbg8vYO11Do5vGrn3zOPf8s/H0Z5+PzuIsCkI39zXL4B5aaJqMZtBqSXXk1tPUmvCf16TVr64R7FwJTgOmMfbNBjlKWGsLxy5QnLfW4Cc/a9MmnN7hRbM1wCw9RheqJZowj7XmTOQnThlQ/prMfpvYiRLCRhRkkHaVQ2p58HfC6cFJDE9g3KyHbcPAT/F9anbU9IGIksJhHZJ3wwkhT4g6nSYqy4totVoYHitj/YlH464HGnj6pR/DX7ziKixML2LdqryeHe12D0v1Hm6/v4rDCx0858pTcOkVW/DnrzgB99QzGGoBT14HLHVsfG6qBHzs5j5u2JfC6AAgygZBWjzsncTfk0E4fH/l7Qg/+usCdxIFSN6+mHuH1+H3k9va7rOjFDJ6mYVyAPYtpHH1bR0MlVKodSyp/v3HAbXlHkYuOhv5qfXotWgcxTcZ3VdD4E85khpeN7aQWTREhdSVn/dIeBwRCYA6RNu9dplOSlJGkphudjl8nZwVoEx/qKiIwmvJg8MquGTQkI0qCcRipYed+xdQyIt1py0sFfxxlTLhAJiMsC0YYfSSxaxQsrOVafVrimrRXU/EgMqlDE4+bhKNOufx5ZvmxkZGOQ/TUMmy/6++8G7uE5IRg1VZbQeEQw9BOahkI6SRz2cxvdBFodvGe16+Bl942zE4YXMRc8sdtLv23DpbngWGBwu49c4ZXPaiH+Dlr78dzcExHHXSWnS7TVQWK+jSVlNfkiqLBJntIT1b63tzrMh66+zvB3VC/nzPAzNPIn+EnjMSLRDlmVlAI4LC3yPz33q1RkjTuX4nxVm1GxUbmTSRDMqEhrC2toD8VnDNMGmhQJWhP0Z0MyESd1UUNbcORw+9/SB8Ck4ruMthgNvp9Bb69q4HIe2AThuDg4O44bpf4q47d+Cuhyq49b4F3LOrhu/8ZA9OPvvJyJUHFPXR6+Y3IyJjhnTJqqhUamHUzZjufkgSIdPXdw2B0KO3BDWdFtEaElutrRHY/l7mKyAWbpmpURqvwpAFg5fINGCiZuOFqj4ZXOBM6CXKYdv7I0+D9172uCgdWlsvoa7pJDDx/PDs0iyZnTWu5EzVzNABfAviisz59I9P0nCawkaHuSedPuaJiHoJOAmNibmthegRJa/RaFRRq1X1/a/bvBZjmzbj3//zFjzuvH/FB95/HUaGchgayqHVbOsvNut93HffHM568tEobJ3Egf09PPOolPb85c9kEbhmZx8fvw2YFKMfuo0mI1pCGI2Lg/35hycBD/+Z5Ncr4H9C78mf6f16YqBC/mw7hMUZnysrbkUpYKCUxs/uA7Y91MFQGThcT2HVaAqXnNTTryeedg5SkOkLayny3F0JQyB4JBgx1JUWE0ZSQdVSUThPXuPg1iP+cUQkAHxYFueMdu9rR5cwr569OjR7XrKpvTfoq48ELRWXSaSwXBBCoJMfOThd83FCrxwTmbT8u3kD+BhTOPhtxErJWxwXVAY3XQVTOrctcsByIJxx0ggaQncVwNSrSWMlx02qgShUsv52XdSCKAR1+/U6uTVxaEFEqwEN1fsPtPHU08r47r+diD945mrUmj1VJ1NjDofBpR/ZaAF/97Yb8aTfuRrX3dPFxtPWKcmvulzTPnNgW/tnDElLEL6JtriCrpCsY3wL9o49adMerL2+MvCzlgjJIaxIj8Po/CR2IJu4hzHpzdTH0DsJBCYhqsHE7zmrbarT6Vrg6KCUT0Gch31oNx3x6sc6G8b2JnHRcFQnkCWQqaCO58xxWzPSfeTYnwco/zz0EQiJhaRNrCad2xBRAG9X9VP4xue/jupyA9vun8f9u6rYdaiO3YfqSOdKQeQl9Fwps+wKlZLPLC9XjAQb4FM6KLKFRstrfy6KsXhbiY1142oYCZNoFn8uICzeZhNCpa1PC74qkBV4L5ZQmG23Qe6c1PHN5Jr+3B+eOLhpj3F8LPja57f/0u3P9qujKmLM5eJCdImz1gAFoazg0PaTFiEUhvIpIllfgkjov5svg+4HJ3dqihXaU442UNpYzwxzGhSToXq1gkIhhy2nHo1mZgived238DuXfwC7H9yLTRuGVMhJDLeKhQxKE3nsluB/dEqFdGSCsJQF9lX7eMf1xqL3zlJo+YS4SC0Vv3RJ8p598f8M5z+cHJh8nofF3hU/8/C2AVP7h4E++vds0ZIWMWb75k19zC33UcoDh5dTOOeYNM5a38XCUBnj5z5WVLGMKKpJmiFSPCfSRFSJ2jmHRe+mJ6qGJNFe2B96PvxWCvg35iG3gjOdYY43sWKZlcfeexRpsbG+5CLw6pCzoYkxOCqU8cDZfv9e/V4YC3KIj7PgPEyoZx4PbwrqmEqbVog+MhiU/FIp1Fo9nH7KBLIpWbz2Suzna9BP0m2D6IgFu3AtqGOg1VVMaChHm5T97aXSmJlr4lXPG8Nn3roV66eymF+WxqGQm8yjoFTKYGwwj69+ezeeePH38Z6P78b40euxduMgmpU66stVtNuSsIg4EC/fw5CKMBPt2tyaG8RTQ8l4fl30dwnnuqqePKTXbdWUcS3Cga999xhQCFObloMz1+U6JHpGhvDZNeR90d/16Q1FeFz2WIOBT0qQ5Cn/KOQtJVEKucsr2HDtNRj7BIMHeqtuDTGy9gZzjggHU7CIqIK80VQ2o4FZqtjk3DeTHFM/s/eRLxZx+PAcvv2lr6vF8uGZKpaXG4l2D3cQ/R1MPEgSUCIcQh4kL4EIQWhreMJqc+d2f+lBz0mbQP5jspFyMSsaS8llUcIVybp6NAcVRLa7NPCqqh5ZYjTloYCRJblEd2Jfn1U5NTRMu4NjXrYuqS1BxUDNoJ1Axt6vc2Kc+Ek0i3yhwONQHxBv/xBydjU6+0wUOLIWgqyySFSzajUGHaIKfbSaVVSXZ9Go1TAyNoxNJx+Lm7bN4/JnfRD//ZGvY/VEXhOMsc0jmG5kcPoksHUMWG7JWK71/f/luj7mm2mUsmzjOGJDxNOPE6JeK4J+lMlfiRg8rNpPBvjQz+dz8MsoVRJ/jvlx4kgLa+bhSWrakAD5XPVuBt/+pYxNAwKSLtRSeNYZKYynOuicvBmDp56Cfr1layzxnm1P9cNYt31uJpYJxqO391wDMiJRR8jjiEgAaM3I6odBX9nAFJjxEiLKjBo5yxZWYiTJHaD8pLdN6CeVSbRaACiUBvHAztkYXHwckCRBI3zFg5Vsb8LE4bAnVB+QAm44Mxw6+fhRjA5ntddnUsPGHArz30GF0OdY/X3q3x3eZ+XM/cXRKEMljGCXTWcwN9/GS542hr//o42o1NqoNczVT6qUTLqH8eE89uyp4MqXXo8X/tkvcaiZxnGnrwJ6bVQXq+iIUp6a2Fgla5Hd2iCUQI49ZrZnDOq290uyVVKHlQI4FH5xJnVQb+wEJEcFejT4unlR0A7wsT5HXgzFZfXlo2SBPOYqgInfoxkM15deV2nvJDgT1g9O8BesB2EktpSPGjl6ocqD1K/nOnDhIVatJJN6Xys6vcmEQyqNdtNGC7V1os5m5gdA8pxNhwDFYhnb77kf3//SVTrStFRpotESgySZEU9YDXNh+Hq11++jUmlYYkQDHN87HL+z7oWNz2noVkEm32suvRsGrjhp0BWZXt9XqrBoo5lWjYlQTitM6RCZsakJu0cms00ExZNLivVoMujmQx7A7fPZoW4ujZJB2mfnNaZjobyPjvMRmKzb7ztXyBUL6TBnQl4RrQlWtF5FJs2HdP1IiyGgUBx5dMTSSYb2Oo4SyHV1fXtFA+pLqFUWVGdjzYb1GF69AR95z/fwb6/9ECa3DGM5l8NYtosLj05Bcnd5e6tLwGdv6uFnu4Cxkg54hnMmCl5FrIlfJwN+gvu6oqIn+BP+PYEOJOsT/JqvQ1vh4a2B5OPhUwJMGoUQmDNRoIemU7ju9i6GSlBUsttP4flnAfVKBwMXnIncqvXqGqhS0Y6U2lXoJ3oQPsLpH4wmV3a2OJLpxE7BCOzx2ymA36hHHAOP2T8rPx4USUEdPdjo9ewVqOnnx36RH2VhlFCrPek1ZnO478EZLC41tWeeHCeyw0vaCtYy0EkBD7hqbxpb9sZQ9cpGKi9vx+u/1xsdTE0WcdxRw6hUOc5kwcpG/vhEhGRtAVuQiomPBs0E7G5uaWZyYfKnPUUbpkb6eM2L1yn/QKohUfuTADNYzuu+efeHbsZ5l34HX71uEZtOXo3xVQNYXhCSX0P16oNjW1KTwUljyVPEKnE36KAdbiLDlkqGp0UvyYYPtp1G+gq94sAwd8TALXTtXsRs3gJQdE2zA5diOvbcdPBj4DIm8Mr3b4cFhUVcqMerRkWY5AB37XGt+vR+2MiXVqLitKf3JWrFcgTNkkX5vhOfXGpVdSOMX6pJrenbyy90bABGS1WHrjnO1xcr4DYGBoew54EHcN3XvoSUpMtZ64222y3fOUzOyJi2yRNRDqxVG+aCJA+f3rADWdYI9Q3IcGQ17WqIrtngmJqP0rmqoX5tyZp+tiCgQ9TDVCvDz3NEy++ZJVrWZtH7KtfD17+BAF6pEf4NkYRqcJ4oO+FLEzUvHARatuRSfs/XplsTc1+rVLK4JiZh5IScM9txZtdr78M0DeK4GUdDTVeC44aWuBiKwNFDF6fSe9BHu1VFrTKLanUZqWwexakNeOwVT0BrXen/x95fh1ty1unC8F3LZbv0bvdOd9w9IUpCCIQECwSdGSCQwKDBJcEdJgwyWHASAkECxN29O9LuvXu77+VS9V0/e6o6w/eec94/3iF9ncXVdGfLWiVPPT+7BYWyj1cfSJ6Q3P1m0N8DO5r46aMBulqtqxKZzUeZH8bljwZwe1mQjmgARMcDbk97/mz/eX+iXzPpj2hwd1M8vX3/bWxgh0PPRErWXTYRw8MbPazf7aMrD5QqHpZ2x3DhoWQeFKDnrOPQ9FPw2JpbRrauaxvoiM50JVwiJ/ef6YCaHMoyV2XS/SL872cJAL3M/Uk2KXN2suo4pMpZ5m031rhv1ilgjm5EypddobRFRw9KJpPB0EABe/eOI5NK7IO8D5FFslC5SuB2n6CGHQea3KtYQlgzzljcSQPTaKBUbSKXjuGYw3tQLfuuMraRRvhshKp49sGyaENU/T4Zh2tDS0VOQX6mWMPxa7Lo60qBFGMZ5+AHzHjYsWcSZ7ziOlzxpc1AZw8Wr+xEvU5Vf1n491ot70N5M98ABxozrr3RJLVNqyAcmylzksSbfCjcwhQr5nUbIl6qd67meNSgyQInBPK3tKJDHVJu6zJ/2uxqlQGg60DEPsL1wp+vkrVusyYqkrYIpTMkf1hERqlioYa8tq01AJBIjryFdi2Myhf5LNMqIKwC/TdLvFprmVEgYmLD+ge0pAzFzrdVUp4gELCSE4QiwGatgXQuj5H+XXjwT79FvF5CS0cW1XIh8tyogQr7ADRF8roZYGa2FLrlaaIsT4Sa4TBGQ7EcmgOICI+OPSISy9E+rj1nDDhkV8Z9LallVk8CSSHw0tEN7ZlWoyxeR3QIKu/NIleqvSGBWLXxVV/A5u/iDy9dAcODcAeIEjjOdejehuM8WxvymeIHICOmMOiH5k6WhOn31FuBRgQyIpQEVMYLod5ISAs1yIh2+xjzEdJZg6COZmMGo7t349TzD8OLLzsBOwaauPjgGNpy4Oq/jebiMz4+e2vAioIJtgrXJM7GMs8LwM+v/J9ftYd7yT8O7u770U55hBkQ/dsSDL3ULmeLfqajI/6jEQPda7IuJjpgIoabHgPGp3y0pYGxGQ+nrIrh2DlNFDrbMOfFJ6NZ0S6ZcZfdy5geoaiVsXJC0a5I1yPmo+76zi/s1/6TAISOnvyKcv1FYc0MVex75v4W0nMseEuCoHNI7RAY6EwqaJ/R/7NloH+4yHzqSNzQWbFlih4DdGQ+rMhgnQHSj3CwY2BY2I6l1iA7DbKzG3DiUX0EUxQksZunCpBRKhgBgkXNjwwzEG6W5mgnZxjOaqnClARn9ZJc+BDr40Cb1Mc//zAe35jBykOXsB0pqchVK2WSOdmHiy6vsJzl8QYzIbQG1AfY3O6ciYuNbDQhkApL5tnSojQcgCp0GQVPywj61biBpvQ6mtmPibnwPF8nnUYFlcBsm67Ng42KJ8wA84yQYjP0rqf7Zu9tHH2p/mQ8QZt1VJJUEk1rmxuHPpypS2JEyZRZ7kr7NyysNfiyGZlWtrx+VE7XKevJPRD3sgjCO4gh19KJcqGMB/52A8qzk2wcZHeaf0u1DSx4srgVCRHVSFjFxJXCDlp0Rivx32bv8g3eaNWyV5g50oK1EcM+XhnckVIfBk0oBI8oCaq0i2VtONlgE9TShFc2ADWqkkwtfKZVAtrN1jVRsG5UFCUu0syRc9HrbvfOOWHys2ufYTgEHa/R9xhQJmwbc5Ckeye6EjrSUDln2WdCDQlGmbjRlq4t38Crgh0hzM3CRW14y6fOwcNbfJzS52F1t4fJKkAaT8lYgKtu8TFTjyGf0mOK4HAM62ovt1b2Kf33TQqiX4zmAfZr+1AAn/f+0Rn8Ph/1fPGhfT8+bFG4DTsyXiCF0oz4GFRqHv74sE8pHJ/cWNHDy4+OoZ1GTAcuQdvhR6A5WwhVjXwDAUc6flrlW0cuUsuFrQ0xA/y/ZkD/VK9IAArFSvReOyhqxEHO+OaOcyyB24Bj1ooyqpMsNg4FQl0iRH/g4al1/Q6QJZuMbN7SapMHjit3Ronr/JBbwKG7nfYh+JiIf08tSHtCZotNHHZIJ9rYKjQE1YUvs25VgJEdqm6aDCpSBoIT+nEenzbvk4tUrJomvc5r9T1HJnxkO9tQr1RQr9VEVtgwFxG+u0NPR+bXRnMzrX9JovTfPONshBWkqS8aLU93EqMp2ouup9vM2BjJpHFVBEkvUagVYF+KBEpLJCKgP4cBsfNQ0KR1ILiytQBJYDQNSm5HsuTGNnn9HPOGD1vF1pHQpIBGShSQqJPEXQ8TDpL7yhIDCtjkTpaiK+n2sdMi3VuaVyp7wtwQHYVRr3+jVkcynUW9Vkd5clYAddGVRC6BzSbq6odBTI6OvsVYfehhLFDDY6dIADGcQNjdsSpZvs7iUhQoXeDV5Iy9XhUcqFUvgyHVjCraMeJxPVXqquop4FUtMJ9XKVurnd/Ckie9/navxI1RNAokkRSgoUyYyIfBjJVCdoKNAkO/AgJhEhPInA8liJsqJSeH7KJprpTqCeFsySWo86yf9Rb02LULYwWKXE95FkiWl/cXunbUOWRoQID3/sclGIxn0FYNcOZiD+NVuR6dWeBbd/t4bDCGzhawgZnghULQWzSgu+L6eUlAuPdFftC+H6EI6m1z28o+u9TzqYFu5rDva5+PeF7nwb1P9OftmSM8QBosajQwEcOtT/rIZwGamtZ8D685Pob6TAPZU49EbO4yNKsVueeeLh5dJ6Laqt1LpqPKc8ngTz0/7jq5I3jhDwH2kwSgrnThUBDFMmxDCMs9lJYuB01tazqHMcPBqm64a8NR9aI/Ry8RESJd/zi8VBbPbhrhKjHJlZi1bA1jpphRqqIsiyYaYN2oaSEbQLS+5UmzjZWOY7ZYw6IFOaxakkWhQJKwVlXSy0SBIgM0Q2xr0DSxEdM5N6aATs6dZSvRhB54poLte0ndUB7Shk/ofw+XvnE1KuMTaLIGgIBjjK1gSHjjPtu1Dlu6JqRj7Avl7+vYRSpemrmGID/bJN0YgE5C57i2acv5SXIQtch1krvURucWu40mTAzJFr3QRPl4uBIOUUkiD2pa7yr+Y9bApr2g11yCi/hM8LWISAI7RoGyAG02bWIkfBQ2tqDrx7xyadGaYY4IEUllIi6AUkkb64QCkYxHFBDqxJ3CZM+SFKNZcpIaT6BCiCldlw6DwGI+yirwA4yOzuLo087HwYcfjNlJ8hdIiua/R0lvQtUuo3N+CbI2e+drG1kPphXgqIMa2MxR0IKNs0PmTpxaUdvYxtgwavYknS2ja4rGv6xMsRFkiqkldk7v30YmoRYErUVJ3J4XofTYOOln/ID5N/AKkE6Ce5bqjLswJUEDmdKYg0yerNsVYpPCyt/9T/EDgqchiWe1Y1YdAy8Zw/TYGN74nrPRfvRiDOxp4OIDYiyIQx3DOXngb88GuP5pD71tHlgyQSUVnv+KBuno6VqwjXYE7ccUM/ff3sgFk32nPa69H+0A2Pejf/5RUvDfko/ndRQMLkzWwQQMzGc8PLHZw9rtAeMBpstAb4uH8w4GxotA50tPh5/uABpVXV8K+nNeIhoPlH0hIy7FbjAzyMwSkvtB+N9vEoBwdGTzGxHWUD9nCxTWzlGqmM0yJVNXrqda+0rbNZxVc8Aj5S3eYKTEz+Ry2LxtHKVyHSkmyZuCnWT15gRIvGZTmAvXr7Q2jeZlwV+AgxoYQYJANG6I4UXH96JWIYc9paLxRi0VhWxiQnOxACgt16jqn1ZGiiY3VUKuyANSj/Owffc07n6qhAob+whQbabYxMWvWImLXtKLgT0TTk/AAoS7/hLd5DM02kn1pWp2juNvLATj95s5i5rCcItYN2mugQUEKGptsvuYNbHcSw3EaulsnQZpGxuzQypp4WWHyHXrnhhbwIEn3Y6kJjxclZuzY+gG6AIuH0hoLc33QsczMsrQgKQVByWGzi2Ngx1NZ10j3uFGZPxvI5UQo8CX3SyeGZbiNGVdcBQhGtPr1xUX3WCbPkql0vOeoqgdbgyNBh2/h/6hKZx2wSVYc+iBmJ2eEqqbJltyvyIfr/eErn2YKJJNcVhti6GWktDFQzGCYTBRKlkrociOgXJlXTJIzrXtzSNDxIjCNSnlKKtkslNgeMySp0uAlYpTZ/i09lQIyDAOXHWryY4DkEWAvKIrIGfCOATFJdgYyMyK7PqIiJU5SJqMt2lmmBmVuUnKw2PPOe0lhdEpHH/2wTj13WfjiQ1NvH5ljLn9NPfvyQKbh4HvPQh0tkn3ko2qIp0w2yhtzYU+nOE5RZZEdJIo3Q/KH+NUDMkfqkH2kTamPybNTl/Tn7HfoQYn0RLpbyIZuVoi+rHRr0Xqm30689a8VdxxkkSCAGTTHm5+JMDgeMA6COOzwOEL4ziur4lRP4P2s85AlWRKILgiVvw0zwa9Xza2Y8y/7iWSBITJ4f8dAfzTvJKR7VN9uoPnmcRwEhA+cKJMZtWxtJVlnzbQnLWD5GuURofUMnlI87kMdu6exq7+SeSyIgxhoC03t9ZfN0U4PkZuW0sEoBau6ROQ2x79zcIiJumLAMVqgFOO7oXn16Tlywte6VAWHLTdaFa37knmjS4cOdimY4HOPO2TyRiKxRJuvnsPdgxQi0y20jrJFjcDfOkTx6HFK6JAMsDqbBhLyoZL/+OZuskeG5VM29Cu/a1DRwka5sIVei04kJa7C0LtkypSqqiIbFw4y9MHOHT9k3ly1J1NPtpGBpIUUPAXQJbRmTSAc1dFuhc6FJTf0VaybcZCfZOXGOGEIwub3SZIblc7Q9aqNqMRCSbyOTZ/NL5xqJ+ggEg3y7IugM7EDey3z07taaVuM7CQjy/nyNs4I/3tRd8n4Cm1/yn5EDEqqmZJc95D/+A4Xv7GN6O7twOVclnph2Z6pfQ3WjPaNSPGg10DC/hyy6LGLHKugjaQ+yiiOsa3tiVseAm5rhRwQwdMtevlxEo6OQbacsAU7ThYci+ccE0OGdtjQL+ok6G09jXnlC6edXWkpHBeEwZaNMaJCf+YvbNV/dE9SsZBOnLSg5Sgr7gYLUik2AjbNJVyDd1zc/jXr78RD+4O8OJeYFmHzP3bklQwAF+6laCMRO3VZy6in8HXM8Lpt3sfLep1CTlsjbCPpXghRcGJMjA4AwzNAINT9CfA8GyAiWKA6VKA6XKAyUKAsWmf/4zPBhiZCTA05fPf9LMD9PuzwHSN2vRyjJwcsFdGeKxuQhuRDo7iBqJJAR1zKi3W3n7Dw18eaKLOtGxgsgycc3gcizN1FOfNQccZp6NeajL92Ulqm5CWm1mYA6TaS2tBZ6/9oQOgw7gX9stpMrnZWYjmNtQ5F/C66RhX3vm908+wbarsGbQJCc4nMsxSyVLeVBV8RMpco5Medg6UcMDKHsS8GhpGdVKwnrX65SmUt6LKKpGgDbjBAEJOAkzQJYJVoM+q1QJMzdRw4AGdmN+dRKlJD4m6i2uAkqBv8/zQBpg3IwV2mZe3HokWTbbhCTK9pTWLx54ewoNP5tHdk0RXa5pBS5OFBg5Y3oaPvOdwfOIrG9B2UB+R9XRUQeBEDT/ReSmfi3LH7etcAIegOdnTTDVPwI/WRpZqzABxem84uGvGb7gB7hIIL5hBdMrJ5+TGXVerxgQHId2gEElkm740JvgOaRtQEjEzjzPpV1I5MOEZ+R21hY6YjQg7QP0j9DNcQOTzUoC6dnTsWKJdLEkYpOJMRFv6WikL5oREkYTeZK1/Whcx7kDr3eZEkboMQnkSvnyCaabho6MsB5K6TiSQiAec+FHS2d6a425MIp7ApR94B771uav5fePkzGiWqzxX12OKE5bB5FVVAdM49MoYEUVJ+l2T3A012PU262avddjzaJ6ckDlAX/jM8LnwbTfr5NABzgKwMTRsVCY2BxHqsI0L1POe0BVsxZtM6ejFVCy160D7S4LYFnVNTARAbEmvqQzKMYXtJQag0vvxaQmoUN4/TCo4mXLAWSAoTuMdP/0AtsZasQZ1nLE4gcGyMEQ60sBnbgnQP+2hsxWoOnbLPwb28XqKlP5mPU0/XGsC5XrAAZ+wInHy/EgEyCUCzMsDy7pjWNzmoTVFXPwAuWSAljSQUnlngT1SgSMeBJMlIBML0J0FJusxbKPEYRaYrAQYmAXGSsBsU57bdEz4/axYqMm5bSPu+J+n9+aE4KhZk/CQIQbEZAy3PlbHS09MYaoAxJvA60+O4T9vqyN18Gq0j09j+qmHEc9nhYkiV0TXipiAcdPfycnb/ftHs4oX5mu/SACIkpZ2ndhweCWCIWG1JPxfAcVJ51kDC9PwpEpj5DrN3CIgPWt3SiXlsyOVVe30Po8+uhPnnbbUtY24ylCzF0vxBRSlG6QKmBgdMAQdhvrh0nGQQFooN7BqUR4HH9CGOx+fRk93Zh9bWT4v+jzybOd/W8vbVOuklUobu6u+mNpIoiQhf5rackU/jr/fugNLF+dxwhHSOqU/Y7NNfPDyw/DXv2/C2h2TWLCslQOIqGQZiMmQgWbbG6l4LLvS3cjR7XQOavK1Nn5xW79t/BZcndStAd7Ujc1GCMaBV90Fp/KoIxxK6nhz5raeCvPosXPix9WrAtUYHyD4DSONRoFIpjbHQUlF7TXEaIcmHCOZcp3cc9PS1/PS86XNWubVIdNDwGnKlXeVqvyGobitxU3jEsMgiAiNoNy5C2bguIi63vRsJXyIHEhMEh0KcPFkGqP9O9DWOQcr1xyN6elJHHrIErzsVefiul/8He3t7ZJ0ESaGPl3HXDYT4GeINu8ItsHN8J3JltE35Um168f/r2JJzkhIk6w4JRjUuVJ7a/k4U/uT9SpJlOByWKXROlCa/Bt90BJvBzzkgE2/3YguZ8UDqSiUzYt52ajsLwVJer7MIMkyON4LSOyLgKEyOrEkxnk/aNeQEjknAOGEgnT2HEugMLAbb77qNUgcuRL1rVW87qgUg/4owC5qBX6/zscdG4G57UCdChmiAkTl70OMpTxHym6hj6z6wHQFmK36COpNdKQ9zG3zsLjFx4oODwsyPua3B+jKxpDLeEgnheFgz4FTPQwZ1eGIgdhMbR6Wdnho4TZ9NCPxMFMFRgrA1klg3QiwcQjYNCmJDB0fJRnUyqdxAeVQDYPr2Po36RHdgkglsFYPGA/w7FYPc7ubOGxlAjOlAF25GF5zAvCLe5uYf/pxKA3tRWNkN2LpDDMsGN/CmBMK9mqdbgWJZVK8PvaP136RAJgWsNwXE2yx6YZUCGLUQ2jaaEYXkYbmHzVAiMryavvcxEzkR6TDYBVDIp3Gug1D8nxZtUrc6zqJtUhAc459+j4iOWpPijETJLBxBRGLcfVl36vzLBY4/YS5+Nt9w0AsKwlCxH3O2r3iPOiaitIFoP2V/QukCnPzRmtwcHta2qjtna3YuHsEdz80jL6+FFYtauWORaUeoD3v4SufPQ1nXXgjKoU8Emlyi6vzdZdKzHYbaoPaZ4QyqRbQhPOg94x47TSjZLxUiKZ3ksUONyGYCLoeKnQsfG1v382fq+4m+Xer85wBxLTNHAsSkgREZqxS0Qs+gKtgghWbk6Oip9wxW+dIjWtMtEYwEao+p6MN7s7Y7bAuRqQFbv1Mw280SSueE1HtAFmHQymL3MAnKWCWSbZkUy5kFO+gu5aOu8Kvme8FJysxD2WS+Q2PRHEHeg3iwggol6vY9uxTOOvcEzDtxzE1MYOTTjsOt//9XlQoATRwp7ZmJNjTsqfWqryzMGlMwEcCLn8OBTilCsrZqjeAriVhkITmOoYToIRfjLNiOvqh9zD8g14L1e6wrg8LDtEx6fmayp5JLtuzZw5+9kyp7YM2pdQYSLU6LLqarDitX2MHcBJqmCPdW6QDE8EzKC5AfEvkfFlJVGf+wpKR/WhmcBdOuPB4HPJv52Pz5href0iSgzbN/edmKWgG+OGDATpyMbZ+jqlpjsIg9qlbrbVPgXSqCkxM+UghwKquAIfO83HgHA9LO310U6DnUSCdo3QZORElt1Kq1vm0bPyo/2ZtEx2b8IhK1kexAeSTYM1+YTSE14Z4+/RnZTfwkpXy9fGih8f2Ag/tDvDMOLBtXEYF+ZSHfEqOn26DNvkiltjyJ5X1UC0GyGQTuPtxH13tPvq6PQYCLu2N4fwjfNzynI+5570Yu376G6BWgEfSgnyPNAHnPFlof3TMdJ+IFyAlwf7x2i8SgGTdxCS8gAUupAQNKR02Dog4xYUcX5uZywNr7XRrsRqNx1z++KU7Av0vk01j965JTE1XkckkUKuT3avJlMpGTtgDLyYbmBPB0RGDObwR75+0+Plnta0d3cBnSg2cdHQv8mkSCwpR1ftUxVG0un3DKJGhtH7IOIgwJaj1SyhlQjcnMy248549WL6yHb0daeTTCf6d4ck6Tj2hD29/03J87+c7sfywhUgkRG45BPppsUEiJyyiY4HfY965Ic6NeUHXm+8Tmx/JxkBSrKah7zZPrXzZPpmTrDh8ifYu0DJWQKtCAyHS2MBGEoIK151D6ZjcAlZhF/mdEMjIyYZ1G/Q4VN1YwHuMe5AWP8+uI1VJtMaRAjFkB4RJmO0vNgbZV01OEpuwLctBSqtO6/DYe1lrOdQV0J/nz9R5g1XYCnOuU5/XloV2nqyaoyp7fKqASi2GwuwY6tUientbGTTX3t6BJcsX4uknt6Iln+cK1OiRggmglCrc4Wl9WHUsyYjJ7IajA/Okd/eK349kgSkQCphQQKXSQbHxnjj7CStEEnxNmox+qoBISmhYQVE7e+wKyFgALRQ0iRWRGHqGZTzDjwh1UGg903lpu17AgfGQHqr7DiVxOkMQnr+KyYQjInn2+H4TZoET/jDRcMw0dv0MEBDob2IYi9YswEs/+3Zs3OHjzcsTaEt7GK0ALQlwu/5ztxPVj845QMAQFgnEDhqiWwXlTcQWoLk8ZQBLcz4uOBA4bpGH5Z0eMlQoEO5HLbpZV4GTMbk7nHoalipCO5ZOqZowGW7CRkuML5GLTIHb2ZjoK9oxsBFfdz7ASw7w+A/l+RtHgPt3NXH/Lg/PjnmoBh7a0zImYNamLTd7HwIa5j2gGMBPxHH7o028+uw4O5hSEnDMyhhGJptYO9KCuReej/5rr0Om1dokur/YzN+KJZWY3p9e+wUIkPW8XCZILb64k4/VJpX+ZMQbWhesgF3MxtRMWULkuAG2QtlIkwuWhZ7JJLF5zyQ2bhtBLkt5tFbDkYrX5oAijxqi9C0l56lzBP1vL7fHI8DkTBWrV7Txn2Kh5uaUfJ6K/A4rUaXUOTS4VVZ6DUz10ChJqg0u+LomMtkkRsfruPHmHXhqa0Xb2ZLlj87UcdXHT8WKBXGMD08hmSLL1/DasoqdsirEDUg3CuV6C+1G9N9F4UwDq8qBSfVnEUmcE2VXCMcJ8jsij8ptYW6Ta7WuiVpUDEaSN2oZC6hHqIha8ds82hgJbr4u19EpAat6G4G7rE3NVEQtsdy4wyUtcrQOvW3iPpYAWamioiNUlds6syBs81lLPB0jxah0SoXU1aIblZjREPSagrhgQrQCVytpC/YVspG1ixo+InwdCJ8yOjyOYqWGci1ApTiDbJqwATGkEwksXb4YtWrVYTrCbpSCQB39UKtGWgOqhCdfpmSVjlWvm1EH7X20S0JjK0sWbeQl3w7VIs3wyTAOzgXSnj+NgDYiklOWY7VnxZgTPN83oyoF4mrzgvcCwzbwbJg7QAoM5W6UAm018nJF3yCKMq0dfU/rOBC7wXw8VIJXEhtzLpRr1KiWkU4CF3/9PegvJ3F6V4DVXR7GyqwKjLYM8NU7fOycpOo4QJOS4YQ+E5E2PxvnNIChAuA1fJy3NMDXzgT+4zwP/3IUsLpbih8/HkciFUcuk0CKQL40mvABWiqVuo9aI+CEgzqU9cDjLgItzwZ3gdz0NdIFCEcoro/6vBE634kI4NAmY/S5ZFdBXztkHvDOExL41Wtj+OWrPLzt8AAdiQB7JoHpqmgBmIyEba00xUtmPaTTwHQpjvueaPK1pFyErsNpR8QxL9VAfckCzDnzXNQLNWYvcCfR9hj3TNPeFZfx736UA+wXCYC9bKHxJh2R4XRBWINQ2AZU4JxuuoY+5yrTMlx18DNAk4HcZNYs70GSvevW9SOjdD8OOJQls62qUs90YZqnC0nSOtqUgvR02inn4jzspVqgB4/mZ+efuQDlcgPJBM1BtdvgaGmyaIVDTkmQAhYt0XEUKAEqcmtbWQCCROezRpX85Dtbse6pIdz+4Ch2j9RJPp6vwUzJR2dnEp/7xEmYHh5jkyJSSTTJWwGtCTpaVOUEjMV0OEepM86t8v31JYFT+f2B2OSSFKs7NmfRaWBJVe/Srg7faw0g7OVnKoC+INkJ1EOYATPmcfsR/Q632UORGtdxYICkDh1cu9poYDoaMPMnTjgUMMbdAZlXy1zZpIe1LLNkR28bc401PEkiFV4nORRZe7SeLAmgcYCjd0YI29ZKtkRJ1qmOQ6wvHIu7EYAJBglTwTAawNTUDPw6JUsNxPwa8llNAFIeViybD8/ktZ3BlgLyTD3PEhrdZnjUEnHUlIRXZq7UlZHnVOmOhraPloYMFBXgos3hJQmOWDa7UZd1/cJkjkKUOfoZHsFyDZ77mzCRM50iMKcGBA7mwlIQAGTCsUPkvilq37AfvLYVm8PPQR1+sxY+e8afUc0KSYwjMtpqf10vTOO1X3onakvnYTmaOH1xDMNV4fb3tAI/e8LHrVs9dOakpc9yJDaBYmMt8IydUPc9aeBdhwb43tkB3n8McECXzELo+W3JxdCW95CK0Z4VoFQLUK5LAJZ91Z6xsLq3gkMwFtQtk8+lYxOL5UhXwNbw/+aLiy9KXCS/4vem46J/HzrXwwdP9fD7N3j42ouBw3uBocmAxxmpFNi23LC1yQxhAoBsFtgyEMPaTQFyaWEzFBvA+SfEkKo0kTvxYLSsORLNclGOlwsP7apR51L9P+R+Pi+DeQG/9pMEIOnmMtK+VPOSiN68tJainGjLugWlLCIP0ta16t8xBIynq9KyrnVtsrOJFO57aKso+TFSxY4r3Ly5elDKof0+z+JYJTCs/G0+LAEo2CchmKn6OPOkPqbLEC6AKYNiW+f46Y69qjx7qzycSJKilC3RkSAbBmSq/LiyjceQymdw1x0b8fiGImZLlHQIUG33SA2vf/UqvP6iJejfNYxkgiRzwzmzoZjlIaIHJ+T4y/hTNkzfVNN4pzA5XvkZBndxV0QMUFy17jwHTKhJztPmqnyvafPQToBVpxQ4REnPZvC8rSiLIXQmcfQu9z7aftaqObxH0TJAOy8K1pOZvawxUcpTy1x9HxGjkuTOOkNm2uSMiAw/ocmGzZkFtKifqRiFMK5Hqm7DhNgcXS1qJchJRmxCQDaPldF2DJVqA+QBtG7dZm5/p+M1zJ/fg0ySKkMSvYqhvT0v60rcGBzjRcYAyi6JiNpwN8S1U1W/35Ir092whEz1D2juHOJZlBLvOinWjtVZNydxFGhNetcCurwhJ2Tsu6G67mrhzO/ARHbDjChAlH9XEkhOXh0+Qc5FJKElIZREhkCjYVtc1pMcP3cHTBLYjWtkL2HMgRYnYo6k9y8RR2FsCmf+20ux+IIjEB+v46KVMUzXPG7Pd+c8PLQzwC8eBQd/QuqzSqJeLAqchbqH/okAC7PAFccE+PqLArx0WYBEjFroMXTkPfTkhX5HGB+iG5cbgtyPhjjbJx2oT79mM3gK+Hwt7WuaADTdf0ty8P/25ToEGq2oeKJjJGDgKw/x8MvXAD94uYdj5gQYKwSYbYBb/ca0SaalG5DOeHhwPbBzL9CS81Ch0XHKw1lHeiiUfHSdfxpSHcs4CeBniRIOGhvRMx0FLdBxJEkH4IX/2k8SAJs6hlazNu43yp9tmDZ/M6yUBCabhRJ/VF30WIxGqgeNsQrkCk12eJNqNJHLprH22SF2BmzJpQVwqDrjMkYTw58GK7eFIirSatXgZRQv3eSdwAnNKzVwjkzWcOjqdqxelkWJRIE4PZakQjZ5460qgI4vgDndaWVsgUCBiOIboHxjx38mF7kmMvk8xicquP3OHXhme0mvpext08UGvnrV6ejNFTAxPoUE+yGEUr7CrdZKSp3NmKMfAUUx1lqV25xpkEYC9+CpjLILJgqyNLU3u87OzInxXqJAFzq1afKnnCKjEdLfdA3Fi53audRBUFVAIX+zNS1fSwrGjRr/rEi7E95AzGTMilfmxQqaUsEhSn7CCjns8Shsbp9xUQgODBMKwYfY+hAVPxojsUAOV48qYKK/J26H1vyVllMocWw/Jt2KCu2A7oZogI7FMTZRxvhkBU89th5erImlS7uxesV8JGI+cukEsukYqpWSVtA2ctEAqsm0SfkaJTBcf7ZG7Z5of93x78100ASNTJwrvI7yGWEgZdojJ0IUcchKmJJ0ur+ir+Dm+AZU1HtD15GeX/4Mpm6KnTR3ipp1N5qin4vxv/W66loRbjhdQ2UYWbdR1z6Tdfm8ta1PP8vrUsSvpFsnZlYELROVQulwlWdmseKIZTjjfa/AwLY6Xrs8zl28Uh3IJwKMFAJ88w4S1OG+igjvsEy2x/K3A5M+Or0mPn5CgG+e2cSL5pHbKAn0eJjbCnRnaO8JMFMhup8Ea3tFpXwt75W1qqbKXI1Ld4De0/0hhL66F9sIwJKAmkAOXNKwz9z//3Sv12SA3oO6AnQ8Z68CrnmNh2+fG2BZi4+BKRlVUCJAn5HOGMbCw52PBRifCPh70yWgt9PDMcsCjDcS6HvZOYBHdE8VBdLnUEZBIhxGlzqF/eMV239YAKHFJquouypewUM6z6cXB0BD25o8roHldHLGGyy1nxV0ZnpZVi0bsp82pWQqhe17p7FpyzBac0kkGQBnVZz6APBni5WojR7MjMTAbcIpps3d2sTEADCVPA/Vqo9M0sNZJ83BbKEccWkzlzOjLhr/3dJ3k8s1O2CpbKwrwNU4zSpVSKVGbV/+uQBtHe144sl+3PfkBHaNVJBOxbm6GJtuYOHcPL7wyZMxuWcHb7BUdYvltiUcVi1rm5QrfAlaxhYQsJa2yB1LwLADYthBQVT80bWC00RAOu6yaUs1r9apLIMSqv1JcqOSusQ4cKBO8l6nwBAKfkhioPfcKHdkyaptQL5WPBKQ+8gjCgU3smIYN5+UImqqf+bKyIFSuyPWp+UNteHGUPtY4hrAUxMBM5kSMJt8BnMYmLJoyEOlI5p1cURERd7fZu5xlCsk9CNfp3WZziQxNDyNppfBPXfcj5GRcQSVAl589snI5XPMPiDuf2tLBrOzszweMNClACJD5gG96D1tjUkb2MY7uhZ5VBdZK3xJtLsTUU90vgCkJ9A0/Ii9r415pOXOCaHrkJj1tcl9u5DmVCGpM2CjqijVkIMMnRM/E6JBYV+Xzp/SR9W6ObSMNRGwWETESnsBKv4TVvqUHBPl2KxohYZYrdNzFsNrv/w6bJ3wcXZfjOVsSTSHUB2EzP+PO31MVz3k4lJ5E4WXkoDdEw0kqzW898gmvnMucPwcH5NFIEjGMKeTcAKSRNB7VQnZHhlnRgNy9G+arDSaBMaTPYM0IvLpAG25AB2tATpaArTlA7TmfOSyPlIZEsCi0SABLWmtyvPZnpP1Q4GX/qbkxzycXFLwf7DtG6hRgMPyHuesjuF3l8Tw2TOAlB9g21iAikBikMnKz1YbHu58MECdnK49YLYEHLHUw4rWJmba2jH33HPhl1kqUPFF2hWlF2/ncYT8mRf2a79gAdBL8mDrByqAi2e2Wm0ZylZjq+nEm+Z4CA/Sl9EBtdIipTvOBFm2lmaJ8jO0N5GoT6Uc4N6Ht+P4Y5aIlSq3qURClt+XqDnakuTnn3nARhlUi1cFN1GnQOhAFFCpAyCbEj0gk7M+zj9jAf7r2p3SUaDNWzciy1Jd69PwC0rjkdGDtP+F2qNYB7OUZWEUaksC1WoNmXRSAiUSuOvOLVgyvwV9bSm2P6aPGhiv4W2vPxI33Pgcbn9oGIuXzUeNeMRa8fCclzUWIq1Rld/lcM+buLXzQ5MmcVMTnX7X0lbdfGvH83VzVZ2+r82PbWPmdp2WChpU/SaJtcjcmJkKkQrZnN+4WuT/VsEexnMI6luKZQrCyrwwsSI+H+tfh9WTU4S0ZEiTvajgDZ8rocm19czJnII7OWFktLokARxUtYsg10Nn3nxc8n/CjTechOIuTJDGpOc8D+Ua4T/k3Ckx2rxrAqOzMezesRN//8OfGZy2cHE7LnrNeRgbL3CCSgkTHf+z67YCyZTSJHV8o6I4lmwYRVAAdXZfRPzJcBJWkTOIkymUxr3W9zMsjyboITDWxlYqL8zJOLXB9XdVAcRsrS1BCxOtUO5buv9m0W1jIE0YTGRLhXx4LGHdPU5UBYvDXQFm8TRVaVD6MbLk9frELMpa4i9JhFAedXwS91GdmsZbvvVO1OfOwUGFOo5dkMRYiZJJoK8V+NFDwON7KSmQCjuT9jBVDTAzU8fLD/DwpsPjaIn7mK0EaG+JYVGHXONKVdrx4dgk7BWa0om07mndyb/jcZmZJxNyXwk2MlrwMDRBHUliBonU7kzJQ6kcoFxuolIL0KzL6MR0Lqr1GI5YkcThqxJY2BVgXicwr5s0C3y0pq0SletFniP8XITGov/Ll40HBAYS4JKjPJx3IPAf9/q45mlgPOZhSRuQy0rjbmIGeOQpH6ccF8MsUSGLHk49xMMfH2yifsAadPQPYvKJh+G1dsIzYUnGPkina3/pAOxfSoDmAaD2oM6Rzmp726TcRMs43CogYghh03pwgythB0jLUpzopOWnX6MHJduCex7chSveTVrUcZSrTZU1VSqXBX+niGfVjbax9bMNycDBylgNiRgnCfS5kzMNHL6mE0eubsXT2+tozYdKX45mZt1RfsMAHg35IpbHPBN3mgHWWqeFbQx7eYt6vYZkMoVcaw5794zijvt2Y3FvGscd1IK477FAUaHSxDe/8DIcf+5PMTtTRjojlDrZ0CO6JlFsg1ZofLyK8meqmlVQ7MGutEDuDhMlR0SLqIvTqFaRSCa5Xc3tXxvjGBbAxH0YER96zYfbnM7WVVJW5n3KSDCakoH8tCVtqHPrUQhvW9cVA9i0AmTEu4DHDMchDqJUEemYRMdNDCziBEzoZybWIzN0kwjWTgbnstRhMJS5KRGGc19JWqiqlk1eCU2KsKfj0fGGSh7TPSL2CflYPPbcIDbvqaBWKeKaq78Pj5BTsyP4+GeuQCKdRXlimpNgkrweHp3Ek09tRjafV+Mbum9xwcXozm0dMLp4VEXLtbUEx8C2+hwKQYGF1mxUYKMsGQHo4ERvkHk+CMZCuiH0+Tyz124ZRTARCnISTnJMWhQILiBMMIxpYGMyTqK0u8H7CN0CAt6qeFiTHAq5+hcJYsEdUAJDN97MmUIPCrm3YWeIb5mxD5QuG0skMDMyiJe979XoOusINPfW8dLDEpioBKj7HuZkA9y5NcANzxIAUN6DxkMjM00syfn42IvjOLDLQ7nqI5GNY0W3FBPE4jDsgjBPDcQasgWoyLDZfyoRoEVb5rPlAJuHPKzfncBzu4Ddo8DQFFAqNlGvNkQ8J6jw+IS6YQmPVlxTA7oCIQPq3CTxRCOL9XuzSCcTyOYSSKUTjF+Y2wsctABYMSfAIfN8PbdQZ8BUAP93kgEB/8m5kCPiled6uOBg4Mo7fTy828PyLg8tOTGh2rwzQG+vj2XLYihUBCx49tEe/vxAA/nTTkd+cgqz27YAmVbXheN7SGuHU4AXvhjwfpEA2MsFaQVGMcjKtT61Jc+bu2kAyM/Y/JFeTkqVg4sfUfIKEeumZibVi8BkW1rzLKM7MFJCb2cGs2WqrkxlSIFODgQlx2qsA670dAzKYB6VoJUCR0SFjEdcLNeQTqRw4VkL8OCTz6Crswd+ldr3siEGzvdcPot1ETSRkZapsRpoYzY9cnEUpOMlsyHhdZNUcQ2xeANeM4HWtnY8+ehOrF4xB30dcSxdkEet7mHveB2rl3Xgk+8/GR++6kEsW7McQVMaZKwPoCI7AnQ04ROtkg1EyQhrad/KZqmUQFawM5leDaR+jbsl1j7WcKwIcpqTqgyvVsJGreQAz0p8BsaMIPmV8yzATpn3iSCTrAXTTpcEJfx3mFRJJSsjCxlBcJDleyYgPLOMjYo3SVdKu1WmCBf5DF6vmlCIsFJImmBhFlNBY8wJJRd07UjoiGbWVMU1ZOShrXixvZVqmqrVYt1DMxHD4xvGcMfTBZRnp/Hjr3wbxXIDjYndeNcV/4rjTjoe27cNIZmKo1qpYM6cHvz++lsxOjSFju4e5dML44H7LjxikQ4NX0d+qLTaVRR3giR1SZDJRlUsqqQ9C0uMNTSFXZEIT14xO0T3dWZaOgqQBIuSKbnuJj5E8Zk9BOJJESuKJxRbY2NBu++iqsh5DBcRpl1B3Q8DFsl/S1cgou/ARmChk4GZWNkoZl+chxKUlQZCIMLC+CiOOO0IHP3Ol2NwRx3vODjO0t+luofudIDtk8B37wdaMx6SiQBlHygXGrh4DXD+gXE0agRaBQ5cQDgjoFAN0FDLb17vqlTpaHoqo0GgwnSCWvrSUaDq/v5nPTy8KYbndgMDYz4qxQISwThSmEEqKKA1qCHh1RCgxGwQASyHwAFOTI2JQcIElHCOA8VRH2U610QWQbwVg8kcNmTacVemC509WczvjmPVXOCQRcCRS3wsaA/YnZTXvB92Bv4fogAfBwEdjYVw1ELgL2+O4UeP0uhEMDWUBDSaMTy2romO7gCtbR5KFaAt5+FFh3i4bW2AngtejuJPfoP61BCCVIusM+0y7C9MwP0jAbB+zD6AKvmSk3q1h9LxkxUA51RQQnlPQ81LVWVz9kgVovr59v60CWQyKQz3T+GBx/fiNS9dxQ9ioyEt3KhQj0jLuvxYNhauOEKEsZulmpcBH7eCFBFgfLaGl529CF/5/jMoFoSiJxx4FcDRdru0p0MxG9MNCOfyWqXqMfI4QUFa1gUhrncsQ+j/JLfmbr99IxbPOxKd7QmkU0k0aj62Dlbw3ncch9vv2Iz7nhrBnL5WBo/xpq/6/hwe1FDJWBc2MzXLX9brd3a7fHSqJGhgNRFQ4mMlYRcaryr1kTEZDKjSUQYlNNRW10SD35uTEmNz2HtLsuFm47aR0fE4HId5mIfgSknSdJaj9EKNDCr8Eo4IpBhUIJu1sXX8QT9IXHdxpbN1G4pVGTCTLWh5rKHmPwyUlDjCDAxnfa3rmkZKYkCvCYKcBCcbzTibFJHV9A9v2IYg04IdW7bijz/6Jao0upoYwpsvfS3e/f63Y+PmYaToPvt1tLRkMDwyjl//7E/IteYFaGnPit4vpuLxzDzOgFfGDVASQ8FXAyurP6ZJzrrOSZ6ND9hJTxMad40oWVHxBBNRYmaDc81TZoAL2DYIVCtp/R6P7ZJJZyQkP2/dQJXNds59irXg60bPlCR20gGUMRCbiSn41LAuEvAN02LJngZDHkPKaMu6UPJ74j5Yq8ygu6cNp33q7dg96OOSlXF2txsvA1ma8/vAt++S82/NiHRud7KBD5wex+puD9VKgOW9HnIpYLbic8dArJ1VpS8UHuUXWX1TEtmS8ZFJBRz071kbw93rYnhmR4CRiVk0q5PIeWNIBRPIBbOIs+KKJDrxOG26gv3wvFSkRNd+KyeZdH4hzCweNEUnpOGj2phFszKpOhBpxGNZVPuzGE62YEN7L27v7UTf/BxWzgOOXQKcsMTH/E4Vs9Lk9x93BPbVUeE9TYkobz8uhnNWBvjUjQEe2O0hnwYqtTgeeNzH2adJ8kSgwMULYjhioomnhxKY97pXYMcPfgavRvRAZSXtN+F/f0kA6KXqvzaxM4CcgOOkFewCI68RrUz1a0ZPM9ARb/McPMwfWpIDWgTx6KyZKhQSq6AkN5HCvQ/s5ASAQDxEp6KAQguQZpESHMKHkI1cVAc9rMzDCtOqIQb7a1eMWu+jE1UcvLQVZ54wB3+4axLzFrSixmmpqBlqbeH0xc29kFvgEYGifUBL/JEKjGQdcjHHoOtXq1WRSqaRa2nFrh0jePCxASzoXYwjVgvdslTzMVMJ8I3Pn4eTzv0JiqUEMmlpl4qIjTxc1vXgzoBKtAoDIwSuWbtWNtZQZtfwGyxKxMhcDdK24WupKWI9cr8Y3W/qdqqIYgmEhCIdBFkQ51/U94ps7ELli7I1KFHRI+XrJzQxW0PGD5c2soQYKVRDaWQJMnJRalUatSSc2qTNs7lqVcCi+BQ0Iw6LOjLiKls6O2b6JJbUobmOBH8NnlpFcwD1gb3jTWx56nbc9oe/wY/F0JjYi/d84GJ88BOX4emNI5JAUns38NHR2YYPv/87GJ8oor2jw1kWC+0xHhnhaABV8yQCjwlQ0UYfIntMr2Q6y94bJgwlyYpUsILViIp16c1R+VxJ9GwyYOyaEOfjqm6dMVAFGXZawoIhxP6EbgSCZ1AGi7JIBL9jfgP0Oer66CSvBTnOHYbI/NrRkLVTIu580tIQHn0DKM7gZV+7EmPpFpzd0sS8thjGqx6SCNCdAb58O5nmeOhtA/ZMN3F8j4/3HE8UBUoQgNULY0zlI9c7zVbtFCN4FELiS0BsyREd0Mf6nR7++nACtz0VYHCshHR9BJmgH23BOOJ+Wc6LQJ6JJLwYUT/Va0Ely+VaGUVOkjOqvrWx4gDNMmqJI+4nGecQD3wktDshe2kTjfok/NIYKrN7MLs3iYlNrdjZ04t1i+bh9qWtOHwRcOYBwIouSWgNuPi/Gg1Yx4DEi5Z0AT99s4cfPgBcfXeAeNbDTCnGeIAXHRNDowLMlIGjD45jbKaBkaAdc195Ifp/8TPku8rSeXP+HS/8V2K/IQEotsk9zAqas4oopKcZVdCQ20YxUmRAhIoleYIGGa6USWNeNw63w0iNTpVOS2sKd9+/BeXaWWjLpRgQUydAC83ctWow8xLaPAX4pxrTPAeO2KFGaE4iYSsugrQplms+m3ZccuFyXH/zg4DXCY/bcWps4iSPacOzkWeIhBYJ4pApIMFZaZKqLiezWanWCQtAwifUcs23tOGBezdj9apedLUnML83i3jTQ/9IFYes6cFHPnAiPvnpO7DwoANIm1QDiBkDheI3hsqMAvCo0qMNmjnW6sLFPHwFbMqMRNX/IlQyKYVDAJ6gugP1hiBqlQQddvcyi8+IvLBo/Zt1rCUlElTkvbWdr7LDUbVGGy2Jbrwi/DUbZaU4xV8QYJHn/G50JB0K6SKIpG2jXnOqgeYgafxjDqbqDGiaBNR6pxksXUAeATCOYV/aH7fXDWRpRjwq+0g/c8+f/oJnH39a1mNtAv/53ffhtW++CI+sG+IWEKO1/QC9C3vxjS/9CA/d9RQ6+uaJux+32sMOBV9wC9racvYCWjfGVAnxOSxuVSnDb9SQTGUQi2dZKId12rRylWdYxxsW010SLy14QdXrKIWfKbVyZtqpjoB4ZCQ21jZasyouxACE18clqTaqofVItsHqKMkkIucoaQDByLqOpBSyxIQ9YnoNWo8LMDiVRHFgCC/94FvgHb0Sa8pNHD0/xjK/9CPzW4GfPxHggV1AdwuwZ6KJ1632ccmhBPwDlnfE0JENMEU4AclfI9oR4TFQfUCxuCUrKP5HN3v4zZ0J3PNcHeXCENqD3ejDKGIoaKWRhpfMqZyyLCYbHZrjoTiRilqg3AtKBpMolGr8zDW9AG0tKdXtp8Sd3peup7h2CghTWUoqwsXXWhkcjfoYxncNY3zXJux9dg62L16Mddt7ccphCZy0CJjX6rOynwE6/1cQgYRtHwAuO8XDwX3Ah28IMBTzsHPIQ8smH0esIVt0oJQATjsmjr8+0EBw0BK0nXAG6uvX8f7UQIL38xc+AmA/SQDqeiK0wfMii/D/xcNbVcYsZTRcrxsXWDuf/989v7KJCL9A0Lpws3IXTFU2lhZyLpfE9l2jePLpQZx8zALEPErHwwyVNyc9BOKfm3gJdxAUhiBaABIEGPHtMlxtRWv7ec9IGaccNw8Hrshi91QBbW0Zoek4y1EBGUlaY3Q4AyIaoEX2IqnI5T+FpqebohmY+D6qlTIymRYkM3lMjpZx+x1b0dt7KDram4wboAdr054KPnj5qbj5pg149LkBzF00j6tbKtelga3KZwqiE40Ycz1T4CaNQ7RDQ6Aio4nZhRP0vAZvCnwaaAzcRn83ahUe40i1ZwIxQp9j7rWyQGgIQ8fEOv0RoQ99a5mhm9mNtnMNOyAjG9WFULU5q+rkOHUEwgAvYSTQ1+j96jXBSIgGQ4BkmlavceVJVEnoo04z3jogen1sGMnfN+U7J31sIwZBndtalXWoXQPV5q8Uy9j83FbUymUsX5LF97/3JRx30lF4/JlhJOMJ1IM6y8G2dLTj6m/8En/41a1omzMXPhPKVXrZZuG0saoRDq/1JHWA+MNcIDWOvFE4+T7WqywjS92zRCrNeBNKCozpQUFcyAw0t49rEmaOitIFQCSQ8LfNZZCCLmMobExgqpBxrtITqYSM3yJSxoLbUGCh61aZa6MmNQoSNTChxyBHukeCazALY9mD1FFTKaDhbI+SigTKI0M46vxTsPKt56I20MD5h8UxWRFO/dxsgHu2Brj2CZn7D8808d5jfJy3IsB4LYZDFyZ4b5osqyJhRIjIUhAC99WaPtP2Mmngia0errsrgbueqqFY2Il2bEJXMCnPezyHWLJFgZLastNWhnXJBGNF4lhKszbnUWXDVKt1nHZ0D045ejGe2TqBWx8Z4H2ZO1ica9N1TjnNBKffYWqBcRuwB0gkM0jmBAs0PTmA8YG92PxUBzY8sQRbzl6EEw9O4Yg5QHeaALYm1vWPXmF6EO0GnLYK+P3bY7js2iYeHI5h3UaPKY2L5nugbYtcCM88IoabHvXRc9pJGJuoo1kqIRbLEFka+8Nr/9ABsHthYBdnSBE66vH2y4FI17VWkU573TS8lUIowDnVtmehF3ErE1S5fJjZyBp4iyqdSq2Jm25bz4djYC4ZGZiHgAKZdL5M6H7HadZ2trRnZeMWEJT61PM8S2bXhTJtYB7efNEKTE8WEEuKY5wch1QizGVGxAJVAVT0QAodzCySbcswlTwVJbFxClMg66jVKrwhtnR24tln+vHQo+PYtrsirocEB6r6KNQCfP8/XoO0X0S5UHbVpiVP4fGJwBIdF4kISbtfWrR27RSX7TYaS+QsGeJ7pVRBR+VUf3e7V4y5IBVAFSKSJoKMceweGk4k5IYowM5V4hocnC+9oqrdhqMULjMc0jXGyg987elcCZ9QQ7NeRhDUUZiZcckjTxz4vgpwrV6X7hS/j36QaACIUI8nlABH5ZJqTA9H17SMRxR7oMHSZGZZPpnBojEUpqZwycUn4IF7v4tDjz4CazeMIZVMgeqcrs4sKrU6Pvzer+Han/4JrT1dHPyFxiidZvGvV/yB2mobC4DvlDEQTJuDElu/LhRO4rxXyyjOzrCEc6NSlnWRSiOeSKpuhQEYwzazBH697orPMQMXeTQj+BxOjkRxz60rfijV/VDZH6bfb8+Q6BRQIhAGe6Ei2h7gs+CUcHrVH0C1Ihzv354pxbCYMBdpSlBXolaYQe/SeTjtqrdibMDHRctjKDeJpw60JYCR2QA/uE9kKGqlBj5zso8zlwFlJHDEAqIfBsznj6pFull/QG6O0iGZ2xlg10iAD//Qx+XfqOOO+7YgOX0LuuoPI9WcAbw8YqkOxJMZePGkk2emBIVa//FECrF4iv+O09qgcUAyyUlbLClfS6bTqPgxHLSqHV/994Nx+uGt+Oy/LsHZx83BbKmJRDLOwEt+D/09ek9SUY3TZ8aT3AEgbAGxIfi/CRsTS/DntLS1o31OGxKZKjY/sxE//u79+PaPduBP63xsLsQwVYk4a+/z+sdZAW1ZjSawqCvAb/8thpcuE9rkE88CxbLoKhAzoL3VwxHLPUxXEug86xQ0kmkZH9b/rxLgP91LRoRSdXGRpLacVnU7xK+ax7j/4GIwROdqs1qSh4g4i7X9rSoJLahsNhwg29aKv9++BcVSHflMwknPitmbgAL5WHTOyTrabjAraGjRvFbZWNZntyOTwC3JQAz9YzW8+mXLMK+Txg0iOOJa25KZhKA73UiZq6zSuNaOdYI1agts82++Cq4LEUOjVpbqmmA72RweuPc5PLulguGxMhuIJJIxbB+o4uDVXfjkR16M0V39IvSjV449FgRYILNT+5uAgtQdMdU8M18ysyAdg9DIhK+zdjnMdyE0VrK5vVL+uJKTr7NAkeJA6A6z5LEyBcIGIh1Lcx8chvyOdSIiVq42SlKL2NChLlxFhhCnWTG36v0mitOzKI7sxaknLmWXRVF+s+CgwEMFSYaASBsxaMdGGRUGWpM2c4RTYqhFVsALVSDtfWjt1etVFKbH8PXPX4Jf/uxD8BMZ7BmYRTZNLdsmFizoxo4dA3jP26/CA3c9ibbebvdenMRxlR0C8xjHop0mSaCiAdeSYb2G6mVQKTexdOEcnHjsCkz3D6JeE758o0paDdQRoBZ0Sl05bZ4t6HJnvsNLXm16FcyjfaJwT1ANARlbmP6FZk/c6aH1p+eicsgiV6xS07QGqJNhGAUVBTKmgGATtMPi1C+pzR36URgeQ1DGlERUkAiKuOBL78FAOYdz5gCdLR4KNcE0k63YDx7wMDANdMSauPK0AGu6SOs+gdVzYozw50fe2Cwa/Js6569QEpEPkIw38a3fNfGWLzdw24O7kZy+Hdny/Yj7MxzwY3SNEyp/ToA+/kMBmIK/BGgO8rQu0mn+E6M/+rVEKsUJWzKTgZdKI5tL8cioVhXpbWpuMYaAfi6ZRCyZRDxFf+z35f3oPeg97fOpS0PMCPpvBhqytm+cf66jN4d8voknH9mMz3/xMXzn18PYPO6hTEmPNKciLwcG+W+vuI4ESFL452+J4U2HB9g1EODRtRoYA7BS4uqlwIq+JgpBGskFLZycdHR07BcjgP0iAagrDUCKAZlL2VYsxbBUjq4q0YBsKFxp7YXJIv2+cf5FyEbFgrQqpeDBXzf3QGtu+j5a8hls2l3Cw08Oor0tK8GPKn2mYikiWoOhocTl2E0IRDd2J3Mr81KmJpnUKAMDA4xP1TC3N41XnD0fE2NlRmtLKWDvawFz3wpBxsuhm5oxD2RMwkcj/x3hUZuZTIPQsI0qMrk0JiaLuOfuTdjaX2PAo/qkYP2eCt59+Uk49pg+jOwd5HYzBSwGGDYU2c2oSbnkLCOsCYltllyl6meKfHEoaMPjAhvncHCVrowwC0ReVTAdpsCniGxt5UoiJUmcAdm4S0MzZBrNaBlFowke0VgrR5kgEowkGWBhGBJ2YQRqCM6z9UNBh4CeZL071T+MhT0Z/Pgnl+Pqb70d9UqVP1fGD9LGtVEM3x7WZaBzEhVDFdd19rG2NkUe3+hpyptmdD614uk60yxcXQXJIbVYgl+ewG9//j588P2vQP9oBcUS6VaAtf4XLOjCn/90D971r1eif+8IOno60ajV9qG/Mi2WdQ8ECCrg23DNiTpgzF1DM7sSfAJt8ilGore3t+Hnv/oIPvTJVyOXKmF6eJTPlT6PBbKSWU4EmE4aoV2aq6AAASMmWpyrWzdIwHjcsTBpZsf2sRa9ivJY99Dhb1SMiwIQ4Ti4i6C6DgRgYzMiATpa0iNsFmEIWbiXaxN1FKW2XALliUmc+5F3YnbBIqxsNnHUfI8BfPEA6MwA1z3j4YHtwJr2Bj5/DmEBPPR0JLGkw8N0Seb9AoZUeJLegYZPCT7Q2x7gwWeauPizDXz/L5PwZh9CrvgA/MYkYpkWJNJ5fS6JakruOQrs4/OlQK3VPgd4+pORzowmAfGM/O3Rn1QSMQ3mdRrGekCambEeZkvCvuAkgz6P/hDglb5GTqL0u/T+/H4ZeOmMJALcYUhwV4ATEjo2eg9yKKRjTiTQ25dGS7aIP/7xabzno0/iD7dNCPtFpdf/V5gAerErs96oq18XwzuPD/D0sz6eWk9Or3J9KSk79kgPHe0+ZpPJeG5JsmV2eDC/ZMlpCeDK/52P+ad97RcJAM0AZIMLZz3W7jS6GcunmoC0VZ8Repz5CYsxTaRrwOpv6i1OK8WqOgc+Mt8P+hkRQ2kGMfzxpvX8cxmyptIWPG0AjWhFpqh/etGDSOhZ9st2Sm9COxEkrdt7JWgocG9wqoG3X3IA8smaqLpFJYCjO8Q+lsECutGwoU5XBpaUKoeBjVqByzmKoI5UyWWmdXV0tuOpJ3dh7dNj6B+qiNwyAm75TRd9fPUrF8KvzKBSKiswTDIMmTgIZYyurbV5NTMRMUMD3amnvWNJqHcBjWYETClzdbPjDbn4JnOm1shm+cs0zJAmypdVQZHmR2CzXvGLN4BXJDmxKG3X1OFIQrteCgaEbm82a5gaHANKZXz4k6/CXfd+Ba967YswMDSDel2la11XwTBkUsGy4xy/vYBAhf6kOgcG/HOJUDjnFlc5DWb8fpKgJBMZVKo+WpJV/PH3n8FFFxyHHYM01hGxm7l9rYh5DXz0w9/Ax9/7VXZMy7e0oFaru/m4Gf3InFhNffiQla/vOmSSUBnqPmpmJJkKBZskipUGhqdqeN2/vRx//NtVeONbTkRtdhyFmTIDQCkRoOcgkcogSQHCAqluXTZKY7VOduNULw1aPzaz1jXskm2nBqiVvEoGG4pYtHvEo4KfAaV72m2n35PnWJkVxmZRLEFkZSkFVa2vGesQQ3l0AMdf/HJ0vfRFiI80cMFqQvzLcu3IBHh4D3Dd48ARnT6uOitAWyrAop4E5rcGmK6Yp0Roba4jcza3ySVJKriJr/4aeNd3ati6ewfaS/fDKw4ilswhkWnh8YrcS231c7KW5MTE4+AvCYCXogQgzX8o+HscmMO2v/07lkxzQke/C3oftfTlwoHWCDFAOMmgAE7JALX8JbjbZ/Hf3GVIIZbJIEb3mgoaGgPwSEASCEokuEgi3BEje+PonRPH+PQIrvjSQ/iXTzyFzf01XgvkoPr/HxcQvkyOmA74229M4NKTfNx2r4+t2ykhJvC1PIOnHk+Vl5+fbU0f2Fyx5oRCoX3J0e94uSz2F+hrP0kAVG5DufImI2o0LkH/h21iBo9pVc8hjQxBtHo0dS6tJ3Tmq8pmhqxXhS/ZuK01LZsaVfr5lgzufKAfUzM1dLSluWUoNK3QuYx53yyUE4JgaJOkoOC46JoYyGHrcShOgJIRqkKGxss4eGUbXnpqL8ZHZpBMJXTGqwAlm0faf2uVGc6D6QEIIqYlMrOmmaycPxkDCWXLLEGbjQqCpo4C8nncfssz2LyripGJKj94qaSHXQNlHH3UfLz7slMwsXtQWtZkZCNevDIvVklV+7dRK82cSAyTbEOVqlPGCIqkV9S7wiPUIEeTAyUNsCKhsgJsdiyXQkoovneKqzDXQMvsZIO1+b9SCzVKW34lCnSaADrnwTonGYXZAmYGRnHe2Yfgrjs/jQ9//CIMTAEbthFugntJsoFrd8JwKzLLVg0J1neg5FNNciLHZgHIkjgHEIwIX5nFL2221VodyaCIG37/abz4zEOxa6iqQk0NLFyYx2MPPYlXvOxyXHfNX7DgwDWYv3QpatSlYMSeAcMs0VHNCSZGmLufPTMqnmSH62yNQ3dDE3sioCep1W3aNo5CLYOPf/5t+O0fPoIjD+/F5MAAKpUqnxszJJg2mNHuhiWn4RiOz19tlo1t4jpc1rkw22EbF9p64ttqiaIEc6FPGlsgdKzU5cgvk9aW8ZMZhdmaDbUu+PPiMVRnpjH3wANw1Ptej/H+Ol53cAz1wGNdfgKdjdeI7w+saAnwmTMaSHoBlvUlMadFbH3tZRohtv6p5d/dGqB/pIm3fi2Ba26eRrr0EHKFp9gnJZ7JcuBnNg/bhWubXwMyu6DqfD4M7BScJfAHFHgpcNPP0s/ECRsgs3sJ8DKvJ/0HnbvIcaphNy94+hlPWvkUuO13uRvIXSHrPmhSkKKOACUgckywY3DHLUJQTT+OTDbDHYE7HtqN8995L3554yADWOW+/q+zAM95EgT41psSeP3RAf56V4CpaSBN9sE1cV08+QhkS1WsTB563Mnx1ResHrjxUjZKxwv0tZ8kAFFlZmsFmo68trYZiCuBTGgmEeqP6uBLe1ctYw0opQA+abXaz4TdBUOfS/UlM/p0OoZdg2Xc/dAetObTbJ9qaHLXlfB9BsYIyMxoTUAyqWJBbt4cspM5UFIC4vzQBeg1WfZx2VsOYmUumV8ap1619s0sxRqTulEb4E/8DszBTNHpRs0xIB7v/WbE00StVmBgYC6XxchIGbfcugFb++uoEV1NZ+7bdxXx0SvOwcFH9GJiZMKJxmihH1I0jSJlgDuriBVhbGMWx9dnfp/NXbUSdPdaOjFS/ZqHeUSNTaOSJAGCkhcAl1n5hu1a4TurjLKyD8KAonbLjKsQ5bk66+Q3UCmXMLuzHws6W/CLX74b19/wPrTP68UTa6dRKNTgxcUnglUPI0mew2RoADPdCNpQuRLlAK/a9g7YJ4s7wVQ5Da5qmcvJKlk1e3E+1trsMH7yg8vxohNXYeegAO5SqQDz5mbx3av/gIsv/iR27h7DASefgcPOuUA2fgPZabucN3AVYzGpWwvsfL+4WxEqUcps3iiWcq1CvQNhEdDv5zIJNid6dsMIFixfjN/e8DF89dtvRF+nh6m9g3LdCR9QbzLgLEEer4yf2Ye4wy8DeBr4lBNqXQdiIGXdPtG9kOtobBJ7bqxjYM+MJdPmSmieI2JAZc+GyXuLAJMAbGlMwN0EUtaMBTjj05djYCqG8+YDc1pjmK0DSTLJyQBfuAXw6sDHX9RAzK9j2dwUenLAbDVU2jPYEn2FUP40DujrAG5/2MclX43juV270V69E7HyMJLUmqc1wKNFWc8kApXKpJFMkgCPBGCp6hPcrudEgf6dSGvFTT+TRJz+psRBzZ8c99qKITUDs2dN7IFFnZQSA7ZM5s4RgX4pWVAWCQd/el/rDlAngY6JjkfGAYQToOAfcPBPIZlKshw4r+9EHAHTFZPo7WtDI2jgvV98FP/+xfUolGWvdF3Uf/AK9P+lvynb0I/fEcfJi3389S6Xr7A+wKI+xNYs9DOFWmpe1xmvXjQ9fUjbaafd/YKNoy/YA9/nVa+5EzEAkGirG+faZoCK5OcgpNoAVgE60SADxatJCLeSQyCPLRTX/tWs36YPEsOanCX/9oYNvLhyaa101YzFqpYmu6kpNUsDttC2qP0rKnqG/BKebHhcPI6gJCIG7B0p49iDO3HWCZ0YHy/ofNJoZSEa2SRWZSwis3TjZocTS2MrSOCVxCG0HDat/SYxAupl/n5rZwfWPrYdz6yfwO5B6gLI1lmsUGclhq994UI0y1Pa3VD/en7zKMBOgFZyzUlGmTxKZVN1QDwhYDOKnpXxdGRh98i6P+wKZ4p9hAngZEZa55Zk0GcaxU6CqGkj8N3Yx7LVcAd8jTSoUaCThIEUCQnVXmVr49nBEQTVMv79wxfingeuwrkvPw4PPTuJzTtmhS3BNHVhc9j94VXGXRbjyisOxfwHmDGhrA06bu7YmIyzYFoMB2FdCIf8Z4CDh9nRQXz2s2/Cay48DnvGarxe0ykP2Wwc73zn1/CRD34H2dYeHH3uKzD/qBdhaqYMv1JWiVxJku3YhK1glEPXq3K4Bzfvp0RN/23YBL6GLOUgiH2ThaYuAJ0A+Q3s3lvAph1FvPzVZ+IvN1+Fd733Jbx+JoZHWDSHuhL0awRETZC0r9F89ZjsWRL1PlnjkjhrAqcJn4hGqSOl4kpY7U3dP7kbZNc0AlqVUZGMBpyMkHDaeHTA9FVNJBzNLeahMjmGF132VniL5uNAr4bjFiUwUyadBaCnBfiPu4Fntgf40tkN5GNVLFuQQ0+LmNWE+5tpFwiKnf70tPr44fV1XPbdOsrTT6J1+n4EfhWJTEbAdFydUwCmwJ5CqR5jU7EgluAgSkA+cjSVWT212SXQizIjJWwyJlBErYKWZaxk6oiCYfFAE89UDKjVZHxJSUNAuAAzbNJOjDF71ErRJRHmXUH4BO5UJAhcrAkJgwVlNDFeII+DGCcxvDFyAuCxAiIlN33zs/j5X7fhle99FLuGxTrdVFmjr8DoxZH8oEbSyHHg15fF0FrzcccDMgqg356pet7BByLZ3dJYWk+2n7LotZcfu3bt11vxmYjk4Qvo9YI86P+nlzn2iZGKeIJZe87ofIq50p8PEdVhy1hn1ByQZN5ujl5i8alteqMYOrZA6FLX2pbC/Y+PYceuGXS0ZXi+T2pvttiYiUTgIsMr2CalcqYGOrQWvvB85VjJRVDaAPzbKFWbmK35eM+bD0GzXFDXP+kQmO2pYBBMA182JrNCtrJC2ACKLoqMCKzfzTx6E1Uizm95Gs0mtYgTSKSyuPf2J7BjTwUjExXEk1SVxrGzv4gTT1yCd7ztBIzt7udK1V1+FaxxJQ2LuVDwJ315ba3qBmwVmCRRjOzS41SwnyZOcv0UhMW8a9UpN11/PS+zpA0ZHgaAtC47XUOlg9ksWL6rgUUShEadZuglzI6OojQ0hJdecATuuvMqXPm5V2NgsoGH1o2CaP/JpOgNGBCPr6XbgEJNerGoljUmLo8hANLui+E4JCCZ/oAka5LE2BiLKj5gZnIEJ56yEpdfdgF2jVRRqfisr57JxnHJmz6HX/zwz5i7fBWOfelFyC88AHt29WPloi605lNiZGUdBabFGktDnx8T92HhI+1cuRGZ8hIcxkIZJ44DrrbTZOVKwaxOAVm6R9Waj7XrxzE4GeB9H30dbrzpMzj3/IMwOzzImBK6Bs0a6RmkkMnmeQ06DIajaKpBkwZ+kfaVTp2roVlHSkeAztxLu07qoCh7iSXOdD80IVU1CXt+pRCgdUI/r7gCWn9JoDw9hgNOPx4rXnM6/OEqzlmTwkRNgk1vPsAt6wP84jYfnz3Lx8L2JpbOz6MrH2Na7fOV7ihIUqCjJLKnzccXf1zDp39VQYt/P9JT6zggxqh6Z5yIIvup8k8lUaj6WLMwgysuWcHJcTVIIElzfqXh8R8OqML1F+dD7fRwwE8gzl0bmcFzTg41lUp42DFUx9BUHX2d5LUA7BmsI5FOioKeJgw2kjFctYxIJAlgQCyfsGBcxDGSjoO6GAQgTGNsqoxXndyBI1e3YaJA0wXCHSiAkYqfBJ1ZEgsX5LBu8yDOf9sdeOjZKe6E8N5pryAEfvN11ceLtpdyI0BfO/DzS2PY+oSPp58CsjlKtMVv6qjDYj1e0z8qveLQU3sOOW/+yqvOIwT2C24UsP8lAJzBKyVGK39Hi+P5tQQBwwDYvE6Ma2idieVpFNzF6HDeOFTkxLwnVe/dNgrRG6AFTI7RFUzM1PCnv29FKp1Gmtr9KjrCXu7cltJji6DAhZIktCdTjLP35r3fNmCLBTQ2iMexd7SGU46eg9OO7cHERAlJ0gVQPAM9QyLJKx0O2wLDYKYjE4fAt8tlVDe6BoTS17amnTwCVArj8P062jq7sGvnNB6+fwsfS81kyTwPO/rL+ORHz8Wa1a2YHBlXF7awPRpGXuuiUCAwmLMGSpvH67W2jd1kbc3HXcCAeoY6izS9BylgFKXu5Ek1mCotMCo6ZNoLDt2u3H7BC5BHeA2VwiwKu/dizfJuXHfdFfjtb96Ltjk9uP+JMWZppLiC0ePQFURvSyAyl9ToEhDVwxCsZu1mUfULu0fS9de9xipWx0aJEBH1WYh7DXzso5fwhl0oyJiitS2Dd7zzm7j5hrsxb8VqnHrRJYi3z0NhdASvPvdgvOq8Q5BJRHziNTga9VAgLyq2xFWbGCKZCI9RE53UtFbYBgK0BIjUA4n2SuuexFlo3fAYLUmgxRimZ6p4bO0IkO3EN//zffjmdy/DnM4UJocm4JPKpjqzpJIZ1i/Q/onaC9IzoMFFjaiYfeMEpUy0SUCMfDiUkHDHT0ZgxqiU1rAmX07ox8R9LNHWhFq7iZL+NNGslZBrSeOk970V46M+zltO142CDJnwgAGAV/4xwL8eF+CkhQ30tiXR2xLjIOSwvHpn2YymKftCV2uAq37YwLf+Wkdv8hHEZ/ciRuh+CuKMt9HWfUyq/IaXwtzOBL77sRNw2StX4FNvOxgzxYaj39HPMzOAEwYN/NQ3MRlmTai4m+5GJDayoo5SDGOlBN7+3QH86OYxvP1LO/DsHh8tLeIjInLKcv8NR2U4DqfAqkmAk/YmtUkK/F4S6UwOwzMBLnv5fHzz8tX42UdX48zjOjFT9LiDwbgCEyiKU5IE9PTmMDFbxIWX3oobbt3N+yLJpkdjf2A1jv23FnaE/j9+JfCttwJ33OZjaK+HTCZAtQqvvS0WX70aPdPlzJEdp73m6Mqqo3rwmuvDrfUF8tqvEgBZRDHOUN1g0KporQzkW6FdqeiYG5daNgRut1qrjaoahAHJ1PhM3Edai+YcJ0GWHjhqC7d1ZnH937azPWdHa5rbUG4+5tqpUrXQ+0tsN7162fxZLpjpazKusPGAnIZxvn0Uyj5K9QDvf9uhqBRmnJY6V0pqtsP/rkvVZbKyhox3uuVRuqAeo1ShCqy0AOAEgmqolacZad45dwHuu28Ltm6fxtBYWQK9F/AmE8ST+MqXL0J5ZhhVQtRE0dq8KUtgEgdA3ZiVvifXVPMJo+AZGE+rSGFGGGhL9PGlJWtubSrpa7RCS3aU5iizaKNMKqBO/R8MYS+0UEmGmvUqpofGWIf9yi+8EXfc9VmcdOaheOjpSWzvL3B3h/akdCaBSs1HuSJIcnNe5uTU9jzVdpBZuiSUAg5VMSp2PRJAm7UspY2uSoMOkBZWT/QjRK8sFko46uhVOPGEgxirQYFq0fwWfOXLv8Xvf30XOvrm45TzLkCsZQ4StWm8/19OxunHr0CM2BPmohLBJkgO7LGNAbuzcedTjl/08232HwplWXdMPA7M7lcNf3jtS1eAKloKQBu3jmHrjnEWuiI8Dam87R0u4slnRnDsKUfiNzd8Cv/2zjPRrMxicmySk4dGnVD71GlJKTtiX9Bh2Kk3lpB2XxxaXam+2t3i0Ulkzcnky9t3FKDnQeMrwd3ImqV1LOYT0nGoT0/i9MvfguacbhySbeKA3jg7z9H7drUAn/ujj0O6gUuPbSKXSmBBRxw10gKxXNQ9lxL8qTNEinVX/qiJq/9Wwtz4g0iUhyX4M8BPKXc8WxfQHnVKqF1erccwXaxjz7SP807owctO7sPQVA3pbNoFfQVFuaRVsClqWe6UVmVfsGsq48smWjNxjEzH8fU/T2HdgI+evow04VynUd6xqfLdxrKxRRy9P5b00NNMycnIDHDIvDQ+9OpFmJ6tc8ehUiVtAMEO7DPCUDwPMbJaO1uQySbx1g/diV/+YTMXY/X6P04CbL2IwJbH2It/OyuGN54S4LabaL+RZ6FQDrx5i9DaPaexeiLWc2LHOa9bfND1Vwo39QX02m8SAC5KFG0rWaRtovJ9FvPQyl+CiAh8GHJaWsfSQpWloRtDXIxY7MZSW9vawkJ7isiO6CYhPNQGcpkAz22bxZ3396OtNYtMkmiC8pBxNcKgMqk0yRGOZV3dw2Va7xqoSDmMyb+RhykiaEQ3cvveKk47vg/nnTofE+MlbnmZBgL345TvbgGWJWGV/y74J8VBRLnMaqZk4jSGHxD0PgXmBKqlaVSrBaRSWQSJTvz9xucwPNXExEyVxx6ESdi8axannbYS73zHKRjv36t68LbpSnIh6oRGpbNaQYKyjAYkKHNw1/th81tq41LSFeI2bCRgOvpaj7FBjRXL0nvm9r7zjKD3l9EMYTDs7pJ5TZOQ6J6PyakZzI5P4ZWvOhF33n4l3vnvL8OWvWU8+dw4BzFq96fT0pXYO1bFHQ/swCQNclU3ndaTTI7MUCUiEqO4BWklh9qltlE6WqaK2JCKGlPu1LjJNljjy/uVOs46+xhOJAulKnp78nj4kc349jdvRK5jDuYtWYm+ZQeiND6Ed7/hKMzra8XQaBGlUhPlUlER/BQQNbFQq11hD2jHJQIGtE6WJLES5OmaOFoG/6wpPxoAUjQOJPnysHeojBvv2IVH1k6hf6TMc+B0hqyePWzeMYXhqQYue++F+M31H8A5Z6/B5MgQZmenFd9D6zWJFCHIYyRHLO1908KQz7eRhuopRO6AIWaEOaLjRKOQ6j2xQiGk92q3SplAjjXkeYz6X3z0YVhy4elM+Tt9WZxn+nSr5rYBf3y8iee2Bfj02U0kAx8r5iZRj4h/WaJKH1fj5RqgI+vjyh8DP7ppAvO8uxGvjsLj8xUALPP66XliER8CzQlCP51OYLqWwld/th49rTGUKwE+8vqlDDIs12kkacrw1g2JUA0V/BphLvO94v1Laau0Dgncmkl7WDQ3i67utDqRGs7IALgyMooG4BBuGc7jea/kXl0cjYDWchVfeOtcZm21tCTw/b+O4b6nS/w5xDAgfAAxBwxXYBgDQgSl81l0zu3Au658EL/4wzakU/99HBD9bDs4+ouuzdf/zcPiRAMP3x2wPgA18Op1JFavjnXEEsHB1Z6DDq2f+eFeHHMpzXlfMF2A2H6jBBwCUt2jLK0padE5URnl71qgpqqaH26uCiXdNxngEBgX6qsT0EuAcNZWl0VtoiIc2PnhJ4/7MsF7cc216/md8rmEttMVgEbbKaFs7Vi1hc164zYpYwCaJC2iYxMyGEyWVu6iL1iAaoAr3nk4mkWx2hSYQEhlkqpagqVU2TLLtORHzGPMwU997hW5z60xAgXpfN6uDz1npalBnod39PRg844yHrhvNyYLAeqk869V9uadJXzmUy/DoQf3YGJk3AUzvgc8YpBELOpkJwDIqMWrujqab7xVzjYvV9AgswwUzMibufnDa1YRpXMZB5hbveRKxq5uigvxxFuAqjxC90/39+OIQ/rw+9+9H1d//22oJ3N4aN0wZkt1xBN0/AGSCaJnVvDIc9P41W8fwbZtw2jtaJXxk4UbM+4xkJgGdVkLMuYJ8Rdy3IzkVkYHkxO4ayTBJ1TKVVMWltwFV9GHHbwEhZIAIQmg+ZWvXsdyswRWSyfimJ6cwQWnLcCaZe0YHK1wAKXLU68L/98B+lXtzmRzzRWPV59ZJ7N2QmizyxhESmx5WGypdWj5Sy6Z3BnT/IcCCPHZ197/BJ54dCue3lrBE8+OYmqmihRRTBMxFIo1rNswgiDTis985V/xvR++C6uWt2Fszy4UCzNoNGusdMjaGmw0JIHNAr9LinU9M37A6LKOFWB2viK0ZIY1buykgV/0Maxb9bxuDBs21HHMZW/BxCxw9iKKw6LSl00CAzMBfnR7gE+8JIb2uI8VC9IiLhT6Vbmime5lvRGgs6WBz13j4Qc3TqK3eS+82qyY9lgCrYC4kDOvtDkymwqAvjlteGBjBdffOoC2rId5XUl88o1LMTYyo0l+ZNxlGgeaBJhcuUsM9PmRJU37huxVApgl7Kk8D/aQuUmfiLao4rh0wsxwzfA55nhJySOtj8GRMj54UTeOWZHl93tmZwnf+v0Aevuo2yMUSxYKoiQgnRVNAhWMoq83Y3GkiCq4sBvv/txD+O2NuyQJYP8UXZQubodjHjqXajPga/Xdd8ew8+k6+rcC2XRA2B4vl0J21bLgwGo1flbyiJccvbrQnsFnXjjiQPtFAkAvwUFJnkkjAK5X1K3KeNz6k66CZklcNZU3BDUrdXK7S7nlzjVP5GXpJRKt4SyLEa7WbDCUsBdjI5yOzjTueqgf6zdPoKM1g3wu6TZTEQYi9HuYali7X8SLZHEKvz2cnwpWwDAHyl9vNlgdcPdQGUcf2o1XnrcEoyMEfNGkQ7XNbXapBxAi3xWQEzWfMSCiUzzWqkCOTzdUPhc6/yqKUwN8Lt1z5+O227ZgcGAWk9Nl9ikgmWAaBZQacXzr668G6jN8fRQ87YCXfC6GM+DNWqouDhg0DtH7J7iFsCqLSvFyS506I3x5dCas11r8ckwmORL8tdrT+pm/0WiQGh0h5uuYGRhAzivg8196PW7880dx4JGruSU9PFrkoESzXgqu5IfwxJZp3P7AAP7yu/tx+3U3o70tj2RKFfoYoKkBUUc9plnhKnsTgrKOADsPmdCVmv5oK95Q+IbNMO8AiyDpVBptHe2YLVSRSaewcctePPLIVrS1tzMwq1RuYEFXHBecsZQxKxT8Vd4CXow0LMgFT+++BQfe4EMshXTKDKhqXHlrJxuuRa67iTJJUqj6CwQoY/lrRecn0yhNT+Lua3+Fx++4H3sGS3hq8zQ2bp9kqiV1WKjSHR0r4ZlNY1hy4Cp8/5qP4COfuhjtmQamB/cwK4MTeeroKE1TKn4da2iLWxh7Ee6+o/Yq64N0JUhf1kEuJDkwip9TDtTOFY3EOBGgGf/kCA4850xkD1yBFY0GDpgbR5HMG4kZlAO+8kcfLz0ghmPmNLGwK4m2bIwpfWE7Ovw3HUJvm4+vXxvD1TdWMBf3A/UKYqkWSTa4wDGKHlH2SOxHFPQY2MfiPzE0fB+9c7vxnT8MYEd/FZVagHOP6cIrTujE6ETZdSHFRC0M/BaQ3Vgw0qPnMY52CqvNOEZmAozPBBieDtDwydzKLXWnx+JktO3f/N9Ge7blS5bFMUzPNnDcyiTedFYHpoo+mnEPH/mvfnipOJIJsmvW8SgnPx4rDXrpLM2DHJNBxpFg+mD3POoEPIzb7x8SbFa0EfA8LAAzcDxSaQxw3Jo43vFSD3ff3ESTarsEeVkgvmBBrH1OT3P5dKJvefLIc3O4av3/TQD+R1QATK1XN3dphZpTmMG79SFmzXWhr1jFScAsiWm2gUq71qoDt2k7D3FvH1cya91bKkKBLI46CpUmfvrLJ3kR5nnRhp7hNntkBUDVgtc2xj5zcheYIycqoiayAUtrv4lytYnxoo8PXHok0ijx2MASHhnNakWts1hpe2vlbCIoXElboLRuhLwkSJm3gc6l6TzjCTQqEyjPDiJFkqCJdlz3u6dRqgaYmCJqYpwD5bY9szj2hGX4wL+ficm9ezSuyPWPYhWMtx0mYyZuI+h+7uxYPOKWOfmy273QFrhSwuycXIDV8Yah6W235WutMYACP32xODOL4sAAXvmaI3Dv/V/Em9/+Ujy3o4hNO6ZVuEQsoxOpGHaNVnDXU+O48U9rcePPbsFzj6yH72XR2p4Toxjm81NVI7Q3k8WVEUcjvLf6klFMiJRm/jzLItv0VccI2nkyqmLIGJBWcrlcR7lc4/fYvWcchWKdK2/CcJRKZZxyZDd6OzNsgkLvTMdWr9VR4r6wqAS6DCVsALsARffCkP0uadRxRfhECC2XHTttXqY/T5WtQXZMhCeTyyHwa3j6rttwx89/jd0bdmN4Joa1m6bQPzjLwNZkSgL7zj3T2LSrgDMvOBM//u2n8apLTkVpahSzU+O6rikOpJEk3fs4OdGFzCBLYIT1ET77kqDo1yIRLBQesr/MQkp1B7RHTt2wTEsbDnrzG1Ae9XHacuH7072f0w7c8FiAqTHgNYcD+XQMi+YQOC0CunTAV6BWD9Db7uPPdwNfvLaGuf6d8KpjCJJZhXxou5uqYEb9S+tbkoFEuF/xc0GBy0MpSOErv9yBTMpj2t6RB3WiXlcArdszVVLbjQIs2dT9QYEJBHdIxBIsUZyM1fG+83P4ztvn4N3ntCAfI3ySjFHFXyVMKtxNt+4C40Dkfpk6KF3/YrmOE9ak0ZLy0JmP4bt/GMK63TX0dNGIQcaj4dar554g2mCWhYx8+1oszja+5L7Z0pnH2z9+PzZtn2bBIMmtrXMcCS7OVtlDsRbgg6+OY0Gbjyceo/tmCzwWO2AF5sRi/iHNFcetXnncBXngMy+I2PqCOMj/rRGABngnjhKRAQ63KpsrSz+dA2EEBmLBxxzCpG2llDmljxkC320GTlZUkdk6/5P/jvMcta2rHdf9ZTOGRktCCTRFPm1vG82N3jNJc3seQTiMrRsPuNaU7JQuKEoYkPVP8/aB0QoOXNaOt77qQAwPjiFJmbDawNIIw66FgAGt5awPs6UvSnN0m7zDSZhwjqHwle5F55GIoTS9B/XKDDo72/HMxmncdNNWzJSaqLDBC/G8PazfVsAVHzoXRx1DAkGDfM50/OSYx0hqbhuq6545zekoh3EeKhNsYxnBMojSIJ8XX/+GHLOqudmGIvNaM8eRlrbsQyKj7JOKX1Bj58OZ/mEsW9iCX133AVxzzQdQQA6PPT3K1RjNpCl/TKVjKPvA2m0N3H7vCP72q3vw2M2PolpqIt/SQQK83AqloBqVqxYwoMjV2loyvYpQEVFaI3Q+DcKrmDgUZ6MGbiOwnghcyZxblATF+llMWcYmCkhnUhx8ZotVZm3YyKVWK2Ppwjz7xZvHAX1WrV5HvUbvS9ebgogiuN0cX9UjNOg5oy2SBDYKpwO0aNJmIEZOmkOFPokrYauJsC9iapRAvr0DMxPjuP3Xv8c919+M0fEaNg/GsXbjBAsHsfwvUVLrwLObx7F3Mo5/ee+/4Gs/+DAOO3wBZkYGUS2WePzBYNFkUrjjmtUbfseeHzdGdJLh2HeMZh1EZwNO50FrUw2DuBoFqpODOPL1r0azqwMndvpoy3soNYBMAhie8XHNzU287dQY2tPA6oUk1CTJmpv9K2iSOgItOWDjziY+/MMAXf5DiJf7gWRecUda/UfU/cxEx0B9ormgfH0vhmqtidbWJO7dVMS7v7kRH/3Jdk4GiPZJWh2mnGeBMNx/ol8MgzYl4OROOq+1ievfPw/vPqcL5xyaxntf3oVffHAeFrSRTTCBs0OKswGdeYzlMEjheE6SDp/HUKTA95tbR/CLO4bxo7/uwnf/1I++npQYQnHC4tQYNAHT1n88jmQuiwR1A2h0SfsM4aqoA9OWQjGWwFs+cB/GJ2pIsppr6ClhFEVZBtIBKdVi6M57+PQb4tiwwcf4sIdcxvMaNT/W3o6+VcuC48crmdNbTji9D7gq0jv9533tFwkAWTMyVt8yVq0IZYYb0r1C+k8kQXAykQpKU491+z4rtpldsFYGUjWGkyLbNGRTto1CA269hlwuiYGxAH+5aQsjs9vyadYF8DjDNWc5qbK4YncYA9kUrLNgbAazCmbGArW+mBqkQDZW6WtgrNjE+y89CvM64iiWSPJVqWTWAWH+dSMiNGTt2HBOawp9loiIaIpVTFaxGRfdeO1VFKa2EfIOPb3d+MvfNuDZ5yYwSTqmymAolZuYLgHf+vob4NXHUa1UuCLlsyRVFN4JlMtux6RiTKQ+SPgF4W/XpfpyAE62R3OVGN/GupoUWUdBOy6yThTYSR0WavU2qd1fw+zwCOJ+HZ+88kI8cN/ncMqLj8FdT41hYLTKc0M6RqOT948HuO/JMv76h7W49Vd/w8C2AWQo8CcyOsIRr3KJh6btYEmkjo7cfNVAfMZ0sA4MzUGJcaFdDw2qZlscBbXZ+pBRglC27r1/CwaHymxV3daeRzJhAZ2CJ63HlMNz8z3SANx0UsfWZbB7o5LZykax8YnNc5z5lsFpdQQnjBtNdGxcwDgGeTapPc2GSw6ITp8ZRzLTgkw+iy1r1+LGH16DDY+uxdB0Dk9trmHHnoJYJZDORiLO1eIzG0bQPncJPvnND+OKq/4Nvd1JTA4NMIhT6J6UuOWQYKfBUAQrSskNQYtWrcrqZq8PTriakeAv6586cPRu9cIY5h24Cge87gLkyw0cvyyG6YpU/+1twHf+3MDhczycsNjH3A4gk6RzD2OrARb5a57HcsAf+n4cM4VNyFQ2wU+1qvS0OuYpb1/8tfXfptgYGdnYSJE/ww/Q2Z7HXc9W8Kvbx7laTsXN70Tb++aXYiBUo1CaBbR1XCk4Vmr4xCs7sKQ7gWLV57l5pe5jcXccn76kU657JKGwZ1DEmzRpp2eYZNkJK6OeLFQMJckhKZHEJ36yF5/82QBaOrMgjyszZ7JOqO27oc8KGQfFWD6azIx8WsfqLkgJeWd3DhuGyrj8k/dKB40KD/V4kfsQNinEgRMYLgR41QkeLjjaw6NPiK0wXfZaLZ5astDrzqWwbDK+sHvJaZ9JvhCMgvaPBIBeTuNGUeWq62y0I7nBMgtW+q+iTMOsnn9X28duIdGLR4HSTTCnNQOTiVVpCKaTubjaBfNsvIkG8YA72/GTX65lhax8PskUFlcd2UiC1jnPuZXWoGAi6WAJX5qFiiLArGZdAoT5ETCwKhHD3pEq+rrT+OA7j8b48KwEkEZIYXKBKNJhMEtUATTptmgKiSYsZAqBKktsIxXjy8fjaVSLIyjO7OUHL5XtxO+uewpjk3UUZivMCiA08o7dszj8iCV4//tfivH+XWFFzp8pyQRRAyUImpSvDl5MblR51qZlYJgIO2aqZJtO+TEEWRrmgxkdVGXVaqg365idmkRx7zDOP/8oPHTfp3HFR1+B5/ZU8OBTI8wZp3tGmwS1nydLdazbXsNNN+/GH398M56882E2Qsm3d6pNroY/L0AmLah/h3cw+qVDeel6NK8q3XCZU69BVKRMQ/S06fILUNQSCotblsxSuzOFRx/birXbZvH0lgksWbEYcxf2oErVPXlXVEnISAfP6j9AmyN9X3AmAlLlWbrR4wz/oh/IQFbXBTO5bPq3oP1Z/MeOzbQCbB3xtZBiyapglvIVdCg/qwTKpM0729bGlfbjN/0Vd/36F9i1fQQ7xuJ4etMMxibKmjR47Og4MjKDjZvHcPAJR+HLP/oYXv3ms1EtjmN2cpwleevVKrfH0+Q+R8+r0hcDX1vgto9ErLFFsVLlm1UHQxJhCm4q+kO8/3IBJ172Tsw04jh1njybBGzsyAGPbPbxxEYPrz+JWu9NzO+OMyAzbPtLF4WmIlVq/bf4+NJ1Hu5dP4Gu2mPwY9nQe0HNmUSel5I6m/uT+h5dDJ5PyZ1isyYZFckE0GcqXmd7GosXtCPNSnlq96w/ZLN/etYpMRAlzoi2voql0ZpJeSRrTII/MmKg7Yj2MlpLK+cmkUsANXKXctobOqrSbmeIQzJzJcUnMQXbZ12IRQvbsWRJF3Ik06eCU6bzYP4P1gWztcZaD14MSfJCSFISoNeMdQJ8zF3QhhsfHMSXr36UJdtlz412PyJdUGZuxVBpBvjEa2MozwTYvJ26gZ7XaAbkh9Ry0AHBQeVK/fiuo96/EPjrP71R0H6UAFglGsq1ChLXYoIEWXpJ293azfTfMhcW697w4Q+DCZmbcB2k7XpVydPq3WaIVl0KSE61t8kKuFpBd08ejz47jb/csgO5XIaDIAmduDa6dhjkwVTTIW25U9CidiyjpXUGb3oBVF2y9LHSy4SaJMe9e7yGf714DQ5bnsPERFEKA6sedb5mnvOsY6C4BG1nhLNyBR6KMJEwGFisSMcfhDDmW6DvRVzs0sQ2NCpTaGtrxdBIHbfdtpXVyyqVOrcCCQ/x3JYi3v/el+OwI+ZiYnScAYs2d7QA41r2XEKbAmMoCuTkfrUyNrllOkaWQbVxTUQXwQCcJDdMfP5KpYJi/yB6WzP4r5+9G7/6zXtQT7fi7w+MYnSC6JxJjg8UFMu1BvaMN3DPw2P4zY/uwd9/eyumxqbQ2t0jVT/Ps4UHz2swTmYipIoWoKbVJ13rpmvXa0Dn/1dnwIg+A+ND1DRJrnE47rLCn6oncS7UrlTE6TKbyWLP9l3YunMM63aWMTQTw9kvPRmlmQJXRWxVTG1f3exELjuGaoUcNg2gKJQ4DnvsjqkdDU2mRFxLu0v2jHEGTm1xP/Is2izZgJw0G6ZgFupikDAQBSYOZIjzdTfraKFwppDv6MT06CDu+e0v8NTfbsP4eB07RgJs2zWNYlHolmzrTNTY7aPoH6zggjddiE9+/d+xcmU3Zgb7US2XnPYG0VcT6YzDBsjYQ6VrlU3iEhfrDWunydFWOQGNozIzhmXHHY/O445Ed7GOw+clUCApXwqMceB7f/VxxkEeluWrWDJHzt2BUSOgP5LK6G4DbrjHxzeur2FOk6x8CVxITAFpcRMF10SO+L5wq0sBjxG6oyVmCgTQLou0WZhdQPxCBfVa8LSDMZqxJWyWKEonR7EzlALVib0RslH41zUIUyegSqMn0lRR8TMnh07rnKp+pSnzmMgSUqVJc6ET+KgRFZfBogq4NE8MA206y2ktbHi8JAUf5ZiJbEYxAeZq6TGdb+HKBfjWddtx5wN7kEkS40rOOQodsz/0vckicOCCAG8+KcAjj9OYjRsUdM9yffPjB/T14ZzRcstxJ7zmI63Aa/+pY+w/9cH9H70sRbP6ROeoUfCO+Lcr1YqBa6TXocGFf0xakhYDXfCgv8iWl9vm4Xw+RESHRjPGZeff1AeO5HI9v4ZsWx7f+/GjvIjbW0Ue2JINWuCmwid0NxI3kYBhp8cBX58w1iVUkJd9lqnDaSMD45N1nstfdcVxKE1MIMZPgtDBTGDHfA6ERiF/89g8slGbIZIB5ZgZYVgKm5HJKFL/pkoEmB3bwhV6b98c3HXPDmzeMslt6IZat1K7drIY4Gtfej3q1UnUqhVROHbBnI7V5nIOLRTOx/VvwyDI9ZOWIC8HerrVaEcMnuQYidZXr1U4MSsMjiLZ9PHvV7wK9z3yRdbuv+PRIWzcNsMJGiHOK7UGSqUKsxl2DDdx7a+ewLU/uAU7NuxGri2HVC7PnOLQ2CjEnMRi0sK0IGIJnTE7JGE00KUDXGi7nI43Id0nHtdEsC6cLEpAlssilQ4zYLRdL5a2NIaq4+6/3Y5akMaNt27CKS85AysPXYpCsYwGOdFV6/ws0BvVOZgT6pzQ702BhkRkfMPkWFaqyUnbM2XPkAhXiZ6C4+Doxu+oZuagZ4lvU4C4ZJKVIFfLGFEEic5ls255G/q5RKoFmVwLtqx9Ajf/5BpsfvRplOtJptsND8/wGIzem0ZLpVINGzYMItPZhyu+8kG87YqLkc00MTk8yokOydhSpKcKkZNZG7PpsycS0toZ0/m1uAOSZDNhRoxR0oRfr+OoN74BU7PAKYs8ND0J5nNagVseaWB4BDhnTRMLOoC2fIK7em51a5ChjkAm6WNbfx3//sMmkpV1QGEvAqI0quRtyHUPPU84qJmxFI94bIwigGHbG8IKWejFIaLXxkrakre2OmNXBHxqyaX5TdhalPFnFD0X7lv8+bUad16c46Kyn9xJGyYp0n2R/Ua6T7ZmQlnisDoXxoIcj1mZy9vqOjWKL40DcllxLVSac+ABlVIJVR9458fvZLohgQLFlj08PK7+WbNFdt/xWR9vPsNDtgysXwtkUqwNEGsi3rJkpXdYEA9ePN1zzlGdy5e3OJnJf8LXfpMASIsxDJfU3rWqIzobtaE6i/UwiCRMGgTMFEqdGnLcqjKmLyk+IAKGDtvXLAAUzhFD2d4GauUCunpacO+j/fj7bVvQ2ppBJkOSnaICKB7veg46a2dqiwIGKWBKrKBzk+pbVPSMOWAUJbPQ9ck9EzsGy3jJGYtx8QVLMDw0iRRtrApwYrqSaggIqE7pZ6yspydnYxRVpHMqfFpVO1Aaf8k2ehFjaVQmUZrajXQmi2S2Db++dh1n3DMFohvFkaKAumcGRxy1Cu+59DSM79kpLX3H99eHWJM2lxTQxk7Xg5TjksR3l8ATVh8aVJUqKEBpuR8UDIEGStPTKA7sxSmnHYibbvkYPvm5V6J/0sd9T47CD+JIpxI8ky7Xanwd58zrxFPrRvEfn78R99/+DI83WjrbuWVsnZDIQtJuDGktlJAihxRzpbBNizutGlSs4lRKFWkWOLCltWWdep52rtSEioO0jmfEp8JGXloZ+T4yLS3Y+uxzeOq+h1Asx3H3/btwwZsvRmdXO8oz05gtVlT6SKo8rspUL4LBsgqKM/EeqcCiGvH27AlI024EjxYc8Eu7Eyb+Y0pwVgHrc0Zz70wqhRSZFbCcr44VFNkuzQfVrgg8ZNs7mYXw8F9vwo0/ug7je4bQ1dWOUrGG6Qmq8mVUlUomMDlewJYdUzjytFNx5Xc/jDNeegwK02OYnpiWcSHfB9LET4ZtZU5kpNK2LoclzqZfL7c8hlphAkuPPR75Iw9FZ6WB1XPimK6KsUyxEuBXdwQ4Yw2wrKOGRfOy2gXat/qnR5OEgJJJH5/5UQxjkyPIFNchoFGFSitL10GrfjdSMdEc60iExYDzY3CBUql+/IwYPiUclYVAOMFl2L01dlD4xuEsX4yz/nsCwF0jejtu9yt2gD0jdK/ihMCEDyIJtDZYaG8zWrAdhmgRhKMyh8eKfN+YJjJWUiyVyKMi2yoxuVKqoDBVQHGmhNZ8EluG6vj01x9SsLIws0RRMvxs2foDFCoelvQGeMMpPp56wkdxhgXAvFrNj3f3xubM7cMR00H7kT1Hv7gl4pj1T/fabxIA5knbTdbNhxeOFQ4aRKJMJpt/iyuebnp2o5mPHtqGGujOkPHsBmezUGrBOTqRvre2zK1V76PBgSTd1orv/fRhXsCtLVmdK8tmSgmJJePigqctYBJ1YRGZiIywgv+49a92w/R1bnvzr0s1XK36mCw08PmPnYa+zgCVcs253cleZjoHNF5VXq4q5knrXw1eHEbWzFZYIDl0nnNo73CkQSIspaldqJZG0dnVjZ17qrjplq3IZFIoFCp8zoQJIJXAD3zoIhx6+DxMjo9FdO8jbUmnV6D3l1rtnCgoanyfjVQ2A1EJlMSJpWL9Juq1Kgr9w1gyN4fv/fS9+PUNVyDZ1Ymb7x/C8FgV2YxUnNUa/XwdvT1ZNIIEvvudB/C1q/6K2UId3X3dPF9lN0e32UoQlwSxhkZjHH5jAvFYhSsKB2WQA5SKzJX95sVAL9GbiIpQcR1DQdP87XUNaE/SKVeKDKywBoz3zuA8P0A2n8fjt9+GPRufw8xMAxu3TOLI00/nGQUxBQTDKkGA/AtoU6ZcVtQaNcEMD1e6YYrkZ2QCAcjYOEjMdSxZkDGSAcYkUXGy0kbppGdXK1T2LiCKH4sDGWjSAKKaXChGgNcpJcTJHNp7ejE9Nobrvvsb3PjzG5lu29fXiUq5yiBYGnVQ94zm8Rs3DWFwtIGL3/FqfPBz78SyZb2YHB5CtVzWyY2HRDKDZDIjyHlNRGULCE2pRPfADpM6JgEOf+PrWbL2mD5KM4FKDejKA3940MdsycORCxtYNifFc3IHvYi8CJrR3gL8/UHg5od9tBefBLyGmPXozJ9GZQQm5jGhoVFt3+CELfTCsE6eVP3aS3M3UsV2VC/BhKnov401Y8ZKNpOPSiHbMyl7pZsP7MOmsBd1o5o18s9QwTFtp1vF75wrFaAoCUKIDzCjqWiy7Y6d/0M7VDridfdHe7j0G4xVCQJUC2VUChVUSjXeH6jjRFiFvoXt+MWfNuGm23eLh0dMx5DRxF2vEd0Loj2+7SVA3mvg6Sd9pFMWh2KJRcu9TDPmtyQWHyRozH/S136TADifec2OpZrVwG5BQysSq5pJ+tKFNtdqCgOYdQ4k0Ih6lTxwOhnXWbsZssgsXltzBiLkZ4Q0+KuoVSro7G7DXQ/uxT33b0N7W4Z90OktDYAjBkFyPoyM102Qef688+sDTMI21CmgbgC3iEnlTW+n0zUQBPze0TIWzW3Bh999AsaGx5AiWmAUB6FOhM4+OFKREJCHqWb2QGq1Lb+vBkkOJGgfH244FECmhzby73X3zcfv/7wVu/pn+UGiCoiOebZYZ1bA5z97CZq1ous0yAxQ5sghXVGNxhlNJy1oEmqxBET3QA1EogpI6P6mX0VxeAjN0jTe84Hz8dfbP49TzzsBD6wdw5Zts0gnST6WlMHo/epY0JfF4kWduPOO7fjQe/6EW2/agp4Ffci3t6PRUDtUniHJv2NJGns00axS4B8H/IoAsxPiAmnqfNbFYftbXZemuCbQC5VsZnljAfiJnDHRKKXNbMJB0skK7ZWJIRFueXottIKndDWdSePR225B/6bnkEhkMD5Zgh9LY5qMzhXpTC8SDCrOFsSwSKtbkdpUhTjThVfpXa7kVFZVulEhYNO6bcbikMJMmDpk7UsdH3tuOWGhNZcgJ0l5vkK3WAOAUhAnL3mtbGMSLEggKJ1rQWt3Nx5/eD2+/skf4cn7nsGi+d3o7sijVKiiUiUFzABZSkCLdTy1dgCZ9j68/aNvx+vfdgESXg0TtEZszVEiQFLL7HXgOGphOciBjbpdCVRnp7H06KPRfcwhaCk2cEBfHJMlauUD/ZMBfncvcOiiJlZ1NTB/jvDXo4GFgZ465yOa3tV/SiIe7EKiMYB4RjX+2XUziWqD5upkgCPYCDbLY7EbM5PSa2/Jk1Wx2sbnPUb5/ZYsCgo/PEcXlHn0pKqIEeqym4vr/W/6tPbCzw2nPnL/ZS+zpEE+lzEYVrVrx0pku+V5oP1N1ldYflgSYGA/2/ujNEWzezcwtzwDMVQLRcyMjqM4PcvLLZWiJMqorHIjUu0t+Mw3H0Wp4nMSavYtITBU1x2A6bKHJXM8XHhSgHVPNVCYFJfNRg1o70Bu3sLmvInZ9rmHvfgXGdUF+KdLBPaLBICaujoBkkqG+e5S1ZCSlLh7RTJHXarNRtgyF152KEBDL5lLKiJe53yy8MweNFyE0tZUYx23MM00hBD4NQ5E3OZM5vCN793Dy6Ell2aBnLg+JCHiWCgwdMw0z6R3NNVAUTiUyp/ANwzEotYhGf3wQ2OCs5JYULG8d6KGt7/+UJx4RCfGx2d4ROLXJXBrGq5dBJWWVZ95o6aJ/r7Z6UpbnoK6aQiYxLBVinK9ZYZdr81iYuA5ZLM5NL0W/OhHjyCTyzhxGsq2dw3M4NiTDsS/X/4SjLNjIFWh8pms9sdKYxE6nYICmfKn103AjEZ3pE2GMnwflVIBlcFRnHXWYbjz9s/i8o9fgk2DDTz29DANBpFJkxiPj0atjnzaw+qV3RjYW8SH3/d3XP2Nh9HwsuhbMAd+k6h4hHonpTWhYMUTRDFKwK+NoVbYDt+fARm8y7ESaI26HCKtSxuao2VFWhaubtL8RtrmmvSYtTUD8QyIGYIgSbdA5u2mvEdvErEJ5g1b7hX1qdKZDJ6653ZsfPhutGQzHHKL5RofA4v0cEIi4yH6XGovyzHzE6G0K9OFpwpUjlFyg7Dr5ZI0A2+ytoONp8RN0QFWuT1tTomSFIo+g+nFWyIk3SCm+NKIL0Xuf0JpJP47jU6YatfVjWYshd/89O/49ud/jcL4DA49eAE6WjKoVerc8SAHTTJqGhmdxo7dE1hz7DH44Bfej5PPPhalyTHMTJGUtpTopBuQTJAErQRcnlWHpb+MX+p1nPiWV2OiCBzRK4kJ6Shls8CfHm6gOFvHAd11rJpL4D0Bn+EfVP9kDvSHe308ur2C1sbToqKpgGJi8hTKDaxclMGi3jiGRkqyBpUtwsmZjWa0chb7Znl/q1ekQygdTtkHbY+TPdHRUW1/s3umgdu+b5orHIBZxCiMby4HcEtHfHQdziqCd+IkwY5PcSXmzmpZErfyHY5BmQlsRmWJa/hMRcXEYtR7LZVQGqfnU6zSSQ2QuihNwn2QQiLjJ2Rfb23P4LH1I/jJL9fxfUrGfE4Cwo5cFMjqYbYMvPa0GOKNBrY81+QxAL2x73vd8xfgOD+ZPrMy/6xFp+FuQ2H+U732iwSAXrw0HGBDAidVmGY7SoApMfgwTIBUb9xWNF15l+GFSHt9Wwcwc/NXTRIYWOgAQ8o91YrG+ahze4rWPhnKNNDZ04mb79yFu+/fifb2HHJZeoht05cOhWMwPM/4hvZ4Qu3yAxHK2Su/P7TINXVD3lDjHiZnG0xY/cZnzwUqVKU2OKhL+y+Kn5DPdLM5BuZIJW7JgnUK7AnnYMOZtG38Ie6Crj9RA4tT2zEzsgV9c+di3XMl3HbzJraknSlUGLFNAXXjtllc8aELcdzRizAzU5J2tunks38BNVUpsZPNQdqyMue2xIWTL9pdWXmvium9g+jMJ/Ct774LP/71FWi2dOP+x4ZQKgq6nx5savcnPR8rFrejvS2HH3z/cVx26Y3YuKWM+cvmI5NNo07G7cq75tl0jJDjOSCooDazHfXKgAYpNpzQylbuo81fJdDJfbMRi7VS7Xq7c3JGOcLFN6YUO71ZtkPXmCVOtXPEC13Wi1hWhw6DtMFRsKdfy+Zz2L7+KWx+/B7+OUrEbDpBa5DxD8wMEJyBbXYyllG0uSV6om8s7WXxao4kH+LzoEcqfxssR0cdpiLIq06FnijQkXQ0c2nMvEpfJjxlIztO/pJkBavgPaYN+kik0+ia14fdeybw5c/8Gtf99DbM6cri0IPms/9BuUgyz03u/NChbts+jMGJCs66+BV420cuxZKl8zE9NoJyqSQ4AC+OZFIEZZz8r47/aoUZLDpoNeaedASCqSYOmhfn6pC69MOzAe54qokF3R4O7AuwfG7SMd+i8UDoc+Kc+Z83J5FtboVXH0WMgIkU/OMJlKsBjl7Vgd9//Uz85eqzcflrVqA0XWB3v3Q2o2wR7RQ6ymXofyD7mM36tUkTGd0Zz5+fae5EhiNQpw9gSHvX/jelwH8c3twOah4dDBCVIonBokx/1mRD968wNw67uNIdCm3QNXVw2gauGONkQmiIqFRQnZ5CrVjgQEdFD8l11+rA6HgVGWIXVOnZSPCaY4nupo+2vnZ852fPiuNgKsZdHGNWRbsAxOSeKAQ4YrmH0w4DNm0BZqeIkSOMgHxLbGFnh3/IRKy3L/uSw2jh/NO99osEIEn62jIodXrk8hAYklVtYh1YxHzjZeHw77jhO+0l2sLX97cNTXTntV6zuaRx4Q2F7gByGqB182IzjloZzUaVObdBtg3f+t4jvOHlM0lkUvSQRypZU17Vil8kd8O2rh2yyATLz7LetT4gdn6MrGaB8QA7hys45vC5+Mj7Tsbe3f3sn25Pmym7RV9Mv2GvBOuICCWP/tsCrnvs1SbUKFHcirOhN3UrkmlMDj2FenkCcxYuxjW/2YjxsRIHm1KF8BExFMp1jJWAz3zq1UwhJG6+VIthpWUgxQaJAGnyZm1mZlPo8U5PTqM0OYM3vOl03HzTVTj9Zcfh3ieGsLO/iHwmxdeKjIqoM7NobgbLl3fh7vsG8PZ33IjfXr8JvYvmomtuG1+7pqLtWVPdSyGRboEXr6M0tQnlqY1oNouIJdJSLbsRknT8DLAonSUFjaolNT1+ZlDEeAXqe+sKYxaAY6REGBikVEhASX5DobFKZaz3g7sfUim7PME2SAfk8pDJt2F2egL1mTFMTs4qBkCSFKKczs6UhFJGx8iYgHDjlTGAJsFGf9XPNlyKtOwFxGibOMcOazNbba9Vnz1T9G1KBrk9q+9lgEF73sSWWkJCQEBL0HjE3N9Mm4LGbj5a2lrR2tWJ2255Gp/4wDV45J51OHjNPKxe1cebX7FYYcGibD7FI4KNmwfRbO3GhZf9C8593YXMP58eH2NBLzpWGp2kUjkGCwq33kOlUMQxF70Es/UYVuWayKbAmv/5DPDARh8jszEs6Apw2ELyAEigrtS6KJ6O1CU7MsDv7/WwfkcJ7cW1QJrWmyD7qcNDbIKjDupDR0uC1++Vlx6CP3/7NBy/Mo/hAbIA14CviZfj2u/zYfJ/1h00czF3fe1eRX7HBVhL9nSEILgW+bclFfwe9rd1HpTS7IC8ToJbHwozQeOkwA3bFeyn+BGHQ9D2Pye6YbfJGAW8LmtVVKdnUS8WeLxJzBjCftDvjY2VWZ74S5evwZ0/OxuffNdhXFAZS4wOqaU1g60DNfzoFxt4/RGLh3G8YXvTdUDE0yiGV50SQ73YwN5+UYLUy57um+cv8v1g5XDHW7tx+pX/dLoA+0UCQC8rPDkQ0kasXvLyEBA6mv4IAEWQqZqBMnBJFpHM76mAs81J5mMSWOW9rA1pyFpWx1M0ML1CRSqzerWnQKVS/SrL8fbMacff7tiMW++SLkAmnQyFKFXdyh5EEwkyaVzL3OlnqI1HrWWmbZkMsuKkWB6X2o0NqRDJk354uo4PvftFOPm4PoyOTiDNyBVzNgwR31aliUWosRxEqUbENXS+ZziFaIvMyQUrv5zPg65bDRN7H0M+nUC12Yrvfv8JzOvLC0e+GTArYOuuaaw5fBXe+IYTMb13gIOBPeACSFSjGYT8c8NE0ElXK1VM7hnDYYcux7XXfRSf/MK/sPf5k89OcJZP/vJUIdLvksPXYWt6MDvr4+OfuAef/+KDKDXTWLhiHnwSCmnQeIECv2RjKQKGpRKozOzEzOBjaJSHGIwpM2Jzhgs1KIwhYRKoBJzj2b8yKmTWqjusukQaEt93bfOQIy9yydbeFWqezDyNe29zdNFU599Wapi0ycMEkzEmiRSfV6FQ0hm06q/zdayF1T3HbJtPhLNr17pnJTbFh0S0NyR4a+eCN+qQdSN5hEobq8AWizdR9U4dAHbpbKDhU+fJ6G3hGmPgISVMPOoheeOyKDRSksY0VMJlyMiGEp7uvh5U6jH819V/x9eu/AWmx6ZxyCFLMLevA40ajX+INRNDNp3EzFQRO/aMY/4hh+HV73knjn7RiaiUiijNzGgCl0Q8kebxD+0P+Y4erDj5REwPA6vmxFCsy/NH2vH3Pxugsy2GI5f4WDk/HRKIIsGV4BMkg01yuj+93UNraT28+iS8uLw/dR0ouHd1ZPHzv2zHF//rWV4T1NRbuawVP/v8Cfjq5QchE1Q5eRNTosiM3DFPQstj2SsJnKptdKV/2tiDXm78abRf+j6DkW2yQ2tW2UCGTYq8XEKgrB4aYVpAlxa+4j/YgNtoiAoiNdn2SGXvthkW5JG9z8YClHzTc1abKaA6M8saFKaDQEtvcrKORqWJt71iCW77yYtw+RtWYdn8DP71tcvQ05ZGtaG+I1xE+mid24ZrbtiOQpnWRZz1AYQaaOtbCzvPw9RsgJMOTWBFb4DdOwhozRodXq2BdFtHfFW+3TttNLHisMMmW8w94J/mtX8kAFTIaqCxFr64Y0mVZC1pA6DIBkyVg2yXoiltMqdaaTrZXcETGIRbNrtw/u+Eg1SMx7ENKFYaR1opeiLeRrNYHwmqirMZfOM/7kXTj/PGQ9VwWEFF/N11YzdzGDlGecKkfSYgQWEehC140XKXTVYwEQFGJkkHPsD3vnYREn6BHflkfiwVnfMF4Orf5IW1enSKfLqhU6JC1yZiXywyqeYrIC1k1sSjuW0ijUpxENMj6zFv/hw8+OQ0rv/Dc1i+sB3FYp0rcnqIN26bxLvecxGWr+pGYXJWjk8rRLnuskEIMFLeu9qoYaJ/DCl4+OyX3oRfX/cB9C5bgEefGWLAF41ZmItRryOTCHDA4hbMm9OCX/1mAy69/BasfW4Ki1b1Id+aQa2uSQYHkwSSqRZk8x2olYcwuvteFMefY34/BQAByGvWxbQ1CbbOU07tUc3ilEWQIiZMPK/nRCkiu6rzUbECUH95DfTmpu4EW1jURahWQp2U9zFWiIGiGEjIoCttHSkKmxYSIeVF+VUCMV3vOonr68NkngSy7mwL1ESExY5CKeIoA8Y01GVSEDobunWm0rqh8pqsIgK3xWJmx6vjE0Z/66jJMDdOf4IKqwbqtRn4zRJb7sYpueHjk58hTQ0Cv/YumI/Nm8fwhY//FNf+5O/o7sjhiMMWSyeqRIqQxIJI8JhgbGwaU6UGDjvzbJz/ljejd8ECzE5MoF6pyn1NpFAuVLD0iEOR7O1GutJEd3sMpEVERjEb9gTYPSr68acflMa8nhRr+0ehYHQu9LXWbIC7nvKwYds0cpXnECSy8AIDXwrNj1651hz+47fb8PJL78BDjw4xWLIcAK8/bz6uuuwgZtcIlVlBFZF90TqLUfCeAeXs52QfFQEewoy4+xlBLEr7XsF5phMRkbF2r2itG1HVcXoSWtzQHkKqnY7tY86DDqwoCbuNKHgPVqlifqaIJVUuozwxxdLfzSCBWo17VxKgJ0p46fFd+Ot3TsQ33n8w5nSkmWy8faCE93z4PgzsnWZ5bEtqqSvb0pbAlv4S/nbboBSV5CRIPX9jJdh1CwJmenS0xXDsmjhGBwIM94uqarOBeDzldXT2BssrzZaFbYsOTP2zyQPvHwmAvXQfdnKWRsNz3w65zKKIZZU8Imhsm+tra5xRx1a9m1Rm2M4yoQ1pdVr3SjcsGys4RgFVigSuqvL7dPV24s4Ht+PPf1+Pzs4c68wz/ckohW7+KYut0VA+K1fZ8n2q/PVQdNPXMRvN/kUw270XPUS0EW4ZKOPgA7rx2Y+fhaH+AWFDRDzpLWvmdppiBKQDocdjDyG3HMP2i2EDJFDJg2vXVCyLfUbLT488g3ppAvMXLcb3f/osdu8awdzePKo1+flCoc42old+9k1oVgvqcyA8d0MV09+1Gv2cj+mJGZTGZvGq156Am2/7BC5642lYt3kSu/sLnFglk3EVtmlgXncGa5Z3Ye0zk7j8fXfhp7/ejPY5nZgzrwN+na6vSasSQCiFdEsH4JcwuvMuTPQ/gCAoMb3RgY6U++4qa6uYVfDGOkgmZiTBSxUj3fglHPnIeEoTN9uUmX3iSneZjZs2PwdCXe6s4heqvJkvux0Ljygi8te2XZdLZUWg63Wt+yiQfB3N1bmU1+fHmRSFSaYYZQWsrsZgVKJ7qXERKfpFm8ucbnOXg5qmljiFAC4JPooBUEaLjZScTfI+egv7Pvg8w20UUa+OwqexDCVwzOnXVJRFkZpo7+xEa1cP7r7tSXz54z/B+ic249hDF2L1sh5+eEitko6fkgIKToODY/Bz7TjpolfjyDPP4fFMuTgjCW+9gePOfxEL/yxsEwojnSJJRj+1lRJk4JB5wHFLzS1037hoX6Mu2PX3J4DpHQjqBXgJKRaN0WRJJSVxffPbsGcqwFs/9gDe+6n7MdQ/jWI9wLrnhlEvEwVVALmC4dEPsGeUhYdsHwxn/3Ysspa0yGGjHtlzLHl0eABBQzo3QAnG/2A/tsTO+W+E+6j5cexb7WtibCNEJ1qmXiumJMiy4wk0qzXMjk6iMFXE2GQTe/cWkUQNczqBQqmO0TEPb7toGX7+uSOxZnEOFcaeBvjOj57GKa/4I3554za0dGWtpeUYOXSxUy0J/PZPO/mjhZoassOk2LPniHAFHo49kKy/Agz1U6EhQ7GGj1hHV5wx3o3cUg+fuQr/TK/9IwEQart2LMUkw2ZWoeqV46Xso/JlDXuqJIV+psh9p7EumasA/RQIxQWPseL19zVz5IpGg74tav4c+0BuFdcEqEWUq7Y2fPHrd6BY9lnjmnTjDZRjmTwhc6V6CltiNNNysrcuqZHzFGvgiD68Pqii4BewZfDWwSou+9fj8crzVmJ4cBypTFpazYIki1So+h7OlEePxRItBwKzrT4kjHP1zxuH+RrwUIFHAWN7H0OGBmvJHnzha/ejp13okKSMlkkn0D8wi5NfdDhe+ZrjMTsywUmKof8ZfxAjKl0Ts4NjOGTNfPz22g/gm1e/FdONuKD7A0L3iwQv8fU7cjEctKoL9YaHq77yCD79+UcwWfSwZEUvc6qp+2BdIwIFpVu6kEinMLn3Mezd8GdUC/2Ip4mOlVIqHtfojhIksriy/piLrRrskpjZJif3pM6jGx10ahgUnQddS7buXFtfNj9zLnTbjtIgo3gyDpaN0CHQ4qR1vzhfU3lV+wxSBOQ9PaKjQTRA8SyQIEJMAtv83JqwY7RN3SeTJH1GrO3P3yNBJAsyIS6EqapE0zQ8jsYp+j0Ca4UGH6EYl5thWzdKD8AMtaRb1ESjOoJ6ZS+CoMLKb6TbYJ0SAWDGMWf+PLar/q/v/Anf/9bv0ZkBzj11FZbPb2NGCLfTCQmejKFULGJ4dApdyw/GsedfjPmrDkNxZgxtXXksOO4oDI4GWDI3hkpVVOHGCgE27AYycQ9nrQ7Q0+KmVO5lk6tsOsDmgRge3lBFuroRiJMssbr3qcCPqeFRckdOjblcHN3zO3HD/aO46PJbceGlt+A/f7MFuXyakxK+LFbpa9Ll9sMocM8lAQYilizW0apdN8/+GXYOhGIdWmv/o9LWpXi6FqL4AhmbKTKFxw1KKTQWgHUadC8y50AudBoNzI5PYHxoEv0DMxgZLuCQxXF8/xMH4p6fnIy7f3A8vv/Jgzn5Xrqwgz+b1tR9D+7Giy/+PT70lUdQSXvoXZyTLpwWaLYu6RlpbY/j3sf6se45sp+mEYB00lxNp+uP7ikBNA9Y4qGz1cf0FDA1TtoNlBB7Xr7VS7V3Ib+1sTSNu/+56ICCtHmhv3iMTRWp0Llo1iqSvEa7ihg8KIpYqFMCeOEWprYTmQ6i9DupYpuqfy59fWd6Qu1v2hSbJlgjFrX02eygpp8lXPtQbIcOhmQx4/GMiAF1tOGpp7fjN9c/jkvfcjwqg1NIkrsUM+ok+zYVQObbKzLeBDDoIWcpU9b3F7S4LDw5d/Z9V6EOm/NSBT0+VUNXWxzf/vIFePjc7/KGn07G3bWTwC1tdjbliVSAnJiw0J1Z9UbndGFQVMNYOU4FNPI5JNKoFvZgcmg9+uYegcefGcE11zyMN/3riXh2wziyWanAt+6ewbv//ULcevMTqJTLyGaJTid4h+J4Ge0defz7p16HN7zlTMwU67jn0WEOurm0dDSq1QZScQ9LF7aw0ccf/7wR19+wFcVaEgsWd3GCQgAg6yrQxkee8ZRsTA5vxfiuJ1CvjDPan6xpuRsS3cEtyeNNQKtvNexRsWZOJqi9WNPZosyAw+RMgpyYk1i7kz6fxy/0TtwGFhqU0PRkph0FxvHYKU5iUaT7QIBL+X1HM4z4WlgvmL/E+IU4pmeKgkzXsQoll7VqVfwTmE1DeAQSUbGN0pJbUZKLjP3lzps7pDMSYm1j13gzNg130ijQ8XtJ1UXdHj6qiMGRvKv2DKT1xevAqKJCyzPwqTxjYvxVRqPcDy/ZimRmLjwvpfNlUfJr1GNoaWlFNpfHE0/sxsZnf4Jzzz8GL3n58Vi0sBNPPD2IkYmC89qgt6duE3U7Fhz6IsTS3Zi/OIVSKosUSV63xlAoAN2tAZ54jvA2MSxuB45bFvY75OjCf9B1b00EuO+ZOMYHdyFTG4PX0hlJ6qSwsEAqSUTcKUn2ze9CuVzHhsEa8q0t4oBpojqCGNbOY9TwzECiEsm4cxLt6jjJZm2109LhGZMJQtn+iH9c5EReIV6E1oIWU6znb9LYtA7UxtuSCOuEObyBibHJUKIyPY3ZyQLGpypIx+J4xandeMtFi3HuifOQ1GMo1328/IQevPuSCr7wH+sRFEdx38PbcP1NO5Fo78SCFV0qtBbKKMsFtlGrFFlj9QZ+fcM2HH7wEQ5XRQmmnK/4BlAsqNY9zO32sHIB8NQuYHKsgVxX0mvU/Xg27c3t7A2OGetPrz9hzrmPPAxMAVc9b17yP/PaLzoA9ZrtLPtuciaYQihQbllHzGBkHm/SquGc2pTLhE1gg7Nw5s6BN4puJT59hEbH6G0buKk2Nf+sIflVRY10sWWeBWR65uFb/3k3pmaraMmnGRDIOYn+rqFhnfobI3X1odOAxLx0TU7qNsOma0MzMVPIMs6y+iDsGKhg3pw8rv7yyzCxd5sqCpqSG3UgxIaXxwEKgHGVGHHE1YHQ2RMb9z9iwRylEulFk65yIoHpwUdQnt6DhYsX4wfXPIvNz/Rj4bwcKlUxPhqfKiHd3oGrvvBmlCeGMTE8hamhSTRmq3jjG07DX/76Ubzp387Ghu2T2LJzWhTSmOZDDowNzO3O4IAV3XhuwwTe97HbcM2vNiPb1on5CzoFQElJllb9ZAiTa+tilsLOdX/D0Kbb4TcLSGZaVTpVOwSxkEJqNrm8YSnq3wm8KGyPvk/HxXdD+p8h2EouCP+/q86cfLEEHRl7SNLG/GgtI02f3z5fZIIFlGdjAwaSGl3VHhZNVl01T0JNMyUwlIPbqmKONTI4jHhcUfymR8DXQLoPrBFA60VFsqzNLrTbiOSh2UZHqF4mz2qdLnt+ZGWLZbCjwZq3AY9alC2hKpGOiqfzFzklu/pSQZP6GxrTqBV3oFmflA6BuhRSm54AubSJ9/b2IJ5txx9+9wg+9qGf4JnHNuG4wxfiwJVdNHvjZJKOWYS3miiWZpFom4/Vp5+B0VlgeZdYwzI2LBZg/Q4f1ZqHg+YHWDNPpHf3iY/6H/Sck4nOnc8F8Ip7ELDTnyZLRq3k9cd3x1Xe9vuk/UFCUyQt7q6Lo/Bp29w5fOpzSkm43h4BnxoVL1KJO7CettwNDKh/87qw8YHO91WSat9XhEEQ7gnSceD1qWBn29s4yab3FnlIeAQCpXtMOh3lIiYHBrB7yyDGhmZw3vE9uOW/TsT1XzseLztpHmI0viLAM83l60D/dBNHH9KB0cky3nPlQ7j21r3omN+Drq6c4lVjPO5jUyVlFITW2vJMtnQk8Zc7d2Biqo5MivA7IbXX8CWSsHjIJj0csZyuJ1CcBGplem7jXrOJ3pYO78hYOnZSKdPXA1yl7gT/86/9IgEgNpuM9HWaZLQ99Renl9iUKprYqlSNZeKKF2oBCHc2MhtT8xarkHRCL4tYRXeMh21UKaO9GJebv+qwAGTjW9EHrYn29hZs2lrAf37vHrS3kzywOIc5/rVu2sZzlplo6BjIICd6kDQrZfS/bfRaDUkCL4wBnufRrLbRwLM7Crjw3IPwnnechF1bNyNDUla8eYgGgG3aRgE0DTinFOboZlZtGnZBEyQFj3ELMtI68zxSWKticuA+vn/ZzkX42rcfQUc+zhU8XU+qnLfvnsSpZx+PH/7sQzjl5APxxjedgetu+DA+/fnXYbYZx+PPjKLZjCGbTQmboNpAPhPDmhWdDAT66rcex+e//gSmSjksXbUQ6UxSJJcV+EhzxFxbJ0s179lwO3as/RNqxUEkMznWL7CXq3ojwyOpOumKEFhQ2rU0d5bEwFq2wtt3+gx6PUSOQjZ3NyqNAh0drkO/rzRXTjBVDtVZphrIVNXgaUZrQlFSbQsQ0D442gqmCFQuE0Jb1lBvTxeG9u7FtufWI5VJcWIsmBCVnDOkNoMKJRmIOdVCDUCGQ+D5LWdZujYUvW+dNG4hU2A1Lw85RFnaEgitdUybNNeJZgBl2B4HJhQQpJtQeCEGJxZLIeY1US/1o1LYgaZPQMFUKEdM4z9mHwhIsFRN4Iff/zu+87XrgGoJJx23FIvmtiFo+E5gjNd1vYp8T5pVLJf0CL+cOOOTBWDHaBzJWIAzDwzY9MsUa/k5Cac6/PM7h4H1u8vwKgNAKh0Cfx01OQSJRHX6ZQ/Q60rXymSBbXVGgHsGrHMukxZwncGTjpkMtOkQ9hHFQHd/bOwVaj5EwYTumYn+Q489Kp4mzQjxezCjNeH2h+MATu4o4Zqaxa7NwxjcPYmDl+Txm68eixu/cyJOObyTx3f0h5Yca54UAwyON5HKx/HwU6NIxMpYsKwbfXM7mG0guXzEL0ExSy5vtT26GfCoZfOeSdz78KA6roZFV3Q/EIwWsHqRh5hfR7UCFKaom0oAVCQyLWjLtDUXzpTmdi5Z8pbkPwsYMLE/YQBYmleDvYGkZHZtZhOhZ7zbf83pigVzkgxiYo9peiNre7F2vtmB0lvJpmbOf7SgnHKd0aQiC5jXlaPgSHXCambcShJud+u8ufjG9x7BRRcdjeWL2+D7s6g3K6jWjc4VztHEzliMgtgZjbSsVYpVENi6QSgQ0c6PggcFVqY10oaX9FAsN7F9qIwvfeYVeOzxHVi7eRh9c3tRLpccANG9r5t10/vStRB1OZn1q/YCdxh0A9OHXRp8im1wfvLU6s6jWhrB1OAT6Ft+Jp7ZshPX/OoZvPlNR2DDtimnfrZxxwSWHbIGX776cE4WpmdLeHjtCH+fZF3pGpDXeCbpYdWKduZU//5P2/G3m3ej4SWwcPl8rljE9pTEc+Q+ZltyCGIxjOxci+FtjyPwS0im86LcqKI8fL0t+Mntkw3AKUdKdcfyCDqrdWvArpcORWx0w7Nvul+8kYbzR1PH4/WUVHlWhwXRTooBuUyjn+VTpV3JIEu6txq0re1vwdi1eG0nl4dFXBmn6xyoOrqS+Nh7fohEJoNkJolayfQWQpMYJnVylSptfEoS+Hgc51z1ARxanz9IjWckABlAMUZJFp+fivhIKwIeS/CGSZZjEWinxRJ4OSM5LueMqAm4Vb9SrMURT5K2QgnV2a1opLuRysxhe1ixn+WzANn35XI55PJ5bN8+iau/9juccPLhOOWMY9HV2Y4NmwYxNjXLHhvd89uR6usC+n1050X3vz0LPLkjwETBQ1euiROWK5Ay8rLmOd3SZKqJJ3fGMTYyjHh9BrFcTtecdZfU7lsDuJRs2kVTt0WxcDaIhHRKuEMXIztlqp7NREmFuhybxq6n7RWRwkcNrSgxkuWjuBPy1aXPUZ0BWRBquvPfUgAXJV2yGgukQ2rdTQr2spcZ+E7Fhmj0SaOochXDQyXMzjZw3CHU0l+CC89YiBzReXnPEXAevR1p80/MNOF7cWTbk/jdjf346c/XIZetoVaThJLGXlboxdkfXTrH1GHhNauKoxwDtOVPv3P3g/248CWLpQNAe54qWBrkid6GcABL5iXQniM2SQyliQY6elMEBAy8hJfPdQQHzI7Hjpqz+PwRLH1uD+5xtK3/sdd+kQAQYYmWutnzMDKZW/rmKa+tadXNtzYhLRpBscvmTYGYtxNut0r1Yg+hzGR1DuUAdsaBV/VBGXC6dprrMNB8ti6zdQesYXlbEjBJ8meRKt3IuIdPXXUjfvfLtzLfPEM8Zgoa3OpTGiH5i7rNVSo8anfLrE802ennTWCGAV/qsSvgJzk3DhQyDsTQRBXtLUn8/L/eilPP+SaKMwVk8xnUarV9xC/MgY5fmmA4oJaGPEdNkwOUn6dsmzuFGrhYyY+qSSCZacHM6AbkOhZh6aqD8as/b8ApL1qMuX2tGBuvOqOSweGZCJ0OzJigf1WV6jh/bh5d7Rk8+PAArrt+G4bHA/TN60EiFePzoGqcZD+pSiTAYzKbx9TIVux+7n6UZ4aQzuSBJLmESZXJFZ5m+iyw4qpYmRtKsFG/A+Pfu4mRyuSqWQtvKCyValMApZwqqM+B9PgiU5fKkNbWRY/a5gZuPVLiJxszVdI0VtGElfcVmbmKX0XYyZL9TscJclNRrdVQqfno6EjjS5/6Np599Alc9a3P4le/uBk7p0eQTotiosQKwyHwE8YYF5nMRsv38D8llsiTyetPXRl9M6zRNSMByJQObawi5+buhyXA2l0TEGwI+BURHEuArXCOmArxgk9wFUjSzaXaBNLZPqSz87lCjwcCnjMqWlt7B3w/jwfu3YD1z+zCiS86CitWLEd+ogXPrN2JBUcvxVjZQ1faRyYRQ6lCeB1gy94ANd/Dyj4fS3skOBl0xHZ7wY1I1fjAbg+NyQGkWM1MCgtLk0PwsiacxoTgLUQ2MK5fFVvCY7mIKp+pccq+pokCjQPseipzJ0T/62cqaJj3FOooGTPKxpmUwBog1QX5fYva8FxDMy+ZmRsFVVUKdRTE+CN4jNuhb48MFjA+WcORqzrxnjcswmvPnYs0BXtt9Sf052bKAUZmfNT8GFLpJJ5cP4Yf/3oD7ntwF1pa4txN5REIr0MZrzDuITCZ6lA6mbUtNLEQEKyPVDaOex7aiXL5eBZsK9VpBBquXblXhAMI0N0Ww/yuGLaPBagUmqhVOcH36ghyuTasnED8hHp+yeaVW386sBUKJvgffO0fIwB5bLTPpKAgs/Y1gJdl0KwPzWKRonqlUpI2zBFEaiguYWh3536lQjncRtKFy0A7brmJJa3GPnmpyEsoiRq25puNCouXkOwpJQjdc3vwx7+uxfV/egI9Pa082+O5otkDc1uXgH2RJCWipEYtSpqB04IXUTSl6emOQIueft+CidGF6Oc37ypg8aIO/PJHb0ZhYhANssHljTY0B4kaboQzZ20DKzzWugD2UIfta31g+Nwl+ZB5pATmkR33I5UoIN+1GN/+4dNMCaxSdZAi8Z44WyeTq142nUAuSzxxqh7q6OlM4YAVXRgcquLKzz2Cq7+3Cc14K5at6kMiTR2PQDzeeXYcR0tnN+302PL437D54d+jXhpDOtcqYiuqaW9IJAHbqTiSRRQGtkllpKK9odiNzqfD175sEAeOVLqmXMrQZ14qXFVVs0RLBXPk2KSzxX/o/Ot1HQFo5WT0S8F+uZa7dWLc2rXxkTrdUfdq65YBXPqmT+Mv1/4F7/rgu/G2S89x33d4AZ3nynw9Qq9Vu9ZwvSv2g0cWNvKgrpl0VWguL8+kSrzqz3Oya/NtC0buoYlQAnk0pdbJOn+2sZhNOsJzNwCd4CF4nsydpTRXc5XCbhSmNgD+DOKpDGJxEUeSgMepNHrmzEO9kcQtNz6AG6/7G+qFGSxfuQLzlnRhZBrobTMxH7LyBfon6L8DHDyPnkWpjiMQSW2fg9XlhiY97Bz3ES8OIUamUXZVDTJj/STF4LjRm4WdfSx8Vas/Av50Ns76HIeCTqETqOFzRL1U2+9yYzXGqztoROLZeSE40yBzBn3ey+jDun5sBCETCBsxyHGQPwNRdicmylj/3DBasgl88X2H4J5fHIc3nT+P9ykK/Lznxz0QU3XXuI890x4qqQTW7y3jY195DJe+7w48/PAudLVLuOfkm02GQkMrsS3x9Dm3ZzAcadrFp45US2sSW/aQONQM0knZXx3xym4X76dkMORhxXxy2PTYFKhSkASrUUc82+LlgjS6a4l5re1FAqf8z48B9osOQPhi0AUHlLAJaw+AclZtMzGFtUjbSzJZWaDUJrf2rbAAqCWmVrv2+/rgCQjKMt2w08D1uYL5LOi6liZ3HsjPvYoY0X48aeNmOrtw1Rd+jxefcTBaclneMhp+TbzDbcOzc3CzdpISbbLnuTkeSlWu4CjXMjXsSTgOMScwShae3TaDs05dia984VV4zxV/wNIVS1lYg0Fn3DkJlQJtnOFGLaaUqAHeBSzrPjPqV1Cz1vLmoMDHkUKzUUL/hjtw8CmXYPfOEr7x3Sfw4hcv40qV6IJZMlV33gJyDosJAV1q4Ac/2YDHHh1BS2sLVh68gLsGDeqYEAgsSa3CJiOkiXfZv/kxrvr9WgmpLFGASC1OZ8pqPWepmmuRGpbBAEJmMW2Su6YOaVmNUZ50k5TYLgqKFOBIbIYc36KJFNPTGHqhs2sd8TBbJSHxnUWWlOvPQE0FMLrPVU41f3YEZGeB02hfEi2l/ZpKpTCwdwpvf/OnMTW8B1d88kP46GcvxEMP78buHYNMgZPgbbx8TQQVpe8kVJXWZUqF9OMczCPVI4/QIv7ysi4NAxHOt+XSSvIRzo4tR1fXe9JpsBGL3gPuMuj6jzITrJ3OXgs6HqFzEoBmGn5zFoWJZ5HK9iLTuhTJdAsLRpENr+B1mkimskin05gYm8JtN9yCeQsX4qQL3oD1EwH6FoP55YTdGZ/2MTIBJPwGS//auOL5L/oKeQX0T3nccfOKE0Au7KQY5sewPvw7qkzK91Q3IZHupatI+5c8bKyEqnuR5EDCKBFWClcUuomFeCjpBqo+hdo289jFV5lnJ+5Et5TGNHa/FAOlqpzPP0cTeHI0TRXLkoRPGA20ZqgIKhab2LN9FK2JOq5690G47OLl6M7LMdUalCCQcZjHDKmRmQCzNY94ltg11MS1v1uPv/99Cys2trcJkJQ0H0TeNy5FgI2LXEIEYTypgqodowlcCdOKMBwBiuUqHntyGAcd0MmJI2HBGGttyZY9fQGwaI7H1tCBH0e50ES6lXRIgGTa83J53yvNdqBj/nxgEP/jr/0iAaDGfTKiVsYViQZ2afUbr19uqmxI6qZmvuwOFKL67LrZGfXE7HA9ja+M/qcKnB8wawNH6XDSGtPHWWmKIdxLwGMxdggkWVHrXHT0dGPTpmfxre/ejM994kJucecyPoosTmKGHqL7T0HOsKSyyYdtYwF4i6Umb5BKM7NsPNy0ZQOgBV2tBnhmxywuf+tx2Lh1GD+45mEsWrwQlVJZwWTys4yGpvlgvS7ysm6jtZm3bPJ0jLQxyHgkEjlVSEnQzpIEkKf77Og2TA9vxlHHHINtG9fj2mufw0EHz2GEM2ETWZCJZ5MB6hXggfunsH7TOAIvg6UHLOBzqumcnwI/fXY6nUU6n8XIwFZsefxWzIztQirbimS+nTsI7JTHyZQGVq1cBUwpxyqJlGwUsjnIGrEE0JIiA23x+qBkkQyUlJ1h5lLCkdeNXRMokTRVkymuohS8Z8mmVmi8QVuL0jEtKEg0kUq5AAEAAElEQVTJnDnsMihQj5OucCMWLr9RwdQ0KAFMTU4hqFXw7R9+Bm96yxkYngB+8dO/ozw9g1xXRwS0JccmfgMefMN7qOMlJ2Y8sWGBdJmfagUu9DRVxjRPDQ4w9X2rfe2iiVhhSCt1mgLaOrY2rV0TARsq/U/ZLq77Z1LG8hsisdwQTrfQwBKIJUj9cBT1ygTS+YVItyyGF2QRNGvw4/LskkhUS2sXawI0CjNItyeRmwbmtHqs/teT97B90Md0MUAu7mNVH/UmTT8hGhxd7wS7p2OoT4ygWS8hlWgJaZYuibdKO6TSmgcG232zMZWODLjzFiZBwlDS506poiHF2SCjel9VU0Kvuuu4UFuejziayLrRmFb8utdqsycS+CN4RgVPM8tAk21Wx6GWeqWJ3XtmkE8E+MBbV+LSVy/BsjmE7JZWvzilUiEETBV9TJU9xDIxjJQauO43O3Djn7dhbGwYrS1xtLUEqFPpzd07WkskBhWKsVk8EKqzr5gIwbQYzoSKLXrmbITGRkAxHw+t3Yu3vG4Ns2e1obvvywOqVQ8rFwHpGD3TcZRnG2ifk2JhIDqHTCu8yVE6t6MBDOB/+rVfJADJFIlvq7VtlPakGzHjVpRHaiIriv1wFZu11gS1T9W7GrNQ0FPmgFU79HLzMD0G43izzCsH6IRseBG+rVRNAnIRCV3RR/ebFa5E+POaAToWL8fVP7gNF7/qJCxZ0MlBgFCu9DDQwpW5t1ELzW+bMl49ftsztCXH4wBKlHTmL7MtBRAmZFYsQZ1AgT52j9fw7c+9HAMDE/jrHbswr68L1UrFVVVCCRIa4D7qXQ4HIAHf5Jbj+wAyQxy9XEMNoGyY5GFi73osXX0oDlizDIODQ3jooX4W6iGUP/Hj6b7Uq2StDLS0tWHe4nlMs6tVqR1OAY3m4tIJau/pYrGWp+7+EwZ3PMOdoUxLp3ZCpZqSe6ggP6NdGcaDR+l0cKqsx+19q/b1JBzTggK9VrO8+UQqOQ1vpFoolbBuPlqJSpFk+v6CtKeNlxUaHZBT8RvGajFNAPW1YDAVcfi5omkKsE0rb7rHbCWtFST/PnPqZEMk1PKHP/dunPvyM3DrAwXcdfu9+MOv/4psR4eCHt08y4lRcbAwpU2dw9PXuPumXWZuq7J+gARoudsaoCPIdu7sqKx18DwVTJ7VUtatmhiSOBvwLQSbWiJAz7QAOOV5t24DnzN15gjnI3xCrfw0AQzIjCuDpl9DZXYr6pVhZFpXIJWdx/1bv1GV8+V7l8ARJy9FujOF1r0NNveaLspztbVf6KWtMR/drbpuXEK2D6SGn3ViENTolxmQJuY//FzERGmTQ7W25i0xtVY8X3dV7BMAamRu4PYngZny5zqgsJw/J4h0b2yztG6hXERHv3TpCn2m7l+078jxiIUwz9IdYDg8T9YSUXGypt9Aku2bheVU9YGdOyfRkmzgiouX4k2vWIrl80hlU1r9rEmhDIrZio/ZCpDOxFGoN/Db323FtX/YgsGhcbS1xNDRRuM+km0Pu2FmkW2YCQPzyjWV87TxnFjG63MV6WhKR5gYBUms3zjGRqMEOkw0RJkinNhIwUedoPm9MbRnfRRqHuJl6vKaABeZQcUxQTdg3jzgMwPA/7AwYGJ/0QFIchNMWofmFkZAFamZrZ0mVYMDpThgl2sCyEw0FucAHbY3pSqx6syCFm3GRnsTLKGBtOhd9ZPdvE3+ClhBh1qlAhqjNyaXQOKj2gbdkm/D4HQHPv253+O6X16GYqmGbCaBWqEmQU5FK2SD1AdUwVZhKW5zf5s/Ky2Mr4s4HjpQmQKMiBdNWfzwWIVVCX989SU4/YLvYNuuSfR2daBULkm2zA+lOtXJWenJyUfzzJNzG6s4BUxkmAl+8KIDNP39RDKDyZGdqNVm2W533sI56O3txNRUkeVZ6ecJkEaCQNlcirEXLAdMAEtGRMv5tHZ28vltevI+bHz0FjQaFWTyreEmyZt+2GKOUnnsFSL/JfDLuEi1FlwnxapUBQ9xAimborwhKdqJ1WicLHv5NvHwMdysrS7ROaSZ3ph0M31Coyn4Ba6yPBlpSCIhHQOJ5Urz4u6LeTVwGsbgVtnj1RjIDLFicVQqFcxbvAiprtX48rcfxpanH8cjd9/E4kfOUY7PS30OnDaGmrdwF406TOKdYBeSAjp3P3TWK/x2wyOEzwy15S2pYXqgjl74XxHmhYFz7XmNzl7FLVHvh6kxajVsOCBJ5qn6DPEcwgax7oF8ECcCySxbSZcm1qGeGUS6bSWS6VY0GuSbQc+PhxUHzUO5DrCKrOKByD5hzzDNw2PoaPExtyM0o/lvL90/qHMwMzEr6EEKrBrYHd7CsinXZtPuteto2BqmIBwVQwq1Jvg+uq6/zsHNL8K6OqoUKL4DslbY3EqLFuu8yDEpmoGKF/kAxgulVL75+c8SrVOSVY575McQR8P3sGdvAZWZIl7/kvn42DsPwsqFednLtTPDyP4AmC0HmCpD8DxJ4Lq/7cH3/2sttu6aRHt7HL3dQhmuczfEgIy0tkVMzBkC0X7LF0ViAKmIeprAhHquIR9VcqiQDk0jyC17xjE2WUZvVxZxshHe577KPaLaLJuLozMfYHIqQLLaRL3aZOOqZjPwUlkkYmkvVR5ZHgOewP/0az9SApSXm/3rpmL/7cxRtE1tevIidEObk2E5BUjDFqg6GxKEKmWkoc2qALUkONBvEqCOF5ymha4CpO9zRk9/i9Kgz0h+OV7ikPsBeQMQqjslXP1GA33zFuLG27bj2t8/jde/5jCMDvvIpposGmKgOlN7s3m6AK5Czrlj6VC2TteIjpmCPwEBqe3OxaZWdTam0Apj52AZa5bl8dsfvxmnn/9NzMwmkckSh55okmoyY/WaXfIIiMa42lyd6a7E1QBVYSoOZBQkMfShgJFEeXYCw9uexpqTzkZxehLpTALzFnQ6cF1g4kbMyZaHkB+uOlm6ZpBvzWPvjg1Yd99NmBzagUxLC5KZDgEpeZFZf3Q2HJkLCqrcVpO1SA15bla49DMR90RNhZz3g/HEI4AT6xDx7zslQKE/8fUwdzy9poIbofVmHujGn9ZKyzpZpvfv8Bh2J6WNaQwFY58wctxhwAiAmsDo6CR+9p0fozg9hrGhvci0dOgxGO5RA6ULuiYJwBksvLgqtSlWxAp7+5oUoApSpDWQTPHsn70C3DMm50yJpVyaEHDmsCyKGOdnl8dWRoUMjy1Un1Qgn45WrBftuN9RPjodpyLKZW1QkBARoUZtBPXRCaRaFiPXuoKxAMlEE0uWzuGqvzNvVS4wVQJGJkXOujcP5DKaa4WoEreG6eeJKTAxA9QKBaURW2cnWpXIfRLqmYjMyPINDaEowIdAU01LTSmR/62f76YBer+YCWQjHAF3SqeGxgeaKEUBvGbOpAkwdw0Z6Jng9jwl5HZ+0aKK9plymX4vg4GhEmrlAk45ohUfeusJOP3YPv4d4fFLJ5OOebYSYKpI+Jc4vDRwx4Oj+N4Pn8GT6/rRkg/QNzfBzz+zoyJaKSTyxPdeLayFiSTPLnfHaC9kQLUmK26kZt0LeQab+3Q7fAYnTk9VMDxSxtyerHShnpfY8dPJ1E4P3R0+Ng0G8DM0rgyQJilowminMD+bjR88k+p+7rS7sfUeBNRa+u8gkf+PXvsJC4BmbUZlCSE31g3YB8EeAURZSi1ANUPHaqvXHi4dW0uLV7Jjo2KZiqCBkETkRJHTqhrHVRxvZvLxtsnYrI/BSLEY6jWZs0fk3tExZz4+fuUN2LV3Grl8FvlskpHDhqS11qcwBAw8LWwFUzkkXXBRRbYZPrWkhPdsL8Em0O+EVTttUNv6y1i9vAe//enbUK9OoV6vI8FVnjysvAE7K9oQVGNBT3gZIaLdJWF8qXXzVnlZPRJk8u3Y9MS9qJcnWWdd/Jol8DFw6P/H3n+Aa3pW5eL4/fW2e58+mbRJrySEhN4iICAYNIKHIiLSBAEROJIEDwhSBGmKSpcWqnQSEggQSCN1UibT657dy9fr/1rrXut538nR63j9z/mdwHg+jNP2/vb7veV51rrXXTqcI0toUlpS49Li4pfG5LoR5HIN/OJ7n8ePv/qPKC8dRmlwWBcEn3sSPqaTn2/+PoZQZEY5CQYbmnmSF3nsKj3xjyMejgosPMigxohoaYttnAhohaPO/G226jC2fz+JasZYNjIWzxEXeo61jKgYOAjcXNmgcxTDa2PsfB+xhJAgNxcSDTbv6wO7H8TK8hJKQyPaF7hFauj6AyHBJFOurlA5WpSLwbwCjgVoBGQjD2ftWzFClEPms2LIE3Xlgr7p/SwLv/NVYryVEJClSJOx1e3zBPtue86duOqbEZ8PC6my54akXbt+dh8SKbPZcEpifxNolndh5chN6DRmMbxmFBObRlGtSuqfFOKy+fXUgKbeFF5PD2sHfVwURwCiAlH+ThCD8moPjcoyiyj7KnJ9IvWGKx8Cf9MMfeJFl7s+8u9tFOgx2mr8ZYFaMgqyWb9+rab+2bV1QqWOJ6J1xL/XX0yNjCSJ04dWsWEohYlRyxOJIQBqd55P4vnPXoPVpRYed+YAvv7BR+DbH3msbv6y8dP0i2uYQP375rqYLSfRSqZww+0LeNnrbsLLX3Mt7rlvH8bHk8jnzS/COC16rXS9TdF4Swsf4+oICmWjMF/b2HxYIWiup66WCclaZoJGVURHiX9yrLv3l20hPxo5iK4d186R/p4Gr8kd2aqr14Es9plEKrEpncVjOoX8RfubfQO44uFVAhwbCIC8TJbFBdjz56WK4zyYUalRB8QgFXZIskmzUzcYTOe+hKKMMG12wdzKNENArVDTlv4Wl+l4XDD/HJIFXWtrC28wKLH5m8BtoggQIxo/zlJfPw7tW8Kf/8WXcPW/vgy1akarX2GRS13hGer8ScZQt/bMoUA3R2EOkJO3zFNc9fl2PkxDrGxzI2u1Gl3ct6eKJ160BZ/+hxfh8hd9EsMTY7r5CRzqCxJ96dmt+OfXS2J/7+MRJxwRljWJkVc71iElUlm0GmXc8PXP45kvexmGBkexsriqC1XoxPUZbSMjc36Z6bdbuOcX1+LuX16PZr2K0oDY9wqCww7TNz7fGBwO94LFi7GjHuLAiPYjs+tptp/ct6PZuHfj/ta+UUpXFN/M1aVRUBD2C4p+cI9v2+Wj/7p22HqzEZVg6I8x2QXqNaUAYUtDBOx8qjTTOAB6dPY5XI4mvzpy4cSubC4fTIX0e7yYkSK2YwQvMyliUceiUvd7d08NVY4ha9ah028jMi4KfBqe7VD+8U8ePGOucEYYDJyBYBkcLP8MLYnqlFCIBZTEv44oGU1pHKGLzpGrDLwodCml3NiZTA6dbhlz+3+MkclTMTD0LNTngOKgdPxALiMENeUW6vEO6/w/BoXHdsWoARF/iAbq1ToKBeMvsFQLPzciAFK3rs8BSRAsvrTBiO7LwNOx4/DPSDQ7GidwbEj0Ra5veJgDkdfrP0Mw7d/cU4X8mCSm52p4yTMm8daXnojRwYzlkpjUzq5FrdXDq35/PZ70qDFs3ZjXn63hW1ps8YBFyz+73EVLCK1J4K57F/HpL96P63+yH4lEFwPDvP/F04PNlp1Tg/l1TXErX0N/VEGlLjzGzZJN3RIutThKWNHoskouLCYztQLLDIOkKG+3mtg3vQRgY0CV/eVME+8rB/vTyu2St2xVuffoKU/0CulcdyyRzE2kCuMZXGUFxcP0OnYKAAv4cTmLPjCxlDCHRoO0K2xEAkuTLStbPNPEYnadMT071xSfKZmpT8xb3Q1J1H88pL3ZTcZBIWVePpe3dC/2BVIJN5FL9amrnc6pWi1MrFuHb/9wJz73xV/hv/3+uZg90kIpn8JqtU0rVidA+WxVf6Jrya2z9Lmyz4Y1GjZyd5N5uXiKKw/JPLH1c6SEcNjBgwfr+J2nbsXfv/sy/MnrPoep9WvYRSa4kLK4ZXXDG93sWY2Q5iWK/50zmRX+Ns8GNiCyGrWQKxaxPLMXX//IB/HU3/s9bN56so4umq02pcv2v1a9iV333oVbfvR9LBzei0J/CYX+ASOoRdHBUXBJhALoWfJgJxvTBP6IDZOd1McCztwl/Xr6rNmTDkPBEI2SfEMKHZu7AeqYxxLadIM0BMl4lFo0hgQ8GymY61s0H+Y9w+NXQRznxQ5jB+a+PR5yLcyIRzdR6YZMweHs52DgxJ9EMyEltLqhD++tAJVbOpzzE1wlcDSD3XwhfLYaS6mUiyqdnO0FYTRkD425tdl5tePy0CXmI5ixjY1zeNT2rAWEy2F3/wDR88JulYVZJ5g9uZthgNQMBOFG0OgJ7F/BeF9G8d5ClvG/qVwCc8ue3dHFQH+Mr+D7f7w1Ft17NoGExBe32igWrZCxPA6mgFmjopwIL8zs/Ov59Y7Wr5mjWUoHiNRuZlfu10XuE6dK+4grTvYLxZWn8YVT4TAK/UQOHangJc9agw/8+al6npqB8xNthCQCiktfFyeuz6uzqSJ4Bq1KGuOh+Q6q7SQyxTS2PbCKz37+Htxww240Ww0MDjPOmTkY1mjYtZRGxD+XSv3CaMTOuPIc/O/MSM3WmyjptWeOr+Yt4Zbw8qhosdzRIlTTKVNJLKzU4qfafmt+KHIP2fkc7AOa9QaSyKFTE7Qi+qZ0pptQeWXHbpKH8XXMkABTtnb4eVYYzeMqwyZpMi6X9BlhS/TV6kDmMJC8dINyMhgXC5+1OdnLF2/OXo0sZhwCX8j96/U2CYxUSnRo5etxrvL7Jpr1CtKZUhSJqdLACbz1iq/ikkceh8nRombS55pMxdOPa4sdOzUNRLbCxH62zgDNJEXnWYzJdZ6bohnWJYR0RC1A2shkU6hUO9hzpImX/bfzMTu/iP9+1TexdvMGM1Fy2JCwIHmNzlrnKyAj0Sg2zLX9D9Qd8/jlz0LaqyzP4Esf+gA2b92K0887CwOjo+i2e6jXqpg+fAg777oPMwd3IZPPoX9kVImbhL2tU/UiLaAi1nPq/UBSW1hAvYiz4/fuWKt/ZzTbPNQ3sdCZ+mJgiyNjZ13O5bNyn1E6oc8/t8sIjbmv103Y4L6HRYE67L6Me2IaenUNNNSFjZsUAryvA4+ANyGvqzGzVSFg102PTT6nIlNRUcrixU21WGSEztUXUt3cnURnC2tInoux07UjNOZ0LPJYim8v0twgKtw3QepIWF6L2jDrtYAdKyQD89zh72CO45C75yKYb32Mp0D/ikjWpsdoRFcvlPlcJNBqdrFu3SSKBVF1dBS6lgwAOT3zyyYP63UxVLClNbbERyTFKAegP19FvV7F0GAuVkS7ZXl0vtWSSEdUHivNE+U20fq37j9ivAuP2lX5rML2XP8UczGIKY6AuN+HjtHV6c64sqaQkmeByGEP88tVnHliAe/9s1NCDoo787k8PhbYrNesXLeCXCKo2z3Mr3SwUoUy7PfNN/D5j92B73/vPiVFSxRvSQiv7WYYF3K9Mj8O7aZ9NESoX9MwzehMo92di+PqGufBWHZLwkkRNhbyxsyYYLGQK1tjEx3MzKzY5yHKIkROrnuRJ4usE4P9JumVYl8k3G6VLnWdhArJXVaQd3p4ZQDHRAFAJwCDI31zFxlfYADzsruDmEOWvvGFDt03Bp/ZG6TU7TVjftl2WxubVNiv0bzLHboiD37vyLrUIpq21JnYUbJUqkdZUrNRURic8n0WGIViHkcOAa994+fxjS+9EuVyHaVSRqUydMbizxInLTWZDYFGPuroqi5eIPPgKW+bj2y4Ip3h9xgkpxi4jT06RAiWVjs4mG7ira97MuYXq/i7D1+L9ZvXqbTHXRLdXyFs8r4zSrEfwq80W5SRrLo++7nyzc3gX1lchXCV7WLfg/dj933bVNOri1injW6ii2yugNLAIKHrVstsY+UNLLchBrdGcjyfFbs6gfN+h1m9KHEkIEJ/ZE4cIUg6G/SRk63a2okbFyLq3I15b9JAqjjYvUfa9G5kGS1FjEABZvLk8K7yNFToYGz/hKMGVj4GZCti1tu3m7SLxisyCnMUJChbQjJmtFu5w6ArH3QTVL9chhvpn2OFjT8/bC2tE3UPXEMpkub4pzNbW3CVV+NZAQa7ynnRBdxuHyfsBmWGITFuZ62yXUvpi4iXPE9uyuVyOBLcPNqWXahbvrLwM+TGbmKfaXPcwgK6r7+AOq0E1LaWDuI9LJft+VFXu39/pfLCyrlFhVQT3U4Tva64AKbUuU6zOtxoR907JWDK70lTpPiaFkMBg8mSxaI7AuaZEhFu7vbQVqzJJXBCsWzi4pznPBSt4/nzPGJcnq3ychWvfO5W5KQoalPj7s+bmlrZj5A6Qo5X+A5CPRKZXLkupMAO17BED5/78oP44hdvx9LCPAaHMijk5TmgXTZX014MqTVlR8wOXbdsLdBM0myFNO9vjpDk3tPnMaBqvN7aAIZcBSNEy3op972MRFuWCSIGS4kOVpeJADgBMPLedLIrP/dASQpTQSwz6DW6aAt0xB9hSIW8hG/z8L6OkQIgGr74w+t0IH9Q5CqTyBWRZ/xWcAjfzVmCpE6fd1pr+s3i3a7PmdTtTF/s7MiqJ5wot56yUd18SOF/wozuzeXzcO8GRafcalSQzJTsgRdXuxbGJifxg2u24T3v+wbe8OfPxsED8+gvZLBU5kMi+4DAyuoPH2Nwa8Vp8LHO3WxDk4VKFgaZz4mDoKqCQyWcQEJDhoTQ1NG5nixCkrAlx/v+tz8L9VoDH/vkjVi7YRKtRs3GLNHFUGKNmsDY5woRpg6/+aiBKI3PaQOiYB7k8ve5Qv4hM3mHt+UzMEBHC4ngGOd+6LIBCFEtPuO0kYsuIkRuaNJjnABjvAdI3LthXTDdGyKymvZuzj3pHUOPa9TdOTHcZ0GGStKfzqbD/WHnJ4Yx+jlxV0VfxORecV6DSwK1dhOJpy14VBG4b0TavAWcpxI/bz4fZsfuscdEBXh/67xVF1hBzIhSEPr0YoGpgHre4628M9bdfkaeDePkyIKuEcpxDoXptDmOc/TIyaXuxigGSnaGjN3tChZ+NvMXCKZJ1kErRisFko3DwqgmTMzD0MA7dqvVuT60e+jvL+oowDc77r0JlKvyrHGMphD30QBA7GxEv2YSLTVDIo+mg1qji+ZqUw2sxBlfHEN9DSMKlUBfXw7FgpxDJ1la8WT3Pv03jOypBa0pLcyu2EnMbs5jxn5GJrVGx7hUcY6OV5S1ehdD2RQuPmuMxcxD6fCmcpDT1uwClUYPVSkA2gktAhrtHgr9GVzzk4P458/cid27DqiBz8iIqIxoxKPFl/JI6I1A2g2t2UNR5ERa5294sW7hRcH51fwmdXwitYGNWWq1hsY8J9MZbYIY0mbZB3pvtjHYR6m1rKEiYaxWGhHgp6hlNGTy5kP+rphjPo1yNMSVsNFBukBfDx8VGATwsL6OkQIgE8jKwbTEjEmc4anzfYtoDU+gZ1WHv4p1/txBYt1b7GtU0x5Z/FIdEJGbxH8gkeaCqCx8g145E+UDmJLFyAxLvFNXMg4SaIkrWFKkUmRSqxFIp4OxDZvx9r/5Ns4/7yQ86pFbMTe7hGIhrRC9khlt0/TNxzdNQniSZU0CmlS2YpyTy2aUfayjBnO302Mwm2HG5potrTwEyR4OLzR1JvzR9zwP5UoTn/3CLzC1YcI6SyeKkTAZzdNlUxJSDKtxwrAGVRo0S4TFg5qcTxaNGHRRiPnpB0KXwaZBqx8awGDDGIqOMMKMzwnDRs6H3xEZn63rqMTOZ7B09vsrnjMR3G94j3D8IOgJ/c3pHOibedherLCgeUzoNP089CLZqXd4LJZSmo+OeMCV3cRCduKf3efCi04iA+5h4DbFLh2M2PK+YUYEulAb2AarxY49Pw7Tq7GQIyo+p1VZmQKurFB1o+LP47w9xscwa4YItYvSB51d5cFGruIIF1h3IQsECkhPTPlhUcEuW5X/nwnmSI6EuezXMLxYIckij4iJ/MPwQFGvF9EJbnba3cooUtEa8X/4X413eez5pEDVbUUSy/UWhoeKePebH4fNG4fRbPkohYWMyAtn5hv4+08/gF0HKijkE5BPpaE91s4wRylCuPgYmamSO6CGYo1hQkfZBhuawGfJqw/ze1DFRALVWgsnbxzE+om8oZr/82fVq96Tzb+LarOHVpfZp3oOMym85Yob8cPv3Y7+0TRGhuhNIuok/SxmuOVdtRTqevyKhNh9qEsHCwJHoBzA0mfEZeC+/iWjgk5+XV5t4KR1OVzx+idgZFiupysqhO3fQTadxs13T+OdH/wp8ukI3V2ptPRaBwqrjPMDadJEqF0gn5PN1SKVu6II6EKCLy1V3T7f/ysA/o+9tK92z1RbpKVqY9CIW4oau98cwbQSdDKTSqJcI25dgS6obLsUIlQ/6Uj77a5u7GSiNDKy6c0OVWErQuRkk0aMbxYmBmX6jEg61nYTnXYD6Wx/2DS1ok9lkBteg1e+9hO49ntXqnEOEjXksiI/Eo98Zha4sxfjYS14JTa3FogvONPp+wuhpqdxuWkzCPKmWR56iQ1uicOFSLNSYnbS0NP8yY++AO1uG1/4/I1Yu3ktWk3pZFhJO8LA8YdUwqbXlb8PvASbIcfSy0jyitLd3LJZFyv9WBF50gmf/pCHGaGjQDYGkJcjDorUmI0zYT830zGWs3V6IndkkWDkQF3QFNMJ5ClfBPitxjGIwci+e0QaY27MugXp3NwMkqy40I0vFivN24kLsfpQGGlPCwGzqaaMKbbYO+xj5E/lmSjCEJOnBuYXOxg1inGViBJYLYfAuC9KtrJCKGTQa8XiKWoRI98+qO/ZoUD2jls3hnYrKGiY/hd9f9xxM3y/yrsi7wYrFyNVhq0A+uhI0eo5Bcb854Zh0l5lWsr5NBRHr3OX82P3ALA2UuFhSex0AyWTgg4O5Cn982JTQoBUmcPnyMu7/8wrk6bZjHzaaqWFd7/tKXjuk49TQxlVmj50dABgzUQfLnvlT2IkvmjMKYW+Gyo5v8fdJXT90XswGY1K3ZfCblcS/0T2JmunIEeuDLBiSO6nVge5rBRRwVMqdoR8Ndoi6euh1mBQEgOAyKsS86NbbjuIoYG2+lCIUQ6vt83zzUODxlLRuIeFvhWSbkLl0EbMXtuJyEenS5jyQ0GcBIop4F/e81s46+ShGNYWvaR4ecy5o7h/+yy+/I1fKUdDrpMYDhFN6kGGNhou5d8kz0syqZkQfbkeUj3hL+Tp5SBKM68s6TCa7OWK/9nb5P+z1zHhA6Cv8NAbD8A8nX0c4KYhRHe5uejt4cllsapZkQN3WbMpTzCiMW0tOysu3ISQuVtqYIudWEKv3kH6zSqmXzJPdtmKQ7e+ZPJ27LTK6IqntUBgmmbHGVz/4DD2HAH+7E2fxdBQEZ12AqVSTmF8NwDSjllliqZzV3I93eNcD+sZ39KZi47eiY1k18oCwe5VF0FNGXQXQUKV+2camF9s4XP/8CK8+IWPxqF9R5DP5ajj9qzwmDFhqM6DfXi0YBCls6+3wsMJXXH4kSTMOFPdw2CM5OUuZvHOUf/oKIYxvUN3Z92yb+RSHKinPUc5vgF5ypxq5o0A5+iBg3kkjfkMNgKS06GgjDYs+Vgt910PtrpOWHAkwWDzuGzrqORAl7v6LmSab9tA9ctF/63dtp8XXyDd/IbFIYNcqIpQm2r7vugcm1ohXKMo98C7Tpej+k/xrpqbOlGWgBLpvW/WvxYKo/Wyxf4Kl0XJoKGL9SI+3mnZc+PzcOUNGDnXfBqC8sdLo0A49Whc6zBNKhoK39i95aMHLhF0GOzvyzP9L8VIcfl6ynIdPTL8+z/xymUMlUsk9F6ZGqMjXlU650ZPiXPy36o4BtbI3u8X9mBbRnNCevVwJXuG1MtDnnVRCfE+9bVLRze2PjIMiTNyrmHeDPhn531GKZw9i0bpTyY6qJUbSn70BOZ/b/Ov1LvaZPCcCtdICHDA3bu7qDWkiRAVCH1SeF1drksFihv4qNmQFtiGAipCxhOcDh4oEVoYopfNsjwgXzFORH9fFpvW9+t1k/MsKEVF/4P+V67z/UvZtAWLCcjURa6Q1DGSdPOi9Ng4lsLm8TQ2jaexYSSJDSPA+uEeilnBbxuyeFIOrRyLUPPnkEkN95K5wRMufXUmMg75v/86ZhAA8qJpBuGwrkv4+ACzyg4GNOrCZpCyUzpDgp5phmNsWn35Ju1mN5CNUaDtyD8grYwavr+bsTDMRG5oIglxuE6KbD1yCdfRKtGCKrpttFsVpLMD5BmYNr/d7GJ8zSS+/a3b8Q8f/yFe8+qnYN/eOfT1ZbGy2rDscUESWK0roShmJiLQZ/ABsIAgsZb1LoczXSO3CA/ANOvyEIRIYzG/QVeLAHnjT3zoD7UA+fgnf4o16yc1SpizWbM79kXfcwDCzNUXLzOOUVTAN0Zf6N1Rzr3b47Ni2/h4cUK3zG4xptXXwa+84tA1yW1B2udLmNnK8pg8PMUcE70WeQhZTPMHrNKJJsmxBEblDvCzBGc+LzpMziXELYfQgxxOQ37YMWsXbvNsLXbVu8JhSEq76A3vHJcovVBdIv3Z0GLGRlVW/AiyFBASz8wwp0l2XjFkzJ8FN0YyK2IvmL3Y80hZl1jyXBjSJsZJ1qUJqtLSYX7E2ufIIyIm+hzXNwiGuaSQMLmtvzdljHZMNmKiC17kKshrZMVYIBd6ZLEVMS4XdLRJja8M4UkmUCxmLf7XLK7UOyNwZ9ll/icLgHzO7ZKl40/gAx+/CadveQryOSG82hcZl0Y+98pyF3/z/jtQrdaQ78/aKEIoe36vxTIa7P701E25TmoPQSIAZ+I8o/Y5fUTJGGTv7GUu7yM0+X/FfBp7Dy3h4JEqNq+XxNKIKlBv91BuxDp/kwGKzDKV6kJKkK99r4JOZRHoi0ZO7kviqZuRMVY0ZnJCbGgWpOFylC2sAVLQRDNeqlTsXpP7ScjSmTT27F3A337g53jTqy9EVax67frKMyFyY3nDG29ewJe+dAsKhRQa9SZKhTTueqCMi59zE4ZHi+gb68fS9KIGlclpb7WaaDZ66DTqWFyYRiq3RZUDihMIAqqPqZa+w0jj9ES3fW5iqX8Rl2EaV2vlHyfO/F95HTMFgA3lbQEheU0B0xibWueaNsuJusjI59r/joVERL7qxUYALgvyl7JEXZrknbd3nNbpynyJkao2bzb/dCN/x9jUka6ciWdV9Lo5JJLCcQi6ML3ZRtZtwZXv+Ddc8MgTccYp67C0tIqB/hxWVuucdesIWB5ejh8y+Qx6LQnLEHcqwuySWa4SId1kOVPWfANZ3DKchznJkcQyzpVlHCBkQyEoHpitI5XK4x/ef7kSjD76T9dh7aa1ihRwDBI5IUbIs5sxsap3tUSAf8Ncz53s3IAm8ltwWN3dyNhpxgNg2D2Qaxdp+lmI8Tsp7STawSItgixYeES2ucG8yJAjzrF5LVlc2vgnkBCs2zbUxVEH9QHwmb1C6pFePdRKsU0o2Lc6vGkXl/dnFO7D+1s6aN+UbCyls19Tf0inH0NjhGCl6IPB/7ohaNaDF0yRpE8VM2EmzPfU0ZbzDPR2pvomYtRzY+FxR5Iq8jfMUdEW3kiBQEMpRw+cExH8MpQ9b8WVOX+GqYfP7C0LhAZfkVW1dvlaHBgniEMN45rHvBzcTdSd92L2yfISToc+I2acxbFeUJvqn5vNUJb+uy9/u74inyPZdPqKedx6+2E89ne+gGKWttv6sDurP5VCrQksVzoYHC2qMY0mQQa+THQeXfmQeKjXhRV2PC82wtTHz0Yl7oehRU1EAlSSpa6nPWQSPRyeWcLPbj6E49afECSSEsQpm3+1KQiXrJk8P7KmiGXv+Cjw0a828eCDM8gmVtBLlqxzF16SS5dZbMqaKeOoaMRKeav7nVH6yefXka5I3RQZFoWxgKG28u/tRgODQzl88JO34xvfujsQcrV8krjuNtfGhZUKktk08rlMSJ9s1Dv41fYeNp2QxQhS2LtDnguusbLWaVHSbKJebmL4BHV30adC1mEqNnRt6E+mcBKQOK/R69923q6Pz9yGl/0nS8b/s69jpgBgMxSZ7HjiGlOYZNOzh8AfZrupXPpDLwhWgjTN4QYhD3nE1DdI0p50h7G5QHGR9dllYOfGNhHvLuM3Y1h0jMAksKwuXDa/bDVWkCsMWRCHi04kXCOHan4QL/3jj+HH112FnDq5tbVKLVcI9clmr8otkfo1RMpIeF/+PqVlK3PlVX5mZjeeDyDe+iSI2eIbFkV+LvEIkD9nswlFAuQjfOS9lyOdy+DvP/wDrN24RosAnsv4vNkiYg3ed7iYWt3Y+Yr5N0RzTmcnGyIQjEesaFAo1Qhb7umvB+2IDQc6WgQojO21nB+HL5KRCsR/ttwrzq53Rrtu+D6jTEbnR/5d+CfMm3cCIIN8iDJEIwov+sxj0oohSi/DaMAyK2htKiRTkUE6zC+bBBl0PpLy8xl8CrUI4/w3qBTNGMUcDwz+5zXQGb3a7rqdsEkiA9YijoHNGBLi3afbPnvVIp/PP1uM1qcdqVbBwfdB/tU9AXTMq57wvpA7t8JRhijhzZUW4eeHjtFvo+jaUrppnaaca4PI0+aBcDRJNPIH0IS+gA6QF8TNIubuGT61jIISWKo5avjvr1d+fw315bSg0C2420KpmEal2cBKVQr5CHHkccv9lEbfAJUdgm500QqkOB/1kJ/BEWMAETwJkDNSIiOCKLaawSkzkHDNA4D3v8s9TV9v90ZhII+Pfe4O/MGzjycJsk03P9n8m9I4aF0pn0kKgy7Gx1K45ucV/PCuPBJL9zHKWFOpqTZy3lZQcdmcv22IoBMY6dVCt1L9HlUv2trs7BC3NNbn2Z0kfURCbougN30DORxYYg6L3qfOz7F1T1j7YjlOpZFiIWoJXBooYXJNDrlMBwODfM6FU6YbvBxuPo10Mo9et0WiqR6Hso/0fRUoTqCUSHSH04luntHAD8/rmOAAiEe9dz2s3q3DMi9rJ5N59x8WcY8FNmjSpTGseHlTOD+J65TN1JSoReIQZX+M1pTq0VPZjtKbOzFQZVtxspZtAvYb7cqlY/eOJJUBug20G2XehNZcyrE2mw0MjIxh174qXvVnH8bIWEnhp0wmiXyW4UaeD8BTw2pcwzOE3a76ViognHDHRS1auNj9c9GVxU6+Vz6vSGfkxMjm5nyDvUfqmFlq4YPv+F287S3PxvTBad10VE8biHByDWThklmw9+HGkYjB604CiOR8EdEowOq2eXoMr7x0du3GTMHlzaHeiCdAlYTP/E3qZz+X0jM/ZyaTC/cFr5JmmdsG74um31cqATXCGCV7kVsdH35iBY5KRQgGUYYQnKTabdmUZAHj7xXe9BhpQyhCkFN8XmswbphpBz6F+w/xuvtIhfp73l+uQNBRkI2r3OfBOQgcN8j3G4s+8BxYKMmv6qDWFR00ddTeWbsXRxgC6b3lv+diHwy4wliF0HPYzpSEGBEq/Xt4/rwmMNjezitPmUl3jf3vkhGOvGLXQRWPVuAbOkdfCRsn2vVrWU0gv7ibLkcuwNJ/0uF1oL+AnEDjummJ3WxDcwVyuQTyuSRyuRQKkoCZz+hYQAN3QgFk18UHkh2Z+0thbv/zDc9GMyRaUDYr82yBwx0VIcTmM3a3wuXzRD8QXkv5+1ajgZH+LH5x1xze9p4b9ZmZq3RRN08BLTxM5ZHJAkODwA9/WsW/Xl9CqnYIM9vvRrpUDOgWR7X8FDQtciWKV1i9o/whlNjJWQXvW2+ojBDr0eRyf5pLANFhfZ7k2stzJPkITeTzCeTydq7zKU0bld9ns0kmtgadH7kyHRX3dZHPdrnp6/MpXC/e4/Jv+jM8MdRirhWRtRGKehwo/7mbkEaqVtv1/zgA/zuvRFJ7QF2zZNNktK4vKmFCFXWQNi8W+JFhPWTrO9R/1FDYGdlhRMDZuP6dkcV8/hWkfCYH0bS6YDpkmnR3V7Pj0f/vMjZdRQj/00WNUhfxlE5lJHeUUcI+i5RZ+9jGzfi3b9yHd77zG7jibc/GzgenUShkFVJsW2fkzGhO+9wTXHfM4DGuVbGT7PSkWqVt8z/Z66kQQCANCsFHcsuFVyAb+r4jda3+r3rT0zEx2o/X/uVn0T88iGw6pWOD+CbqzlkBbg0n0f7grm++wLv/d+B1mA7XgTO7hrrB68yaCECAs93cSebhcXWAF4TOG1H3P+rZ9VfDDbz6imBwK+IUHfH70AsTZp+79NQ3JSIqLBpdi03ORSRt1HvHBP9B0uoqdVtgfPDMjdUMr8J96z/MCFV2nEfFx9pAOGqgrRCwoslM8CMMnDuwFVHWacXQMmqb4g9kBLmTPOnhWhHRk4uyjYcsyyKMahTmp++Ak/JcLeIfwQ8rcEllDm5KG34+jifcm4AcAy7Acp8QvYk6ZCIxLPApa4wGMj6CUXMxiG12V58H886x7o58dfm9/NvSsiNW/8GaZX8/Od6HoeE8FsttJIRWH2SZD7EbT8YRSUOidBQkv5d7yj0sLKjHR0juT6HwtBVrgix2xDNEgrJiB+WyZEdVwnU3+aQWBE4e7GJqYhB/+7G70NfXj8tedCZ2HgFSzTbyKWkoZKwho4I2fn5nAncc6EOqM4sHvvMVZAqCWmWO4vOE9cbUJR7kxPUxuv8JorJw1DXbN39rXLRAtutG0nesqDHzJSIJfJ9gpuU0MClIwyFFzz/lfFJAZJBIdlAsAksLHS149Nk15MubSSrM+I+tnkgLW+H4kzJOUQCy+7BvwA/3z//fe3kj1GqLBL4O9ESzI7d0OpB7zASDDZc5RpkGln73nBMT6uZi4V1h2+AuJw4JSU2hZV1M6DoVoHGDDkPTYNp5XQh1PzPTCp9JBywgCuvwmFnvch3O7Lbq6LSqSGX6IjayA66dDkaOOxnvfO8PcOIp6/HcZ52PfXtm0VfKYqUs8Ba/Vrz+ufBFC3SQsdlC48VSS3IrY52w3sQiDTKIXgsZh0a8Y0/I4gtMz9ZRb7Txypc+BiOjRbz0FR9BK11AqVQk4ze48tmcMoywzW7ZcgX49pG1bLwocxg3hPIEv3hzbpM/B/jTP4Wz9a0jt/m/KzGc8KmbgqLxMRmakfGY0sZrTzIbj5HHa92mFJWeNqdkTPcZ8Hl/oD/ycGTjskLIk+60q4lt3lxUGN+aEA9xK0g8tVK7YxuteFEZuujYiCqS51EGFrG3uHkEuNwWQo+LpToxZSMdex4MGQnFiEcpm0OiHz/DtuQ5knvGkvhCCmMPmXSWM1/zEqAWW9AnPmt8VsxTIFgv8zh9zOfhS1TecLPnaM2eaw0A8oXanf1oRiQolhZeTs51voVxHXhvxp0IE6g15PMI1C2gcEKPXU6vQOHSAIgJ0Mwin/f/qLXjde5hdCiP0dEBzC6uIJ+T+9eIpJ7LEGygLXPBB1bOk9HGwqR6Hn0cuhd3n7Q1T29iY7TLebbmx/kyXJ9YVHAkSAdP74Mi2lRINVPk8cq/+QVuumMBT/mDR2C+V8LOHcDyTBvVGrDSyCuM3zz0K+z62bfRSwjCUWTxZ5LjRCybgrU9R1pubuTOkz7qkWuuzYgpGEJ6a3B+5PUg/8b4Rnqv+OflupV0Qrit0/oZtRG0sYF5WtBMykyvkgWks0nkcz3NcKDboGd9cIwgRT6VUEbq7nWRFdTQkGdjt+jj1pYt+DQA9+Jhef1mFwDOtGoll7u97oO9XvdAMomRRAIDHqSuD73JQDz5zSEjboi2gBg848x4/t7gZb2osoFmyKh2cxF7KNmlRDNsuYmOnkuyAlXEwPgGvgH7Js49wENZ5LM5rEqWdqdZYXSqMratu0i5AUsPA1Nr8Kev/DjWr+3HqScfj8WFRfQVsyhXW7p0KvvfUA8iAd55cgOTt/Q8bzk+ogZSxToJLTLP8U3BIS79N8s/kNn38mob9+0r4/LfOR9rJt+C57/wfZhfXMbI2Cga9XrU7JsbI8cacT5GpMRgh28KBSUvWUyv5wiEFLyYJ78pPEh2jPW9LgNUuMAZW+5LH82bI5IcCVP6NSGv3b0eIt96v68ohQuOKpE9rmmuuZjHIXcvKCIuBDd/8+ZXclMUXhLsWm1kISiDbuTOnQjFpJMnpcew+yxwK2wG7+feERUzkIpIlOaeKc+DHIerImyTDTK8kGcgvBDR90dGXPKKcxI8vpWoi0DRdo1NfWOPIAlker/J9afbYVzCp0WWDplj+RLug6BWvL5pR3P7gDw4mdNuHyps4omBkQERr19sMzUoeWm5ql2+GWsq/C+3hah1hWoj+QCHV2iRHREq/+eXPo+pJNaO9mn6nf/cENdsXCQWyWT1c37E4tKNr4JBlTv82frj4x1eK38ILFDI2Q52P3uegH6JyoRZyNI50UdDREmkcCLSLp10D8PjaXz323fg59dtx/FnbERpaj2a3SHU6i2szu/D4p57sDq7Rz3/RT+naQT+vlZUCyHAPw/XvNh9plJZubfMrEnQx2bbfC6i0azvqiRZcxQSdgrL8Qioq52zbgxW8rVH4q3DuNGeXTfG6iX6UCpmLQPCIsoNFeE9Y/e2lZsJLQLE68KUOjEejpSPmU6zV9i15T9givx///oNLwD01Ut3M3OJZPeXiURiazKRWpNMJPu6iY54PyWYVpZUlZU/KNzkjTBl8z6fS1LOz03BoaPgGRBqay5X/nA7JKbTXSetuRTKoVzr6HXEpZGe0UKj32EsXhYT4VEM0jDGUa4iWxiNYG9PWtM41yIauQn8tz/8CH74w7ejUCwpapDLGgM8LGye5S2kcKmkiTwopJaUjZ/nSLy9iarR2VDtVgNiQpMahcXUCc3mqOqDIGS5FKrVHu7dU8ZjHnUirv3u23HZ5e/B/buPYHxyHK16IzTkelTBijdg6WHsol/jm7MneBkMz4XCjZbcEtXPi1dZ5kZn3bUH5ISO11nCtslIgUSrXg52KQ9iZ3eUM50WKRH1i4RF4ywoY5s/P6sEJ/ukHm4T/AsimN1n3mTXW1BOOhMKRL3XkqZGMRdJ3pfmYKgZ6BzFyNd5UUJZWtg5IoQgyACjQBnmM7jFryxc7ERTGTmOQEAxmwIdutHX395fm3wjOgVg3/T4YfzmEj2LZW3Ua9ZhRYWHe3fw2aOVtqJtR/FzWMR62Iv9hBjh1L5e6w4rjqwr9BTQxEPlcDENudvhumIncFN6CcwvVjT+1xEHIomE/mtdNbrDzHJHO+CSNLsRmn30wmX3+1mnr8O3r9sbGgYaN/HaOi+DaKatB8FPI7JuJi/A5/78tzDGcAtcN2LS516uqZlKha47MnXyiHQJ3+LjqKtpVKgbR8ATLUfGM2jVV3HHL29U7XsmQ+Jqt9NAJptBvl9GmPZ8kMwfFVhB2+/PN1UHXhAENYN38HpdTXqth26jjUDOtc3bNnQtZBxlc+KqO48iNi4JAUrOKfBhpTV4Yo6UKqG/X2yBNbiUSI3BNM6p4bpIgyu5im5trFeFSIpUCOVEt73Q6lTrfYPn/b8C4H/n9curL2o84YQj0+j19vfQXUmkEr2EVHFmFsF1xbz3Fea3eZAFd0SkvShzPm5kE+wkXXblgRe+E1tX4npWl6FpQpXOjqxC1xAbT4uLSY7cKc43g3DQ+ubcDMW6VEYBaUECigrRubOaHJKwefsGBjAz08ALXvgRfP0rb0SrITa0SsVBuRbZnqpVcZJBQFz4+XlE66qbjm2Y8pKb15PYxN5UixfTigsMJ8cpaAHh0QjalHNZrfWwbVcZJx43get/eBUuf+F78aPr7sbUps2UxXhyn+FvoQs2c5jABwx7LrXyPC2mE3aWuLuCxWSB/jXa24TaggurI0JeaITH3Mx1fKEgFyH46wXEIiA1wWfeC0ffwEyFkBTLWVnUrQOwjaAhRZAXOGYspJt+Jmd1BVGZVDobFAb0dODPlo5I5KGCCNHVUAyjBB2KHN44//RZMGFwv0ackZsM0Ox9lTRlsKjA2EyqjCEpwRtArgNnzyxwPaKYn983T2YmkCgpUilRDgQljGboJlCvSQJm02kJoXNy3gBPs0GnNorh1zkKwftHfRKcuOg8Dd8I40E5YeOJuAjO+g5uhQHpct8JUxZpm5/BwlID+aRE2gYwUQviXBZY6Yi5D7C80MGh2Q5O3OQJfv/x64xTJ40s6WmcnB37psMb1za2IAN1oqsV4iGhxIJ9nGAaHDHZOTON0j9bVDjx8xmR03MEjCukRYBxmnS8ol/v8l6S4PReSSfRN9yn5DrlHGj1lbe10wiuSpJ1Ka41P+EcU2rtCqFQaATuiBVlNkLzAlWaIwn7cS+BsJ4IaTAoeow/IEObSCKCsOYo6hQ1XuSCOSJrYwopAJJFDA2JTFJCkNwIjCOsoD5QFDjiOMhXaFiSVbi9VGIlkexu73Zqt/Sa1emfTFzdA56Hh+N1LBQAPeDKRCf7+k63Xmklk2kxMo2lYaVssfTAH6v6fAGwQoDBGjHJm1eMuugak5m3KyFRc/yIqnYnpfCmUttNQVpdYmT2p3r7KrRqlWKIzzXXQB8O+WYd4E++Z6e+imQpi5RouE12SI1qF51WA6MTo7jz3sN4+Sv+EZ/+5CtxZHoB/cU0CmLBKRodnef6BsluXh5e2VxoaBPZ98rfcWPznHMriAwyFPtTMdVgoqDN7SUdTUKJROuSTqu98H07V7B5fR++942/wp/82cfwyU9eh7F1m7QLkeAS8iKMkhWCPUyW5wu2u79ZIRBY7T6rM6iUa4LBpUresZhmg3+5wcVGgQG6JwEtENgsXS6Kt3Uv+6gS8A2FMatGElXUwDX57D48ttnT3JqtLirlqsmUCM/66KHTqNmCLWxhuW8i3wIKL2Pypl6FQkQx1nEfAO2s5Z5gQqZ09AHSV1QhR7dKvTl947YiVUde5thnGwNPMuFfWgITeufP9dmZL5sMr3ICF5EwI3fFSFLenUlamjv+SdcrG7xYS8u9pOEstinouE7thB0pMMKlJzeq7bUoSxggRBY7n3W/3grTGmeD5EJjkbuFtEpwfTONbKhDhLhf70wS8wtVZEReqwFblJ0Kcz+b5ThACoADlR4ePNjAiZuyR5EX4y/nwpx60iTGRwtoijw32Nh5J2okYbMsJlrEzVnOrcjMzBM3HGPgPzjXpMWiTYpyRp8b8Tekhlrn6vERbq6k6ZT2DDhCaqikzvDl+6xI8MJXfFFClEVAxmwkqoUN0VB9RpxbRZyK10nWVkV4eN87d0vvuzDqsjFdWK9jbo42InDi5EOTHv2zamZGz+4xVWdJVooVuC6PNUIffTuENNmPZLqIof4EmhLH3rRzpuRsKoz0vPrzHCTfggqJxNVAtExyKZnGtnaveUeuk5zH1ZfFk5P/r76OCRlgeBmRhHCvwfouI/HF0w1BjEijz4GZPBDVddarvKKOghc0MocJmn9Pz/JKVk1M2GHJIqxdf8hid9tXI7fY3/nC6J2/k3T8WHko7u4mTlOrgYSnxYTd7AJfix//6NQ4fvjDe/Dnb/gExieGMb/cVikR5YHGdJUbWy1g3QaVix+7LVuAzDZYCgEhS4kiQOZeDM6I3OJEyuKGPjKbc907kQEiHA/uWcb8Sguf+PAr8IH3/RGWZ/egUllBNpMN4LS3+77YGJxiBZD5xMVGBXE9eKTTdqcQ3gP+2byLUzjQkBZflV1GqCiOuBza53JuArluLkUyMpA5LtKqNLZdmr2qLq4JWShalHjJBt5pK5lS6oHJyUn0GqvIpETaZVRi/VxcbFQyKJiy9XbcF0z2RvGz+ejbuTKeimiPO60aE+ZUIiVdvS3YWhA1OIPV+1m6IdnsKXmV76HKhM+G3MccCyjDwWJryV0Q+lKv0wC6kltRR68jsbYNZmxwyBEWYJWkaudJZrSS+zIJ9OpL2HziFiQyeTSabR1Jyckul1s4cmTVClJDYbwDd1KY6bmD1NXOnWv9Axpl/6TrQkzf77cAuRyGNAQPCCvqrGDzjdXHPAtzi5qgl1GDm1BboZT3Yg4QJ9kH94v3RlQoPvTlMcenHD+CjetK+uww74HFSTCfCvHM/lzaBhcvlk0G5yMJLSC1kLOS3UxqGIYoRRzldNSvR3C+SCQpFeyoykilc/IhTYIqX69fY0UjZXWRd4dv7rQ3piunnl7z+ldUztY9ykmdJ2X3vTYPIsFTKMMQAClg1BLTUib9fuZ974RSlVkLL0bPnxWqzFUn68kkkLyXjU/j3Bw7P/o5dc2OJKxy36YSXSQzg8hmMxjsA1ZWJffEN30Wv+5SJKRXfVINrZRPqM2US1V7aKTSnUU0Kis7nv+h1sPhAHgsIQBHvfjwu4EJK341umk1AzNcN3yr8uKwOxnFUW67LDgqLYvPHm0hI1GQDlh8FsxOUzsoVpHcu93zXAh4lhevf82EtDC3c6mKsrs5XggVsPxPg43YgndaFSRSWSCRD57eCtEr4kyEYWTjOnzhsz/H4OAQ3vLm38XhQzMYH86iXG4elXGu1a3PPPW5ZCGjc2WTUSr72xjauYw4lMlD4rIrC0qxkQRJVdR2d1MO7/Mj75+uot7o4M9e/ls46cS1eNEfvQ/ThyuYWiNBQs2AehBSN4awr+2GVuixKkRMWNNj5Mgstw7RWO/u0UBpVcyEyDrIwBD2mF6DrH3Er++pBYxBq9plCIoTs7oNV8gtVE32Ziz9xaVVjRDlPJWEvZmZRTztdy7F7b+4E9tuE/qvMjJi3bQ3BJEjX/i3qG4Jd4etYNETEOjj0ewx+l6P1bW3DJDGQ36Ufz933MBtPIpR5+ffC6/wvv5nPx5PdzMISX7trGJy80Y87lnPwvLSauA+yOE2Gi3MzJU58rCfT05NxHJXoLonnSx9EYKcLKAzZokcGoHoWQ8ok50334jJUXDI1+Ffqhq8MZex18LCEprVttp+i+OfQP9yOiQ61vd6KZjv22GEzv9IC2i+G7LhnXv6Oty7/R6USkby9S5fjiJpHJ6Y54iw8zn3YlHoOQTRZkqeTkeJmZJq6ZJUHzFakJIiPwI9OTnV72sjwNn9oNbT4frJJseNllwNK0D9s/r6qD9L1k/jYxgCx8IgoWZWfLZlo3aSthV8fFRCE+ZET72elliqdyDBHruWTv2JgrL037RJMyagj6rsGe+qpNvrFydj+5rl95CgqzWk+kdRLKXRXwQOH7Qi0s6lMQ7COi7rj35Wa2bcLrzX7fU0c6GX7CYasz1chYf1dWwVALq/ph+i85aXe0tbB28dOh+mqGLmwyNwnm228ly0pKMxW1+zq9RkJ7MYlkWdm0vEpg+Li704+6KjlH6twYse1BI81M1N0Dcy5w04aUzHSJZS126sIiuh013angohyzkKJO0kMLxpA/7hI9/F0NgoXvyix+HIkcOYGMnqYlAXp78Yv8FhUD8XCpHJ50yltDNT8xuBr5stKgliDGclSRmxJ0jWfNPQ9ZedkxAO5xYbqkx4yhPPwk9//D686GXvwy9+tgtTGzbp+RUmuYPEnOnHdfc2+XXug3fveqpNdqfn32eFLgv0OF3f2yLbYEcr+NeR1Ez9yxV29C1PisFo9B/kY7bqhA7V6XJaPCawvNxU0tjoxCDqKw11fRNJZreQxxUfuAI3/eQWPHDPdrVylntBUALJZvA7V7ofHU8pY17uHymyfL7KDTeZYFHiGz9tbknsSKpxiaA9gQRh81FjTjuk6/Qp45o5VKs/W6JoLWI1bC6KWrjslbyJEB8vaJQoVoKTpGwCKbWPzmXTep2n1qzBOY+5BJ1kAc16nZka6qCYwPJSHYvzZXVDZEaEbYCm+LCsOxt/WcxtkLVGXbEU7zS2ijB4niJyEDz7wtEhT/Bh8Wc20nqvW1EmE4BMBkfmy1iYL6OUHdK4WzHt6XQSKBZ4nuQLi6UU7tgrVt4k/v5HL0cHnnjJ8fjsV25nt+kGPLaERKmTkVTVCcz2JpGLZbycc5TQGwwp7F1xI+NIQy56qp13noOhJL4m6drjrHZ/y4g8y/NsZEF90IzMHOyzdYUwkmrEmdEhkkpLIzvpkK5qjRbDrSIiHjfsKAMj3ANykq0o0A3d1QA6i+UuQIKow0E89I47idraSbdB8l40XdbHjDKeSuXRy05iVExZAayUvZEzxNTGmIKWcK+QOHeex3Qmg5zc397ACB8CXdRQA3AF8DBWAcdMAdAPYFWjXqUhlEWGs0+FJGPQslRiCu9YXC8XBCMU2aYrkLZLaRCcxJx05s2OM77dTVCIIZbRLu/RkXmewOYeZ2udoncg0jnbrNVlUL5xcLnyQiDqTmUxU+Ke2qg20aotIp0fRteOl5aUZlupG3oKQ+un8K53fBGFYh7Pfe4jMT1zBGvH81herWvkqDgHEv7nBqaEs9hMzbX51LV21cOSxZFzDySwMIpEDi8pUuxhlfeRcYD8s2yc9WYXdzywhFO2jONH33kn3vCWT+Hj/3QNigNDKBaKaApaY4z4SHLorH8ppAzpsEpeuxuLH+asTx52bh6EuyNDGTcP4XuGdjE4yjjPIBQ3WjBGkk/XHVP3Ky9fWDzQnl2ddA1yrWqNJO7evoTnnDiB1XJDj09c3WrVJhrJBC560kW45CkXMxDHRkSKwtriKp9NDFXIJTV5nN3LTviO7H1NVmqMOq6TwkKWTiZOqPTPSvKSgwdxFr4ugGpgQu8GMZWiR4PB+VIcmEyLQThEfahocbQ6UrEI+VVsVcUUyqWctUoV3U5NeSRyn0gs7NREATfduwvllRqK+qzaWTZ3Rfb+HM+waLbiWJ53S7WTa0/JliEzSoL0PTwib+qzrddUIOZ0jNQoMkNBZvkzmerJky73b3m5gtnpeYwODuHwcg9DAwk0WuJ4R8a9bIb9pTR27Oli18EWjt+QMdLu/7xuudLlwnM2YmJURiE+QpG3ipCtiODCKOhAz5ANT8eF3nxY4es251bs+dqiI72M8KJkDeSzGY013TLaUckYjK1EYBkDMG8iTpJUMzUfsvrY0h5aPmNp3Z8dlYh287jfif2V8CDSwj1oWyHphXaEpMh5lFhea8sCT8TJqsE3gDYwkYmWW/3aZ066G6Yjp+Z26U+2rqOKjsj62odWsoCJMSGuArVaiPOKeS8Ih6fCa2UR4vJ+GSl6zd/CpjtoCyF2YQEP9+vY4gC4z7fALUYGCTIS6/bdIpV6+N7ROm1F/JwYw5tTIW73wRbLYUcObPNRJrxVifoA6WydN6dCvrE0Kme3OkzODpUQZpi3mnyJRCqrat2mWDc/3sSsnivodaqMC5aCQbT7MnszO1p5EFKpHIbXjOOKv/onfPe7N6J/ZBLT812MDOSRzziH1YwzZGm1kYC8dFHX7tN04jY/J3Ewyj3Q71HvAFbRjtuL94DHzWpJIzaiTUaYynvcu2sJy+UOPvKel+Dzn34dUokWluYXkM+KVpiFRkBUnNHvTmRRm2OLhOmdjRQXyXzcSMg6vcBs91bJIdOj0ZAw8nHL4FiOhM+Z49CuQvw6j/TZM3kEpVwGN921jH0HV3Hcuj7kMiLWk3MjpKMeVhaWMD87h+WFeawsLqK8soJ6ZQW11SXUy6toVFbRbZTRa5aBVg3JdgVolZFoV/W/VLuKZKfGP3cqSMj90K4h1amh16oA8vdiItXl36FVQaojf1dBol1GUt6rVUayXdV/k/+SnTog7yk/T1woe02kJdu8U9c/J9t1oF2z/+TnV5HuNZDu1pBBw96rip78124g0W6g16iiXS3rZ6qtLqO6uqIbibhKynpZbzQxNJRDNtXDrb/cjUKxL5C9fFMLs2Y3R3K2uykWwrzcRhg+wyVM7R4N7vceSS9dnskdwwpwfR6dwxB51evPataxc+dBDBWBSk3LEdRaQF8pgXSmJ5w7lDIJLDUSuHO38wD+o/WKz8+mDQM4/7R1WF2pkoSm9xJn8bI26CrjxDsl33GdkbS5kHRoKhb1PQljTK4tYZwj5826VHa/naMMmnSabZp1dwHUZ0SeBZNnsmYmShGhJxFhz9Mjw9/G/o55FuoXTITN5/jSIKh8LrKEVutf5Sjwz1xHZE3iOeHTZ9c3IAU0FeI/kT/gz3P4/FYodoznQwK1OfUZl4F2C26D3EIvM4JkIYfx8TQWVtq0VFfeE30RfFzUri5KVxUpPywtlP/cUYWArFHtehWoHQSuuBIP5+uYQQBW3cNb4X52YqFTM6jeNw5u6E78idyhHB4M41d3HLOQGe0o9eYlAYd2rlG3rCxuIwfqgyJwnqoQaNUZErhiRjZBGx006TIOtrmczdYEYuNNFtnEuvRQRgG5UgFIyE1n5hdGCvbKWLqc/tER/OUbPoDBj2XxiIsegYNz81gzmlbTHm0ijLXrLGgunISxFdFodxiGYzAt40MTdCcmH4tqCoWaI+mgPGQa9qGVryMJFjPc6WH/dAXlagaXPesCnHTyBvzJKz6Em27ejbGpSaQSohJwT3tzygvsc1+0Qx9OxrnN5/VvjIgUYLqYNC7YEivsSDibf+GoDnPanQTIFC+Tz7lCw7kU8WCiINeyY0h20T8whn/49N14xR+eivXr+tFstpUL0ZYTn/E+Inp518ruxjorS75THouytONzfteFR8iBcyacQxHgR+u6QtSsjTvCufGvVw206aLj97p9gX6Nz8w9lriX0dm0EzKVP2LHwEaVG4xEw5LnQp6J2MauWV/CyFA//unD12JxOYViXwnVeTt++XBW2EabNaWfEUOfz7lCzR6G43hOoE54R2zQn7kYRqoK85APJlIOEbqEzJ7RZA9337UHW574GNSbUnwAjVYC+TzQX+iivNBDNt1DNp/GN39SxXMew9S7o69y9PJm4pmXnorvXv+ApMmYBwK9Eki8NC8S37SV22RumKKxsHUnNjdQwhzPneVf6Ebq0nuPJY+kon4crmf3sZuWH8qFsAdE6zDDmrreSDlR0VGiyDnFnwuXWUrQmIYYihJUkTv3I47kug9dkwO6Z+RPdy0lsBOx+d0+mvHXRGxl7ZSRpvOzPP+l58W/yyndF1lQDeWW+Gg0jU5hE0ZGs+grJrFjJ/lKYsVMxFc+X1IL7m6riXS2EK63jHCzuWzMNE1QiQSy3QrqCzICeHhfx9QIoGJQlSAAClkZROkrQBjN+4LmTP7YYuiyFUpmItKfz5vCI6wbPg0r5EXff/IHXIIjD65YmrKqNijPqmQ6SJl5jBnKeAysFwqMtY7Ib07I0eJFoem0ulE06wvI5EZ4w7r8SfEt20rkhsvm0R2awmte9R78/UffhLPOPw8zi7OYGM5gudzSCEw9X0YiVAJkWkhObfO1tk3EWfdmL6prg6oFXPJln0VY5LYJk1wpDyTPl8zBmw2xYWXgxuJyE7eXWzhh8xR+9L3/gSvf/gX8/Ue/hVRuEAODg2g262ZP74u9LWAWdevadOmk9EqZJlxeAT40syeSQqOYW4eJQ/aAE6nsmNVNz3dLv4cCQuSbPYvIaEmyHHIb74yNDGB/tY53fPAmPOExG3HeGVMYHc5BrN9lTKKmVAFx8k3XrIeNW+CjEFuvAu8gjCAs3laPPebS7G6Tcq750SL/e35sEqSYexArguz3UZEVITu8h52cGY2tIvdKB9aieatuzm7KYj8vk02qZXVfXwZHZur45w/dgDvvnMf4xs2oHJmPuQfaU+ybW+hefbob47DoZmLmNkaMi3fIvBciuaMvCWGjcoKYfhzfnFyZw3Ugnc9gx/0PolbtodFMaMcvxVwhncDYUBKL0x0Ukz0M9Kdw2wN1VOo9lMTm9z8oAbwYvfRJWzE+ksVqtaZcCSbUuWOlFV5KHI6kq1oYaHKjj+Ts92FEZfpd4xxxXOCmObzHRGLpWQ+2Ch7lf6DIn83+fRO1m0M3QUfK+PYRudALZX0udexD0qLD/1psGf9AVyoP8/HxqvOJQjw4ER4fdShC4E6TMaYH0Qsfa4rjcALVWkPXiEIxq3HA+vyneF7JUXLDJZupGTqcFIVMuohGZgQbp8TpsYnlFXb/jjJTophCu7qMnpCETZYrRYeMzsQGXYoxKcMkQKrZ6/aaq/uBAh721zFSAAiJ4vVhbivzQGdmqKuWbbruN+9aVls+oxsr1j0KmYfGK4SS5aFq15tKVgquU37HaZgE309jLm0e6QuOzijTTrbiQiB3WsY6zEBMNJhKZ5L21pyf+0Nidbc9XCQXptBr19BLV4Fk3pANGzvI82bwu/yMXL5Pj+E1f/o3+Ng/vQVnnHMOphdmsG48i8XlFhotgfl4bLpQty0/25zoOMeiKyALE/nYnE/aVmhQPef0ck7IfHeEga+2rJjyMLS7SBl0L1ni2x5cwJrxEt7zjufjqU86G2988ydwx917Mb52nR6TygpZVvijbkUBIUUnGIUdyPwYCIkGTlQwAVKHLlc/WBcjXVcUiGj+4r6oBTKCwY72PY5OcJPm+IcQtRibZNButrBhwySyaeC7P9qNm285iC3HjWLtVAHHrRtAqT+vRYkgK67ECJC0c0x8Whe68IgI5ZuwSkE9C8hhbv1Hu1d89q8bWZRyKGMune/b9XkoaT04GAZjEwul0RmtzWH1uCL9uQMR3kUGkxXbuAW+Frb/oUPL+OZN+/GLGw+j3kphcuOkMaqI/LjUkmiKbzKeYBfNc7nZu4zVHCs9UMZzH2KJ6wIt6zpho55QHMQ8OXy+68W6hwXlcmns3bUflYUyut0+NBrU5PdaCYyPJnC/mMq0Ohgo9rB9VwU/u6OMpz6yX7kBHsfx0PMrz9jkWAlPefzJ+NzX7kCx0M/sDNtZ1aTHRhBSBGjtrQZRHZRXm8gXCrwWps2PPDOiUYmO48wiN/CaYmY3drmCTTJRTvOWcFmsjwQDwioSYP4gXRad6GzoGwsqu3ccRZBvaLvMlVJjynVps+7mTkrS9XAdY6dGRGWHCNykjbkaLAAj0ibSCSwsLuOEjSNaiOzaOYvBySGkMzwX0QjYEgaN8OneJN1WA9mB41AslLB5bRqzczW06o4KmvRWC4UumpU5pPNFnkcv3lMJ5AtZPc9Cx212kqpdSZZne7Vi/38wGPq/9zqmRgA5MVvoJZV1GfTtxvjnRm6mFspaN61+zG7SOCXRLElvRLKYZbFIJkT7aRu5OfjFv5+VpOl4deEwAE1uTFULRBGRcixKEXCZmgXDhFvbwsnoFy5sZnPyk3+zrO+wUwkpprGCbEEeIvns/hDY15pUSD5PvtCHWreNV77s7fjox9+K0886FweOzGLDVB7zSzU0muQRaGdotr6do+DgmDWpbYgam6kzNfm6NvPVbcxBcqIcSO+oxMRgtayIRZTQd3imgtVqB497/Gn46XXvxn+/8tP42D9fg0xhGH39A8zXNncz77Bp9uRJcNbph67AiZzR5qMLmaNDnrImxCNb3IIawBzegp+6MXjYoNgGZBas7CYNwTGbZR4ndcdCLJ0YH8HISB/mZuZx7/ZV3HXvCvLZeSVlCWoRNOeuVuhZSE4Yd9h59E3ZmxXjRgQZlRdjwdnOji2mdnDEiZAvOzp3UnT5lZ/BYINrMKqiKKandk8B3ur275bMSAYWZ9Yqd7PzKrCxBKksl2tYXeygl05iaGQMfVlBnBpIpa3IcrTJUhUJNxsC5i6dMU/3eAqe36tHjUMCgmacDe8e/V7RMY6RHbsP/fyOFpJwuro0i4O7dqKdOxurK10MDqbQagCTo+omZPN3Eha/9eMlLQAC6fTfe9nl/b1nnY/PfeVXoVHmdmQpfYaC0Mo6g8WVMpLNNi6+cCse3DuH6cUKhgf6NOqb64d17rYGMAsjBvULCTlkbBxVBwR7W7XGdi+TeHaHRm8z9Y7PHh0DVXmifyd+IHIu/Li5qTtZV9bOtowCbBzrEmwiF/5MU4Lp6EBSnUjl70hIVB5XcHFlkmDkwSLs+zTK5SoufsQGXP3PL1Ynv3e/50f4l8/fgHIHGBkdRrfdJJ8poF0exsbnOiHs/76tmBzLoFhIY3bWydkW7uUk11YN7doy8mNj2jiKv4kgg9liEYVCDh31StEVo4pE4zAqMwdzA+sa/08G+H/y1REXHs4BvUv32ZF2Ch3jjdq8vmtWwV7p++5A4potuu4EZ/NH95t3qoC8uNCYrM9Sp0JHaDA/pXrs0pQkaA+Ty6ScVCMbkccCBzja2MrOE6DTHeF1qbiVudtpot1cRTo3FKJVXQ+vD5aoISw+t9A3hHoiiT992bvw0X98M04762zsPjiL49blMbdYR6PpyWculbH5VRBKGeyvZEpzAUz2VOalsb8WGyzdf7DHFD6EFxbesVlHw4Kes0X5GnEsvOfBHtZMFPCBv/0jPO3SC/CaN/wDHnjwAMbXrTPnN+9wo5k9rwXnt359XBLp0KEem7rvWXa5jT3U897Ig8HCNkYKdCMpH1JSMmQa7PgoyVwkSVoXjoaEH3WVCdxsNhURWLthPdasTyrzX5wSlSvhuUGOEtmvEZweye0cvmVXxcIsmtty1ur3Ja14ZczgYwMjPFr4C6+j6c3dw99pBHyXqFiKqWn4Hix83PHNe0gvAmj5GoUjBaa63gsZZIpFTA3S6liupzwXsnmks0LqrAfiLrtDG6sYrMDrbKMTlXm6KsdGBQTHjFjm82D7Hh+pBcjYjl2LglYsHMh9JqyuNCMoaQZanTZ23Lsd6fPPxuJyF6PDSTQbku6XxuBQEvWlpnZ8A0MFXPPzZaxU1mCgRCnYQxEWeZEz08WjL9yE889ah7sfWECpj54bPJl8ZjLZLCq1BpaPLODCszbjrW98Kh5/8XG4Z/s8nvfyf8XKch25rCffmROe+gk4kTJcJWPLmzEW8XZz5HSyrUkwBfFx3ww7Z/RV8q/ziGqOG1Ul4IZMYVxHSn6nZZwbPd+eVxBJkP06BRK3kQk50oyNQD0l1FckR0lMbSGfW85po9rA4y/eiqnxojY3H3j30/CHl5+Ft779a/jB9TsxMDao4zEZRTgS7M2DBLDl+09ErziG4zbmsLLSw/IS/RCo5ff1O4vm0iz3mXQuxruBZrJIodLu9XqJXqLVSWBfAo2fN5f235xde0r54TQBOvYKAPLzkMpmw7wxbBL2ALjNKX0pvDOwEBuTiMnN4H7VLgNzQZESRIRUkpJcaNv4DUbWatlS/4KZhDUY8iBTgmiugPJyNrn+ISouGFGral/TtTqj1xADC/AIsZXyv3QWnbbMuWpIpgq6mBJVMLdACz7xxMJCaQhVJPGnL38f3veBN+Ds88/B/ftmccKGPFZWmqjWZPZvXARDAlyDrpulGSDRXIUPqWz+6hugUL1r1OXYaCkqp1Jgf5Ee8kGL3NyUpGk+CwwlauPgdBXL5TSe9IQz8JNr3o23/fVn8bnP34hOegDDwyMMH9JrJe/vYTHuQWOdbOicpWCK4EP3KQgZKwFqt07AxhY+rlFURWkXBjnrvhBLIgzWoeYpr5tcCtXKMg7tvg9nPfapmD08zfNmUjb5fapIS2e/C5y7EMmwrBcPG18YBwdUJRCw9I/yqwUaGX/AC65QxujheyHgZC8bati58I8lEsKIQGdmV+F9ouIuEPP0G2NoRdhwzNnRiXTGVlfhjJMu0ymkk+Kq00B15XBwD4wNfoM0NSA7eh3lnjR0wWAbFnHSDRiZUzrIgJoYGYsn2lCWqHjsGbPeC2lNXYzZEosMN53LYs/dd+LMRz4PM/MpnChjw3YPfQXxOEjh/tkuStkE+vrT2L2zg1/cvoqnXDLMovnfqQDkuAQlyefTeOHzLsTL3/BlDAyMaZPituRynIcOTGP9RAlXvv238aI/uFi9NeS+Pf20UQwVM1iYryKvCCjlwG6BzeWGnCb9eYr6OF+FcKMXJzTM8qNy90vO513WzLWUHilHeRRoeJKhUV6Y6xrmqiwPG+KolEUcpaZsKMxoy8OcbFwbZS5EjVNo0Iy4HI3hWIC2mw309WfxiU//DBefsx5PffLJeqznnb0O3/rSq/HJT/8M7/z772JmqY2cEPVCAqCjFkBq6CQUB1JYM5XHzj0raLWixiPyfUmgXZ5FKisoD0nojoqVBvqt+NVr0Ukk0ofTndX7yw/+7MD8H7y7iZ+8+GEtAI4hGaC4AMgrgUw6E7HrtQFkp8BKkguzM33V6c989rkJW7eg72UPhOUF0GrVDXBMOiIblksBnXhm0bjamQQSUuT4F25wIddZsRD+56MLg+x8U/OH0mexRBVIZ3VDEClaWo1VdLuSthfNrWXTktm2yAUd8hQYrdg3hFRpEq99zQfwo2t+jl5hEtt2tjEyWEBfMa2klbRptuUlm7JaWlq3pQuZV8EuwbTFQM6XFEQ6pbSEQfliqbZ1s7aNyCHaCM4VjoDnInSxvNLAXTtWkcgU8Y8f+FP84Ftvw4XnTmL64D406w1kxYDdZAhqvqMjGHsAbU+i+1gU8hLR4OIwL/+Fn4OhQyxuZK7IYkr2Ey2sYoujmw/5tZHr6TJS+dzFUh/uvfkGzB3ciQ1b1iGTS+s5zMj5SbNbErRcumD5NnOyphRMPhMzLZm6Z3+v32NfR5tdm8nr+8j9wKLKE9d4yZ20qMSN4OLGnxHbtF1fb4TycO6cGGXWzvxaR16MaW8S0IgqG71nePnp0vtWzIHkvmSGgIzuSkODmNlzC3oiXzRjlkDWC+FP1hQHvbkRf50Loc+Lpa7bD/QxAcEIk9jac6j3jIUXMYDHEEGDy3lP8Vkm7NzR9M392+9HYmUO5UYatYYb0QBrp9KK6MhfZMXcKpHCl344+x+B/+Fu9E3zec86G6eeMKKSQB2jSD5Cp4lGeQWvedGj8NPvvB6veunF+nkzWeCBnXN4zu/9C7bddxilYoZmWi7Zc5g6GCSZN0PMHlsZ/iFtU8ZVLct8MCtes7ZmPojzaFhQOeQuXITIotclz742eKFu6JWP0ZQkTVlwlMDHP/t7+XGQ22JolUL8bH7cS8Ct2vkzI0vkfC6L5UoNz7z8I3jeH34ct995iF+TBF720kvwjc+/ErmkBjrYeeDYoddtIldaj25+CidslBj4LhYW5LzaeC0gcUl0m2W0V2eRzPabY6p6siKdzKBYKtp6J8gveolcol2ffrA5j4ZLHx7W1zGlAtBlQhdhk+35PNADMnyGbYNANZCxpDWHRRXa1T+z09UuWDtGuplxdiiaVYvLtG/22ZjIT5y97TtQFB3sHZAXBj5HsgfF9aL2QNgI1boe6nX1/ZUrwPY0cu6yzUfmra0KDYJU6cDOWzdjJeek0E2YT0Gng0KhgGRyFFe86T14019V8fTnPBX37FrCacdJ4FBPGcyyaTuxh6oiYxxbcRC073r+7FOaVbAWBcFK1lnBcqVSTMjSwqJDcmVINuM5aAbTki72Hy5jpZzBRReeiGu+8Tb84yeuwbvf9zUcPryE8ck1uplyLmnFgF0PjwP2JSbYOIfNwM1IYvJHGQV4RLGnzYnnt81MOWOOzyxNlqn2oyzOWGAKEpJUtvuPvvRpPPbZv4NTLjgPzSpQKdfNHImeCtHGKZ2e8S0s4SxIu/wO8rGAG7bY/u2IlX+vk6P8VOioQP7OOB2BqOeO8bEZMP/NiXAmBQySzKO+OZDzwiw9bD6xuGXj0+j97K5EVjylkhmk0zn93v3bfoDV2R3IFUrMQxAJbJgi2CZ71HiM10+MtxypoMOmoCDmlhcSEKNoZfmVpDn7fOqBY6YzzjFwIq8X9kr24s8VKH5laR5ze+5Has0lWFoR+D+BRh1YN5VFriD3stlyj2Xx9Wtn8LaXbcCmdQU7vuh6+kuL304XgwM5vPIlj8Zr3vpVlPoEBehhYWYZ77nyuXjtH1+CmoQqAlhcquC9f30tPv2ZG1GVnzMxogz36F35mVWJZDa4Dqlro+GjEP/ymOlSNBoy/ousL8LNCD4hlKMo1ieKKUsEpcTQEBafFSknxNYwQ2DiXIJIoWPk5eBs7QoYO94w1qRaxpU6Pprg5zuaKyMWxmI+lRsu4Svf+hW+f82deM4zz8NrX/VUnH3mOqxWm+qEKKiPFsM+/pCCZXArssUMTtiUw/7pGlaEOGAGbT6iEJ+V6tKDjNHOFkOjIWPRfF8J2VwurGmdZBqpdB21gzt6a9ach8NXPbweAMdUAaAswAEVFyMjATNaqjIhjFUniXHkzkVsdycFhbuOYQ3c0nXux3kwXfJ4E5Ok512/PVgO09ncihU4TR/cPS6SnkRa5ODvbXBsYForOccY6uaBTj9vKzK4VYQ5elAmGB+gVV9GJjeArvjk09XC9WMKUTHqlZ8/my2iOLYB777y71Cv1fCsy5+Nu3fNswhIdbBSaaucReeAEm3bpo5f/f5tk5fKXc4RzTrouEiFoywgMg3lQiL/LgZB7BhJIJI/y8Inqojg9mUogxCaVM+fTGCl3MS9uzsYHczi1S97Mp79zAtx5f/4Ej735RuBVAkjI6PBEjnedsr3y3SfoTxRkhwJUpYd4HpwS4wkWdR0vhofbFJG3/gCF0SY96IciLoobiLRkFkifpPJNq790uew/fZbcMZFF2NkchL5XE4Xiox4AXhRZ+oKObdc+KIiluucqwHoiRC6OoP0u10hM5r+2aBHn806zOpjC/lWvVoGIUXMcZ6fyNkxpvP2osBGVXYwhpBY4W0bDwsybvrOM+BYndeIiXQyOqpgaWYvph/4GRqrh5AtDERomtvThsWfigUr5yzKOUxhiHzZ5uWdvxfYhvkHy1k5xytLC2qMkxK71mwGmVxGZWPqkicFQUfMv9xQx21qg1cfdt96C9b97iWYXQbGh4FKs4uBvhQmJ7M4vLuJXCaB/v4c9uxN4evXzOJ1L95I9z4dBT3kZQoHOa4X/N6F+MTnfoIHDtZRKuW1QNq5Z1GJw0urTbz/UzfiHz75Yxw4tIDhyWGMZLOad+LBVu7ix6vlxFbeK3qqdD3hGkBCqRVrzsI3eFuLX218jFRof69mQfp3borFryWyYNwDu18cJaLywIh8NpqMikM+T+K06Aorl1K7C6THU4v9eeBxWJw562Sf2RkXR9YcQ4Lk8o+MDWps+qe/8FP823dvwyUXHY87792NSr2JvmwhGud1WsjkJ9EorMMpG9Iag37kSJNjSn0WfQRBtKG5uAvp0lptatQ1VflawMDQgBY+Upx2u71eqpju1BtHmkuzezsnXvKk3uGrt+HhfqWPpf2/hBQ6Am+mxQqY8aEBCtMF2+w9dOW36tRuQJ3NGvQeBFP2QHZ9dJBJo1uXG9IKAVmM3M1LXfgE3mX8rz9QdNhzYyDTqDr/wEKJQlKXQagB2kJUVAjngM1nFx1lzUexpi7XCc5lQjppSphKBql0iRGgRnwIMaA2i9Mc7K6Q1IooTW7BB9/1Uawul/GSV78Ad+ycxemb0hgZTGJ+uaEFSTYreQBc2Ok3Hy2+ZEh7MUOYTyFCDysS9ztb+HxeLotdJgWVVrlxjHQaWvAIMpBJU0eckK/j72cW6roIbpwawL98+I/x/N9/NP76b76Kn964E6WhMfQP9KOlmQLmCW4OaaFrtHNFLwX5Krf7tWAZ40m4cs4h6ChZMCb/MwmcvKj9N/c615AbCitFV9/QIA7u2o69D9yHQqlPfeX18yo50mxsg6Wpo0Vx0p/FoOoPoxySeJVJR838RrqRhJY8RrZMesJl9L7SEbqJCpeBqBukAY0759loJMzAuRlIxgALAIun1Thd4cU4WUsy4t1dLZb/buMz76Tkt63mMprVVT0fWen8o5Nm8kV7Ho2Iy/e066YHbXu7de08qp6ZVLmZjwFCpuBotZto1lZw6ZPPwoknbMbOHQdx9z3bMTMzj5V6SzeOXCaPTE6K4CjzQjYZ7/6y+T4cuvdOrFmtYrlU0IhYKb4kJ37Thhz27aohbxyTvqkhfOrfZvAnl69DIeu+CbFXrGmXe7yvL4c3vfZpuPzln0GpkFO/hH/5zM/wwLYDmJ5Zwd33Hkb/aB/G147oOtJpSNiZnduY2sVHIMwv8awL7/ad6Esejef4BjWIeGxoKh4zKIKVsbsR2g0jZbFwRbQRsPdVhMUDcKQQdFTOLL4jRp/9YgooJvb5vWKkRdtozQPckhJNUaROfcwacIKM8ltslqUIgxewHVpGj02Oqp7/Wz+8B/lCCoWSdO6umhDFVhupqTORKaRwygl5zMw3sLQsfIfILIprXQat8iF16kwNjdgaYImAXaA0OKDqSeGMtDu9Zrovc6gzM31Pe7VyYMOpp3Z+ict6D2cOwDFVAEgJ0E0NqSY/mU0jLf7LsiBqCpv4S6dpK2kxUyEIR0l53hHHiGQOGQaol85cDm9yhsVOj7a4Zj3pHm4a60lpir5fYCnbYu1mJC5L0jAhjz51wNosffVBsA5TOQfpEP1JxrhUzrI5cj4taJ8ca6u+imQxoxBrgLfVMY8Pnc9EvdhJpYvoX3cSPvGxL6JcXsIrXv8y3LmnjK3rExgfKWB2gbC1QPeuDuD5MXRD7YedAcvRgVhmyjMrLPgAEyoMzcJJfODlHDlKIh9QzIeyuYyR+0yW2BXTlZYWBFJI1JsdbN+3goFSBo+9ZCue8J234otfuQnveO/XsW37PoxNTKoDl6YMOpfDroO4LAQ0xmfKMea7bvix7lbmy46POys9cCC4/ZL5zAtuC5kl15ltKjkjPeQKBeTynDcKaVKvQ1O93GzE7igCF1k3AdKfYxufkqYCRBqFGZFLETm72Y0YMN4w6rAF1X0zHPoPygkfRkRMOVunI0mCSxaZtU7SoasW/Kzw3nK6nsP2hIxdNaGchVQK+ZJA/vwpuj3GiHJOdPVxl3wjOTse0+yui6Jr9440CqxyLw/b+RQ/q6wu4A1vehFe+OKnoSbZvehiYW4FBw8cwc4dB3DPnffjgft248D+g1heXIGouAuFEjJZFuJ6zTNZVOcPYHnnNvSf8QjMzXcxNJhErdrBhnU55It0CZQDGhnJ4+77V/D9n8zhOU+dVH6I8GTiL5+syDHLc/OsZ5yLpzzm5/jxLw6gr5RHf18WP71lp56zybUDLJjlHjI0jaRgRynYhfJesvm5NSmc2R9dTLmMNT4S0+fVjk09UUxZwKfCpM5mbcsNNkKI9AyZrJKkZsWrGBbk0bsmKVWvljA+snvFw9PcitvubaoaBNllY2a3PRsjG++4jtZJoWx23CFVNnjhNqUxNNJPpEuufrtBUWujhuLISWgX1uHs49LI5Ho4cLCKhhSFnZYZWdGKOZlJo3bkHqQKo2oA5Dbs8rnzxSJKfULG1qoR3VRmuTTYuXP60L7rs4nkg1dfdRqtBh/m17FTAJTLSI5aqGoyiUxe7DQX9Z+8G1N5oFwM2XBsMaMEL5opcqOMuiWX/6neXSpam2Ny8+fiRZJNxJyiIUbE0A+kMNPGptLs/OhcZgSzEDbE21r190KGox1gYOiqy5/9HQsDzvdInLPNxrkHiS5a1UVkSyNahbqlaAQLWjJX6KikNspjcNPJ+PIXf4K5uWW85arXYfuhBtaPtDA1msfsQhVNddw0OZUt+Nr52wOs76XuuiJbEhiVroo+r6VvAK8LlQPsNhQusw1f1AICyQrx0MccDvvVq021WZVzW661cM+uro4Ffv93L8TTLj0XH/zwd/GxT16H6UMtjI6PIJfNKrHJI2KVS2GKAMrtoh3QSWQOZWugkRHW5PxxrGFZ69KFhwwHd23jRuWqDS8O9dppyk8svCQUCGSGKxfAC0FNtrRvVCmba/5FEUYLZu82dNZq96gYM3kKX4Awop5YqEmBje0mOvKzXV1ArgjPsy6cSkZ1NbYv71HMrhoOCRLmBZI9RjwHhnB5AWJugyQWRj4RnjDIzHa5l9LBoZHjhCitkM9XJHOjD4V16Nb2uscE0R4hEbL7deJjrVbByadsxfkXPRY7ds5jfrmuTn5SjOaGpnDOozbhEY+5BI1aA7PTc3hg2wO487Zt2H7/DizOz6PSqMmdgUxGJF8trNz3K0yd9wjsP9zF8EBC5YDC/l+/Po/dO2ooyoin20P/WB8++oUjeOYTJ0KjEU6q/cafIbnkuXQC7/7ry/CY33o3EgmxE25jcCCvHbk0M3otzEckfH4jOLLekXvHi/1oFOrBVvKPwdzKAYMQZ6stcWS8YyMFL351HVQehSB3KuXgpq0zfpNemzW6NieiAgprJO/vEKnuXE1tXNzqk+ugGwFpG+XPbzhdnhJIXhERUhv1usQwrLHGzbGv06FZ2yzXXWWgqYU5JCYficG+HrZu7cf0TANH5ppBDkmPAUGB02iVZ9CqLCA/frYdB8nWzXYHY6MjSEp0ekNGBz1kB1PNVGJ59sAtdx150uMeV7v66od/8z+mVADlVWN32uaXzsuDYouhBYXw+sUMLaz9pWkFZ34PDbJQ+0qD69U5zKNkNe/ZTdh97swH0J9tMpFls2DErTLjVUYW5U7LkegCZmYyPsILsZdWJZN9z0he/Zx6TLYJ2MPnjCdd7DjoU2OeRnUhpOLpcdmD6U4j+nMstU/PXi+JkfXH4bqfPoDXvfJdStqaqfbhwQMtTIwV0V9MaTUvxy3af12wFEGxh9pIaTLX11m2VJqmHgjLnu04MhJgLkCX8kGx7jRCoGugfZSjdrXmmqgOhSotpC53fqmBbXvKaHQT+Ku/fBZuvPYqvOLFF6NbXcDM4WneE+ksAz6sU1HIXZEaV1vI33HFVImaksjsmJUlZodu3Y/KCr1zV0ie7+XngGMH1ydbsJCp2mj/6nN/c6NT61eSkajJlu9rWX6BjYpCoUG4VNnXIaYger+wq7hbmWvaDXr1OS2PQT4p1QH8/AbxCvwrJbWSNyO3NP36nvybpcDpcUnehf27wP+ip08Yi9ueD97vDFdhRkcw6T+6SHC1jHd9etIs18GRBHcItM4zGCVZgeaFKQt4FkRuHy0bQnFgAvfvqqNc6aGvr4RuIoOVSgcHplexbfth3Hz7Xtzz4BwWGllsOO08PPuFL8HL3vB6/MkbXo/L/ttLcPYjLsHE1DoUB0o4eOvVSB45gnozg0qVxyHjgJOOF69XvyIJDI9kccNdNfzwJ0t6Lzufzq+W7of2n4w7Ko0OTjtpDd76F8/AkelpLYwYoGMIk4XVKMTusLxW9CZ11KCaKM/AyXR+Pdzsy/3wQ3iSbp7ejUdOforECWHOVAEegBVM1GJEPVVv2DhGvidCTd2dkT8jPst3WTP9N4im0iUwUu4ooqrTCgYjcZQkzQ/VIhFPhZ/HibuhIJWC0wr9pKxJxmDVNb/ZQG7ifDSTJZxzZr+SJ/fsq6JR4/tLMmZEAARqsw8gVZhEIl2iesz2BymuhsZHOHbRcQh6feOZ7vyOXa3K4kIXl12GX5fXMVMAYHWVN77K9YBcsU/n8XrzaJdgtp9mmBLoTWZDqQ+CGmYYBGppYIRz3Qs8hWwmz+8zQx7CUfEZqaVZaRUuEC/n4m2do1FHq12QVZ5O8Apdrg3InUilUJw5W8lxeEa1V8jyb1zsolhKklQiina300CzsaJ/JJmMD7OPJFQeaAWEIx7StY+Mr8G2B4/gZS/6K0wf2ItaYhw/u6uHUl8OAyU+x9I9ykehlMp1uly8ZVRg5Qof5NjG5OEymvku8sAYHCoLhm6I1j3qIhLJyLUYajXNyEZIZDrfZC7Ywdka7t1XwcDIEP7+b5+Pn157Jf74BRejsTqLuZkjeg6zedH88rOGaxkKMkdjCDuyq+UiGJjbLq0L8keLSnXSlXWkfj204bEgKc9TcOln6M/Nz907IC9InPSmn05n7062UllGsFslcuSQrc9WbRzl3Zz/m0Y+c5H2LlvH3CbZYkHBglVhTd88lWHNz+6de4iLDc1d5LvPz20EMCN4BjdMRUqIlBERoH5anlNHCHz04FwVH40RajauhhyP3ENmNOULPWuDyA5YZbAGiwsz++De/ajXOzh8pKnGOXKcJK6mCJOnsqi3EpidreH+HbO4fdsh7J5uoJIYwvCWs3DuU5+HJ/z+K/HkP3wrzn3cc1A7sFc/w8oyY6CrlS4mxiU9Lq+cADm/8jMKw3149z8f0shnyxuzeyr2n3oC8H6uNjp4zR8/CU967BbMzS4oYdYTMYOvgvNajAzqCXUcQ1oIkCl0vGu202ocJFehGE6k6hS7x2PGReJm6lJProv8TVvS8kzRFF935KXeKNaweAfNvonogxMqXT4bt5Pw8YQUbO7iqj8/FlgWmaEmAxrLdEFH/ORcCOnwaAk20SJY4S126g2k+zahPXAKjl+XwPp1JezZs4qZI1RVhGJG+V1JtKuzaK7OIdu/CUlJNtIRQFbXzYHhYZT6S2oHrQeYTday/c3ZQ7dvO1BYM1Q9ddv/TAF5uF7HSAFwBQ4dPmwzJy446ax0e7GLbTcciSreBVkYj+WF60JvyIzP/nUj881NutNMSuE3vZHdWMcCgbgwhl2CHAL7rVaIBs/pImUzfCczBdKcpu9ZC803sovEijjI2Njgh6AOalcjDTM3DS/ju2g1ltBuV+2h4QxOOzqHyhwK1BEFbWnlfA4NDWFupYGXv+jNuOmGHyPZN4rrbpdnJo/hfioMtJL25C2TofEcOo4SEQVdJSD8AHVcbBlK4LCxmoYkFY7V8xqY9jwb5EmwCGAUs0SwptRatil2m8kemu0u9hxawf37q1i7cQIfft8L8OPvX4GX/P4j0KktYHr/QbRaTWTTnOfKNfONnCx8Rp8SKuU9oedM7xNTaYQwHn5mtVk1IynGjMYinR1tiM3ZHVSPOUDY5fJN1XcGL1A8IMiCS3SPd+tiKwrCSIGLFTv3SKnhCzmvh3EZlHzFBd+LZRILXf/tPgL2vX6/auFr/hghNla+1t7HyZ9WjPB+Y7eo/Be9qc20xzkOFpXtkdu+8DJ/wu8FI2ZaVLWnTyssHrgk5p8fWyEULbGCJ5vJYWFuGosz02i2sqiWydYXRQYtgD0mm2hULptDTkaKSGlw1YHDS9hzcAkHDpexsJpCcc35SLQzEgmI2SVu3Drt6SZwwvEFvcd5b0NRgJ/dW8G/fHE/5bQxV8L45s9rnkDTwsQ+9L4XYajUQ6PeDByETrzztwLUSc96VXwTdMKdNRRuYEbkxlIabV0IFzlwXkxaqjC6ETcNSSXnyNZQ9fGPGhN5bgTp0fm+up8K6iP3jCGdvqZ5hLN01+YW6Vbrjj5wNEfkRo/FCgk+Myx2BHGi+VksxjtESdPcLTK6cj4M+BOEOC6P6vh5yOcTOO+MQRyZqWLvgbrZGpDx72ub3NvV6XuQzg0jkSoEZ0spBGSUJPHrJn/ttRvdTnEkM9NePnzbvl/d/supJ544f9VVcYju4X0ljx0AQHQAPrPqIp3LI53L6QNMohQfQnl5AMpDXx48kojNgpks5nCsJNjRyIXPCDcK7ZTMSEReDtH67N9Zw26Z6nndXixECVqejhVb7Lwrte4m3PixrouSG5tV28+XTdUfdB1XCLGovhzOkf5c4UToGyUDKZHVOWVKGoDU6aLYN4hkcRJvf/MH8O1//Rwm1w3j5p05lBs5TROUVDu34OR55ftTJshFXOF66455DignjF8LJ4XJ1+r4wCJ2leUc074b9cB07WIcFKV4qXTSoPZGu4cd+8u4e08FG45bg49+4CX4yfffjtf+6RNRSNVw+MABNOriPS9dX9R1KuvbKcu2CHFzpGLkqILJRj4MMWGVGEJQfLZqaJLDpeH+4ac2KNJm60Z282tPTTXvXS8MKVeysZPB7j5m4AyUaEA4du1+3ADI/y0aN7Dr9/EBN/9AH1AilZlNxQuTmEubGhXZJuPSLQa72Hvr10dFRPDs98IiZuRC224z5XGb5mDYRBTMi3GeA/5UvX6ehORvHMsm8AwD13qj18Kdt96k68T8YgPFArkqrtCR3wgPRdAlhg1xoxJeSj6TQyaRUXloq97CymoV0weOoDU3j2otg3pNpJ1AvdzFxg1F9A8I0TUi3Q1PFPHXH92Lg4frYRTgKFS4t4MXBLBc7eLkLeN451W/i4X5I4rYedPiG3kIqNKAGx/NkFAZoUzGG3IycUqQD4PuDSYPpEBbowRhDA6LgRxtXBBPLVXklBs7bac7dFNVRRAN09z9lEWKHB83aYISgvZFRmhcKw3xFJWSFzZ2zLIhKxJqKJbBYuG+ZjEoKCLtfQmWyVrnSFkMrUgmRYaCzMQFaGXHcMGZfcqb3bW7gspq8Ofm2qySxCwaS/vQqiwhO7CJhWYyi1Q6qzwrMf4aGh5Et0kyajOR6BWnEvO7b739/vpideeZl/6RuDvh1+V1bBQAVwgHYFUZnL6Q5vJF9V1vWUa0z9N9TiaVqTPyfYEJ8aUmWfGZoatr5OukM2XBzI2aDliUyoQbK8BwFrLhS70u5MZylu/RCp1VNKV5D1Ef2IqpdqBW6fpwLu6IRcKfz0uVM2vzOq/2fUbdRau2YA8g4S9HBCJFQMi8VUiNiYgJZDMlFCc24TMf/wI++Pa/xvBgCvcd6sO+I2mMjwhDOcOvNS8DhuEY89o5EeanrtbEMShdz43NvAnXkhdA0zUhEXGDdGKb126qNLBFhh03NwzRv8vnUQKfEA27Cew+sIpt+6pYu3kC73/n5bj5x+/AlW/6bUwOdnFk/35lest7iMrAj4cv30w8ZCia3HM2GtsoDWan0i12rSxJLVxbnQ16UUFYURc57659k3VHQJMoamiS3j/uW2CFo3dSuom7vMq9Jo7uABXGD0oWMyxnC20DL3NxC5u0bBgewGRaa+/Mgnul3zu2YPrM1pQR3LCjkYaravwdAsLgz17AqN2u2XI9bO6ti7uYBNkIgAV2D0nPl/DRTXwUZiQvZ6AXigVs33Y3qvUqKjVBaaXbl6+Xjd9c5lT65oWOmdlofLMbi5MjlBJTK/GpOHAA7QYwMyfqFnJgspkkTtlaQr1uEtmE+MMncHA1iXd+eEckdYvlPnCEJ4WB3MMSnJfAUrWDP3rBY/D833skjhw+jHw+H0h7pPvw/gsjmWDgZHNy4WhYoeCFnxxfsymSx9hMPRSS1qS63TMXDHTazcCT4b0r3bynYwrKZbI7/V75c/Se6h5orpOE5gUVaNnz0qVBlN+X+n1WoCoxNIlmp4eV5TK6irYdPSZy0i4LUvv5fpyqwGnafWoIg/qAJNBtVpHu24LWwGk49fgcTthSxIO7y5idl+aOyAeDpeR95ES1UT10F7IDG4AELecZLy0W6G2MrZlA2tJgm81eNz+Wq6AzN/3AdTcfOuHSx9Wuft6Vvzbd/zFTAFyBK4HD29GulyVYTNckqfgyMuvVqjfK044eOIf/48Qugyq1m7YFTBZdMov4PRrjK3M4GwPYLC4sYAECoyWrEhCNXCMVarvJB4jFp/mC28MR7FmtEw4e1/I/NS+hllVZ87HZMc06GHca5D3Kh3BLUmtYVcrTQKu+wK7NuyLTl0fyQ9tUQiynEdqkwl1zAn743Vvxupe+CZXlGWyfH8aNdwN9hRSGBlK6WcvCHNKNQy64G394R2wuhqoFj8V8WkchkcHa2aUTaLWMUGSdocD93p2TOGgMevUOELTBgnTsMymML+/TBfYcLGPHdB1DY/244s3Pxs03vAuf+ugf48Izx7E0exjzs3PotVvIZVPI2HhEj9XPq9vEuqNjuJ8cgWgZLySShfoFUHKUu9MFZMhDpnz+6RG0Mfmc2RM7+90XdRYgEenJOXV+7YKOP0SoWreoIVj+vfbtYTGNumdeD4PUHdmyDd/JVuwmzbLXLXadjW88lvCLKQ/8U2kMsRVbTj7zGW4kS4lS7fQY3GjL0t/82L2Y5/mxjtgts63g8WOW5y8taXpzc9h57wPoJAoolxso5s3nQUosmdEbKhf3j3D+hi8dPFUycsygvjSHbmUFM4sS/MQiQCSBJ57cj+HxDNodblzyWcamCvjEVw/i+p/NIpdRnTi3KjME07GSoFvdHuqtLhYqwGqjg4+858U4/9xNmJtfUetk8o044ox0+u717yFGovSQS0OyZirVQ6WyilKmgamxPMrLqzxHgdcS3VOef8KkRBbnIqQVsxzhFvg4QsnVlpnBNYxIkDLrXTIt7yVFeTBWYpGiz4mQXXVEYNbPZssr62wi2UGlUsZwKYlHX7AJnWqZyZ1GANYiQ/lWEfrhSCkJifIenqlCVEDpC506UplRJCcv0BTH884dxt7pCvYdbJKrZYqqrgSticlSMo36kW26FmdLa/RXzYRJUMqcL+YwNjmOjmSbI9lrdxKNiY2ZHXP33X99Zf/Mr8658Jw6cNWvzeZ/zBQAtFJoN7u1lcOpZOJgIoFVJFLdYp9oZaO4UiO1GlEwWjRDQeYe1eFhsA1JoR8uYBpYITNyN6ewxdC7EC60lpKmeb/uDEA4XKWERgRTCNt2aHbwrqW1bszIZ4YGcyPQhDNb5EL8MBfDQOyLwbc0aZFOXqrXBFISUylOgbVlGsEojP6QmZllGDjZxzMLlFTZS6lh0M59C/iLV/537LzzVtQSI/j+rT3U60lMDqc0917npzJGCO9JDFjmnoacB3maIx0eEhMUA95EmtOhFBBCptP8BuuYeB4pt5PPL34D7g4nn0GKB+l0gitZClgut/DA/gruO1hDN53BC59/Ca7/wRX45hfegGc86Qx0Kqs4tO8QqtWaXi8qMIJoIioE3A3QNSWWQufFgW5q4R6yWbohTcEJMhKS2MIVnRMfM4VNXrtQBtywNIvIW4SNo+7cA5EcViXD3zkierPbfecdnskiY4ZSvA/t5T/EUFM3rWJhHJMVxghWgZdgdtZaRtn5iuyt+X0ROZc5FSwYrHCPPaNEqnpHO/L5NbANygtyLbcCEmUBLnay1bEz3cUdN92IRCqHIwstNaRSuajKVt3Pw2fF/PDS6euEKCB7/JmE01uo7tuJTiuBgzMpZHPs4uWznnbaABpNCdXKqK+E/FuvmMcbr7oL5TJticl+p2SPCIAUAOQECK/l4EIXuWIeV3/6dVg73ofl1ZqaJ7maSD6fNBShkfAu3NEYfSYlcrmOyeEsvvOV1+OG770Jj7/4JFQrNf1sYWQTpHhenEUzfycNEpUkIkLWP1Edl/z6iyilAwqRUoWmTdT7ewy7omNeRJrZWL1excRgEt+9+rX48Xf/Alf+xbNQmZ9XO2YPg5Ljk+LbuR4kxBIV4dJOVQtvYDm/DUlqQH7j49HXX8IjLxzDwnIb2x+so1ZpI6EFiSX+6bObRqc2i9rsg8gPnQz0ZGyo0bOqDpPPPLZmSpVG8iPbzR6Kw5lGMrGy+67v/eKuTZvWH7gaV3vn8mvzOiYKACipYra2PHP41i5wXSKReFBGwIX+vp531s7GVzaqaU993uRzNFMbBXayz4OjYoCLRyabC0Y/3JTdSjUGfcUsUHxG70WA/p0xfriA+QjC9bf2kHkXaAQrSnzY8XpgUChavGNzlq6FUgj7WWt2880WAXkynUOnXUWzvhSIXz5PZ4djP9IkLRzg6qrPgqML9A1NoNrL4F1X/i2uufrTyBYG8cO7s9i2R6x6UyjmOQvn5+dDJN26vkLxxXMhUL13+I4e6GLmZC4bm7jPvXq4O8piRRk3EaDRoOxH+Qfiy8/c0rCDCV8gleFx1Rod7J2uYtv+Gg7Mt/DkJ5+Or/3rq/DT696Ov/zz38a6sSJmDh/G/MyckgYF2pOgKd+U4tAj0Ro5/RZJaVJR/fxeTCl/IEor9N0rGm2o+D8aByhJk+z20EkHRCBKO/RiJ4LRLbvBOmpKQGOyvxhM7M6F+mf/WYEfYIdp8axOMFTXQumqAl/M72nzW7HMDBYb9ErgeTCZpRsaWKGmxyDfY8fkxFw+SjY2CNwdD5/w0UOkDojIuDESoI38SGKLHW8vofPavbt2oVGtot7M6d9JN05pqilYHAJ3+a1sCor0xM6PjV6yxRxqcweBpUVMzyZRa8hYoYdKtYvjtvRhdDxrRQB9HEYmC/jVjjre/6FtqvnnRzYvedn8ZSPRTA2zTG71sPNwA1Nrh/DlT/8pcmig3mwjo10oSafegDDfQDpih8OJZkpRVFmt4P3vehFOO3UCU2M5XPrkM1CvlrXYoXslr1GA9mPKDt6H0a/BFDlm0kSPDV4XRebCyMgLVisYNIHQFQ0mAzSnRV835HI3anVs2bwGZ562Vgv6N7z+UjzhMSdheX4eaU3eizwlqCY5uoDhvzuhVe6wFpKtJvo2PgnpvjFc+IgxvX9276lgebGNlN8v6rfQ4Ci310Z5363IltYikRkkiiHFXDKjhZGY/oxNTqAjJin66PbqI5tyRw7dd9/21X27j2x+0ZVtXKXw/6/V69goAPSOfEZn4bZbjnR7nQcTCRzqdnutfKlPWiZa/BpoHgYw9vSSyezpce5LbdBZzDfdUV55aQGQzhCmi83u9BWf8SpzVRZ9zhJlRul6cIfEQpiPfq/1XnFWN980mnmF43TTFgul8K5O3tfIcz5Q1J8t0iaVvsliKhu5xAdX0W6uhm7ayU/68R2S9s7K9bPiZZChoVI+34fC6BQ+/+mr8Y/vvAJ9mQbunRvBtb9qI5dNY1CkgiJ/MpKbSP5cwqVHa5smJVjc5JSJ7QhMLMhFvjabFQKme9p7VR+Zjsj3u+9AkNKF9C5+Fkmec5TF3cFanS4Wy23cvbuMB6fr2HT8JP7myt/FjT/+a3zps3+GZz/9dGRQw+FD+zC/MK/nMKN204mjx0d+/5i0lJbQRsKwPY+WJtEM3TvIWNVFyaBZ7AbpnLP4Q+HBk+MpeHHymydQBjWAsU6CPNHvA2Paq9TQfk/IW/7NSaFO1rMeU+WdohKxZ0avn8jnDCKRZynIIM0u2CWVMi9XbwyeNc/AYOHtBQE/h3pueJFn6BCfNRYt0kmTWyCjEVv4LbjLr3VkzBQVovIzhedBSWYCi/t34BfXXoP+/j6srLaQsbhnQaHkWMX5T/zppfAIXhy2bmics/+XEZ8JGTsmsLznQXSawKFp+TtRvgiikMDZZw+iKYTVlIzKxKo5hYnjxvDuf9qOH1x/EH15McISgpsRAP1zey5DogdRlt27u4YzztqIT/3Tn6KxuoBaTbhPxkcwK24vsLyDl41YxhTzs4u4/Hcfg2c8/VTNtt9/pIYPf+jryBcyNB5zbonJhR0tYhfv83lraFzFZKoiP8e8/82PJHQ5jtSwSFE00TT4XV/DbOzpCgd9Xtod9A/04ac/uw+f/tebkRGYptfD+97zIuTSbbQ0oZT3ChMCObBjjeejLI8nVjcu9OoVDG1+Mnr9m3HhOQPo60ti7/4KZqYbSGohwsJJkdaOcBRSqE/fCZkhZvo3M0U2V1DZn+wDcn6nNm00U6Rer9Pq9rLjmYXicOOWu7/zk2v6Jof3/eSqK53k82v1OkYKAHld2du7d6GXTPVayWSy3el2e7lSP/Ily2hOygMv1beQ+BjBG3U4cdKTdeexhDu5gXTjsc5CFp9sLm8QpSVhhc4sYv9zlmXMVgv2IQuX8hxuvAwbclGYowHJwBq3+aZqc6MiwTc1hk+oCF4XLX+AuRCY2Yq1jt79sOOka1WnuYpup2YjAspwmHAXhXd4MSALZ6j5zRchlchgcN3JuOWO3bjiNa/B7IO3olVYj+/clsBKLYW14znkc1w45ehko9cxQBh7WCSt7YcCuWtGgI45bESh81HO+2WDVwawyw1jvAvPWmcBxkQuVRUoDMw/08/dEuXMJpfXguetUu9i1+Eath2oYaUF/NZvnYPPffLPcON178BH3/9iPPqCDaiXZzBz+CDKK2X9foFV5dzHu5yIx2ejId+MzHnyaC5BRKgjkc8W29BFW2csG9BRi4idtzCPjrzzZTFStMaKN0fr48Wv/wx9JydgqaEJN1Qfr3hnpfHAirQY5Gzxy86ylvkKj5DX2+Wv+nuD5xm368fgMddR8eOIDa2lZfREcxUJ69HjsFlMvDh1Hw0+PsYQ9wLLzm02I7kYSTRbTczOHcHi7H6MDjbxR69+Nl54+dk4dbNEE5srqMt+Ddnzc6r3mCF4shEpGiH8Ej/PSSBbyKGzfBit2RnMzqdQr5IvUCl3sG59CZu39KGyKmMBiUHOICnF9NAIXvXWmzE910ApL6E3scRFu7he9OtagCTu3F7D0556Jr7y+Teohl0UC5Sh0m+DM/1oFCCXc3V5FZvXjeNv/voyVCod9A+m8LYrv4wdu2a0AGq3RPPuULkho9JMxPgvQZXicmo78SqljTUsEdIUcd74LNgIxtUVViCQI+TFvEmERRGl63EC2VIOb3zrv2DPvgU9hrNPX4u/eN2zsTw7Z/cLHSStIolcIc2UiE1dC93GMgY2PhnN/tNw3ukFTE2ksPdAGYcOiWMfTeGcKKoBZ7JGlg+gPreb0L8ql9hMicW6OLAOjQxhcHQUzUZDf1672+mOnZJZnr77jp1z99y050nvelfZZv//DwH4/+ylp/Z76NQrthj1kMnnkO2TMByLjfToVXlZ9xJu2ngHZ2/pHvwOIbuFpCgIMjkxBFJatG22vpCb1M/1xFYMOKM9dFiS+mUOZvIzgizFCU36mZytLZ03F9RIlsMZXOAfKCwZ8R389wKfq3ZcZ5mmLDBpAA83iVZjWdGAAKfbwu+hLM501yLG0AR3wdP9QyJMR9dguZHDe696B677wkcwODiInzzYh5vvb2OwmMJAiSQ2hTKbwuKOUg+F8OczcvnBsrCqD4C5/3j3paQhG50E/3svAgymVqOjhyQqygbt15RIA7s2OUf8eibn8Zrzcwv8urDawgN7Kti+v4ps/xBe8qIn4Dtffwt+eu3/wF+/5Tk47cRhVFbmdUxQWaW6R7tFc4B0Zrd7hHM/iun1dXOhBDNiTVq3He5HjaKKSHl6+ayL1q43Mi3irez3tcMnRAj0zyZHtBjEwF/grFsKhowFythoQDp79Vqw54EyABYKFvSihQHrz/By6J+FAx/OuNyPG6sR6QzdoAsl72Ua+bhLJwtkZsGQgBAkuu5sKc92fIxhoyGZj8ufq/U6jswewdL8NMYHEnjx5Zfg85/+S/zghx/Gu97zapx7/lbU63UdmRGxjuxxWWQa2pIw9MD5KXpfim+GeFKkFRmTY8kWU6jtfwDVcg8HDounBZ81kQWefeawkgM7bRZP8v4DgwXsmUviT//iBp3D57J+/Y0X4Gq0GEFXZs9376jjaU89A1/+7Gu1CKjV6jTW8nvBZXmqmADqqzW85c2XYWo8h1Ihhc98/mZ86pPXYHhqDO1mI9r47LlX18aYSZZ2+v78BStzI9xawaLXMpVCvd7ktQkjVK4jXvRHFZvZRduabPaAoekiDN/U5MzZmSW84tX/oOe40ejgta96Ok47dQqry8vMUjGiq3Ka9HsZOCKdujii9uqr6Fv3BDT6z8FZp+Rw0vF57DlQxd69LbQa5nzZ6+pIUn6mHmJrBeV9tyAzcDy6yRL3FtX8ZxTBSae6mNpsCY90gOwWp3IL+VL1gZs/f+09p556xuqvG/P/mCwAeHZ39BqLS71EMtERMZg8nANj4yo3oW7Y56w+IzLPbEtR846exYG517lsyea0urj3ujYGYAAPDV+8u3bXQFtkg7+3d3m2uWpRQOa+w8U+4+biaC6ACrVFCwAXNy+sbfPwQsMQCseJ+TB7kEdUnMTd2Dh7TaBZW0C3W+cUwTkS7oyo82ZnwTkTnou7m8uK5DBfGMLA2BZ85cs/wN/91ZuQqR/BQnsK37u1g1q9h8lhiVxNqZuZEwR1RKEwauRMKC819TCVhXIEOkQAHN73eTAtjaObIGwm1hXKxi6yLkciXUEg511CheSlh9Hh18n5VwWCkZBkQW21e5ier+KeXRXsOFjH5IY1eOPrn4VrvncVvv/Nt+ANf3YpTjyuhOryEcwcOoDlpUWVn4oiIpu1hDwzEXJI27scdiokQwWY3Y6KkLtB9UaWc0SGxZ3nqDsp0ZAWKyj8Z3g3rVNt3YBN+WEkOkYix+bnAZ2ICI7uYkTehUHu5u0vjPqgkoixJX2kxA2bCJB3kaTi0IrZlQ2khETR1u7I6YWxQ/AGP9kozbwVxDxKgnpE9tnpYKVcxvTBg1hZOISJ4R5e8LxH4LOf+HNcf+0H8KEP/zke/cSLsVhO4he/msMv7pzDgwdWsbpa12JQc+/NbEqyLByB4fMin5cOo3JvuAqEJFmiW5lCHsnWPNoH9+DwbBory0A2Lc9AB4VCGmeeM6wuhEIsS2eyGjQ0OjWCb1w7h3d+4A5luxP2tymeF+s6QiQ6qfPyZBJ372riCU88FV/9/GuQTTdQLld0jWqL/FnWC9tTlxdW8MgLT8Jzn3sWGq0u9h+q4C1v+SQKAzklBbu0z1n/fMyi+5WkvGiMEhhOdr9oAdoTInAD5dVlbFg/hHq1hmqlavW5ywE9TKdlRkYuFzSSpzUZLDLIN1FMrNPFwPgYvvedmzTrI5dLYWAgize98TloiZeHyZwZ5MW1i+uJrAVtJJp1lNZfiubIBTjnzDxO31rCzr0V7NjVFhsAVRB4dDWNGeQzdbG656dIZkaRyq8hqiJR84reSL5IA2Pr1qI4MIAu15VeE8n2+Om53Xt+ecdPFnbcdtMlf/bbq8BV8fr41+p1zIQBcZl6bHdpcXZhaN1xe9pIzHW67eLw+HjuYDqjD4Jk2usrBErorUmY0xLYlFylc3ij8VkH5rG9/DbOKPMFMcOpKvOT7Gkn4Zilb0jI86o36uy0C7JM+khiowdnPzOC3kImtmubY8l5wUUuyO28p7MAG4XxJHBHFuAoqlhebpLhBkLN6jyyxTGkUgXzmbfwCwnokYXOHkwDrm22a793UmIvgeHJzXhg5xFc8dq34AUvuRznPvFS/OieOrZO1XDm8Rm1N63WDemw2W5L9MgOvVrno4xmhet5HMwCIJNfFgo9Q1IENKXiF4SH2D5DeGRUk0A6QYe32IRFr4eSBNVOmC81c+oyi51yLI5AmGDoHXUP5Vob5YNl7O51MFDK4pQzTsAjLzwBb37T7+LOO3fghhu24fob7sTd9x7QjkW+OV8oKEkoLQRCVSywuHHok+eOvuGO07t6wi1Ig9+AJ/oF4lX8a4VE5UY60eLsG70s8uw6zVUykQkbLSNUzdAopOj5/cGiglBqmCXpQsiilVCuZ18wOpY/x8cN6kshhbhep0hRodpv32TUaljgawv6Cd4Exp0RJKfTVmdOFjJJJDKy2fVQqzdQrVbQaVYxOJjFWWesxyWPehKe+NgzcMapx2F4tIhqAzh4pI67b5nHaqWLcqOrnaTcUN0en3EtwJloQxMaufeF96DFYhIJlZgKASyFTrNN/orOoEkylhGjfG4ZBTRntqMxsAY79uZx5klNINlRx/LNW4ZwYN8qZg7WkRMpn8z9Ox0Mb9iA//GRnTjrrHE880nr8OBB+R4L/HJlid3Iilq1OipJvntHA+ddcDK+8/U34/LnvxcHDs9ibGIC9UqZsuUsdenDI0UU0j0UUkm85K2fxuyRRYxMjRJZsWdYn6d204gZhOG96NLIXx3vmGdKKm6vKyO2hvIYPvDhV+AZTz8H11z3AF7xyg+j3mhqcUYitDUYVsB7BLgrSMhZ4LocFC5Gfu62esiPDuPN//2T2LJlPZ759DMxM7ciIfAq1dOCR5FWS0OU9a5TQ1KCmDY9A/W+U3H+6VmccUoeD+xYxs5dbTQaeiJ5rfU/yhvlWS3vuQGdBpAdPUnX6LQ0faqoympjlitkML5hI9q6/qRQr3V6w1uL9UR7ZvrOT/1g73nPuHTh43/yLds0fj1fv36shP//XwngisTWR4wNb/3d51/U6yVfkk7i4nQmNX77tT9Ap1xNSMXGuFUheFDHz+hR3jT057eTErodWyBt06UemWmBrVYDS3Mz7G183iVQlHScQetNKqvPEaNF0W5u3eAjRnmA0gzGZ7PDByUYrsg/OurgsLGSo8xW01jLvoE7L0A3s8CwjiA9+U4iDSTR5IoTWhs6D8Cw6lCVy8s7H8aIumqBcK16j4vRSLuK6uIMTj/rBPzey16F0vhJGOjN4KKtQLGYxNJqW01OlEcRPMKNy2C/F1JWs0WJ49GboLLPLIBHJF2yiHtfIt2ZjBasm1AteRRX7KoJFmYeohOlh/lIQQmDLuvU7quLbE4ioQVJiDwgZHMYHsxjdDCDQRMJ7Nw9h9vu2Imf/vwe/PLmbXhwxzRWKm1k0nkUSgXkclmFjXlPdKxj0z8dNfd1RnswhfLwFY8Cjs2lKXXjBuwFTOi0dWP3IsPgUe383XY3GoU5OdafA0dD3IEpkEVthCR/rfbYjkTwzgmOiqGr853CxzMu8wz3fRxxYBFB1EsIf5bmpvyQrua5i0yz222ivz+LNWtGcMZpm3HRRafhwkdsxXGb1yCTS0pIKGbmq5hZrKJc7aLZJieEQVXGMekmNO5VIHwpHEnak6JCvk6utVyfnl7zZruncdXy+0azo/eYIEetZkdNdURlIta/giI1q1V0UmuR3nIeNq7vYN26FqoNKgyq1RZu+OF+mte1W2g36ug0GlhdLqOvO40bvvnb2LhxFAdmJM46oX4Argjgf+a0adJQ+bfj1+bRXF3AC15wFX55836Mrdmg65yre2q1Jh5x7maMTwzha1/7KfqHB/S5YNy1I6B81smZ8vWL6ANvysiMy+Wscs1kNLIwM4PnPvdR+MpnXoVKtYNSMYXL/tuH8JWv3oyx8RGz7DVPBxsteBFL5UdU3PJHdY4qcJ2v06hXUcjlcPYZm3HzbfepLblwh8ipsns9lUSnvoxiaQ36tjwDncJanHVqGls2ZbBj1yr27O+gUafzqjx78lkVdey0kErnUT/0C1SP7EJ+/EKgm9GI+UyuSN1/Oq/d/3GnnoyRtWvRbgh6kEArgcrpv13cectnv/rle7/x/W9sff7Lt9/28fN+LWJ//ysUAHaXPi71nHd85YRervhSdFq/UywVjtt+842Y3bk7QXOdlhHI2tZpsGOURVgzxm3Dd4JWfHSjEb3eEZrf+eLMjJr7MOLW/Ml1RGsyNNds20LrELa+jLzHhTwaOZBc44xsMp0NAWSnp5G5Bh+bzlheIWDjKIKZp7Ad/WeWDuaI5ZIvDU+RSjqFbGlcHutAXtNuTEELQzGkE7JIWtfd6ntpi2smMVKJp3tYXZ5BPlnD5S/9Y1z01OeiWq7hxJFVnLIpiUani0qN7P9QGFlhI3+XFWc+zzoQFEA6SCkagj47UnKotls7TU+Qo6eBfF2IGrbNPyAlNg/3AKVMJqkmIM4h0J7EvCRk08jYz4lnMsjv9WdLt5VOopQXU6QcRkuaeopqo4d779+HX/5yO372i224866dOHB4EbWabJop7STyhbwS1SKmnhVbpmwILH11k4wF8cRIhcHJ0m+xowKHbHF10queaLLuuQlHhv8Ou6udrxUHXkhwZm8FAwkONH0JjmyRbj6uKrGjIgKgxabFa5vZFJdvkhf5vSy25SMJxCvz7aY6fQqMnsGm9aM4/fTj8MiLTsW5523Fpg1TGBjOa1T1wlIHs/MVLK22dOOs1TpqJS0/Wwl2CdGWi4adH0EIdNr4W6Eif+bGLv9m5NMOHQJFxtdsiNVsD7VGS1P/5GvlXhVuixQHEv+qdtZSMKzWkJo4F5m1a7FlcxN9A1JYyH2WwsE9S7jj5hkUpfBo1tGo1nRuvzAzh5Mnarjum89FL5XB9IIgeES1lMckm5WZOMqIix5YlPquG81itNjCm9/0MXzyU9ejb2wK+VxWCxjpaquVBqr1mhZNzjEkP8T5HfZMxXggITTK7wHLDvB7ksToFBbn5vGcZ5+Pqz/zWpRrXTUH+4OX/B2+dPVtWgC0xGPB0Avl31rhHUAla6yYXOnEQ5P8qCJApKdEfqRhkXuiVMybCRr9CPTfJPOkVcPQhscgu/7JyJcyOOeMIgYGerr57z8o16qDRLfNgk1m/lIQyvunBLm5G5UDtyI/eh6Q7NeRpUD+mVwJqUxeHf+GJ0aw8fTTdfOX46yWO61NjyodRHvH97786vd9+vzfedJdv7x6W+PXGf4/pkYAfJFL3upWGtlesd5N9BTRHZqcSszs3KmQp7jBqQuV2TUSljK5lenLhFBHqMsIUgKLBW96156L9C6JQn8flmZnvUyO5Z/7nNMkKN4w2WKt97QtfnwIfARgq78xq7U7VIcsKgVC0pnN990JUGBEIqOWjS2fz9hD8vNlQVLWsnWRmrimC7v47LNrJAwrfqjSvcwhmx9V72stZnwOamiDdty2kbBpSNGy2CI3g8+BzO4Gp9Bq1/CJD30M99zyM/zOS16H7alN2PWLOZx7fAdrpzJYqQINQx4dJZEZum7AMQWFdmx6naJceTlPMtuXzd/HO+ww2cGEtEW9RdynnxprtRK2cYh8unq9pQRE3dBdpmbfq0z/4GpnQTexzVFgTvme1VoXS9Uq9uqoByjl09h00iacdtYmvOxPnoy5uTp27p7Gtrt24Ve3P4Bt9+3Gzj0HMXukrBGkwniXwJpcPqeWr7o5GuytqJBdL4U4DTEKnbyhNM4XcC6LyVps/MR7QwOf/PsD49wKT5PaBWKpF5GBU2BcBCNa6ojAVC96HYIblZMx7edb8aT+GhqQFXk5CBGtVq0pIU+6aVnUpSCbGh/CWaesxWmnbcIjHnEqjjt+PbZsnkL/YF6f59UKMLtUw87pFaxWRGFDtEE8POvyPq7mCRbV4RHT+4r3QAI1YZ2LqiOdVkMgFt8R4Y2ICtMUlRDYkfPPwkptqfWZELUYR3YyDkiXsmgeuQ+JwVHsP5zFSQVugtVaB2s3DWFhtop9Dy4hn00inctCDEZHp8Zw3/5Z/N4fX4tvfv5p2kkvl6X4dcdFEgRp8sStWj6XHN+BuSbms8C73v96PPpxZ+Otb/kkpmcrGJuY1PuiWMqhKMekmzEbDXpoGMKiyJHD8XIvMOgneoLIQ+LUJ7Ih5yhLxgA+MnAHSVdjUDYpRQwNimj45K8Q1GOulwwOStu9a42QWo2TIChjoMGBko5haBHNEVKrNot0ZgAjp74QvZGzsHaqi7NOL2K11sC27VUcmZaN3jwROvQG0HMqm3+6gMbcvajsk83/dPQSfUjpaEfm/s6naSOXz2DtiSdYXDl6zXqvW1qbmx/Y0Lz1a2/8xvfHx/t2/vLUyxrA836tN/9jsADgk3/kgQew4dxJoJPWjWFocgIZ8c62OEuH+4XxrMB5MIjwmannAjB4ghH0Ln8jiaontp5qJlJCeWnRnMlc+00Zn8KfGidrmmgLsXB2tNxAAp0xQINFeFRkGKlNfqTe+CwmSIzyjU79fi3SlzNX/ruZY+giIS9ZbP1zJhWCZFAGzWroqW78cYX8pDhqo1mf5zhA5qOB1e6Wyca+tgRGPrhS6CjebhJE33BlkS1hcGorbvnVHtxz1yvx23/wQpz72N/Btfd0sHH/As4/LYnxoRRWqh00Wu7zzZd/Cjf2kaNR69REl+fPMhICvyKQyMwQKbCnpegiwdGZ9Z0YGVSg/FTXO9GUdgkuU0vEig/tElsyJ6T5kCxq5HSwk5B4Whln+yhmpdLC4kpDfy9GM9LBbj55M846dzNe9EdPQL0GHJmZx7a79+Ce+3Zi+44j2P7AXhycnsPS4mE0G3JPZfW+kyIjk8shJy5oOnO3bs2utSIEQsv3cY10Z6axl1+0C3O/CfWkMIlsyGVwGJWxzEpCDKwPKxIt0TLwY0y9oXbF7qSpbHz3CpDzwPtenj0h5dZrLTQaLbSbNFwRpnwul8HIUB82nbYZJ5y4EVtPWo/TT9uCk05aj/HRAaRyQK0OLJWBQ0t1rB5cQbUuXWHEK1DWgLjomZ5cOnPKCY0L4t4CbZ0gKZRPhIVSTvn88nVBNSKeD1m5FwypSEogUFoh/JCEZ+x3MuDl8Unqwiqco2Qqg1S+ieb+B9DJnYn9h1JYt66HTquHuoT8nDmF1ZU6lucbyObTaIvjXr2DiQ2juOG2I7j8xT/Ap//lqcpfWK12VVLrNsF+byv3RZAMlQ/2UKkDt9y/jEue9ERc+8gz8Y7/8Vl8+Wu3IJPtQ19/gcWVHbPfPz6UVLwyNnoSSWr4N0vvlELfOQmeU5HsGrnaDZPcHErvDcaiq7Y/JmLmbSMNUib4HCjXwBA8J167LJuEWNu8ldtk/hbKu6iiU11C3+QFyG9+JhK5Es7emsDxW/pwcLaC3fvrmJ/vqluwoCyyXnd15t9R6+9UNo/azP2o7L4BueHTkUiN6GgxnckpUTOZyun9LMe7fuupSGZyGvij20MyUdtwfva+O/7tR9fO3H3rzY+94hVLh6/69YX9j+ECQGgAV/QOfeOW5prTL5hLpTOLnU670dfflx+cnMDczj1k+LrJj21ewTjFuld5STXvdrUOTXFT5nyQpKquRspqESBSFFs4KeOTRZKbKztR3vyu1SX3y5y3YnCpLJQkwBnMK99jXQZTDdntuVueL9aKxpqRp/sXyM/v9Nqcrwdo3Tsa+TxROpZ/TodsJUdAHpRmfQ5Zib30QiNGXiR5Jzr7obOy3IGESGWcTCc2nZqVvUm5AV/6l0/gthuux6XP+yOkMufg4M8XcebGFk49MYNCQVjcovlnXoIULOqGZkQhh/RdbslaiyiK2/MGHwPmd/Bc6cCUclA1A1S3tTi6QEKadFOy8DsUrl4Larrji1PkUuibo/zq4S+eYugkJo5pKD2UQJO2FATLTRwU3bg4zyUTGBwcwRMuHcUzn3GeXoVqvYfllTJ27zyEffsOYveuGezceQD7D0xj78EFLC0to1ZtqzFMT3PuuQFLDLbAy5qvbhnrLrfSz50VZ8goms+LBHoFuLWuWTHb/Ubtv4fLyPkQIyAWRM7b8NwFMbqRLlATIGWDV5dH1V8gm5YRSReDQ304bvMwNq6fxObj1mLDxgkcv3kN1qydwMjYMIaHSkjn+L4S1DO/2MS2PVVU67J6A/Umiy/NfVCyJ4swoVQQpZBrTrhcOBtSbCjlQXghTdtU5DkUYxeRbYpETwoJGeWYVFeLZFdg6o/lqDB+/6UEktewKk/6k+OgEoDZFKbayRfQKE+jc6gfh3rHIZfvYmSgg2qNI5wzL9iAm27YpxtKKqOaVOUDTG2awvd/tAeXv+Cb+Pi/PBML9RSatS6KeUsO9eRA2aYNlpLnRMYWQtC8e+cKRvpLeO/fvRbPetZtuPKqz+G++6dRGh5SUy12wJHboo8c2QA518RQJPXQNzmyKQX83uK+r8zbSJ5rL732wZ/f0QB7atyNNYYk2EJmLZSjV+ZwakgXlVhWEGTaOuvPZgoYPf356AxdhLHBJi4+r6DNwQM7y9h/pIHllTaSZu6jDYMhCV1R62RzqB65G+Xdv0B2+BQksuMQKCaZzdl+IO6p0kw2sfaE41EcHEFHof9kr9noNTZdUtxZnd117S8/+smfXvrqFy9+/6rHu6Ti1/51jHEAvOV7SvG33vLPp5TGJ/6g12k9o1gqbJ7ZvTO97YafJLJpYQ03Fb7XQB+xNI1J97Ty7Jq7lHe7qiczaFt/CCv9iFzXwOzhg+y8fDbvspZg89sLxYXPlJ19H7IBLAglEGNsTBHmrj739SrbrIopmfONyOFsq+f9+/ThjjK+Q3yrGYawAIpthirNcmMacTiTIiBnkHKcd2CSQZcquXeAun0ZE9w4Dfr1Js+RhaRanka3vohHPfaJePyzXox8cRR9iXmcuzWB4zakUak1sVo2HbguGJ78FznICZwnp10KFHnglc1rRjLSual3gtv0une/aoS9iDDSWjKhnZES86zQUXTDvkdREltkyQUwgqCMElodXVAJLJg2MhR+XLDcWz6COUnKo4yTBaa+r+ruE8jnUugrplEsJHXBz9iTKmOSuYUK5o8s4cCBI5iZW8aRmWXs2XUQM0cWMbdQxuzCKsorVZ1HV2t1drTazQfZQWTn6i9f+a2L84JUF2e7B50gGD6EaytTPRTyUnhkldzY11fAwEAJk6MDmJwYxPjkKMbGB7F54xjWrRnBmnXjGBkdUEmcfFxhQjQawEq1h9VyG9VGSzts2dxlhi/nOZNKK2wtG3qjyRm8SCyVd6Mz/EjiKvdEWgoxS/AUe2iBm8W0RQpbKQ7k/hMegH8umeO7J4QSulpCWBNyYFtHCGLDKzP+RkuKLjr7CQtfNlvhBcjxKJogpMGmzJZFS95VxKXT4nPQLDfQmToH3bEJbF3fQK4gxZJc6yyWlyq49cZ9SOsN20SnLv9J4dLE3P27cfElk3jfhy7FYiWt7z9Ucu6CKQKcH6C5FxYHbl20fO6T1vcjjyo+95kf4J8/dS1mZ1fQNzTAcyjy14g+YgRcNhAs3gQtdVmd+VAo4ubVnxRa4jI4i2c/80J89XOvRbna1vv3eX/4Hnz167dhdGxUZ+w6jrFjjipkSyAIXBQPYTKDKitQwxqmrw7ajVVl5A9tuACZdY9FsTSM0zZ3cOLmIo4s1PHA3iZm5htoNJg0yGA2kwqK5r8j8e4ZVA7fgeV9tyI3fAaS6VFF8tKZPBIpcYHMIZ0rqDJiYt0aTJ1wKrlEyRQaVTRHt+YOT20tf+dzr37/50cT+27bu/dTMsj8tYf+j1EEQBeyHnBZ/dDBXTtOHp26u5tIntdqNDeMrl2bLvQPolursLb0WZ9AkCa5c1mgG40YPyzojrXqlkAQ06zTYUtg2RwKhSKq5QrS5i4nL2qjnb0vTyk7GGGS6g3capHAYiiEiBCU4OYeAR4M5FJAB2E9B9tkYuFhjEkKqSJg8paOJxxTNy91dsgsUJhlz9mmd9Xc/J3A2EKzNotcYQK9nrRZkX89z7mpIGIEsV6C3usOJzpZz8lhAgcWihPo5gfxsx//GHf/6hY847IX4txHPRU33NXC/bsrOP+MDCZGU1oE1FosLGjqxB8rY5h0lnNXnSG3ZP6YUDMVehO0j9LCy9/LNRVoP5VlgId3jDLrdKMhl1rqsQpZzeB/ogTsalrqx8aO0z0MBCGQzUA166I/FiWEntd/D2VxAxXazpJ/4ucniXJVGONtNGf475xNy70m0bNZDK9bg4nN65DLAbkUH2TZfBrNnpoSVctVVCpVLC+volprYHG5iuWVCmr1pv4n/uqVag21RhPtpmw0lPNJMclRk7ju6YRJ8w/yuQyy2azaABdLeQwOlpS4KL8ODxYxNNiPUl8RxWIehb4Ccvk88hmxS+YnlVm93M71hrDlO9g/31aDHjnmimyyoVvkLF3Z+NaF6mYm0DhIvGPHmtARAqFjV+GYRj3FdEy5V+RnedHimQIUwJDwqXJSQXx0rGfSXUfnlI9BrouqgSymWo7Vcy3oB8B9UK2ujTiZTHZVoqjPF6Q4SCJTTKM3cyda2UfhwUMlnLKxAeG41uptDA334cxz1+DOmw8iJ6qHjN0P1S5GNq/Fz39+GC++/Dt4/8eegmyuiCOLbYwOp9Az7wp5mW9WcOsU4h8RnDS27VlFMZvAC178HDzj6RfjM//6fXzlqz/F/PQSCoMDKOTzFi9uHInAMSDBTwoaKWTpSeCMgMgzRV37lETM4rbdy2hRXZGZTQgd60ZIYhzNlNGRj9msDCH/yjhZmqLpYVNttBqSW5DB8PrzNcwnPTCF4yc7uPCUDFq9NB7YU8bO/U0srai1n60bnmlB5FfeOiOkyIM3YeXQA8iPnAkkRyXDD0k1kMoglcwilZXNv4PBoUFMHneSIkiJZKLXqnd7AxPZhRPPSd7yjfd99bvlfXff/1uXfb21d+9vBvR/7CIA+roiOT6O4uP/4g3PSKQTf9TtdB/VP1DMb/vZDclD992v3ZqwSHVzVscnWmc6UYrNbRSSQsk7maeE3t3ohA+BxHI2ahXMHTlsyVCeV06TE7ecNUpBRKpSlz6CFtykzO7XZtA6m/TxgElgWJAntViQzlc3RD1cn9mxgPGc9xAOEpviEnqLFjr57G6f6pwIfUsdQdj6KRA+0qoOSCoS4IhB5CGvX2sEPqol5cGNukU2WzaP10o8xOCh1VxBc3UOW884A5c++/lYe9wpWnVvGCvjEaekUMz2sFjuotGOueSpi2CbZDVXPxi0L2iLnBtlmjuR2HLpfcLLhSiSHOpsWwmTTr7gZkxb5ujfOX+1AkrjmclsJ7uZoyN6ynNRY748yWaOGhAR4nulbPapMKqNOtx8hooDD3/yro8oiBKuDH7VlDrxPUiJ+VASgnQJSiHjgGwO2mmHei2m+IspK48CLZVz6OGE9vINxr1+tPPUYyIyIfC/SDal45b/pIMX0xnhSwhrXQolCa/Jq7++ROYK0pZAvUkUSadL1grK97qXBjexKBNA0RnpwuQ9Gtx41NzIjlOvvcZJ8znTn28Mf9m3pXuXzyCbmlwDGj9ZcajHy2eTCICQcLmBCJKiXv29BCqVBpn4xvjv9lL8zLohiyMcpYFyf8gGotJAAVOaFTS7Y2huOhfFUgInb2A0baedQLGYxr5ds3jgjkPIyRihJda1LTRXK+i0qlg6PIc1Y2m88/1PxcTGCSwstbFm1GSItsHJM6XKAJMMekGv972MvFotjA1ksWVtHxZnDuPqL1+Lr379FzhwYBGZYlHRG10xDEkIGSlWaEWbvt8zUTCQXptuF2976+/jkkefgR9cdwfe9+5Pot0tEVkLwU3OJTFpqqKuxm/SCHNrSpx3pVboIpNcQDbbh/7x81DccAmyI+sxNZbE+Sd1MD6UxO7DLdy/t4bp2ZYqi2S0I10++QJUCTBMLYV0r47VPderTDk7dBqQyNPj36zik4m8bv6yzhULKWw+43wgmTPuVq+bLCQrZz9r8LY7v3nNl677yAe/ddmXvz199fOMHPEb9Do2CwDFdS/KP+utX7iwMDF5eafZelqxWJhYmtmf/dX3r9XFsWPGEb1uM+SFh4xvXyydWBRmvbG/10XZ1AAaCQn1h2/UJWYyykB3pT4fQIOyjIAXUtNdY+/SGnnwhFEsbVNIzfPKmFIm/p1t1sbsVva/SebYPjBzPRC8zCvdyQDhwdP7lmxfQv7SDTGMI+i49dvpVpgrTSCRyOvPcyfBqLWyBcJny/I5tFviAuIpar75s0unu5zsAOWVWSS7HZx73rl46rOfjcG1J6BdX8IZ65s4bYtYEPdQrvfQbLGgkBmzznPts8kDrMEnom02Qx9uWi7BNOQx1tXriMCIg5mUOMnxC6Wj06RSY4rL5uaW0m4FSytT/pvCqbroRudZNgzZmL0jlQ1ZoGF6Q8gGSpSIIwYrbBRVMH8Iuyc9KlYWd3kvD5HSWbhxUgS2Zpqfd7zGfj/q0eA50Pe3rtgsK0I3F0G9Ufygkh3NalleysngExHGSk6KY7cXs2DWQkE2dekioy6cB6SEcN2E5b2cW6FSvUZH34P3CzcZSnmde8KxiZo+hYfXzLNUXh9Zf2uBK/4Iek6tYNPixWy6DUYXeF/HAULobCdU96/6e7WH7aGhGzy5IFLAqPyvxU1NCgfaWsu/dTgS0Ih6kZ219LrrjL7eRDu3FvWpMzA82MWWtbSelq8tFFPY++ARbL/9kBJGEyInbNbRrlTV5GhlbhaZXgOvfuMTceqjTlbEZ+2oKBZk1MEsD/UHsM2fBjcWJmRGT4JKScc+MZTDCetKaK4u4kfX3IJ//cKPcOc9e/W85Ep9KBbythkbH0TDdvwc288wcx9tJtSPoI3KyorKYJeWVpDvE75Bwch+lPL5KE6LYZmaIk4ijuyjW60amo0qsqkUCqVJFEZOQmb0HJQG12L9+jROOzGDiZEMpudq2L63joOzLSyvNi3GQNYWHp/+p9wOIejmgPo8Vnf9AK1GE9mhM5HoyfhOCL8ZpDIFJSWKHFCOOZfu4bizzkMq34+eNga9XquXaJzx9JH7F6fv/8qXXnnl1Ze++oV7v/+hp3FD+Q17HZsFgH6uy5LnPePZw1uf8OzHtbqdl6RT6QsLRQz//GvfSjRXlpWUJrNgsdzttIQTIPe1Jah5rngw3omsZaMO3XTW9u8iHauVVzB35AhdwhQSsy/2Wb+urLJ48+Gks14sbtQ5MLpZEL6WV0gMdC//sFHwf7IpCzQbNP/uJWAjCPIM3FRIkAVW28G5zaKKdd4r58NmXIztdHdD088bOpApjCKZLhI6jqEUBMBiaeAq84pnLERxn44IBL8EQ1pksaqsLiCfqOHix12Ei592GbLFNch1F3HWcQ2cuEnsU3tYrcsi4bNO+T0lOk5yZAMZFQAujwvllM25lXSpGnEu6LlsRjcrl6upxMs2NieKsYBgp68bsMnhZIOmZIw/U2xp3USKLpM8j6yPWLCoG55fe/ssfq60mDE0yDdTJZk5pKFmVrr60stC2e4SfuN8E0GopAjjZ1dEwZz/eBnoA6jpeJpcKZJP40rIZ0mL7wTv1SjrgvcZibLsNLVYUvIk0RIiU+RLyPkQdIBSORmTiLyP3xsKIoMhnCPiXb/fewrhmiZcUB3ha5CH4uMTKmH0GIQvIDpvQV9aRBd0E2/zOMkB4PX0rl7HUma2I4+DIC1iIys6f7mGoheX45OCQTZ+OUxVMZBHh1aT51O7cW3H+bPl73Xj141cxityLAk063V0S5tRGzoJYyNdbFrDe1lGUVIE7L5/Gg/eeQj5bEJZ6kIKbNcb6LQqaFTLqM0v46LHn4zf+v2LkSjmsHmiiaEiNHqYNBwqjuRZD1kCsdm7rApS1AhiIYjAyRv7kUs0cd/d2/Fv37oR1173Kxw8MKcnPlUs6YhTkDa5l7So0vdiV63FgCpxmKCockth1pv7qBcfAt9zfYvZscd9NAT5adbQacloJI1c3zAGJk/CwLpzkew/Cbl0EuvGGjh5s9gAZ3BoCdixr44jMw2sVlt6zdTaRIo0eSa1CBDysbE50zm0FrajsufHQHoImf4TkZAxjyhUMtLdSyOXQyLD5iab6mLL2RcgU+xHp6GFS6/WbDdPevL4NNoHvv3517znS+efftytv/zlyq+93v+/WgFgKMDjUs999zfPzmSyL+91208fHCpN7rnnjsS2G36OfDGPZr2mG6dCU62mzhllgdBK0bzOtRt3UkwwCgo/hPIfg0cFcj1y6AAajUYIDnJU1+VT1PJHkjV5kVfAB4sWv5xpmignaJgpO6NVJrtHd3Gjh7XO9W3RPAqysw2an8u14Kb99WJE9xM+hG50I/GgPB5u0h4mwxCiNtLZYSTS/WYrG7klOnKiHZc711lYUdjgjPCjkkxVDhpkG+JoZTGvobp4CAODOTz2SU/D2Y99OrK5QfQnl3DyxiZO3CyBTD2sVtraqfF7COu6VXKAP322752toRaEGg1mtNAo93nQQk5cCO3rpblWsMDgZo6BTREiXVMuHTpSeQULaCMQalKhViOcH8mGI8iCWrqaGoCGSDzndGGTDUuOy90KZdZMqZucY130TK7memnp8AKXwY6bKoQkKrWWddU8bvk+GaMIiUtm0bRoZSyt1IeKNmmhnNB/J3ucJlCyuUnBpcluun97cctxgBZNdr45J+a9pSiAoiORNbGfDx2fZFKoN2QDsftcCkQrkFV+mUoFd0gWqSw4pCCR809pLGWHAr2ry6WOTGyDsOwKTTdMJJVUqM+PHJN08z1eB7EHFlifHTVHAPJ7ude0eJDfmymQf41cD0L/LCykD9DfC6lQEQmaCklR0BT3v/6TUOnfjLVjXawfl9EBN+lSKa1IwH237VP1hKZ0tpto1eroNmpAt4Gl6XmsXdOHxz3vMRjatB7Hr+1gy2RbxxaCBjhb31EfP0Y2DSyKGBzGMcZQIYkNkyWMDWbRrCzj3rsfwM9+fjfuuXsHdu4+iMWlVfQSnI8LeU6KVy1gPaJa73M2HnJfa1SvSIptlOiFoxYnQnRsNinp08CvHvKFIvpH1mNo7akorjkF6b5NyBf7MDzQwlR/A2uH5f2AAwtt7DjQwtxCR+8TqT30s+l5phcBGf4kICeSOXTFlfTgTWjObUe6fxOS2bWUBGuGgyRN5ujxn8lx808ncfx55yNTHESrWtNHslFvdjdeODJXGp6/4eo3vedTydTMjcsXPnsFV6ve/zeu+/8vUAAkUhe/6penrT/hrJckOp1nZzLJdZlUO3X9Fz+vEiB23tbJd5ok7tiG6KYqwTo2BomSqMUFPszIIPBxCrVqBTOHDzHNzrpr7+T1sPSGJLyr83rrSGUsQP6BMP+D8679PCsu7S/IKaDkRjtmheLpR043LAYW2WQ5dP88JcIriAg+Slgzb31+j88MPfObP1qOQHWw5ncgJEb1xy6MIJW1MAxjmcuDJwsD9fVuQMNOVZFcM/DRCl07UvuMRhdICLnBPMFlkW82VlBfnsXY1Bge8+TfwukXPg4tFDCYWsZZx7Vx3IaMbtblWked4JzMHsYwajUsdqVG5LQukiYuvMjs/NmVCgwcTJVsTCDHIYs4rW9js3r9Oex0ZWPSDcgulffxrihwOFtmyn5cWnDofm/mKDqe4NfzXJkRVVvGB7aJ2WIrBEXXt7NwdfoX3eykI1bfGoO4ldPhyXYuq7L5LouVSPaoRYRVch6rTPdpk4pZIacFrZPCZMP1llgLG9FRp7Tz5T0k72ujIR9V2e6kG5KZ6bQE+s+wgxY+gzLclc9Bg6a2va98KPdgCLbZljXg8blu7a9dvxUTZMgzhVK6fC1SNVNColxpDSyfSTdjs9zVDt/4BLJ0qFugFAlOQNXfy3kn90GKZ+UN2IbEzYnQuyJFgg4I4iSpeWsuQr0wjMmhDtaMQAsMuRfyxRQO7J7Bvbfs1fMiznU9GSU0pAiQ6NkGVhdm0W01cMJ5Z2L8zEfglJPzuPiUBvLZrlofs9BmAc+xAK9xsBXWREwj8xuak0QXI30ZbJwqYHgoj1S3qS5/+3btxq6d+3HvPduxe+9hrIh/wUoNy6sVdLtM7ySKGmfrR54mcs1F9poVg6vSAAaGJ9A3PIFC/zpkB8dRGFiHZGkcuWIOA/kW+nNNjPT3UMp0sVxu4+BcE4fnmphbbiuK1G0bimNFtxZoWnCZsU8vq8fRWtyBysGbdC3ODpyIHkp8LtJMwFR0LpVFKlNCr9dSBc6Wcx+JTL4PrXodvUSnV6/UOuNnDs2Pran/6htXvfsrtYVDP3zGP3zu8G/i3P+/RgFAU4DEyCMza574nFc/OZPLPx/d1nlDI6WhbT/7SWLHrb9CRuUdDRJU1BpYFnh2qYzP9R0p0tY7y1155rGUsJC8l0xg5vABzYZWmZl7/9siE3Wh3t1H/uxqlKIzSd+g7ZM4UcaIinRPIyzrHW40943r8W2zsBkbJYvNEC/sNr6qPrARg36fQqpUDjgJzT+fSIO4kHKWL4VTKjOIVH4o8nxHvLuP5IKUl0XqMT12HwVYkcDNhPCdbkrGRZDjbdRX0Vidx+TUGB71hCfj1Ec8EUgVkess4MwtwJbNGeRy0qnK4mqbg8D4AhnLYm+buTviaVevfvxcEBmxQKSFs0Opjry7dltg65y1OxWIuG2ae6o2tI4yYrqrRLQ7EZUHiFAojNqWgoBfS2icqIV0zh78xEKAs2/vmKU79o1Huiw9DkVQxGOAJFVPQ/TZvf6ddGSKNBCilQ2MRYSNP3ymb+dFO3I99zb/tU3T5/2OYsnGJMfMUQg5ClH6oBSkdg9JoaJdO0cUHgusZkvS4QokbcWN34Vy/UXyxvjgyOpYzomPZgSeVwmsFUN6vhWuN79ZtZTmf3wWiFQFPk5POjtWjRGBjwWGyMd4rNzw5VcZLchhygYk9xTHHSbDM9KmFDDqf6AZAqYYsI5b0B55LuT9mrUKckPrMLThODxw1xH0Np6IDVIEDAENlSUmUOxL4fC+edz1y33IyLUQ+VqroYhlt95At7GKdrOM6soiSqOTGD/jAqw7YQ0uOTuBrZtZmIrnPWlJvtkTvdAsBHtO5OtcXREio3sSvNRDIZfGQF8aQ/05DPdnkE130a7XdHNcWFjCoUMzmBPr5eUqVldW0ZAiR++TlCIG0NTDAgoDfcj1DaCX7EcyNYh2Mgt1w24lkMt1Ucx1MVDsYbCo34mlahezS21Mz4mRVhuVmmQw8BpRsULkR6SUcm7139TlT9aZFNrlI6ge/AVaqweQLq1HKr/O5v1ttfZNJMXPIsM0SzH26XbR31/E5rPPQzpTVISil+j16pV6e/j0wcMjm+o//u7b3/3N2W2/+sV5L3vH3G0fPz825/3NfB3LBYAJ+U7MPumN39y4ZvNJL+q2ms8pFPMndJsLqR9+9ksJSYkS7plY8ip0KZ4AJrvzRTcwi90QyNLVAsnKCUkx9n69XsHMof2WEhZjy7rfusFynHMa+SrkBticV+Bs35ANwmQdIYu8yZ4SXLgJcfMbA6IRY/zLw6Cduxt1+ddY98V+22U35gKnksUoGMdcloNmXT+XFEkqGxPpjJi3jFJK5YztGPNfCx8z1FE4XBASndO5uYopGBwytgAaji38a5izoIVA+TCmJodwwWOejlPPvxSZTB8yiSWcujmBrSdkUCxI4EoH4h3jJDm/nhoZq4SeSBrJ0YaFq+g1lp9FzTWNY9xCmN+jBjRmFqQ5A7pxG9RqJEAGGDkp0r3ovZu2hEMpDDIpnR2LN4VLEv2GYifOs07JJq8reSECl3OEoFIt29T53jxnXmzI5shN3kKuzLaaXTb9JmQjV1g92AkbWUvrwU7YMOUYFBGxkY7OzqVwtaJIi0pxaJQN1bwfLPzQvOCjYCmNWzbGvvxfxq6N2zU729xFOu594dGtUmhIdy5oBxEn/ntLNggNbKIklOoOogdeBJIcZxI12cS1MCB6wuI/hYakVBp6pj7/SjztqqGTbj4SHmcjA0UKRHGgVUEUEqR8AFECKCmNpMFms6lq8YnTHo3tv/wqdlz/LYw+7s3IbjkVmwfbWCdIgB5TD7l8CvNHlnHPbQfVRCqTlOKiJdUImrUVdAUR6NbQrK/oc1taezwGt5yG004p4eLzc1g3lkG9LsmHRgb0FE5zTCQqIodMm1zySwzdsnNHIym5X2XUmUAuC2RTgqolkBXmvGy4vQTqUnylM1okNfWcCOmZRZKgI61GS6F3+QyS6yD3oI44EnIf9LBa7WBhRTb8DpYrXVTF7EqRGjtu4S1oSiOPWYOd5Pf6nMtzm0WvvozKodtQm7lbxxWZ/q1IpoYVtZT1mY6NWW1mFPrPZNWGemRsFJtOP5P25xro1kOt2uyOntG/WJoq/+zad//9Z6bv+tH1l335pytXPy/xa53y9599HeMFgLyuSK45r3/k8S94+e+k0ukXoNc9f2KikL/lmuuT22+7U004JAJSujFJFhOYlK5o3CQ1dEcXP9nMI5tgfyhIauFp9MVeurmZ6YNo1KrKMXC5lprDGPzr8Zf6mJkE0ANsItmcJbYZZGqUOafmO/c2+qj+Ncq4dWjWOzhng1Oe6BtMFFRkoTvmGSCbutPBnXzo7P0oKMkUEvKzmnUk03lkC+NAImcHRIIgpW5x35mIBSxFkrvRUR7nqIXfnGYr7LNMD0pCC836IprVGUxNTOKixz0TW899ArK5ARRzFWyeauPkzRmMDIr0rKv+/HKuOAdl8SQbQEZE9Gb/6sFNtMzlpupJekoiNH2F3B9iCKNGTaYhl7GMKhJcUij6fkkyFMtZ60w1kMXyBHT+Kk6SFj4kkLl2uM6PCDUeiXEObTsapL4GBiFocaCzc1lEzeNBNjwZO8gGKRutERqVsCYkTxsNSIEgf46Cq8z6WjZzuPIhWiZ8A1FVhHTHmvoXCUCUdGn3uGwuuXwaLUlLixlfafGlZEYWW1Lk6GcQwpmgKjEvC6IGgq64ssbDrogUUCnBPzA73sYYWkhIhGsKTfEZcI285QRIIaCEQNn42hGqId2/khr1+SRhkQqCaHyg4UDdBOoy/9fNlGMKSgylu2fH35T5tPJBiH7otZGfIWZCjTYmt5yCg7t24pZvfBj5gSw69TT6Tn8h+s68BOv6O9g8RkRJjrVYSKNSruHOWw9heWZZZYJafDfr6DYb6IhMrt1Er1tHs7aMVH4QuYlNGFg/hnPOGMYFZ5UwOpBErSaFAMdrvNa83nq94kmDwlMwt0G97pb8ZyJoJQDqc2p+AfJ8qzuiWI7b2qlpFSJR9WbKcgc6vZQ+F7VGVzf8cqWN5Yo4IwqqwvPojYEEtrkNOm2k6QXiIw1VXag3SR6d5irqR+5FZfoOJROm89L1TwFio22JhSnp/LUREo8Kmf2nFQUem1qL9VtPM9NCaoIbjXZ76oz+2f615du//zcf/trsA9uue+RfvvzAT36DnP7+V69jvwAwSeBvvfGTp01uPuF53W7rmaVS9rh2dSH7jY9/FsWc2NWKfMr4xLGIXA0Kcd13SAj0jsS7bYO71TmLC73c5LVaBfPTggJkwjw6wKjOdg7kPC643CAJZWoYBvVq5tIXkNmAOqjMp+sEQjcmoZMhIVi3e3UzHqk1fEZnbFxdsGWzN4tP25x1xGA2xbrM62dmp+bpb+xCzf7TNicB7/KltSqjaYu6Qoh0nlHgKjx3WPLRiasM3DRIbY+9YDDHQsuw99GAHDOlRR00G6vaCY1PTOLcCx6LrWddhIGx9UgnG9g4Vscpm1IYGRYTE1l0DA7WzjVyZFTf9phLmUDaymC3z66fw1j+HAFY4I3O58WalpGs0kWpYYpmistiJ4Q4VxRE6XcuyRRUJCfzXTENso6UxkNRLLAnGMpGlXRinjkOeo6DW6e6lO8o1rfdl0xwJHrAb6dqw9USCrm32moXLFC3Fi7muujcBuUTaF1qOfWqiyYpUFGrGF+gp7HbLEw4tjBCrfleOJvckSbdZMTSVwx61NGve1TSoZwNJ8IKIkP3PRYvZJ+zUHLYXrkdMmIwgxnd3BTK99x7LyxZAGpRZl70cn0lg8FHQ8wH4NhB4X3paFU2SChaftVCRmWERAGUTyJdsPkQSAGgjoD1BobXbEGj08GPPvletUkWz3lBIFu1KvpOegZKZ/0uRgpdbF0rYxugURXFBEeJ9999CPt3zWtgt9zV6rDXaercW6V63aY+E61aGRB2+9A6jG+cwgXnjeKsU/oxOCgqConD5XE6+uUbPgsATxskUuPSTi/caeJDNEdrHFu7SCJ2NIVGEgrXG29C0xRblrJom7iOIYKs1Ai5di5dhcT3E4ifpEEWmWJ1nUWnUUFl+l5UDt+uCEOqsBbJ7CQA0faz2cpkhOQn5MQMQ8Qysu5LImAHazcfj9F1m5UDIohwr9vqNTrJxobzB/eXRld//LW3/e035h7cdtsVV/zb/FVXJY6Zzf+/RgGgryuSoydXS7/9mr9+MtB9KXq9S6amin3XfeVriV133I/+oX60mnVlflISZ3Nv898nac2Y10YOCzB7jGmvm6jt1EICXJw/jNXlJbWTVDcq3bAUajBZVZxf4DPJiJkv/yiMVHkxAOghV8zJaDG+gBkCqmRK5S/2JdrRuIuedVDu7uo58YrMerEQEAn3i+c5Ybdg839HB6xfZ/crx5tW6+BkumCBYSQucuLgxCSf6xK+VXtNftCQKscOLbZJWByuwpHipaAFgSz6QuQRP/dlNOur6C/lcfoZZ+Kci5+CkXUn60M+XKzilM3AxjXiaCf6btmYTWuu6X+ePU7yZ4CeTWKmSWzhM7JzFkiY+QNWIIbNmOxy2UyFaEQlhPum+wXie3tOg5Kk9Pu9EOR5c16F/Hxq1g1t0vGVb+Y0CdL3CiMmboqqErDuzLigHPuIoiHuZ2DchhCqYwFJQRVg5Ek9LLvbOZL32GT+G7X7hONV5hp4HNHnYlYCWeJy/nI5KZhMZqfeF8YPcTKnG3GZ/4XbNrjck4WcdfKW2kfDJRYZ/FqOOwilEWUjYkMkiJs/vQOcmyDXgqMd3r8aCCQ/p9VVQyP5ejX/US8HFoyaVy+Fg6IjYhPsoTP8+Y1GDcW+UZTGNuH6L34E84d2IJvvU7agByi2q3MorHkUSue8FH2lPE5b20JfUc6toNKSp5DAwQNL2H7PQbTKdSWvCoep02WCohQE7U4T7UYFrcYKuq06eukCEqVRjK4bxymnjOPM04ewZkpCBaQQoPkR0QxHAhIP2cj9nojGl1QW8D8WnFZkCfphRY8SKrXw4vtTZkn/Eh3NeZ6HcxJ8czfypSugQnCP3hEMmWpWllA9fA8q0/dpKmCyOIFEdp1u/HI+5LnQjl8C0DJZRRv9P1lXC/kU1p1wCoqDo0rGJH+k1evmEo2Nl4wf7LUPf/ebb/u7ry8f/PmtV/R+XrmKhinH1Ou/RgFA+nvmaX9+9/lrTj7pD7utzm+X+jOTidZS+gvv/zjymqxGGZxLWgwcN2MS2xisXdIu3wiAITbTLDcJrAX+PY4c2qscA2avG2xublROqJKO36Fcebkm3RdaOgTaJNhIda7zl5d3fu5XwE2RlbcrEFxyyBjgbqz7dTcuA9wFhjVFgZOCyEFwEqQs6EQYPHPAiyHXZNNZsIe0wJD5ETVBicYT7NIstcgIhUf7GzCzwFjiroDQgibmD27jAikEGB9K3FCuY7tbR706j2yijRNPPhVnXfBETG05E4V8CcVkHesnWzhxUw5jI/QMkFnrSrmpG6YSKq1oCr4KuoG6qoOds6dDKklPSh6zfXWrYNrCeoHI0BfZ72TxpjOgdCMk9jkpUSWBHjZkfAG613Vjx+Xe+I5McfGVY6cSgaMK3bjMz0KP182DnOiVIJEtb976jn7IfSMblRYMTpS0zl7kh9oJ29jHkwBdJRBJzQxJMqWM6OWlEPLiNEJWooJJP5fp8d2bgT4BMnvn7NZHbH4/63FIkdOgf4VzaIhCRPJCWni74ICfUzZwmgoRXfERhuYPCE8gndIcAB8XsEDmOZRuX47JyXRSGOg5Vxa6/J1tbmIWZOMVeV+RDMq5HN94Mm69/ho8cOP3kekfUB8SmYsHqFA2osYi8n0nou/clyE7MoGTJ9qYHICmAsr4P5uV42th130HMbt/ARllspuVc6+JZrOhc22BtxUdaFWBTo0qkNwACoPD2HzCJE45dQQbN/djsD+r10Vm7nWD4bkhOw9J0g1d/x9xMgQ500cvbP7c4MmjsDGCIgBEXKg88MLCGPsm/3QzJpXwWeeva5CsKxJApaO6KhpLh1A+dA+qM/uIghXWArlJJmbSgN0yTbjZy/qQyRSQzmZMIg2MTo5iavNxQCKDjnpKJNCutZEbyTTWPHbo0MyD9133vXd88Et96dVbn/KUf125+urfbLb/f+0CQD7nZZclx7edOv70V73p0elU+kXdTvuCqbWF0Zu/f03ilh9eh+HRCSZAKQRkhDNLROPc161djQBn27N6fxvESga/a7cFysyiWlnEwswhpNPZGGGPrmS60bnpilLxudFpt66uawz5CQZAwc0vGNehK7am8r1BYhgjqwVHPtO3W6euuQJRnKBxBSgt5BtzzkYpH2HLEHXsnv/BVyDqxtwkRv2+1eBHFv6SBQnJZmvHIufSdPs0Q2LnpLGgbaILoQs1n4BAnvSyIMjtQvth2nYL4NHkvgbqlTmgXceatRtw2rmPwfGnXYJS36hM+DDaX8NxGxLYsr6AwQHZCEVX3FEyk49piARxc6HvgheERCu8g9HuwW2BBcaWkY4gOBqFLHNuQt+8l0iGVCOVuK2wkdqUdS6zd4sVpkaem7sz8nlsJhlUhEIKDCI5bfWjZ9aB8gScu2EpgC5dlE1LvQksz97HLt49y+bl4Ui85yM4Xt621uioYYuccx0RGNyrBjDCPZDwncA3cZSLOfDqHaD3nm2+xvDneXG2v3WfPnoTAyqZ6ZvyQq+/FV0uhXQkwRM+7TYxMh9dK92LQd3hdIN30gltgYW8JudKzIZ01KP3Arkf8qvC+GLtq4Q+GROYlt42F+1+zU66KUoCcQKU9212sGbj8Ti4Zxeu+8Knke+jQ14w4tKH250MxQl0EenUOAbOfjF6EydhXX8bxwmyLcqFGsd9qWwC8zMr2HPvIdRWKshpISqmOA36BghHQEYDIiHsiCaxCnRrTGtM5JAuDqN/dBDrNw/hhJPHMLmmXy2Je11R3YjczuSO+tybcskKeS22HAEQhEML8qiTp9wQ0SjERgER4dI7++j3/jywuMwYKlNHY2UG1ZmdqM/vRKuygm6iiHR+LZLpQXSQtZGk3HeCDvBX+U9GsLL2yohFzN+E87X2uE0YGJ/UwpFkYxkjtruDxw9UNpyb337/z39+3XXv/fC315+67p4Dp120/Jus8/9fvf6rFACmCEgkH/sn12844YKLn5tod56XK6ZP68s1C//67g8kW3WZtaVVA5vO0dyEEKRzsOnH7kQxPqjcgFSHHx8VWIEgRBNZQOeO7ENleRmpjMBRJCuJztfHDB6Uw+4n2nTIR/CNgxux3NQhqCdy9Q3EKIb6xFhZcrQ2843kdgK9RtI7VyEQ8fdc+cgDwLv9MB6wIoCghJMavVnnw8uDsw06kUW2MKpVvHq4u+TRoMWHFjeBAe7IQwgPMaml/94Jc64g0MNpB00DCx/e5Y36CpqNZfSXRrDlpNNx8tmXYHLtCfq+hWwdJ6xP4oRNOQwPppBJi+UrZ5XyIaV7k/dQTbt27IZeWMfIHHlbGF1JYHC+F2TCFA+BTCGbgWgS59Lc5JlQyHtEomq1YzbTGlcweEfsWRQ6GtBjsMLJSHXykkJI/l1n5/o5zN/CCH86FlLbYT/nZjBlZkx+fzj5M677V7GCQ8KKy3Oj1JRGg3ed0+KbvKoRbPZLlMO8Iwz2jSlvg4GMvodxG4TvItI/eWnMdND7G0zte3lMmsvC1DTwhhD40I5jARYORNki9EE27lwmrXkGh/5/7b15kGXnVSd47r1vzcyXW2VV1qaSVCotlrzIMjJeMRjjBbM5wKw9DHR0NBM9Mc0/dPTATLRwMDEMTTc9wAy0B4KluzHYhgAbG9vYBuTBxjYWlixrdUlW7ZWVVblnvv3diXN+5/d9NzU2YDDe9J2IWjLz5Xt3+e53tt/vdy5uSi3L5brj87KxPQjMB9MlcIeG2QLKHBgHxgE46ghAOgeO2f1+x6/8RwPsaXkabJvqs8hBY3qCKro0NEnwqZOvlvyG10mnLXLrsnLkNdBAYFlXrYTRSM49eVkuP3VVSms96b0ZmvPUn9l8Eo10LIgfSGmVga4DdRtWBSvrdeksHpClY/Ny4uQhWV6elZlOQxoWA5L1wNkHwCJpBUCze+olQM8hZu8cSMTKiOlbWMXAx6p74jAx4p+33yYjw0J0N6/IzpWnpLd+TsZ7V6UoC8lUfEz7+8VM2P8wnRDUPwnOX0F+hTl/bUHp83H4uiNy+MRxwycN+/hlo93Wx/0jz51bnVra/euP//7b3vPgH/zava94xb86e++9P9IPY0y/Ru0ZFACo6RP+Y+1/9h9/5ubm7OwPyXjyHUeumzp5+q/vq73rN96aHTx8SIbK3/eNF73SSgDg4KGg2e+bVMiAK5rzNkrTv9Zt5/KFJwkuDb0siKr4GFb/PxJwSuX6kBJ8UakEADiIvrtnR0H+Fw8EJTrxO5FCyM2QIEKUlnUD9DQoCAk4bytw5isNBz8OtBj0e6637hK54Pa7YJFrAOjDXWvOSFGbcdyCZ3relkAghZkGONYoywwKkE87ZJSg5xSwANzwMdeA54oWRSzj67UfjbrS3b4kmfTl6LHr5VnPe5nceMvdMr94VFrthsy2hybLevxILvMdLSHmhlaGQptLQzuewm8BypBW8kevN5SivUdOwBz8YQQ8cg0NnVXCYVCg6aHvr9kkg81Q0fEyOadMqkATMmAEh9b31gzZxJw4Ptk13TVw0GPRbKwy456lXSv9O8iQWbm+tw3Q8ioCha/QrwV2hRUJtkCYtUfVS686UGXSkfYGrAza/phgB2cfR2pDahhsEb6fXXpXw2QrwrQEDIwHuT8NfkLFhGI3HpTwXw2mbB6DDgdS1kC9sOCt15/IxkZPrq525cqqTlccycJsTV75iuvl6ubQplNC9x8BPOhoQLErO8KAa3ZuOu2vL/XpBVk4elTe/eZflMtPPWVCOFC/rIxWrhppDlqZy0sZ9TalOXe7yE3fI82DR+TmpZEsz2AwkbYgGKDubO7JuScuyfrKBsba5sDTmBjRRFXzMAYXOheqm9+DBoqCakVFjHIZaqZftKQ+05HO3IzMLc3JwoE5mZ9vydRMQ6anm9JoINA35UM/T1T9kOUDqa8BEPU9wGIhRsCyfpVV7vcNuDfc25LBzprsbV6V/uaKDPfWTGsAGgLTUjTmJc+nbOiS5DpN1Wdi6B6j4mm6Bjz7h7IfhIn0XOcWFuS6W05KZ3FBRj29Dpq85NLdG5bzx+q7N97dOX3l4mc/+K7/7effvbvywQff+LbH1r/aBX7+vvYMCwDMiud952927nz9D35XUZb/fbOZff3RI43W7/7Cm7NLp8/K7Pys9c4aSnR10JnBTkz3HK2AWJBk6dr7jRx5axVG17sWzAno7W2ZTLBlagT+eS+ddAICxajoRyEXisIEBLkLzMi44vgt5OfMezx8cAgVFUGflmel+yDO43MI7Jh1I4P8LxX/KPGrD5f9awcPjW04eDpearXj2hjIzAf1mIPXbHk0kHpjRurNuaDAxp8hAHLRIAskYl8fP4ZwDDEEenwoxMQ55UCWa+VGN2D0b0GXZEBFuqFu3F3p7a3LZLAt7ak5OXXzHXLn3d8sx08+R4pmR7JsKEudvpxYLuXQgZppj2twof177eVHrjQyUyvZa+++obQ3AAvBbUf2bK0AziPw+821oBWeSQVsqDQt/dekgV1vwMrsJpSDwICgTd4TtAJYdXG6m994BBpkCEBaGHLCcSYD1S8teHBnqr1unSlAEZ2qloL1ya2cz+AXWhQEwVZnBbEtgCE8oCRaObhEBq5ZPZw7BmsxwMBwIzxHGrQg20ep3+SL9VprBmegPWUvoM1kjlwpmAOd9w55ZmD/9Hukbzv7w7NDE/kZTWRnayjX1ody6VJfNtZ1GE1P+tvnpdloy+ziDfLiuxdkerYlK1f7No3TphFaJon31XPqaQVAEf/m/AcyLnM5ccdz5EN/+A65/wPvkumFg8YM8MEQrpMRufcB6+C4IAh5jWXUuyZ5Pi+Nm79bpm5+sRzqiBxqDaRdI3YBwkzaEVy7tinnP3tZNq6t26hom05Z6rUZektAlTxVxGAA1pDR7RR3pN9XOqEKHukf123IGpLXW9aWmu7MyszCtDTaTWnNtKQ1PW3tTt3yFDsBx4vevgUCqo44HGKoUb8nvW5XRt1dGXW3pb+7KsO9TcMoaFVCsrbUatMi9RnJiynJlFLMqohn9xBv0edAK52Yg2HjezXbN7YH1mG72ZLjJ2+UpaOHMSFR2TgGNC1lIGV503Obg6WT7c988iOPvePPf+5/+r0j0nzyYvnH3SzKGH7N2zMvADBA4I80v/t/+V9fdODGE99fTkbfeujQ1PLu6vnGr/3ML8n8/Cz4qhpR2+ZTkbJ0BHYs5bJlXoHgO0AK6GJQwnRRqgLbxjV9IK8G9TlUClzgheptQbrVB+hUEPB2+CamE7NIc4zWS+dkvzgbnVgAOoD4VnHjD20IHVJk/jdSyCK1T50vypG2a4XgBT1VRR/DMVTGfVrVAUGNZY6+yUNboS61hqqBNSEG5GAxBD0oEUNWF04VwHlOEiQS30FTlDr1TJfnZlLGFrxR0pbiRqgOKL7CPtOGHw2k3103adXl5aNyy+13yY233SXLR26RenNKpOzJgdm+XLecy+GlmizO16TIJ5bpaXlYUd/QDHBtfW/DRNVAXDNzdqwOTMZGt7NWk+mmA2fB8b54rQP/nEmB+6VNKpTLg9BQRVkRwkSa2SIABF0K5XYGBlh3uNdcz+jhx6UGsRw4aKt8VXQc0ObSzHMIyqCC21xghUBIjmK2WRpeVOL6I/tEX4N1GycQshpBJUN8IND5rBJYmwU5nzFIIBTj8sRGx3Usg7fqWEGzQIvSzl7s0mBhe2sgl1e6cvVaKbvdTPZ292R7/ZJcvXxa1q88KVtXH5csa8tLX/9TctPJGXnh1x2UCys9CytNHMgDAMrRaktA14AGTjvbPbnullNy7rPn5Q9/6ZelPTctMjHynq9d6G+E/kVFopkgSa59y3TLgUx2NqW5fKd07vxuaS0dkvliLAebQ1GY3GCEyoGCBPWerV5Zk8tnV2VjbdNG9SrTSbEnWgnQCgAmk6qT1msIrr098xaQDUW0XVBq6wDPjqkXaeSjz40J70TFDt0/NPjWFRr2Kyvpa1Ch76v7h1YaXDraMSzm5DWrN+yQBtqcCqgJCKqIkMzW6iAyfVa+TBVVv2+BHpKHTqcjBw4fkQPLR6WoNw0QqQEUq0Odo0159t2twfb2zpX3vvP8e8588J1vXb7+Lz668oY/7cqbvvaQ/n+bPfMCAAcEHn3wpvnX/PhPfUOjVvuRPCtfcvOpqcX3veXd+V+88/1y6PBBA4zoRlqvNUPWDX6392ltT+aO6FgBB9VRLZAiJXxIFAy2cvGsdHe2pdFqoY/t/VZMB8QwFQKZqptClNXVBw/I91iOrwAT7bVQ8QMdkM+i9oG1jOoCHkSxVwb4AOTI8cfRoIvgSogEEnpLgtcBlEgq+vmTb4eD40S7mMGGliVzqbdmpd6cxtAOKiMqqMyQWyydRzoas0s1DKzRDcqHFHmmjYqATvhiNmrNSu8R+ufYxuaKh8qAcCqfCkGpyuCwv233ePnwcbn1WXfJyVvukqXl62xYSV4MZaY1kKWFXI4v12RpVoM7n3g3EumbqAw2I2ut+Gaux6ulfoP/uf6xDUzxe22YAQ5n8ZI1JlSqE+b1xetC6wEnEER/ML7YQXDUr7B1hc2Scrao9ohMbDyrI/69LWPSwHVw4Bm4GGXOzsvpkD6cZ+JjpIlhwLrSv30ok7ei0Pd3VoL/PtQKcU42e8FXsL2Xr0FM9gN9kbgIFNoq7TJHjjOLV8ZBq6klYtcuMKyMrnFeJx2bO5bu7liurfVkbUNkb6+Q3Z2+bK5flJVzD8qV85+R7c0r0ht07bo1mi0Z7G3K8178w3LDHXfLK1/aUaSOrG0OrFVhAD/tdbtyo2JH9Hrt7Q5lfumQFK2G/PbP/oL0drel1mwGyiUAmZhoyMAbLS/XLvDKCitG4N379L3+phSNOZm5+VukddM3SLtVl6ViKLMNZeEgC9Z7pKBJXTGrVzblwpOXpLu57SN59dIAAGeT89z523pRvICpAkIMjNooqtyn8sCKLbDyYwUvZLgee+7ZFuSa1aDFIHoerSt2BFgpdfj6c7KpyAkhwBbVUfxbmGY/giVihqwCYIwXVPtm5hbl8NHjsrB0UMqsaewWYyCoHPKgL61DhZy4syPT7dHkoQ+fXfvYn698ZNRd+60jrT++9/zDr9kU+doF+30+eyYGAKQF5i//F+878ZyXfMPrR4PRDxw40Hz28nzZ+U8/+QvZxuqazC7MWcmq3lDgngv8VJyN0U386sGB+oJ3Z23ZnIJRiBR3J6BO6PL5J20WdaacVM/8SbmCQbMbYDY4Z2ZOAJfFPiY33kD5c6nYWFaPoD1OZePEvYDX8/K/Rer6aw4us1oDvC8u2+dA+tvm6hk4gGhw2NwAoHsQzw0OydHeVhqu2zAhld8MksHsF3t5loNdwGTAkCIMa2K1IW4g7LPjHrjDtHaAK9iwreMAQdAtKxoDYOdbkDIc7MlwuGfI6uXlI3Lq5ufITbc9VxaXdZpYx857Kh/J/PRAji0XcmChkLn5moH3NCMclergNTuMI4n1uEGlA7Wv1iAAzQWlHDCFGQYYrET+nGXjnGUQ8CdoQ6AtgsyY11DPnWgTCxypYBnuA0WdSTcNtzqIwnCCIdkG1UoA2hb+XvYcRGorKZJwZFibUeAI9zKwFipCUDQNBFgZQxWEtD8cB+YZQHMAUsUMMPS5K01elu+n92JzayTdXiZr1ways6u/W8j2dle21lfk6oXPyKWzD8m1q2dk0Nu1mfD6B9RUOOnhcFcOLN0oL3zdv5Zbrh/J85+3KE+c37WfWe+f0r/GEshle7snedGW4zedlLf+yq/J4/ffLzNz80DjW1WC6xZ0NTBfqSji47q1iuTyzkRHEkZimh1aDdi7Io3Z62Xm2d8njSO3yXQucqg+kpkW2hFgHmkbEjiR3a09uXbxmmxcvSbdnXULJlSnhG0Xu38GbERlwJgSXkmzSoFiBUw/goIRusIcdOuhvkuHBfwQnk1U6tCi0g0Ar0F1KRCeQecMWb7eT50+qBUbdf6Q3SZgViuSuqbm5hfl4NHj0lk4YAGFPidWjZmoNshYap2xHLurLXNHa3LxU5fLj733qa2rl0cPzc81fre+/f++e+Xxf3PWUcvPKOf/zA0A4rjg5vf9H79149zi4R+qFcPvvPWmzi2Xnjpb+6V/93/nc50pCICokGRDe0uRpgs1OpTMq0OCKMEaM2+nEfr0NDWItgzl4tknUAYulOpCmVMv45KzEMBwyHjhRLzHz358qIMD/GclPO+nU1QImuuItK33V1FfM/65VgZcCCXw7iF7Ex5mludRoncHbFUJZvWun+6bJqsijpSoSBJzQ/AxvOac69Joz0mWNQJ4MOIdWFkh2MupfihfhMCMYjDsZcfWjA9XsswG/WIKCaFjABAhrjMQ/mhvsKKiP1Q98j2jVNXyiRw4sCgnTtwsx254thw6fJO0Zw9Ks9mSIhtLsz6SpYVCDi6UsjCXSWc6t4l25hjUWfjMedX7B9Lfy/isGDm6HsOCoC1AR8bAyP7v1WL27Tk6GrRMlwF2gSVd6goQs9DGOf52+VjpsUFDCBDN1zi+AdUi9PPZqsLL2YaJAaFf6sCAMfyJOg9XxjC1PpMu1gYGAhsrwTsiPAay0MmwPr+N3cVmrnRDVMwUZKegRIzPNlSDKrwZeA9VA3397u5QVq/1pTfIZa9bl80dtEW037y++pRcvXhaLp57XNavnZfRqG/a8PXGlA+7iuOjnZhj62bU7crLv+Mn5IabrpNXvbwtV7dGcm1N+9aa+UMUSEkFWpjSYOP6W07Jhz/4IXnPf3mLzB086GV2XAe0+FyHgxRJa6l56MwAPuA5sLdgeiYqLLZW84mUg23Jxpk0D36dNG/+RmkvHZellsh8Yyg1n2NgFZxSdftRkVMp4u31NdlYvSLdnV3p93s4HuJF2JIxOjIqlawEoBrhQYENM4P8tFUCARGqVDWoNub1giCa5ZRUZ5ZQKthaZrqHOmbENPudUWPKkarnn2fSnp6ShcUDMr9wwEYGG2bEghWADPuDTMp2Lsef15Klm0XOPnxZ7n/XU+Xa2f6k1mo8Od1uvnPU/avfXHng558QeeprHu3/+eyZGwBUFQJ//KfurheN7+9Ml6+5+dT0kfe+9S/qf/I7fyiHjxyQ4WBgKOdmS2fPo7wMwRk2JPUvlBop1mIL2nUDdEPRDRACPCjf6mamDuXimSegy8/N1nut6FNykiDb2o6Yd2fG8pv9xLXPOWI4VgxcAEaTX5dAJZKeinGmThjGFTsYkVmgIbtjj5Zobye8BVaBzapXr0UwI1HqTjFjE5i8azUT1vHhLiYfqrPDGzNS09HCBCzSnbDnz5DHhIScFulRGQIbvy8VPX1UGkDTZIYDAB2AgtRUwPtDp8AyGmokqKKYhzEommjJd0+GvV3rZ05Nz8uhQ0fl+PW3yKHDN8j8wetlunPY1kKR92SmPZRDizWZm83k4GJT5jpKDXXmhbigjM8i4KhWOlEGlGETdT66gS1D5QmOvFZhACBWQ7YUBKMUUOjzDWJLB8IskPSFpDEFd0j30/dVZ2OKbtZGcpaAjzW2VkAAwPKOkfIHPX2qRbLlZJgDl85WsFxJgKvfC1PU82Vs69srVno8mslq20YH0uit1rZGT/nqfYg5be9q9tqUvZ6C8cRG1e6sXZHVi4/I1fNPyObVM7K7s462Ul354SoXi1IyqYIItimupc8VMtHu7prcdNs3ywu+8fvkxXcN5cDBKTlzacecq7ZpbMLeuJRr6yM5dPx6WVtdk9/82Z+XeqtpIDW0wfS8FQPg5TdjF1EBFM/axEd2ByyABcSoTkGy2Vss/jOwPHQy4I5MyilpHX+hzNzyMpk5cFDahUhzPBCtr5lDpfqjU3ENizHsy972hqxfuyq723vS6w5srRjglJRi7itWgdMKGmmjUOTElFLuR+zyk7XD3cXprN7ft33R+fpMrgwE6oBVsEYwM0IDvKl2W+YX5mV6Zlba0x0kPD57wmSCVYFQ/2qUsnDjlCzfWpfNqxfl4+98UC49sCPt6UOTxlRzmIl8Ukanf2d75VffuvPyf70mb//er4nBPv8Qe4YHAGpvLJ73nd/aefG3/8A3TyaDH57rNF569Ehz/tf/9zcXT336YVk4sCjDYR9SkqbZjt/CCF59CJ7+vdifhdyLD8twHXhzwrlO1KpJd29bLp/7rEW+hmB1FD3K7ux5E4A12Vdt4PvCp5HqRXCfawz4SF/7XqhgkHCvAYdvfHQ4FSlZT4GRoCvq3KoTVAS0tM354zzX2IogGxsfXUFy2QdxmJE3oo1Wpm8B4JEO9ai35y3yV+QwKXEoKjD4oRiR09Ccx10FVhJYhfNxpkAAV3ngoYNLPIvktQXFU0uniozWj+HET0fHWzCC1gRocCqWsmcjWrN8ZDLEhw9fL0eP3yqLh26Q2cWjMjWzKM1GXVrNUlqNUtrtiRyYr8nsdC7zc3WZammmg8xHOe5GnXKJ2jDDnYDKMG4X19f69EF/AE4XOABc8yie5wA9BVjWvH1FxUOtTrhYFNstJs9saoIekFogAIdPRUzq3eu37NjVmft9MoZAEEiKbA+uNgzYcZCjlvu98gC5bQ9KvF2lfWythijgUs9Nh/AocE/n3e91c9npqs5C0+7ZoLcnOxtrsn7lCbl49lFZvfCEbG+smyiUgk5rDZWE1baesjTgtJxwE+i4vnJcrZM9aZWLHkizNiOv+f5/Jzden8ndd7Xl3OWeDZtSBT09v+09lXs8YPS5N7/p52RzY02aUzOhwu2lusCoQIzPqZvAonijO9B6g/CWi4chII/4G+JtVDxIspGUqhJUb0n7yJ3SueXlMrV0WJo630LHQevatWDee3/eU7dZKBoIDwfS3dmTrY0t2d7alb09Re4rXdATCPsVnyxaAZKyYhh0TrxiBSCuVwAo6OX7YvhBCL40OMEaUrxNs92QmdkZmVtQcaKONBtTWMeGIUEiYgJEKmNcUxW/msyfmJK5ZZHV82fkU+9/SM5/alVqxZTMLh4ps1pzKKPyQpat/8nm5bf+3s5k+ElZ+a97z9TsXy0FANiFitf/z586ceLUDa8dj8sfXD488+ymbM/+0k/++2zcG0mz1ZThcGC0l7pO5gi8eK5qn8nnGQMeLo90PWOn1C2/NhBcU+mBu7Jy/knfNHWTgQSwx8u2ARrwykv+AHpheE8VbxBvJTILCPn4A05AXeBQV0rKftz4RGTSFBdy7ST/mTtQd3r7y/L+u+Tbu9qgTVCs8K6p+mcZFr0PsyxDOYNdoBtZrTknRUMHpERNBmbx1kv0jIjcY16DECCFFkrcYOw+sW3DlgUHDQWtAIIHPWvlWGLRaw7eth2PH7sr6Hu/U+lfO4YdkLHqSdSkMz0jBw+dkCPXnZJjJ54lcweOSq56CCZTqtWgUmbaItNtkflZnbteSGemkFYDIDfNwA04pz1vm3OPCX0G8grMCmd6eNsjCFW5JKpmqLpuQqfVM3udSmeMC20PePZqd8urBfr+7OGzFUAQAPr5uKYm7VtR6yPqQLN8bvRoASA40c1bKXzantDjYGZMNUNd3ppNKx1yR0c69xXElcteDxRJG0CjsrXdnnR3u7KzcUl2rp6R1YuPyeql87KzvSG9fh+Ord6SRqMNwJmvD+z3sVWFNRifIWSn7OPx24UxWfY21+Rl3/wv5Nkveanc/Zy+DCeZXF3vWiuj25vI+nYhN952g7z9V39X7vvQvdI5uBTGEgNH4ZUbzpzQexfUQSkX7iVxi7Wi3obVyhzbYkFoCIgra51VxHEX8r95W9pHbpPFZ32DTB85hXG+isHdG0vNpkW6Cqmt4UjztHK+4hoGI+l2u9Lf25N+tyfDfg90vlHfAnRc04gfsPsYxK8c21LB2KBVGkF8ei10LTQadauUTE93ZGpmRtozbQuaFfyHlh1UT037QzN9PbbJWBodkcWTLVm4viZlMZILD5+Wh/7sPjn7yIrUigPSmV00WmFRTCv9YCOvDT7U3fzz/3Lt8Xf/uchP7Io8c7N/tRQAqFlofUf9R3/xA6cas3M/JOPyO0/eMH3q4mOPNP7zPf8pM5lgl7bVVoCVNl1G1fIyyuw6gopofVDh/HuqSU0Hw6mASg9s1KXX3ZYLZ55AWS3MVmWWyg2g6uCxOaFNEBX5qH0OlUBSEEHD4UhXxLoePft7QLgFIC70v2OGZqIto6hXEDdQzdxUOrm2r+JAgJrR/XxjU0nP0FZQ/QAT+1ExHRwXDh/gKFw/osYLqbfmJct1vLC3Q/g7nBdgmVB1Q4+qgpHWSNQap8Rh4BAGO0UBJQRmzJ4xfIRyY7llJpr5EJtQbRvwvnCGPQWWlArWt4BgMupLvWhIZ2ZW5g8ckYWDx2R+aVnml45JZ/aACcM0mlPWGlH6Xz3X9TWSRn0k0+1SpqdymZ4uZKZdk0ZTR05rz9vnUnBoDiGMNuIW0+mwjrQNpCwUTCfUTZ20Qb0Wtv87PgNAwTiumesVCmvc7CnuVErNKVm4F6Ab2mCnmmqw4z11GqAFss5MMJ14yax0r86+1xtiStxgIlvbCqjTaoMGiVqhqslAx+0a3XJP1lYvyM7aRdm48llZvXxBNq9dkZ3tawbAM+pufUrqDX9G/b6wssNghLoJHv95+871B6xb4q0Lz9Ix4wIB/XDYlYMLJ+Tbf/Qn5eCBLXnObU05c2nXStdnLwzk4Imb5W8+/BF5+3/+bZk/dMhHPIO+a6OvPdPl5wHvgusBh+7HaNLiGB7Ghh+1QRCoQ83TgisPEDjRkfoBllCMuzLub9kz1D50q0zd8Cw5fOfzpa5VCe1irSvLdWDrWwNN9OFR8VPQP0S6nNbrKwzTB3W8cd//1ZaB/tFphKoxEDFKAd3vLJxmuyVZoQO5GtJo1iWv6f+bNjZdrwUHSwXNjnAPiR+aSH0qk/ahmiydasiB68RUVj/9oQfk0Xsfkmtnt0x+vNlZkqJoW6Bdb82UMik2JZMHRt3P/Letc7///t63/Mh5efsbn5HAv6qlACDYPfmpF8rMK//5j985zJr/rFUfv/qm6zvHPvKuPy3+6Nffki0fPWYLXzd8pfBZ76qCAyjq6rjdyVp/0ulvAeXqPVADfmlmTDBVJvVmU3rdLTn75GPmVFV0RE3Vu1DidfqPC/Topm0xu8+JN0S+OV9y+9lTrWRmtnmTRuflc68eoLTIwEEphhAWQSZEuha0fi16t32IQYRjDFzUiCBG+0zDQvgG522KAPbyyYTWKza+OIRDgqiNDcwxtXqpNTvSaEyBDiagHDETr/LFscEDFKh9VF5fdfxoXxDURTYHyt37MBSme+BIdb+5QZXQLgF6nmwZhBIm2xIeCLF3i/YCyuZWIRgNbFY55gBAzKTZmpaZzoIsLB6UQ4ePW1AwM3NAptpKk1RhlLpnaaWBuhoNkUY9l0Ydmvw61azVEJlqZ9JqAmGtJXMtnSuTwALNurIK3Dlb+4KUujg9UDdg6y37Wh1XAlFHbAbAFhR80Xqx33EHoVUEpcQpk0EliJUaqcGIMrUUka3ley2Zd3X2+0jXF1kuoMDqQalj2dveku7upmysXZbV1QuytbYi61cvyu72GgCLNnu+IUWjDV0JC0TRsomO0vvVoRwUNTzQ5SKIFtWBmPmzEuQBMjr1+H5RSHdrQ97w3/0bWbzupNxwZNs0uM6e70lr/rh0t6/Kr/3Mz0lrbtF792zXaL86AoIp/IT5s47tcZU8AFupfEnaprM7NByxTqGCARGoAyeCkcxglMT1jNkbGnBPMB5YcR6dZWkfOS7zp26WpRtvk6n2nEz2RIa7pYy6Axn3J1KOMqn5TAVLbwjl4VhyVimgw+NTUwlYQpuNy0b/7yOxQvhc1XtAkFSpFHogzzHoOla6Pi0yfaiQpRNNmV8WGQ325MJTT8npj39aPvvxx2WwM5LG9EGp6WTFTKnbKgOsbYROOZ5k/SwrHx/3V/5o/ew73jK4YfpJue//YW/vGW0pANhnbyye87Jvmr39u3/w1a1m9gMLnezl15/ozP7B//Vbtb96z/vl4OHjLpAxlkZLp0sprx6oXpbZ2Z83gE1QsUE5luN+SdsCyFxLt7pB16Xf25HzTz5mcsS66VdBYKgGEHBV6ZWqo7b3gLNRx8LAg0h4bAaeQVe09qNyOlUI1Siqg+pGdP7uHIO/de68OnIyaJgthJwlCvyo89HMD8ECy+1RAtkCGzrnKm7AEPHaTtB5AooNUMqUgxcd5EYBHGQ/aEtoQGZBBJkBoYXgMwPcAViWavPdXfDIqzd2HXmuzr0C6LFCJeR1MZAhNAV8OEFoM7BXShooxZoiSArz3KGcNgj0xWajJq1WWzqzc7I4vySzC/NWKWhPzeumZkJKtUZL6prxFk07P60KqNbEWIMkXVM1DRYo8KTXC/dcmQdKlTOdizoAZUY7tOx9ZJWCIOhkTgYiOjb4xsCKkPA1yReTgdXXYLKhytIORxoguOqgO1HiWBQDogpzw/6u9Pe2DAezp2NdtzdkZ2NFtjeuyeb2huztbMmw15WhBt0mboSBLkWtZdRRihFhvVAym9cdV5YTDlG5iuuYS4sBAUfMVuds0NlBBQ9APRRCajIcdOX40Zvl9f/8J+T82SuWjTeaHWnVd+Qdv/2rFuw0mm2fEeLVA5Orjdggc9I+DwNUu9IrBGytxb0j4Focle/NgBiceauKGBc7d6/iEfAXWxxjKXW9abau5frOvCxcd1QO3vosWbruFpmen5VaUZf+jshwU6S/NZH+7ljGPQ3q2OvUtezPjxc+TWehgrvhoDM75QqolElDcO7eQYP2hSYMIrVWJq1OTaYXc2kfyGXqgEhjRmRzbUO2Lq3I2Qcekafu/4x017bts6ZmDkrRmjG5YdXg0EC2UCnj5pxe5FE5zs6V5c57159673/rjbc/Ldeu2xV50zNK8OfzWQoA9pk+7V9Xe/EP/vujszfd+rrjR6d+6Ojy9HNnZ4vOb/3s/5k9+TcPy+yBg0FMp95UYGA9AKNsozMFmhxT1LyfGGUr4zRB+x17gCiQoRmaKltN5OKZ07J+9bI0mrrh1QPyHpK8lbG/HukT7KUOyqhWnpnZw8geYcAe0CGBdaAPrk3g0+EZxhbwXrwO59BsyuKJ6CiLOjTZLeHwMje0AAoZW4Dgswdi5y+IIkXIQQQoMlSw8qUPEeJgF/h/SAZDdllbJlNSa0xjrKk7fpRBsY1ztHKlLOBofjhWCxo02PDXAVGtY1pJk0MFwEBs7IkH8jtZAu7kq22DSmsAnGmfaki+fJBkJiQaDpKTEIFbqPSDTa3QKwYqzKJqiyWOU+9BozEj7XZT2u22dGYWpT09J9NTs9JuTxstqtmctkEojea0VRG07JrnDXO+CGw0I6NjI1ULgRWyVDruioywT2yrCGF6sISSr5aCtYI1HmqPeGAl+16vJ4PejuzurEl3d0P6vU3pdXdld3dXur09mQx6AHS51LOuQ2i569oE99v08D1jJAqewSyxLUVA1rOPn+3vmFV/xlIQgwWrxOi6xivxfEGOWv9vcsw1lQZX08pfTXrb2/L8l36bnLjtLrm2ek1216/Iw/d/KMhdm5iVO0E8CUDZhQqdAwKpTEjMQeDM2/PmEuABn8PMGuwNiCQREEuMjvf5PIjAHuG6EBy65MJX+jsafKr0ubVzWtPSmm/J4dtuk2O3npT5pXmZP7gsWa0ho91cVYOlvyuytyWyuyUy7GqlQHECOg0J9wfHp9eWtFwHMXown9cV0KoKjtquySVvZtKayWVqIZfpRZHmnKkO2+Op0w0vPXVBVp48I1efvCCrZ1dkuLVne1ZrqiP1ZkvKUlUAZ1zfvxHWucp7jyfFsByXm3k+uHf74ofesnnmwx+Ue96//UxT+/vbLAUAnycIeNG/fPNts7Nz33vTzQvfdXi5c3JtfaP9u7/wK1n36oo0WjOewSpCWVHFuujo7BW4VXMAoM9gJ50mg/ANdf2NoufCFuR4a5ZYLwq5unpBLp05bQ+wbuBUdCO9yrJgy5oRRACAV7mdQVXM1f00Y+aoYJLIbYNQSVyMAtbjNxCi9ScxrtYcBOlehohHLxTgJc/6+d4ut4v3UbSxlve1kgGAHDIfEqC8BBomH3rpstKnheMnFYvSrQNkgzZYSDeAeMJOp8cxhvaMD5/Rf9HBtG+btLFxmHFtbEBOBdBHJ4nggiUDn4jo+gEB1FnBRQADGXuYwQ+ZQ/FhONR88KAgZnNezg3lYawpOiSmreBlq7Splrs1OHB+tjMjjFXiYipaGtfKgAaTDaW8FTWpN5peNsfQFGS8HoyaEAudP+6zVhRs9vtoYGtOP5dVi9FYB8wMTZVRM+PRQAMW/RnAftR9QIlahbHQm9Z7aLPaDTDLGRqBRFjRPvD74aVxCuiEdWE1Zl3TroNATcEwrApIezjBOFSJWThmTmBN29qjt6QAkl0TTptz1T5lECgYs6sBt475RtuhNdVG0EJNBH1/pU0aut9BiP5shuDFAxAGmahYYR9A5Q/fpwgTAa+m5BiukY91NnAuWxysdPHf2Mazor46fxNqguAO1pxWowY2Blkve9GsSWdhSdpzM7Jw/JAcvemQLCzPy8zinNSnp22qXl5vysiEKzw+9iIZEoSoKqJ4YJsVUIcCpV4mazXqVMJBT3bWt2RvfVvWL6/J+c+syM7KNdleXZX+dtceLV2zjRY+T99I1QQhDqStH70fdZGiZW/canX0vMpykm1lmdy/u/rx/9o99/73dV/4by/Lvd+EEl4ysxQAfE4rs9tv/+npuRe9+uY8a762NVV7bVHUniNlf/ZTf/bOYvvqZWlPzQagWLM9hbnormkfNjbNaR3pCjANkNu22bgYiz64zBKYeWUODtzd3pBzTz4q3b0di3bhsOFs2UPHUnaBHIK2wojdOPudKnf8XQQDSr3jJgjwH8BJ5GF75geemDnzfeVJDimyF1MQxifRqYWdt0oxdMCdZiLmKFFGjBs/tfwLbKxOGrIqQ01BTYo89r59Tct808axhkPQcirQ63ZtHYQWWA2c3VBxuKyIcO4C9RcgVwOa5D69ARbvLaDx8/KyqDlin0vOQVH2E14TH/HsUoguA+3OzkrlrqrnbQQ6kQim9NXpwR6HBOF9IApERUquFdxLdcSq6e5Zor0v7j2yat+xcWPC/siyMXrl0bGCygqVy4BYD7oFuPa2OQfQBa5pxJTwHkSMCts4/uNQGQsZv11XvLcdB7Norh2uMQ+u45TN0O/x0+OaZVkciPzQq3duPgMAC46tNYD2HlpQGgyDFQDWCdoHqCBELQ9k8tYg97aXzxYJi46vj5ReC1g8PLetUwAAQg1JREFU6uR46cpJo1rmzy8kwaEnAYCrYzlI96BSZ0Wvn88e22usEuDeOqWZjF0boKMVHcjpQmpbS/R1aU41pDmllN26tGZnpD0/K3X9XqtholjaekKFQ1lNwAYpi0Clmvt7Axns7EpvY0v2tnZl2O1Lb3dPxkMXddJWVl3nhSj2xSf7OUAS56u806Zl+lZZyeoyMalg7fnP6H0qJ8NyN8/L0/31B/9w/cx7/+C5t33b4/fd92Op7/80SwHA57fs9tvvqc/c9bpjksl3NlrF97Xa7edk472p+z/4R1l3c03aOtLT2wFa4ldwYHXz1IlwhmSvI+u3LMCzoFAhsBK2Kwty01EalimlITO/tnJWVi+ft01b9QjUsKF65uCKgWEjsZ669+HcWZM3jiDBVfFygrv02OLgIZYhY//US/AuT8LxwtjovEXgm7s5KhfisfMwUBlfQ2BPtXXB2QExGwb6XDdbUtBCHRcOlBoDjlUoDPk9HUq6NmdecQNaiTFqId/Dqwv7xgqb7m1QckTmH4v5pkrnKoxo/VBGOUq5ION3eqI7fEgjM0t1mqGfRFXTwT8mZoC+gVupFkIEwcdF2DreJ7RYKg4kHl/8HWTRqGigJeNTIklzM3U+gMqCyJM7+yD04wdBxIiW6qMj95vjARXL2zEAitceP4HTq9LbsIw9K69UstgmiuJOlYqI/p9lczpzX2tSUTqE4+UxEgeAIV0IeBnsRESM9aPtG/pZ7vjt87wiYG+ngRx/H849nKFX/sgiwFt5z9+Dsrxet4yZg5eAhamALtlCCsGTYxmIm2ETHfKNEaviz1hghvh64xpDhc75+TzpsP4gzmP3r6IjEtccnLqNk9YK0HAQ3AiCHI4qZysPFTObt2F6KHod8XMNirWdpXRZqxRaSzIGZ3j2fSaAHZP+vy5ZXWmddSm1lGCDg7R92ZR2Z7GUsj6ejEebIuX9g53T714//SfvX7zpus+ufOo/PKP5/p/PUgDwt9o9+alTa/Vjr/yR5wzL8nuKLHtDs90+kQ13W/d/8A9kb+OqtKbm7MHTHq1WArTkan1o1Xm3MrMudJ1pXZeirrKWyCa0Vw+VvkgdjEJCPq/d52ZrJqvo59WVc9ZLRVm3EUrYpmlv//fSoEmX4rNZWYjoZmz80YF7hmnZtgMVdeqflywxmMjLktZzdOaAi5EoRsFAZLqhZtAKD6hmqqm57r89yBVnAsCbZkgqQDKqTK8jk6GCaCY4cd8Me+II9T96jZtSb87Y5m7hilcA8C9U7lgWZumeVRPLhPU8TK42tlq40WkNEwN7wMJA28PVDk1JwocR+edagOD4iMhZYG9XWyuViYYMylzoBQ7ZdeJChcD/X5F5rgYyYSy191uDg/WAI4Q0vHbGliC+ItSkUeNwih+0/T04CYMWCe5yrXYC7SpDoCpdmVCFYjuHbQ1T/qFiQKVCY88Cz898rL/Oqw101piYGTNbMkcwopptNVetJCbFnKY70QDIxevDZ3qAgWFFHuxyBC1QJtY+QdxDHIH3+YlNsKzbp/zZAXsFwaoNoaNhbZo4EwDrnucYWxwEn/pgHMfIQHY36m5Yi49sI2/nAXAadUii9gXbavvlsysxcgjsOJGQawwJB7U3eN7UOPU0gZWFAAnGmibIMiYMijnywFkTIq2WWhLh5+GBpgYNdk8LBQc0JSt0kJre07qV/PVc2zMd/Xk5Hma7eZbdP9578veufuK33nnHC7778n33/ZjSt5J9DksBwN9umcg92a0vuW764PPuumsyzH40z8tvbrXbR2plr7j/g78vG6uXZHp60Wl10Nw3MJ8NogETQJ01hFoUHNhAacvlL9WBKhrbkOvetza5Vgdc6chVDE3Bg7K5ccnoUPp9TsNimdgeaNvYnN/OTDwI1sQ2A2l78XEnWE+rA0PKdu17L/ZGI1oaOaH1142KqI8/smTTVBdSxOJYZXCyI1IYQDiwC0JmT4fnKGlOGIPanXPxDVUP4B6q5SjBq9pbo62bgWYI2Gz3jUN2BwYHiamJGlCFyWd01UF5kNVjSOUysGH7hT1qDQ5IsUPmREcbgYH8G+V3p3v5vUD72SsXVIHkZs0xy14pQvsEP0GAgGoEfTNnLvgoyfAayNBGKWl6Xitfkyfv19cK0MERxx49vk8pV39ILJhgm2J/CRxrkAqSlT4+qX8eTJEqSaGcEJgBRcneTbgvXJ8Y98uyPq9J/P3QovK2EhH/MVuP58hKBAR5CLbFsB51SpinATEfXDoGDh7oWFTCClOV/QO2EPAKsdKByhyvASi9GsR42O7DsByDYyV/Vs6whkwKWFkfPjBIg9OoaujBZsj0GQgEjmNs15nQDgHKWCt6rpAP935CYBnEgkEVZ0EZZwKVMQeCLSOykaif5dc/BFzgEprsLysnLhhk0wINoNw0568gArsfgv6/8vynZpUdVExGw9GOZMUTk+65P7r66DvfsXf0pkfkYVXwSoj/z2cpAPh72T35ja+89eCRk7e8qpzIDxZ5/sJ6u7nQyIf5g/e+I1s7/5S0pmZ9AwcSX7n9NrnKHLtGthhwYeWunGUvjW6VsoIoFlUBf5hcqlNHXQ77AFmh/w+kzebaFdlYuxLmDHATJ2AI2RzM96dQlkc/Dc7Ai+7+wiqNCuVES359E7WNSw/L6HzcML0vyQmBdNAuZ4z+OUqm0CpgluSbfkXznhkrkPF2EXwzJireJyraGFsEMLZl2Wehf2nlW+2R1hreD9RARN/b55nb1xykVKFJmoPFxoXSvV5mPweTsgV6mUGMYfg9UCNOIHKXOXnRqwPeNoG4EqWI2YvleAmWdr0k7xk9Ay+7FEGxMALl7Jr43AlvQKB07/LJQO1HJxyBiQ6g8yAgtBFc5TEg5auUUG+7oHOg2SjAlsQwEP9A+WFUIxyT4HoMERcQcSRBmc8OixLCLq7F2Qik0zlV0xyqOQrqbbgQFAv9DCJIS3MHCrR/5JpHtgCrBgT+oRSNa+Y6uYYDYIUBFQiANoFTqba0CAAmxR1gS1AJQ1Dlzj9SRCvtoTC8CuN0vawXQKtYD8ChWEFltI+zGphKvMTEHjAYCtUIl97FYonvgXdB0gLAK9cZKkSs/kCfJIBTfA+K+43f0tDWILOkCvBFhclVEu1rFwqzy684ANA/1fmPJ2zHKIi1IVOzs2WZN8rJaLye5dknh7vn/2jtwbf92c780afk/Gxf5E3Vvlmyp1kKAL4AZsCxF/7w8nXPfskbVDBAysldtUZDx3Dnpz/2AVk586gNhmGGq0+o6v03203Q27z8axxVzyQMDW1Sr4WBCO37jgtQ3rxNRhsqP3wkg74qbCn6eoCf5yqLuis7G1dla3vdHRq9fFTu0iyFTgPlZ3KTUTWw8n0YEsT2gCvBlYow92we1IHAM+YmGORUHZnODY3lXew96ihH+zYjti2j/jxmC2BWOhXoSD8EQNE2cVUStE0PuZzpMPiQIjgxDUKG7jhUD0DRwzMIxFzPHhl8hYrogRGdETc4bHjsYbOEHs8XGTU57nHjDbgM+7kypHysc+iHR/Q2gW8EbMm+sj9fS047xjX7LEX/P8c70zlxZC/HufmrmMixL++ONNC0gvPz1xNBz9Kt3xcC/4BP8OpBcOwRyBbBou5brBLE7NVHB4cFgVI/qwKhWsOKk8/RMGyLV7TMbNQ0euuxJYSqW2ztODgyYFuc/2Zz6LV1Villu9NDPMPsnn1mBLFBRTBMzqtg9BxAWAlnHCjIAAZsC7SXWKnDK0Op3YNJtL4cSMl1FY6RgaAHylT+82CV9xgBy34MBWdxACfC9U7aAj6flN6om1Dh8AZ0DIG5EUDJgWZY91U8B0M3TwgcpMt+P8sHFIUynJQFTDUr+xe1poEu7Z7UIMJW11kHnTltBehj3JO8fGCw+dm3n3vgd95++8k7Vx5++E1a9k+O/++wFAD8fc2aeK9r3PqqN9yyeP2dry8n5XdIKbcVRT431arnlx77a3nyUx+Xmo4UzVXnfCSFIlmLujSNz+/Ifcv0VcgEmyAoUbnRCfV7Coox/IBlLJVp7hZ5q9BK32V/vdSeZzLo79rQkb1dxb7EWQQm9KFYAZ/trRUHZK+sAPhm6xmLbT6KLDbqH9TtzKkEsBo2DYzUjeU+e2grTiQ4WOuXE0vgmaVnEUEkqTqWtoJSZ2YFrSJkzuF9Kezjsj4sI+M+Mdth9qXZiwIyFbE8DdU39v9DqRNCPlaG91kOoAaSasVrShwCev6aoRng0Hup9vG8ZyZ4FLUHoGxIxwcKJxwbMiqrsng7gMEI3tf7q7bJ++cZqFFbRRjYE6iDkWi2rzUCh+4O3MGX44CJoJAUAV4c78pMG6DO/Zkk++mxT87XWlDg4E1zLGGWvZfpvVqDigffB98Dkp1qfBTKYSCiX2OCJDEBYVaDMQ7oTN3BujhXGGNtxw5MQyDBY/ZWhRnj4DcHlyDM0pcpcFeR6BHkRglsVOBc5IdtLByMtwXIbAAjiJgaYAmwLtSJQo/C749R9HA8pssRghEO8dIgW3E3rujJSYLE62BkpH0eRJ4cTBsCIqdGsqLlqpSxVI9qVwjCqHzpOBTL/K1lEGdP4NpBY4DYJEqjM2RlAGPXFp0/BEge/KjuP6qT+pK61Azsp9gA5fc3TI/AQNWNujTb01qBGU/G2XatKB7fW3/83SuP/f4fH51/9iNnzvz0M3a87xdqKQD4Quyee3J508fqp77pDceXr3/2K8oy/65JOXlBlsvBzky7vnbuEXn0Ex+xDUIXL3m7itzXYRe6KWG8Jq48evjYCFQPWwUuWCJngACwMx4qZFGguulDq5s4pnQBI9Tv7kl3d1t2djYj8tcESELBOyKhQzkYm5S2LlDKi7QjggjNyI3X8ruj5pkMxz59VFqrjoDFL2KzoHiJ9UV1w/J+epgYZ86OrATvF/I11oP3FsBQ1QE5n8AxEr6hsoSL649+PDZAlRWelrpJLZMTzayc2AtUG1QEyAICd7iVM3HgZewtB0wFEZkVND8EWzzgCBkcpFwJlnRgQKC1VTN4Xhs9VSK3GWgRPBfflYC52DynIBRbBizNRzoas+MYEIZ76PLJNGq7h4XggVoMBFgRYtaHKxbGPodkkJUkSkNTHpZ9ev9dB9rho4gMpxBQWJl+XYHoZxDJYCPgGELFIar66Zd2RUPfnKBcUtg8aLYShk+kDNfLAyS7pgikSMu0QMZbI6gY+Gd7UEDpbYLkgCFhYMcLGc8PFEmKIbElE0dyY26AO2SPuUwiOPT9HXviehUB01NFAIXKijMMPNCieiXbdFqBwxhhrwAG+V5WHiq4GadOWoBI7Aqne7KtY4GKA5ZNLVHvge6VOs8B/P68NQ32k2qiNBr6p1Qbj8v1vGh8srv+2NtXP/mWPz9x4uTZ06cXh6nn//e3FAB8wabbwPfmh77+zqWTp170irze/p5yMnl5KeXS9HSr6K6vZo98/C+ku70lzVYHaF8bp1tKzZQDG2GWNqJmOJmAAfBMk/1Bc+HWf+YcbgfEWTtAcQFAjPMB1t8b9Hsy6Hdld3vdInU6SjOKCdn8d5v1G8bjVjdu8oc1KwnIYN/YkMS5op7HEzbKlHS4SCQL+gQx82f7oTKsRcuNzJQso+AAJR9UVKW/hbIAt08eM7KOEOL4sCETGtJWQs0ZDe4Mas229RWBT+BG6nxz4iQqnH6A5FDCBWgKiHNuoMQG+EUOjjJUBljt4GAm8yaRdhgBdI6ap7gP3i7o2pNuGRw9MzN/4X4FPCj7WWZW5X5X+7bVLNzzNGT7yDZDy4OAPu/P600nOC0MCYrgkeDU+VmhzOySsKrch1fr2sRcAlREYo8csYJfK6v8RKntgFsg4MCDBbRkeF1im4hYEN4LOmVWNSIl0gOUEORRTU9bBpHaF8r3Hn1XWQuG0KcL5/Hqc+YtF/zM4aaUww5UXQyqCgEdKY2uAhjbBnS6FNji8xGzebZSKk91aI+ECo7uL17NsmtmFywGb8TkxtiegT6uGUC5rBRQ+IeBDSmblFf2CYjeRsHG4a+x/a+FIMAimUyyZkdqMwvGnsrGA6nXkUBNRqNJWeb9LJ88tH3lgd9fefh33vaKF73y3L33/rRGrCnz/wIsBQD/INPH5MdqS7dNLZ268/WvzuvtN5ZSfv14Us43mq1aNurK6b+5V9YunZXm1JxTgjyjlFwaOrmFRTEfMg9RPeW0I9K3Pr9zjzH8Aw/RZDxwqoxnZzqXfTSqcG4JKiqg6tXbMyGhkep4krZFZ+4ZTXRWzk2HYD+yeJUi1jJkcGZxIw5OJZTnWUKsYgVYZvQEyOlaodLhJUb7m9PMrH5ekS/2XQjU9dgiqIKaKCyO3io57i4fyGzPqUsxG9aRzCot3K5MaPSqiAU4RDLbB0QgG6mHqOkHVgKPg9cXbR+U/ol10FjMdM8rQ1wgC+0aDfyYIFhTaW1YiTXiEKxs7IBEItbpRHhP0FMeV2hivNqgwFVZD8w6UT0iw2SyXx7XHXg12KATQqmaegnem/f2BfAHFTokS+mk3QVnzQQ4igzBvNpTldJFpBcCAuhUIOi0qYaxr+MBrOMJ/BG2cnWY3knwojvhCp3SAlLqBFRAimhxQDER1E5ODYyiRCjFA8iHbNd58mwRMNv39YlWCqcAMrhjIEgdgIowlOtigFlRmXrIalAYGoaZDugAVQIYb+Xp0KhAi6zgAtg9YYsttPycn8/BVwxU2Pqze2HYIVxjgCIdL+JBkzp7ex+l+RmdTynIY5H6lNRmlqSYnkWiVI6lkJG1RSdjGWWSbUtWPrR1/qPvXX/8fe9eeu7dj1+676e7yfl/4ZYCgH+w3ZOLXCoWjzWXb3jRq17SnFr69vF4/OLxeHKsqBXNZr2WXXjsE3Lx9IMmUqNgNJTRsHHZOFfVDHBeuPXWbJ+JpVXT9dfSo093AxgYr6UiWMzWmBFwA67QkDIdtaoqXHtWHYgIby176+YEB2H7qTk+ytCClhWy4ZDBes/VEe8RQ6BfM0sDWAkZaKQ6MUAJPc19Ijh0PtxsPb4wNGSld+wqehG8V6Eceekb3OtKyZQO296Y+yNphTVptlRMSDXzlfLln+ebJYIPTk70TN0BV9bSoDJblf5XFVPSe2klXsUlueZ9pjKoHG3MWIW0KjpwdSjewzUMBSsQCCBsVrq3N3QtGUqA2SNR36Eq4SI9gfJJRDkpmYxxHBga+vUOHAxZLYFsbH8A0Q3qHZxgyC4JBvRAqVohiawPAudYoXJgpysK8pusOuG2VAGPpKSyZ+0MGjVy9T2DVUleW+8EdoYBORVMg7aJHCyK4wRIV6l2bCsFXIFXoCL/Asdk2Ao/b1YlgKmg9kClykAGiPfLg9t2LIUdR+jz8Fy8KoHwzqp84YQrAEocIu6VrT+//oYX8FYfuzZ4jPDc4MFi5w7XAUPGHKxowb4KQYE2SkmqUIfyFg3He8O5MwsAxgnXQ5lQOuSpbZLAunaL5qzUF2+UrNWSbDyUQsZSswxooIu+n2f1C+Wk+9H1Jz/0rquf+dOP3n77/3jx4YffqLzl5Pz/AZYCgH+03ZPLwsOd5774Dbe15o++djKWV03G4zvKPJtttdrF1spTcu7hT8ho2DN+OpC9TqOzUiiU61CRVZ11zRwjqIkys9QG5wMdSs6eRegmDc496GvsBwLVDwAZonUFEqqm+8geOGwwrtZFul5FdtaoTuoUTNJTBXYqCN/QP/RSowO1ONGMXGFkV6QH7c+uzdFoxhAyPQcM0bHTgbsqmJZDDDhlkso+HtkHMVGcyCodPmfd4xxvLzhLgVxlHmcITlSZTHuM2h6IQkvIXDlP3gu4Mel5mhN1SVbLyNCQ5QAdBkbUQSC1ElkbNmsGEgwqIiczKgSGUipBeYGJEPnZVGyjXrxlUgJlRnLJMVra0fd6jqwxu2uz46K8MD+ASomhrw6LZel4H4F2Zz+5Ul2iypxdD7oxOhdmvWQa+L2093Zqa/g9z5y9/w53hToAmLBgcVhQG7iJrIJQaY84EndqbH/5+sLXoPDi/3COHIXMagQR7azE2cAbz3o5uCqv6nYUAAqzDRjbJLhWeA4xo8IksJWT7zcyBmA+5IoV+FApY3Dm150skqAWygjY7zNVIMOMBN9H2KyotLMYoFh1x9c1lSa1uolnDe0BozBWAgJ8IACVKtpl76pBgAYRWU3qi9dJ3l60e1fLRqJsfwXxFtrtn0y28iJ/aNjd+MDqQ3/83u2Vv3xU7vlEGuzzj7QUAPzjzYtkd9RvePG/OnLg6E0vkazxrWU5fslkIkfrrenmeLiXrXzmb2Rt5ZzNflclMZZ29V8NArS8ZWW4QJfRh4IbGxD9unGHjIHBtZXFOKSnMlbXqoPIGvEFVdEiLUh7r/1uF3oDo0HkxjsHHZ8b5whYVk10OcVVXESH4DIV5mAyEMTfPEuIGY8jro3X/LlkTZnJUS3QnTb14a0sgXKqge8sYIgYBSLKjAXhcwnITgglamZg3vOFI+E0w8zaAiraZJgNy4r1GsOBccRxoF5V+uvo1SPQ8MvuThCZITJpAieCbm4lk0Y5gBs6gjkKxWgJFRWVSONytUMHGgIMFymDDITs90Lvfz9Iz07L6Fy8Tk5FpOZBkIZlhkkQJ8q/Iajy7D9Kz1b43hwERfCefXzEWcBxeGuBQFlcmDDKNzoup51RoyIEIHhPfG6s3pD7H7c7pLzEx0BiF+uAJXKjjfoI3wDFCLMlcAwEJPK4qr1uBpkmbhPGF0fWBBUuMRbLKwg8fz9GOlY+OIE265MGmUSwAqIgWU6pDNiY0MOK0tekbgY8g4M9A4iSbTfqatjaK6XUipWuYf2ZwYf8/wwQLPBir99bAOzAeYlfn3ml9emzMBr0JK+3pDa1IHnnkEitLbmMLCCoKZV3Mionk7KfZXIxk/FHettn/+TMJ373I9J79JLIQ5r1h5WU7B9mKQD4YplDexdO/tvOdc/+uttqjbnXlpP8VZNJeYdkxWyz0Si2V8/KylMPSW9vSxptnRymQ2zUaepmNAwTBa2MSvnbwIGv9NfJCTbBFysC+kaOjR7O1R1RRcs9ZO2V4TzsRevnj4ZDQ9/bv0i1Qm+7mtlRZAjHV+n1a3bu3Qfr7fqjyaw17EO2eWnfFOfDkjbA+z4S2LOhiGiPm5xtPD7i11QUdWKdlg9tQ9K2CQB6Wj6v8uE5DU0jLnN2XjEwHXIdduK0QBu36pupBmuqI2Bjn03tT68N0eses5gaG5gIbJ1wG2cvX51QoP75/sp5AeW+FkL1nlSog5ylHihwzDwrwLCq3K4HjYHy6e2LarBCUCY+k20jBDgW1FnW622lIP0a2yC4l7jH7CdT0Y+BAwF9qJpX5Wj1uqlao/ep6UZtultsG/AaR1U+KsW5A/cePbX3w9CfIOhTmaCnCnKhz87WED5KnTRaccU+7QHy/ll6h7yAO3ubOYE2jo0j9s+MAk2R64/gDVWy2CJAsMO1Tydv1zNUniI1L1wL0l4DvdFpnqSU6shuTQQC196vbZBz5jPpwXGoEOyn4LICEJ97aPoDUxHnLpBpg2vG2QlK6QNkRtufJn5WNJ1ei7VUTM1Jfe6YThcyKfV6Xkqhjn/cl3KkM4bzrbyoPzSZ7H1g8+JfvXflU7/3qMi3bSdxny+epQDgi2qEdr+xcfKlrzq8sHT8ZaXUXzcYj16aSX640Wy1svEgu3rhMVm7/IRlQzXVtnYVO8jJaiCA7NCkhGu6yQy8tE1Uum/wNmgHfVpwqLFJmVhOUJGLtDLb6JxuhA2apWDy+ct9mbC+v+nge1WA6n7Gew74P8UPaAZZ2FAdQ2szuw1ANzhFZOVRJc1GBnsJNs7Zc+U7nQtgwcV+uVyCDglKK6vAP5Yd2Lt3ZgLlT4NsKascAYegThBBBwcWoTSMLM+OWcWatDWgMx3087QnbBneCGVaKzM7at6ljQH+iqsjUtEiqEsPVbEB1sMPkr4EGMZSM+95dRYANBbMOzud1J2ga/lToCX8LsWW9DNNPtYDGG9TVB0Q+O0A8RHRXVXWq6LvQ6WGfFQP8vZtL5y4x8AJMk372h8YJIXScQxUCEysAPQsUKKcL/+gKkKWSVQOdAwLe/52bSmQg/68rUNWt1z9jmwLQDx5vTmnoArSrOoZ+NoO3ikCBiMw1gMhXITobCvIfFxfl2V2rEME60FLIOIeKrMzPChGwKWJgGbdHpz5vAlihQjEi5MpsQ54fe26sLpjLboKVscrfyiIEaIInQOoZ+qe1kDgZEp+NRkN+oZjUqt3DkvRWZS80VZlCykm2uvvST7eExkPdIxvL8+zy3kmH+7trrzn4oNv/8ve+n2XRR7m5KHk/L9IlgKAfxLD47Jw8l92lk++/FmtqYXXTMbFt5RSPqvIanP1Zq0Y7F6VlbOPyO7mmuS1ptQaLQOjQVhPna8q3mn2j2dXxYTGw4GXr31jss2TuvQqLjMMm3YErVc23TBZr1oS9Oy7gkSGbCqien1zDSiYacAZxfn0KO9BthR9fBeKiWxubELODw/fDbrwHDri2AOWdL22QVAhUMjOcrCyv3/Wvl5+pCxB+Taq9gEshswV428jt4kgN4r76O/ooBZmifrHAiEHjSlOQHuYtgmWeiye+bKS4U4W38fkx5CChSXCVgs2RQo7hdo/Br5XKjeR8Bh0HMyBEYPBMizZFNAgqJnQETZw/6H7bbabIuUuMEm8/w5/QcR7qKiHKkXoC1fK7xGTwq/xOOAWRcwKWwAhzww3T78fh8YEhcJKKR5rykvtdr8Um+KVM1YxKqA3BjbQvafTrQBDPbCknHBQp4TMlJMNWNpGmEBWY6D2ZTG4ZuBnZ20YCwIN4zVhFYEDq1itAG41Vic4CjoMn/D7AKwDQcF+DLxXvlbxHGA+SAhsXRsjr4pIuUxkYD2ECg30BRQbsq+BQqyAM1EC6M/UNpXhpJVNfc40MK4H2e76zJLU5g4avU+DVj2mWjaRvL8pMtrWc1EKwGZR1B+R0eb7t1cefN+FB3/xEZEnt8NmleyLaikA+Ke1TOSN9ZMvfenh6dnjL8uK9uvKsbxkIpOjtXqjWeSTbG99RdYvPSW7u1tWalahGisrWoCugLc+NmnLLidS0+l7WhEgwtsHvRAgZtQnm2ynE/2QzVDJbx+ly0f8WnnSS8ARSKRZqY/BVUC8afHHGezYZLH5IHvCJD2MRo0T3lhRMLCjqbiRGx6DB4jkcJZ5ZQwoaUUVgBOFbALNKWQkyIKh1W87XOjjBipTxeHA3HGGloYPGLKKyyg4E/awg5PSq+EYBOgJqMpjIzjiQCUMIERXtvNjq8xiCfcC7Q4flmIOpALyI/AwAOgjuwPo//+/xLDLJwbdAFwqb3sQYOHXD5msl8JdaChmqvj8KDccld3UjGpKUGFlmp6JKRna25H8VpHg9Yt4DDrdACa1n3q5na9lLm3XjJoE2X5H7hP97LfpkAj0s6oKJ23GzDtQ2LzlxkUC8cL4NQGEGqhRxI8BUbiv4RmLioy0AORkBcS/tufOhz9xMmE1OA/g0MCI8XMyVc/YKosVenLyI74g3tvK/cRGET6FrwFbiNr+vj9YUKygXvx+GOKlWbsxWSqzGIzqrMeoeAe0T7SaWZualWLmgOTa529Oua6JPlsDKUY9yQZ7IsNuOSkn/axoXixFPjLYPPeelcfe8pe99Ycue68/Of5/IksBwJfE7skXF0/PHHr+N93RaC59yyTLX1NOyttEirlGq6FdwGzr6jm5dvGM9Ac9abbnJK93LPvVEbuWQZQDmYz3jA+r6S1U6xQtrmN8q+VAUNhiT9HHiXIzt8EePh+es4PdyaDUHhX8uEkT8ET3CZlSptmQvyVAKmZ4lY3b5ULhG92xc2Mis4Gvx5QTdwTMDvH5RrnzDZNgJZZLK3t2cIDmXI0xEIVhqscUFNNCxsdz5EwEl0oOQ1JwTMqIQKUlshz0fjRaLRd8YUAFtDcfM3Ko0YoIRZUKqt8dJYFbkYrhehGsBhB4RoeNSoLRDEn99CoOM3Dc6kg3s7f17NDO3FsAIQCoRl52KGRdAPAZyuWs4HBqncsbo9Li1SCqRwaNfsrUkoHCa+1sRa5V9sm99M+hSaDyaXWIWvuO/ldEeVCi40CfSmDmI32pd4FrymtP6WGvpDjlNLQCnJdPnX7qJKDtgH5NqNM4BiBw5g3/EtsBvGaxolBVlYxBIANABLi+brkmgwy1i3HhpU4hjIJXQW3QA7/wmfbmHrBTtc8rGXi2PSirDEfiJEgybvR6GRVVqZJ53YDEDBQbMwuSzR6UfPqAqfnpHlToRMWslJpODB1uyWTQ1UEZCnTZzIri0VF/433r5z7+/vUnfuMhkR/aSYp+//SWAoAvrYJg/cjttx+eO3rqpUWz860yyV+S5XIsz+uNRrOR6RjerdWzsn75MzIclJK3FqRozIlI02C3llkZNagn2bgvWTmU8WRg4kEGWrOPQWoC3i43IfQG4VhR2nRMjwUY2FkpARp587bBaK9bjfxnyqM6D9/eS4eSGCCLA9+YX7CcicwZZcgILmKjgMcYy5jsRbuz8OCGbQ0uW0xFqyDGud15dSKU3g1EFVsjBMARRKwBVgCN+5YbKhEGgkMWjZiKYD3vn/rFsUmNVnatmeJj5pMeKYqDzBOOOFI5IzjOfuytkJipVqiSlX4x+uRansWkvzCAiPfJa9JhJoRjM4JzD/RCz4rDvY9jXxn4AV9BDQWq1kVqJsVvPKoyDXdQxDw4pOxtAIJmMjIgWEVIyP6uCO1UqkiM56IolFMPPejAsmDZ3lsD9j6kDhKF7tTBsD65juC82X/n+iNOgAFA9XMqBx1aDZTtxr0jLY5gRQ9ITQWKwQndMmdmUBiSba4KtdVpf1VgLs+NPP0QXHGkbwWvwWA89PEZXPl1wlH7NM2KXDQUHn3d+VqtaYCumIaijiC4nMhwqAPK6lJrT0ujsyDF7AHJmosy1udGAz+7nxMpxj2R/rbPKrAGQT8rs4uTce8j3auf/pOrj77tw73exZT1fwktBQBfjnkCv/yxmaPXv/iOuYOnXllrdF6ZSXFDKXIgy2tTtWazJpNetr1yRtYunZZetyv16SPSaC9LmTXwgKpznyhtbyQy3pW8HMpk3DVAmgYRKMV7K9n5xRD6oSqbUrz0fYgJ8P570ILnWFvOcffNyDIP0tAqy0enBjoYCep3Vf1RqsB5+8GV38h5hkCLD9Bha4Ka61Q5C2NlY/k/9FcdQGWtEHtHirvsxz6EkqtXMmLvmZlupUwb3sszQ+9Pm1qdUaU8w/UxwSZfyvHK7gj0HRTUmddrUmhAQPW1SgBCrAOz9nB/vCyN9gPOiRLRIaPzqgTpZsjwKdgDTjsnJFI+N+ofIJBDNunVCRtAo+dKiVoENWGuQogJ6Ogx+rnCkYsDnPY581hR4L1D9knwmg8kIngv1rS9JM3giPcz9srRugF/XQduE6wZlPrIGgiBmvfzvTpiIj+sXPn7siKF1V1RomTA50I5DBSCqJYP38L5OLDRTY/JKj0e3OA13qd3rEvUlIhTGDn+N2IxgLMN8wgquBjie6yaYK0hVKgw8ZJgTz9Hy/wd6BrmhFSrIlFLkM8rKnsIFkyCXCtBOsSsNS2N+WWpLRyTYmrGQH+aNOQ+XjhT8G5/T8rhnpQTVAhKKUaFZBtS9h7rbl983/qZP/vA9sX3PSTymR0fV5jsS2QpAPhymKVFd9Tbi3ccPHjqhbfOHTx+Ks9nnl9K8XXjSXmzZEWn3mrnSofZWX1S1i8/KYP+QIrmgtTbh60qYChbi8B7MtHIetSTctyXcX9LSpP9HcWH352Nf3aFFwwFQM5sD07CNiwGCkD6WxvaMm4fhUrFMaMggZIbfr9C3cPnQO9dLXC0940ejn36qvCPggvDnHkvS9JrY8YAHFRsJ7haYJi45llqsT/oCP13L/cHANo+pDZezxkJ0Hf3Uq+jo5HJQN3MENTmMDhuVjM7BEbaBtCqiVEJVfSJ5Xw7VWodIGO1Uayc8+4gxkC9CzK/jtcgH94wI3HjZvUjgCkp6FNxrgHM5wBK8vOhIxGH9AQtfubKLr7EKhADrTAcZ98AHmJG/J45NbGqnR/NnZM6vafNkwBWwRHxLqNLnX7ce3o44j6i5DVTa+AHoAoVGQCR3kpaIT1f9Pssh3uZvILK1wAKeh6oFDDwoZ4DuC2uVVDR7rCjCmyUcj/WwQMnjCkG4h9BjAckDKqM0eFqnKym2DHFkd8eXsZKCttwNj0xzgXQi6Jr02kMQUuDGguKqcHcERvfJ/WpGSvxNxaPSn32oEjRFLt0NhtkYo96PhnKuLslZb+rkpe6pidSTPXyorg2GfUu9LfPPLBz6a8+uHbpEx+XO26+KPe9WWk+Kev/ElsKAL5sFhjUucgLmjfe/QPHpxaOvCgv2q+e5LXbylKOlpLPK1gwK8d5f+eq7Fw7J3vbV2QyyqTRPiLNuetF6tO2SVgWrRG2VgDs/32RSV8m/U1z0ONRz1gERtczZz6yEbkY+DMMimcYMQvgIaedEWSoqlzY1pzHbE4cTARkry71G7JszVhcOthbEtRrD8ImdKqKTQgo6QjWY/l4fybnpVLfL3wrrfDT3VUHJ+jDZuw9OG8eKHf4HXdwAb1u23bQT4CWAmR8iVEIcRQR0RQqCp+JOQ4IUqLCnbZcFJmv2gPqWwzUSUU1PxtUeuvu6Ckq5P16Bj0qs+zUOwQnURUvvpkrtu1DmcdBSoYVca56BOX5tfLgI2SOHrfy6iPY4e2KLRoXcwheJwjg+H3Gv1TEc7JDwFiAT8/+tL0m9Nf9k8N1h9CMq+NY64GT8SqwfK9coBXEQAsVHF95Xi3jWnAf6Joa3gLxFpKSVtFOiqI/DJxRRPLKmAdWpMhRMhpZt4MIPQjAWop+j5UFtJ/I9ojS2BQ0onKgroMqXAN4XwgaEaeBlgMCPTJAAoYhPG/eVuEoak0iDF+kNP0pqU91pDV7UJqLywbom+RN0BFtv5nYfct0/xnsyqS/K6U6fdUTMTWzxrAss0ujwfYDo+6Vv9y+8NGH1tc++YRs9y7cc89f7L3pTdCi/KJvscn+TksBwJfduKt+b76wIDPTx2890Vo8cX1Rn39eXqu9WLL8eRMploqi1qjleTbsb2fdzYvS21yVQbcrk6wt9ellKdpLktdUZRBtgok+jFbqHUlpOttDGRvdpqsiGzIe7nhmr9kfx41iY6CATs1ARhbaB0lhEsU1aCDLzs8jiAuFAroeR6XCDr54nBTGMiY2YXdMQWedYCugnQ2tbQGJO10NRrjzEcjkg4rCjsiMrdLXjlMC9fUcSOSVbTtoZoke/PgxaTnfNBY8u4rtioguj6NiCZaCKmIIeEIrJP6OAtpqdUVO+yTCqnyqHQgDIYyZ1fQKGaJXCbzMiyw3ltlxRyrBlIMaLVAx8SQHHToDgg6H+IdKCuz3l4yL6gAbDQTBmMDtdqcVGkk+XteFhcJ0R5bRQwvEW0P6mU5D1ehIMQ5KQYOcLtUXSUPDsdlad1157wp5nBErDmyzwClT5J6THyMLIwARg0NmlcvbPM7rjwO1MEKarZdqUESaob3Wz41tMwQGYM6gNeUOvcLvN60Ou38IXtjCsvkRQU2RQk7amkOwZJ11PdbxyIJM3me28Hiv1CD4hVqLyoOrLr9WdvJGXZpzi9KYmZPmzJzUOositaZI1rT7qIqA6uB1Sapq32TQk0wrkMNdy/ZLe4hrQ5FipxyPrkyG3TPdnbMfWz/zoQ/uXP7YwyL3bfgEKW9wJPtyWQoAvnIsQNDUL0wv/w+LS8dvvKMxu/yNRXPmzkzqJyeSHZWs1snzopZlZTbqbkt345LsbV6WQbcvkrek0VmWeueYFI1Zm6ltG62yBQwMpkwCrQzoF0MpRz2ZDDVa79vDO+xve0aGgEGfTUrpMtsxqpE7CCYOBPcZGLBChaMzr/K3kfVV9Nf9+wTLBedV0aGPTjYi880RBioj+qgBWFhBr4fSaxiO4HryjoKE6Inrvj8NpBirAbEaEcYCe+siIBN88pudnyH/HfTnY2hjaRwOBRPmvPzu0Yfu9Tr3HMqBUB6kdgJAhkzW1GF7mZcSyi5DDD16PydjBlDBzwWNAieeinXONbfrpM7GM/mg+BZXZWgB+PujLE6xGMduUDTHZx/w3ALLxBySBylsFXl7A4EWEfHFvmASgYNnxH6swI8YlzRkr6TM2/F55SiI9lRwCdX2BCoBPnLX51TQYVIjY99EwDCemNMRUYqvahxE1IrLdXvlANMb6dArwWoIlHWAln6+KumRf0+wbIVN4OuAAXAIhlwXgdRfE/HxeQG41GjjWWBc1KQ21ZGirUnEnNRnF6SYnpKioRMyVZ1PAwvNIUA9NPqenqx+PdiTSb8nMtZ9ZCTZZKRPwzCXfDfLypXJeHJmNNp8ePP8/Z9Yu/zXT47WPn1O5JZVKd+mAid8zpPz/zJbCgC+4qxS55bXNZZOHFisz113dGbx5C15be6Fk1rz1lyyGydlsZzlxUxR1GvZeJwNdtdlZ+Os7K5fkH6/L0WjI42Zw9KYXsa/rXmZZJAIVRobsxZvKGpKLzLsSznuyni0q4pcAWA4HO5Az3/Sk+FgFz32UjcFDSyoGAfZWtsoHDkeJ6HBQuYYesE+Btm+RpCCsu7Ts09wzs3Bmt9k/x4zEGxGeMA5eM869MMr88vNCRKgxR67tgJQJkXfFS0KAwvu837IElGFQHZmAMCKKAxHw1KeVjdqLfGHnm2gsvm1cHaBvZ9lt67Xn6nEcWEc7FpDddOVY03ApDp+ZvDAZnDEMfrFUZKWdLQwPjdgM3ylBXnkKofcKwE6GIlqjcQ3cJANAxmn+MVAL2omqB4eGBOk4CE40M/BqNjY0iHuQ0+D0tUInHBcUd2+gqonw0CBfBa4sL3gFDcHCJLbHpwzJZgrqoGmT28AO1wDKDPGwT1hZr3z5hnwkcbKATqsIgSZ3Upt3qSBvT1g5+yBM5gz3pJybIGyJHCzXe7bh0ixIhExM1GQidfSsBKFMlByKYuaNKbUodelaLWlaLWkaDSth5+325I1WlI0WzKx58crWtpOHI2lMJwPgh3DEI0Gkmslsb8nMhrLZGiDpvRp0vG8O7nISibjz2Zl/7HezoVPbF749GfWzn3okvT+dFWk7Ef4a3L6X0mWAoCvbKu4oBe1Fo/dfWB64fjhonPgWfWpzl1Z0bpZyvxGyWrLRVafyWpSlINePuiu5d3tFeltr8qgtyVlWZd665DUZ5aNl9ucOSp5c1byDCVCK/ObpoD38s0vYQNEkqKCnbppWjpgfb+xtRK6hgvQMuBQKwkWJAAUOCkV8QuHNhzuSR6oZloy9nJ00MTXT0KbAaV/TCerAqrIe7eLYlmgbkDgQKOEz33Fe8OB2UAZW92goyIglz5VChEzKADNuuvhBpAuZe/MCgEbxnb8cOqRUhAR56w6wPEA0Y1KBUv8pHRVM2LXxXeKpRELVDfdWgWqPggnCPwDy84IIJhdsnoRKh84eMguB8CnyeNU9A9iVQKTDFnG5twJOG+9RqaSGChmBBACx0GMh52rOUG+V3WsLbElEJohdiRcPQ6liTcojpQONXYP96w0T81+bRU4eNWOQ9eBBqocxQvAHvCSGmDFQT5og1Svqa6tKDnMAMCukS9cXmNiIBhQVpivqKJQ1c8HMUW+iq9pVyC09eYBCqZwIhCzAEwHCqn2h10KlaUG1TS39hFaFFq617dSpUqNaPRn6vTHFYCiAnjVRiNgSFCSiZU56zRpIKmVg8FAymFfJsOelFrmt2qChTIq7bczybKVrCyfHI96jw/3rv7NYOv0I5tnHrjcXfv1ayLSqzj7CB5J9hVlKQD46rCKbIz+/42txWNzB5qHbz7Uai7eXjRmbpda61ieFfNZWT+S1fLrakV9viyzxmS0nQ9212Rv46L0tq7IcKBOuylZY1rqUwelPnVIGlMLUlfNgda8FPVpKW1aIXnz1JV3hK+Jf9RAS/PRpBBq8YzYEffqqMxhqtM3oVYHfCmUyjNnZE/E43ODRL/bnLI7CdujuOebw0dJHOXNKmuoAqOryNYqsJEzz0OWG0BrMTtkwdtqCV4gsd46pYwD2Ms/LXhZls2JFo9UukmOs7PNnlXPUAJlCdgpln44FpA5+4H/mvgQkfx6TvVcaoWem46LBRPCWueeDAeFPdc40IsYRgOHiY5SoYNyrLAD13hFK313ZtLxPnmrx991om2ZfZLFpNHF+xKQ/RXQoA2H8pI+b6Pde445tpeRcsfgydsKHNATaIaRwhleEzAYPmWRwZq3GHjM8cb6rzJjZ2TCz/CJe6gyRTxBxF6EhRD6/iFmZDWicn0Y2oaWhONYWLEIf3vWHz6JLZXgxEvogbgTtwFXE3X0ysWP+BA8Wzhkxbbo60b9gZT9YVkO+9nYHb8B/FCZ0FdrdLcrpWb6k9OjYffxXnf7gdHuU5/eeOqRle7aL0enb6WZcOTJ6X8FWwoAvrrs6ZG0VQZmDj9rZmbh6NT0zJGZrD17UvLW8/O8dUtea9wqeXY8z+udLK8X5bisjQY7xbC3nQ12rkhv96qMBrsyHvRLA7fl9axozUkxdUDqU0vSaB2QenNepDktzaYCDJuS1WJJGr3zqBpn5WFlGVRkQ835+sFqSZk1/0gjdJ/IEu0+DjaogiZFHMrF7hxIU2TfYd9K9rDCHQh76dw0qf0fAXK+2QbsQgSS2WfyZR58VDfuCBfzv/lzPw6bj2D976c/bSHF3e8oK+cXBvNUog69FqhSVKDrRj7Q8bW55LXM5JX1/wwKWCaBHG71PXnkMSNFyz7eAxVqs1ZFuBx4zzD1rzJ4Zx/+o3J6BFkGcgLvGfXxKz+Dy/DWBVXvGGxwVLSrWEZHWLmq+xwva+1Pd0XVexQaR0FRE7LUXvGhA7fPd22C6uPnJ0dGQ2BUPG0SL4+R14cX1IYu8ZKEwC++NZ4zlvdjts7KUZBx5rtaBc7bI+EWA0CqZftSo0vN/gfDrBwOpRwOrIc/MqevLTW7IZMsE/X+2hjYK8vBlXI8OD3sb58e7a49ONhce+DS6icvy7Xf2BCR7r4TSk7/q8pSAPDVa5+nrHZ7o3PbN3U6nRsPtNvzt2W16Wfl2dQRkdpcJvUTZVGclKw4kBd5K8tKJXNn2u8fdjekv7cmw+66DHvrMujvluOhsgEKGdvUwiktKWZaIajXpyWrt6TRnJVGuyP1RkfrjpLXm9Jozli5UoutWrJWfrFmcjoJDIAsp0Qx0wk7+tMXY1SEo8iQnSw3V6dPBTlhAqXsV51q6CA2xQjQAWHsqfeQQ2ElBiEVV4DPq+7X1c29msj7Th853fybk+kI+CJFL2aadBLsqVPhjU6SFQUy5QJA0b2DoePDJcP55lp1cOcF9gIGNpHap3/0HmCOAIB3lBqms6Nkbfhcgvc8oLLvme5RJTALLW4/B6/qoIpDIB4jg5hc08FzEBYvOqsRrABw1VeDqRA4+NexLB8rRvuelHiL4/s9/WfxcsbMH2UcDsGNDjfGkGAgVHB51QczvO3nOh6uhRD8VT6/Mn3RAgAT9fJ1PylLFW9SBoB+T7P/cjA2lotOq1S0/ng40ofOvp6ok7eyP9ps5Xikjl7pGZrdW0u/nEx2RMYXZdg7PR7uro2611b7W5ef7O5ceXBz9fHLsvfRTZFLmukzPE1O/6vYUgDwtWHc/tgm8O/dXpfF57cOL55oysFjU63azPWFNJ8reXFzVrRulbxxQ14UC1mW1/Oslmd5rZZnKjcotUk5yVRQaDLsy3DYlfGwJ6PRjoz6WjHYKxUoZUI3OqHQZwtgc3cNchsG40ptmrXasBDdyEYO3AKtCrQz9psrp8Oxpb6LE+Ufepkho9e/XOaVU9a4Y9OhBW/BUj57/HGqnv3YAXF0bkxX96mpR56XO9zorEy1LtyJ2OYwxkLsLle43f653humA9/fOOUjui99rtzuyvmFwS/edzYQnKPpg7fNKpmuBKqh9eBtbK32EBCsoWZNKWPPxn0YTAgAguONaPQYzJHyRpZIZRqirVQfZsVKhivTYRATqwz0hC5V6+fLLD1GAszpQ0PJPyVOfeRa4r0I723Ki37XiB8JFSQcUzU42nf9KwBJAF6jRsD+O4nrHQMg4jiqA5G8xB8yd3/fymyOjKP5bFlhFLeKghmew3UB8DxorQh62iWAekNA9TWrt0Fj/WwyXi0nvccnk9HFSb+72+9tjnqbK2vj7uYTg43zj25fe2RTZKMn0u6LfLRf6Qwl+xqxFAB87VrVl9BqBw58R1umljrN2RtvKFqLp4rW9KGiPtMsiqIt0ljKpHZK8tp1pcjsRLKaxgN5nmdGPcyzRiZZAym19y4nOqJYBYKgOTAcdeP+aBuUoridh27CNqMAxjMX4xsrevwcsUbznY5MheqZOTK7+s1qck2HSREalEz9ojjYi7PugwCtg73o1PiGUaufQcnTnLTt74otYA/dN/agQufn6HKxMJ9AWG0xq/KhfQ4HQAEIzkl20fnHueyhm+zXBC2MKAwEqVmWxAmic465jW1FW4G0Qb4ZtfNjR50CSi4FDSkiB7JVKX3RuRpWw1tFjE1xvnqNoxPV90EM6ah3V3ckgDPgISqT/mI7oTLkiZ8fHCtnJ3BGtF5/jG/m6GoeQ1A+DEFk5VJXpZCrcn5cAZWFF869ErjZ/ai0nGKGX8E1hEDFFSgJVPSPQGBm909tmOdZX8ps4CenzZoQMKHrZFn+cDQZ7UwmgzPlcHCmHI+vSD7qDbavTrJRt9vdXrs46F1+eGP14cuye7Yvsl2KtPQGDz6HHv/n2k+SfZVbCgCeuRWCQuS1NZHVQmQxW1i4sdY6cmSuLFo3NGrTJ/JmayGvzxRZ0cqzvFEvJZuXrLwhz5s3ZFl+qMzylu5gcXOPw3Iox4pNVEFeHMRSxhKyZ0joqePYIvqe7xE33Aibin+RNhV8kL/CNO5ZOUBj1JH1PC62DSKALTibqFhfuXJRX4BBQNwNqbLnzpNnQ/AZm9BKL/PSK2sBhjL3rJtFASTloCsy0InXMjS5Q/BSDYKAUI/MhZDBBlU4thjQ681KHrPPH7BfUmQ+Ha0DBy1y4fsqRa0Wz82jJcosA3QAMaXI7ADFEefomgu8B2FEsbINCrAcshyUOQ/OMNDXaZZBaAj3T+czIEiL6oPVNkN4AKqVisDFIB7Fgx3KVZO1wNVAgad9eAG2Gsjm4DAuOO9oYLsEtgVL/CFI8Xf2+0p2RFiTxswxHn6pFX+RyZaInC3LyePZZHJlNBn3JuWwlOFIClX8VAXQYVcG/TWZ9LvDwWBnczzcfqrcWz2/ufLohshjQ5FVRIFy+1jkjaPPM3WvehbJ8X+NWgoAnrn2OSJ6yzu8FnsqFzmdiVwvIs/JZ265ZapeTC0367PXFUXzoEyKVl4rcusjm4qKTglDRmkUJBAHTdAEQH3uMXTyEDspVGe8cgRkDCA7ja8NOkH+PZsCyC/3+16M5638Nt5hGL5R/ZWxl0ztsP1z8d6f88V+hPFz4nnlldchlLEv9cBdwx5n6q8f5zIpeK651JWL7b+vFCyXcbHS7kTxEzyPcEmUnw8KpWWHfGenO/pV0snt7pQn4Rji2Sm9E9d532X0l+v94YvDWYeT94DB/tKf2ov8R67ZHw668n/+pr0vZIfx+fE66ojZnD+PlxQgR/3FcKDKBKmsK35OOManH0T8PVhR+d/+n5guhmkM8SfxfarrqhjvX4D42f6Vt//SjStfjPa9dqxrVN/L2vRjE9mJ7zEqJ+VwlI0nm+NJ/0J35+rZ7rWPbok8DDGMz22lyAsmIvc57eVzqu5VEQnJnmGWAoBk8gWU+ZSCmItcyUR2MpH7voSHlizZM9Ve4P/OlCKHSpHbS5GfjvzKv9uSk0+WLNk/2lLAmCzZl9+exldIlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJkiVLlixZsmTJksnfZf8fS3iUzv8vujoAAAAASUVORK5CYII=";
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

function hospitalIconResponseBytes(brand) {
  const iconMap = {
    cooper: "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",
    jefferson: "iVBORw0KGgoAAAANSUhEUgAAALQAAACuCAYAAACfgCfPAAABY2lDQ1BrQ0dDb2xvclNwYWNlRGlzcGxheVAzAAAokX2QsUvDUBDGv1aloHUQHRwcMolDlJIKuji0FURxCFXB6pS+pqmQxkeSIgU3/4GC/4EKzm4Whzo6OAiik+jm5KTgouV5L4mkInqP435877vjOCA5bnBu9wOoO75bXMorm6UtJfWMBL0gDObxnK6vSv6uP+P9PvTeTstZv///jcGK6TGqn5QZxl0fSKjE+p7PJe8Tj7m0FHFLshXyieRyyOeBZ71YIL4mVljNqBC/EKvlHt3q4brdYNEOcvu06WysyTmUE1jEDjxw2DDQhAId2T/8s4G/gF1yN+FSn4UafOrJkSInmMTLcMAwA5VYQ4ZSk3eO7ncX3U+NtYMnYKEjhLiItZUOcDZHJ2vH2tQ8MDIEXLW54RqB1EeZrFaB11NguASM3lDPtlfNauH26Tww8CjE2ySQOgS6LSE+joToHlPzA3DpfAEDp2ITpJYOWwAAAARjSUNQDA0AAW4D4+8AAACcZVhJZk1NACoAAAAIAAgBBgADAAAAAQACAAABEgADAAAAAQABAAABGgAFAAAAAQAAAG4BGwAFAAAAAQAAAHYBKAADAAAAAQACAAABQgAEAAAAAQAAAgABQwAEAAAAAQAAAgCHaQAEAAAAAQAAAH4AAAAAAAAAkAAAAAEAAACQAAAAAQACoAIABAAAAAEAAAC0oAMABAAAAAEAAACuAAAAANWE8J4AAAAJcEhZcwAAFiUAABYlAUlSJPAAAAN6aVRYdFhNTDpjb20uYWRvYmUueG1wAAAAAAA8eDp4bXBtZXRhIHhtbG5zOng9ImFkb2JlOm5zOm1ldGEvIiB4OnhtcHRrPSJYTVAgQ29yZSA2LjAuMCI+CiAgIDxyZGY6UkRGIHhtbG5zOnJkZj0iaHR0cDovL3d3dy53My5vcmcvMTk5OS8wMi8yMi1yZGYtc3ludGF4LW5zIyI+CiAgICAgIDxyZGY6RGVzY3JpcHRpb24gcmRmOmFib3V0PSIiCiAgICAgICAgICAgIHhtbG5zOnRpZmY9Imh0dHA6Ly9ucy5hZG9iZS5jb20vdGlmZi8xLjAvIgogICAgICAgICAgICB4bWxuczpleGlmPSJodHRwOi8vbnMuYWRvYmUuY29tL2V4aWYvMS4wLyI+CiAgICAgICAgIDx0aWZmOkNvbXByZXNzaW9uPjE8L3RpZmY6Q29tcHJlc3Npb24+CiAgICAgICAgIDx0aWZmOlJlc29sdXRpb25Vbml0PjI8L3RpZmY6UmVzb2x1dGlvblVuaXQ+CiAgICAgICAgIDx0aWZmOlhSZXNvbHV0aW9uPjE0NDwvdGlmZjpYUmVzb2x1dGlvbj4KICAgICAgICAgPHRpZmY6WVJlc29sdXRpb24+MTQ0PC90aWZmOllSZXNvbHV0aW9uPgogICAgICAgICA8dGlmZjpUaWxlV2lkdGg+NTEyPC90aWZmOlRpbGVXaWR0aD4KICAgICAgICAgPHRpZmY6VGlsZUxlbmd0aD41MTI8L3RpZmY6VGlsZUxlbmd0aD4KICAgICAgICAgPHRpZmY6UGhvdG9tZXRyaWNJbnRlcnByZXRhdGlvbj4yPC90aWZmOlBob3RvbWV0cmljSW50ZXJwcmV0YXRpb24+CiAgICAgICAgIDx0aWZmOk9yaWVudGF0aW9uPjE8L3RpZmY6T3JpZW50YXRpb24+CiAgICAgICAgIDxleGlmOlBpeGVsWERpbWVuc2lvbj4xNDQ4PC9leGlmOlBpeGVsWERpbWVuc2lvbj4KICAgICAgICAgPGV4aWY6UGl4ZWxZRGltZW5zaW9uPjE0MDQ8L2V4aWY6UGl4ZWxZRGltZW5zaW9uPgogICAgICA8L3JkZjpEZXNjcmlwdGlvbj4KICAgPC9yZGY6UkRGPgo8L3g6eG1wbWV0YT4Kd0wlWwAAQABJREFUeAHEvQmwbdl517fv9O57rweppW6pNVqybMmyrVjGeDaQmDExSYETEkIllVRSGYoiBYQhoQoKKhVIJYRAUqQKl3EqqaSKEAwOsU0IWAZhrLIwRpaQ0dwaWkNLPfcb75z/7///vrXXOe92t5yYZN2791rrm79vfWvtdfbZ55yd5f+HcnFxsSe1+zqu5Lh1sCz3XV9OTh5cdnYePNrZuW/n6OjK2c7O3pnods4X0e/o2Ntdzo/3dqj3ll3BdpbzM9XL7s6yo1rV3rlg4HTsLjvLrkRDs7ezs3N+Hhh058ItopUQ0wl2rr4IBIO9cCi52JWt59K4g83YrkN9bLuQXTvoFgy/aAOLEHik6wI+RKtzIflU5/syWfWFrFQfOy5sCTC5IxB9t4W9EN5qbBd9ONYiMSqCnoOxd5JxLn71dxRGwTjOL84v9nZOqWXPiVjAnYruWMQnUnIsQ4/EdkfUR8vurvjOz2TJqWDPnd09efxsOXt2b+/q7f39i6MrV64ci/9Ih+qbknUqma8Epno5lWvY8/9ZmUPyT02pAkG0D3VcX+7cubpcu/ba4+Pjt52enr/z9Pzsnedn5197dnbx2rOL5f6jo7P77h6fHty+c7R3fHq+HN89Xk7PFCeFxWOKlbJagfeY2wHnA4jNEudMOQ1+Qy0yDIBaRtBDUHdJixTybXRkRdo+c4JhRauJ1SkXGts9zcWLPXIfmE5b9EU6VZMwEbes4jbdjoRdnClXz5V7RbBSNn/i1QSZQ+q135I02i3DEyj8e7t7WkYuljMN1sH+wZ1rh3tHh4d7J1cPD473dne0yuw+L9++KLpPXdnf/fjO3s4n9/f3Pyuxz+i4wyH5TJ5/qmWOz6+4Ig384XLjxgPLAw+85uzs7HuVxL/+6PTsXXePz173zHN3HnrymdvL40+8sHz2C88uj3/p6eXJp28szz5/d7l5567y/liH2s88u5ydnco2DVqNDYHvpOrh6oFsJ1h2XTQIFPfxlgVyFCUbskZ/uyHaIp+5oGLhNXJKCOAsuiMxxNxtyLSyLYfXD5eDq1yYIB7i0y/g0KXGbBsXnHZrZUDI7nJ86/ZydPMmGiMFv1A6giZw2eo1M2ShL3jLbp26MjnOoPFDibvs7+8uVw4PluvXriz3XTtcXnH/9eWRR165PPrIK5Y3vfah5c1vePXy+kceWB568PrJfVd2n75yuP/Bq4dXfkrJ/feWmzc/s9x/4+ayvI7kbjWrK78CrXLrV0DSJOLi8cevLW9844NnZ8ffd3R68Tvv3D3+Nc++cPTaj3/66eXnP/i55QMf/fzy6c8/vTz93M3lzt0TXdBIKiWXchA3uehTdnRVPLr5nPC5ggYKUVpU2kS8RBlr+koz8VpQD3JRrPmeFY0E6fEOCQJkZEbZdYk0uttJZHgbIlu1Azi878pyeFgJvcGhzkpqzEAP+GgENWTvLGd3j5bbL9yY9JHQm2Jqs6K8BVHIak6kK9M9rYwTexfmiedKTxhCooG7cnBlefCBw+UNjz60fNPXv3H5jm9+6/Kt73zD8uirrz9/9erB+w8PD3/0YO/0p3XBflJibio+iPsVK1+dH1+lOq2aV0X6ipOTk998587Rv//MzaPv+tDHn9j7mz/z0eX9H/zs8gWtxicn2o4pCVnhCICjIpcUDyUwaZ2V2KFT/7gSuk0YY1gD0oOEI8jYLFmBgW3zhW5NOPNWNDoJ3S3GhpWlZgcVeDGydVWTaUQjrLRFLgX4dnhdCX2V3VeX1epVR+OIggr8Xab2rPv89HS5/ezzTaU6vLPMi75aZb9t2hk/Mb9kMz4mErvaiiAjXsRncvxCA3Oq7fyuxvjhV11bvuUdb1h+0/e9a/med3/N8tpXPfjY9av7f1n7778sRZ/WcUMyIuIlNb88cgrPyxO/GIW3FkpkbSl+w63bR79b24jvfc/7P7n89Z/6xeVjn35muXtyvuxr70giD4V4LYepEhqd1UlfdLT1d3zzBQVn3npFQpKFVS9WUW1G5KWSeVjhwcCo5p0HeG6jxQMnuwwXj4YPqPpgKUjRoUsNl/t5jMwrrC7By9XrzPvLS3SWNSW4bZsUFXPrVqS0KNx5jqtZx6qDvU6KTjtsToG/25fbsw2F2hOWs5J1h9fLhtXZfqMhr3W5SrAE6/WSzX/Ta1+x/OZf803L7/iNv2p56xte+eXrV6/+yJXz0x9ennrqyztvehN77f9X5ZfnzZYqJSAX/Ie0yf3+G3fu/u7PffnGr/2xn/rw7l/5Gx9YPv/l57QK72rPpRdA8HWmUuNhJWxQNWSqTJYTRNob3thI6MS/zK5gIePesp3Q7WrX4ejkLAs2BrjH2sk4Xb+BJxE6oVbtJLH3rgyswEzKThp07F/ZW67fd21lqFZohhWGTioja5iexpArNmy688ILy9nRsdoMC7qjnwmWHI78WAYFrSEUwEZBv7FtlrDQ8+LWsfHNnOJngTUQmiSz7RPMfqiG8kyL2MnJ6fLwK68v//IPfNfyO3/Lty5vfs0DH7j/6v6f29s7+EmRPCs+MuT/USlrfvm8WZVP3nlyfPGHtbX4HT/xdz+6/0N/6WeWTz7+jFbjvWWf7YTKOclJ8jpJ5axMZZApDctKTSII7zkCfXw6uXNTr+B5UbiWxC3rTYIbXZHXLnUiUWeAI6HxxH9tW/fUZ1hkjAcBOpsPyJDiLfpYUtJFk4Tu/qRDIK5U1x68NuRAtdpRmWO5xECSWQW5dGMDk8Vi8aeSquwBfHr77nL3ll4Yyl8sN235QLvMpQW5znNcDNo8QVYmGWFZkbujy63uqhrsuGs749h0TGQDfXzjKrr6GBX7+wfLwQNXl4cfurr8K7/+25Yf/HXfdPHoK6//6LVrh39KFB8X/e1Q/vLOa7R/GXxy4AHNtd90+/bJf/vhx77yhj/9F9+zvPfnH7PzXpGdwCVwSmYSlzISmSzhv5I3OJPkJPzJbSW0b5VOcDUJENIYZMoae6IHogd8O5hNmcHsQN+b0BGDLOuSmoxV5CNlc6KUHUFkctbgYl8X5tb1B65r+7WZTLEjkxhbnB40VCIyidFy1pqkSY/txt3nnsd1HzDuOj4dq+ZquZs2NPbSWixI8VYKAvbOtiy2ZvJDRBw0VXAUNYyTjqaFlYEjBof3H2rFPvd25Bve+ujye//V71u+/Rte//iD15XUu7t/STGZXxSY9eVO8ezlqCa8kvEV6v7Hz79w5w/+1fd88Pqf+Ys/vXzp6dvL4QEOEshaRTK+2i50dCPEyQyuog41zS5phwd5XqGnhG86B0gEvNCBpx1xIrjTQkXZyGZ2HWBWMwHU7eQe5NVYE7p5NuuIzR7RgrSqor3lBW+I0dcfuKb70VndIrttzSQcCR2zfMbfwCOtz5u+7SxHutNxcnRSujVBbGrszfygHVtedoVuJarRc8FekZW3jqAZwUwMaGyP66zQ6L8guafCC8X7H3pg2dUtQMdITKd6E+KqtmO/67d82/Jv/fPfevHw/Vf/3O7+/n8m/HMT68s2pe6rL07m89M/8ezN49/3Z37kp5cf+Wvv19tHO8sBq42yKtsL5Clg9doEd90flRr8V5JuJnNwtkgI0uLk7i0R6z0sA9eTDVcgMkiIbIpO4PQd4IzqyuxWD0KSD5KRgGJKYFqGaNRsfOrWgzDoSEa4dBAOWlGuVgpdJvRV3Yu+Unc6PMEnPM3eWjiJ1Sc1JEwyLbWoZ/kFF9m5kvnOjRs2oGNjBuHWks6LJ7TkeaVtR+AkmfGZuxq8LqrJN9mEvcldt0TH+MR2JLgvOdyHv++B+wQITAjxZRxOdAPhn/3Wtyx/6N/8/uUtr7r+5/cOD/+o+L7qlTqjiraXKQr8g8v56R/70jN3ft9/+l//+PJDf/l94thVMjPYncwKBCOv2cYf766C86GVmneyLjgMD2njjStay0CC+9DHOPpdaFkLNA10Dd8KmNsr9GVaExPjsXYnwVtakYh90L9oMbvuGSsWbftKK2ThPUuVja23qDX+meQkQkrsaTr4d68cLDu6WmYRaM6WLa6wtIDL6y35zaO3+eUf+/OUrhEavwlWr8wIET2qh4Ek8LJc5Y0lwVtN17xOuKq7QH9Pt3j/8H//k8vHnrjxe06O7vzxi6effvByQ++FflUJfXHxlfuVzH/4S8/e+QP/yZ/+seVH/9YHlwPdQDczBte2gppjTmRGxXCvyGrbwTg5HBWPF4RyMqs3wyfA5Pn2imeUowHdXOiTEB2qbXzDZx40bdMF30m6ysvA2LZZhAj7NuImOPpildY67XWnMV5Jhy+1wglDEvUsqXQeibDKmPxR8+r168psrb8kIIcfP6mhtjNtyao6A2CFK7DD4azEDrZJyKMUsmkADTPQCyBUPW6M974m3N6+HmNp/qIxcZ0Or+wvH/3sU07qf/L5F37/8f33/0Hxakl/+fKyCS1Berrn1f/BszdP/sgf/bM/vvzE3/3IcniFd7oq3TpDtSpnlNqT9FmRgTfZaABgIjAJ6s8ynfiwgNO+RVUXw7pDTYxVXeYEtH0feE7EmZ12vIicHqoZPo1S8moatMiaVqfKfEzuSWBZ+FIwX1r1zqfjYiinyUno1NfUkAxeXDXaUo3VyfJbR9fAEbWnxWZfb0uHgyCp1RlmoiHUvfUEx3YRLIKiVJ2MAwuGaK0ceTom9l5LZtt29VjZ1WtXPWZo2RxPmCMAubwm+6xu/f6xH/7by2NP3vgj5ycn/57oX/wGPgJVLsuFYHSWAOGPft3tu6d/8r/44b+1+7//7Q9r487lQhr5JxnnpBTcfeM3ExnjOew6tW3nhKAcpolew73SVx/cZkESJfDM+KZJgJtlDurMk7ZoLarl0cW+llVUhV6TfsWHNBjnjllWeZHAOTDoz3QvtleuwLfp45FSf3jYcuD3Lb3OmqJovFaC5fDaNb3oYuthYqFWe9Pe0jfQ0Jek1RnZmtXZY1isruw8DIoZgJo4HSfqiOFd0kO/EFzHkkkR3jkGvpcvUQey/7Ennl7+8//hp/e/cuPoTypqv030eSenTNyuXjKhl6Ojt52c7Pz5/+XHf+Hwf/xrP7dc0eWCYiNkiOtaYVfBBAScK9PEaHNWH/dxpGS55U54q4mQDGsTrDVOJ6CB0W5nemXuBFq5ilaR72SyjHsIBBiIBBx/XLo2QYiQxWD2+DOI28X4AnPL7pSn44ZQ8W6wdEdRUjO4hkWy/S/Q5hUosd/RbbWrujW2sw/RMHqYFdYJ3uKtcILDC05GRKeiPCZS4CGgbbLRRZnzQDIOruq+sx5qqnwftI7dPfFarTs8OFh+8VNfWv6bv/K+67funv93usf3Hch9sdI5cA9eSagbhft/6gMff+od/9UPv0cq2fekkKCsHNkulNFakAXUCm1wHJkGDE5Wby/o4t0Imeg66YFndQQmYQ5kNHcSWpYII6Odz5sJxiGDhB/RA7oWB5mTZPfYtEVIy1Rpb6nXCRC64NakiiXsD3hV3zKbTyCXhCMd76N56Mr+gS6iUPpsD/HTjOjAJ5u94tVq+QUE4uaekuFQj5nnmZnGlq2tz7Nwhs12FI8VBG5bsKH5hzbwLYcoMXbKEh0HvN2vK8Y8HPGmbYK1eQObrWBP/X/+g08sf+1nP/KIHtz+cxc3brxm4txoXprQMlrL+unvffyJWz/4h/7LH1uevcVz3nkLmySzMpJXFuKgmkpWPzue4Mu2DEJ00fb2BDr+MB5YHVANB4E5gKqnPfSczJbqoIpreJ62B9wEnEAOggG9tzHRSUACP/NNbTVtHkLWzLUWWXyPujkO1it+fOV0qm1HyiS/IC8Nb6LL+AIjxOjYPzzUSn2/L/XmsnJajBrGTIctgwAZ6+Hbe4w10HJ+w1diJlyKWgQQejVZmUnmjWxGxghic0VGwDHSz/PYkbzD+kM/9r7lH3z8y9++3H/9zyquvB9yT7k0oUX1dt3O/L26z7z7kc88tVw7vKoXGvv68MeB3iDStmNPq7XewvU9SR46wh2tTvzhaO5SaHYq+bOnJnys6RhaWwVaJG+bhOFlvGteTK7YpppqdBWJ1CtCZosIA4zcipvpoN0sWfkGrNA9eDN8HrpVjF7CdSSHQxmzVYY4ZYzHGvm6/XWqt/T9UP5QAHzupL/K2MJ9VV1dW/Ui8dp99+ltd40bAcFG61Gjkm+jnsbC8auxnX23CxIy4mt5nCRTmcy26opuz/kWXcem7DVVj/XkA2atYGwTpf6BcUvvhbtny1/4P96/PHfz6F/XfvpfmlhHc0sVzLqrcX7yH334E0+99n/7mx/Ss7tXncg8VeVDwdnb1y07HXt6gZj6QMFSsut2DO+A5V5lEi6bE63qttbyrXwks6yd0noYBrkljIgNlBvg5gCjIKSEi0LNgaTN4jj5tAlfaV+Eb8iM5HCLNv+j21LxcbPIU0RbjrTpJs7ZaT8dF8qBdmOlDXbuQ1BBJRZ2fu7PunXjTmN19UEltV4H7WoRGqVZDECmjqoCyjvAg94NmDK+M9xssoN3AA91N8NvHvkt/tjSE3O2bPDDPEp3WNSkyYIvlit6kfihTz2x/MT7P6FP0138fsX31YOlGpNngZyc3H7X0enOv/bDf/Xnlmde0FYDadxmAs0A8Xii3xxRW/88bOQHimT4jpKZBGdF4F4jHzfiIZbEHXod3kdXEvuxUGAx3BaoS+H5jc0XO4H3ec0V2acs6QmDucERhW4TlPQDQ0kpAjDKShMQNBNM3d6Xe69sIgFRaNLQMtHQt+rstjFDG6JPjvk4H8xVShTTdZ2yyO2jabtuxmnwG5TAu0cseaF4TduPK9oCMD4WCU0HD5EbYuOPCTMTI8u2CWq+ViZ7uVprwhxel3y9AIywDYFN/FXU8b9daFVE8H99z4eWLz575926VfTbtwVtJLQCe3Cwe/C7P/TxLz/0np/7lN480b6ZvTFcCnpe1KmmrYNPkrACnzv5ZDi2+66HLhFK5F1d4vTRGyW4tivemhAaBYkBZFKUNY4VMP6xnH8/16vGVDYGXvAk/EpDCzGXlXt4oS3CHrZNPuzcxOQ1Q6jY3yXI0MiridTT9TJDTNNakaOtiuI19tIS2G97r1Sr4FlHWZFKcqKOGk7q2BUCVvBI5Hyge9SH99+X22gaGz+bIR74coQrTgkmJo8WzBETgiLn2Yx95QrPeV+VbO435z57y6MW6xSTQCJmPrePpp10wQoPT3I+/uTN5W9oldZnkf9D0W28i7iR0KJ/2+my99v/55/4h8sLt/WAi4TEEQVaySsr4xzSbVwSezjpZBYHe+cyhgTmBSWvuL1FkePyX9ZNTiJOoJHMnkJMoxdzWyiwQrOKdenWujKaqtEbNXYp7IGVLc1vLmAFbxVwtE15RmGDPR0oxDfbsCXGdJZUKk6O9TE0T3Asah2OiGjnGtbGU3eBBp0kLnVsCC3tSKFBnkPNtuDg+n16lPWB5Yo+F7iv/S73rfXh1jBoj0+io44HwHZ4CEzHssenUHgZpW2MFis+fXNN/Ffvv6akDj1Wzf7XzA8MeTqwZZSpP67KdmJQ2OsMlz5orAT6yfd9ZHnq5t13L/pQyUqlhJ87env7d37uSzde9Z6f++SivBuzktkmdxyJMXNIbgrRoVIypxNAEjo8JtDJq7aica4E1+YxbwGLj2GEy4sIzqHPYianwc9BUJ9iCjM3rRkb47jBN68O8LU/EQBEZZIPfevj7eNYuJL4FXirVJ1kB9/AiFzPNhIlK6harNI89H5FX7nQd3juIRKAmNwrfpWXmG3bUHiQSgRWsLaEBtuQK1c1Hrobwl0lfZg5V97pDlMrJcFZfbkhoE95K6uzpbRNknWZfehiHow3CdS8p4AfhU5HcwDdaDKpXT7zxPPLz/ziZ/Z+8Ne849/RWP2k4s5XKawJLeArl4vT3/Xj7/2l5cnn7noDbgvlGIY6IZDofW+MtxavyiBM5IqTkxPwVCxDfZ6V3d27spzpKx/0lmZdnpg0cgUxSmhSCMe2REzSNpvQhbY5GEgOpaJB68AbDmwrOwwSmDInZidzMHXGUItsG8ONj82bGjil7UlvPmPGqeKwp1XTj1RqAvHnlWwQrnIH6J5GdM02QNJx94VPyrAE2dmG0NPipGrXr4HyjmCCho+mRoxK7KI1YuLgQmMRrucT0ZHl1glXZ/a2jTPP2o5c+uWZJSGRd1p/7O98YPkXv/vrv//g4PybRPKPoGPCdvkufQXGW/4vfaDVQBnqe8dIwmie1XDyqqtaJ/0r2f2cKCuq6AFzYvGmT3XJH29pk74kth4PXHZ041zRFHUcyAtCdV+yrM7Chq7NAgS7gMaS1BPfJoMm071STALLZWwiD8eLEbQC4S+ZPI1FOB8qZeuRK92KieJoeTHzVupLjGzTqia5NiYKr+qrtPfeMuJZ2YxebwUkI3v8pmzOuQ5uTKJGIUPtZAWiL7G1abu+xGFPdOUfV5IPfeory2NffuGangj7Lc1SufsntA84+W0f+9wzBx/5zNO6kuhdt9oz2zAls2ca2wxvNbCOW3GT8W6Cx2TSNea3onvrpDqX8/3dK8uBbiv5KSyCJhmzwy2pa2RldSmIKnhyyNLRr8B5BDOizYd8h9QiIgeyag3r7bkQ2Gkswss7BBAX/1u/LZt4V3mJVXgx0H0WhqLGrjN9dxEvEG2/4NReO6SbhDJcp9XXaps29NjLf95WxzYO1HAieXngK3DLjAcmgc+kw6r0SWzyjxhU1IpC1VZpvOmNiz1uIvzFiu17MeQKl5f68iG+8OliuXHnZHnvP/okRv56xcTPZdQe+o8/rG+L+oG/+3MfW27cOtGTTryNrD9Fk+/GgGONfa96UUJwq+V4wXdZAd7OznjTazDZ3R0cXNUHBhS4XW2HtO1QIy8gZwbaRKsLwW6QwdhLMbTq9DivrOClXVPaEizHAmCOXlwB5FextLVnNAB7MZTHRWV5Ca0qNLUl8S1Nm1KyRUQrcYo9CSHyBCcA+3zVw75X0ryAht7qIlvtVQJrkrGGpo1TBUOZN7GrfgjpFWS06MOFXwNXDX1o29hMbBNBqH9zAHBpv5gsfstdUPNAqj/7WjInLcU9VRB2QAvMInSq25z6mgyhdHXXFulnPvjY8u/+1m//Vbq+v0Vkn6iEPvvO84udN/7sBz6DiUxveYah8kJ1JzMrrz0WDKxpaajnvE84AABxbSfUbqcMnE+VzEiDZ08fntzRYySnp0e6RbOzvOntX+N9ZRSLqhNQMkivGGFLhkH0evrQ5lX5Ghtx2fgKJwQ6hqx64SSoC3xOYyezLJSs5AeMYhW9k1ttkg+9fGVW7DKnMLkz4Jdk8BsCpYoURFLiBYgXXld0O80TaDVc3fYKqlIhZtuDUIp9s1h3I72AhiC2iYtuqB6NolQl/awtP/9PHl9u6sts2BiO4rHD+sj3OU35tMISlZUOfi+EMsP2JQBDrBvSW6LShUdvQh0d3VVLOOne08KrXcXy5PNHr3z0ocPfIEQl9PnOu567dbx8RHuSPY82CrWlUCazeXDBq2obUmAnfgE6iU1f+L4Vl1EDKOuHb7gzeSM0l8qd/UMlhT7ur2/g+YF/+7f6lpDCKkoliMh5hW0u2igrERl7SZQPJBf3R5OM8ERT92HhgM5tZCozuGtFIkFnHIGL4OrDE7v5AOqQAUxHcBIhBLK6ltS04ZAe3f01QOeyEVtlt5gYSssyT9sRfuQxRObDQBX0OEWNjH3A6VI6fasbIGcAHDVWyN0uyDjWx6L+jT/6Py0f++wd39prmshrps3JFuWCgW5DqmatNK9xwnfdgqlNtCY1u4W7mlB+jSE5zf/czbtK6i8vj77iTb9Wk+Qv7OukzwQdf8sn9MzGU8/eEiEzckpmBEtYJ+vGFkOsGBOsG7NJaWOsSwafLqs1iZ6AgKQFP5NGlbq8zc5b7Feu6ma97nUyKMQDft8lwSkdTgIQ4DmJkHHuTzvDl9uFCYLlQAu/6j29KHK7+ixeTv6I5CtFvaI5UQUD7EmBDPhFj3onr/pgkREbsE949yf9+C6m8OAHEiPDbzR7Jcbu8FinZq5r7FQQ4AcSXWe0pBNZAhce21yAqXS360Bf/nyib2ViESH2sUiNSriVG6yKdYWyDA1cZ3IHu9Ff1AO33SgJBsN3rO8b8TPkWujMqxO+8kWeH/j455Zf+y1v+g51r7Ll0HK49+0f/sQXl7vHx8tV3jkSsVdmjO5DhAhGGHga9Ot9RPcFXYuJoJUanISXkaUpXAJjaRkEJo1oMlDe7KRdeoSyBzjhF3b0ZUQsiFwu/979M2HEQFIlwExQGLEBzQhVEtmuyEEWAE8242OL98jYbrKSifWWIy5stkQbZv1mt3XC4yvqOg7iQ5Ytlk20+V6V4bfNRGZkm1Zx4141/qAPO9XoiibU9f0XQkeqn1JAUMuGxpTwqyRqbvqEHxulun45I8SM3VyQ4EJ2UbjitRYxBs5Bu8ZfvSalGQdW6aa2jYyHkll75hPlZo3ukAMrb9p97DNfYc29XwvEA2h4UPoe/OhjT0Qv0ihEibZX59Kp/k7dvgPnZIaGY5QCDDgDmkSqtHDSDPnm02BkVCY/I9QDqGb1osUdTkhMIAgc2xIIHcMhiaAM40Y7gRZcgUNCH/S7A4wkosZeUzJIaQEEU2eGrBWFAj5PaOo6oGh5aka+AL6iVKIBxw5PglAbNDRVrAo4qmhvTcjg31ZbCh7Ei4YOVjeIZv/B4NiXT8zHtUiKAZMuayiK4SQymgt/qqO6wW7NfkMOHQQ6+C5Efy0D069sANWTlKvp577yvJJ+eeh0Of2G3dO7d9+ha+KDjz3+ZIwUtR9p5DkNTU3LxQAOJ3fWxE7mNtJ4DIkd99bCdWLhhOW2gew0eo8uxEbsKmZZdSzWBMQAFJfZtFJn+IAwdKo5VTHORkxAbHa3OVdqWj30luV+oGYqMawKXns0yE0H1UsWEca25lj1l9gMGnQWlNi6PTsFLqgkwobSlrQBNH2PxYzxVUeyqXtcjUeMdCSi4UiCo7iVBw6ptRpcHCae6MosdPSEX8WEDhz35e/evpN9M+KFYrg4tX285njaX8F8fLB/dv663f2rVx/Vrc+DJ77ygveDvBg0AwIkwZtwJXLff3cqWqgJQoVhajGorMa77mOsAGqPsjUQ7fz5hR50h7gB1QzfxG9AE2GdygZtOLL6QtdlksGAAc6IJGnoG9g4uqUH1i27oxmf669U3UMmPGqGLLW6GDaZ1fDteuUIBpaVrRUHN2irsdKtUklW1g/s2saTJJ0oq8QhdRVij2ZuaEK3DjcKGt51iwitJ47G3XqFiv5MJpL56EgvAgmqjrZrO8bIuKX70s/c4Hse9w6Vg8eHN28f+YvGrY6Vsqxy1W2FgbW5oxDlq1MxsQ3GOtmxetfuFkJVMZDMM53lC7dKRia9MKwOtcZQ0jPk0qXHU81y0KXwYJz6L1XAM30num5KUc0H0VjaqJsEyc07w4BTeoDS2zxv0sfPTIqVLlCSYYXlOZBVdmhW/GgJQVJfhidBKNRprgo2xslU957W8Qlu2LeKwcCVUc2Ok4FaUE/0AtDJ7LFa/VmZ1hbWnuje/TMv6Kvwzk9I6L0rN3TL7rbedfELKhF4BqNU+2UtzjpIZmv2QHgVt8wkB46ufxhYR0dMgLEiGcbqzaxjWwP1VjH97CZJM9PRrgN5zPIS0Xu7ObDg1r5k0WmGtREJZbPFlsxRFY5rUeaDAIZp1Wuc6hZNPLG8UUMOjS26gRsTraWIsGhbjmufJFv0jBeHi5OgJ/BqS6O7hr01NIx6Y6KRA2W9F7AQQFTM4GcpaV/m8TpCQyTSXDxm5JDy7ejOkb4tS+8EtkO2oSmbQVaNAeV7qM+X23pDUFDdmT4/vXIDIX7QvBxCOIeNleSy2zDDxYuioguZ+iSn4eBzULXujAHnJCi7m3tnPRzARQdjMyNwtE0CVTemZhRbSqFTAUGvCjZWcXPqD9yAFc+QxdRc+YcFBYrdLb2VbPWxG/rBHDzxJZ83wauubSn088JRDRjFv1JHyqYsSIpiG1HC10SJiT7D4ommhvjolpTi6kqRMaJzJ/DVqsu4xCOZp7o1yH6ZF4D0Z8rZplY+/LCKi+X2MW+46PF7LTb7N2/dXY71OGf7aKPGDCmjBPTlujV1LXTWCOj6wsgczbBn9VbPwnMPEovNw/amlUbNJecKDreuhGXtCVMbQN1CGqY+TkwTYKYKffMkeB4v3f/Fct/uI6ou+K22u2WL+hGNRSDit+MGaSnb1BlpOYPZbskOCeV2WBer7M49NVhoo4XErpbqilTZHXuCtZhmE6Whc5zsRJSNRLKqyZpWHbLpvMajAqbISAN2aOCwcVKlq7Ou0EJzf9nPsEgS72Jik8egJHuiN+NkRitG7g39Jo9eBPrr1/ePtTqf6816/0IT0rDLzjK8HbI0POTYqG7j2niBBgIftpOqbUIBzyxAM4JmZp2IvpkBoAXpCOtiC9QBZkONyKBZaRGuPJVuBb+3MuV6stntn/W02FXklv+zTHGujgYx8c2U3V51CXJPhzB2IsyCmpAalR0XROBx4NjvUVSo6jawlRiGnZXALXlzPFoHGtY2tJa+qoBAhXvNPbECyb6ehax9iErupPF5Sh6bZavh75se90hFIzltE9r6Hjb+bBbyaGe5faQbC+enWqHPz/dPj/NQN283937YTDJ4LO3aTjhk5cQQOxpBECiDNmY60oCGRj/hpl4JsqKc1pkonMgjx2dTe4+vwc27gPAEh9w1AJIMezK8Bae2zOZZuYOMda0t1pnBugO/nNfbJpKjCwawItlLooYu1YI7Oqad6O1HNLaIRBFfxGNf4I/NUFrSpHPgJNZXFGQKD5xFwtrcLj97AkBTSr02mqGtQISwBTNdE9sGOrLUytuf8jEoK7OZ6hMJ3iDi0c/knJ78s5nNa1MNi7OBZ5JJQAtCp9urnXxAQi9klND6bMqJ7jn7hR+XANxrB6j9ok01cAnKeTWgACUZ61Ylm50MiEWX/JmS9jASGds06q9JizUMOdZUiWHqYMMEL3QSBP8YgJA1i68URedKwWrZ0G64VHThCQa78o7gZZSrYPvngSi6NkAkNOcyoSYwozPpKCJCFbEAsimbmJIbAsDNffuEdpJTxPhEuSR8QeiMhs0Sm1pabJGVNig62Vlqf6Fk1idi9EbJGVdnCeIe8mXlXmhplYE9Vuvih+/6XCaW6RNhrNDX8rEbbTtYVbyvYW8jAuRYVtoo8ncDyxC+2ZJrmJWDLis6WYSs0CeA+Gdxku+rwHAYyq++2BxJklSscSs618HekCcy/OLu6wYclRahk/8rVWRX6DjDpSRQjSaSVo8qrVcI8yNIpQNAWzKg7NSC7LIy2E2AkWp0ABV/wDyr4Qa2SG5/qYB5TYtk93wOV6JD1nRiQUVhWFPC0z3qNao9LUI8WAZxQxSjEVRgMTapQw6xC9CqrK0F2ws+DuKoEuN1/2OpQww98fmnOIzhVOPslnrmLw5VSD3j+dbz3ev6SPbudTbkJ3fvKpZ6Rlorsi/tIsNEJzYy1ckwyexTvUDj4SFtUYi4FYC18PYRhiilspNMVTWQCwZYCW6I6+DCC4Vp0shZitA1UzTaCViqLV+DnhRt6taOgG7bkBZhn53Cfkio+VYp5tLJq3LtTctVyRC9b99gdXhwOPaac+gxz8CJBnR7Va+KgGGBOduUEFq+tUiQ99mC2Cbo4evAy08WSblj36IiUjcSHiUqVHxbCOlplcRbAnUe5pkIPDJVxySlLHnFSqxtpVdj1eglf/m+x/HoavsSDZKggpF+fBK5MInIQVJlAuDVAO8YBeN3rvd3ru3rXvN9GMD94Iwvq5IKI2ArW5SggtHjawv0TR95GMaJrWeY/YFJYaeZ1wOKmPlrvSxeJ2S1fbT6xQ+wrIZQFk0TU8PFIKoVsNMPhOGWVatFk5seNvQI6Fr9TgBYkZc4wiWZ6lQ8zQPOMSdQlsEpdsC/USwImWOJjX9osVC0wc8ET8yhBAYmRoJJ6Tr2zWPfmNCBx78uqyx4sEZIA0Ux04mxfR0ICQppeHghx3fyEe3eifo9CXX8lRZajX21RzmGqPhJwpqcqFuvzsLbUEGJwdBfRsFulBptWKEwCtbaH6DG+SsHldDLsvUbY1CbpqrqDO/XJ8OgOtftPpJ1V7/bzuOefuC9BtnGw6dpi39tD3xjBtKp0nbT9eSibiYEVGAiCLuQrYolYCrTRC9o0bYsQQNJMk2sowlmQ44YCOIQUYPd9tX4FUEmmK0aAxXRhkl26qHODWCxaGgRhKTCErZ5JmvjLQPKsRAIjz2QwTViLmBLJKnpdX9cgS0H+cIVcqiToOO7p8uR3oA718suf+aTjCYGqiMjyi3ZArhyI6/tseQALjn7StFGTXj7gqqymQ9YTD214wt0ynA/PnrNHQCjJBijW0wxTWcx2FhlXYs7O+W7JfTcrD7NzbcnrV/uyGfYJEkMruBFcHs7lEzemNBE1jVIGo4BlV0kAO2+dGamb0Yy5Fz6RI1e1U0/ZNNo+RvAdIyyKloUZK0spJyfRy705h7Q5B20Eb8z2dEfHmhH45a1RTiqKNJFDvXrKCh4QtE6bbip6sQUSAw4+xpRdtl90esTSl400g9bxlJqizZXL+1PRX+iT1Bz7BzIU/YVFG/wpcGq4I5OUD28+ZSNBAqA3O24N53HDUtDZEllRnhY4awqOiKn9FFlgl3jafQr7mCFSjvTinrUWjg0A0enihWISL/vrQ36XSW37i/y0FEx2p5q566AUGUPls4yc5sqela9IWYQgRnextoGQVbiNks2iK/0BD2fE2T4gGZyZD1sAaxoYxUrOcAYUtSbz+PLhIUACDjaNfD0DeSUdrFAqEO9sAkbntC3TL2qsa/YEtJBXg2jJcT4hpUuJk77EDpk4IO2COCg06mtdV8wI6hVPHG4CcBAeUOcC34sxPNSOgZySBnjnBypIEaszsXnPu1tfGwb5KCHjoKKzV7oe96ZvFfjEsgWLi41MynYd+XOxIpvQfcqJzLnZ3or/ejWcqGb5pGzTWcLJn0lr8WWU7aGkw+s1B+iOI2HJwZTNSDPn1uMVPETrO5CDDjUJFT3AMFPpVqN6o15z+oW6rC5Daz5hmRgSdZEEX2eIki3bF58WZdcij72p/CEzpd02Cw/SZfJYoaRlEjBVpPGIEF4qYT1/PnRHNXIz7HSF40AJDiLBofbFZqI1lm8o7gdTGAilsYkjuCQgjaJdBQpdSYYsAJGgEjzl+6KGy2txIk+QkJlNbT3dq6wxh+2grVuRUOMqGkDj5AXO7O6cvP8Qiv16ekdJbeSmpnRZYpHPAbR+mj3at3RALZZWloGNriyDm79WWLZKtnDbqhiQJKnvVqNgpYSeW5qiAhh8Q186ApcHCSwmjWuiaf4LCz0xutk3JCFHsFMigVKOEBVnJQdQzGuSSqZJdtyhzHi59MwVmkCzQ9JhLcO+y/5XKkp0HZyBZRIdGJHGDYWA7b6meLEJVJKRhRHbgxUGzpkyrtiiQadJ/owJWXdNj8jYIU6k7K0EdmWhlJArdBapsGiQ19kFBopKJ1CKXxWCHMOB0OwewwRnl8GzVcfyCi1vf3QPcIhwzYM6WUJ/Ry93bAu0+pEPbH0gM5AWyxHMXWsYM1UIuwGGpFXviCWQaNvMDxFb/lGNaCMMGEFvVCRbUTJQYckKOhrnMBHhik5hSWV2t4Kwqh2odLwIHJBDY6Mz0QLqCfA8BEyZPRhNiTqwEUd8NPJFQd/aIfEsLpKQAkY2imf6Rk6nwyxjBJkJLIjoWk3OTNujcPG4DkXZTtmAyQLME4Muchnhd7dueKAqx+lCKPD0WESrUrLTK/PCKJwS4e3H+FpQySJpD67LV4GNsYNbLOaP6dVR2iBOpxFOwKDechsvOrRBld95FlmwYLpc9cEVPpESHLDS7tl4A9eIad9oJ0iOljp6OSIVd/0AvfuCF7oMvmKJ2wlm078Rju0nUo9Eq3XciyPFoSxnWZ4geMXEPTGh2wpNFY2bl2x6fcxth3FTxpsWIOJpRbp9xZRy54xkaGdjsgLF+D2eFtOTx5TQMTiUH/RHyNAeSJ6hT471x6awjlz3gpWaca1cb5cgNPRq6nfeNStOyzLq0/ksZoIoIr73OdneuMGHlBT6f7KF0guSz0gWCYLMXEMOEISNHMIBz63CiEES0kSnUt3+sBixwiOQUjJChQ9AFtGS4kMy9EJupZpWcWYVU4Q0yBXVy7eqthRHASc14l1UlqdBfK1YOFNGjv28Flb1aV47OcVMCYMX3iFfvgjjL6SFe6CN87PowfDIJk+0kVIX2+K5Gvb8D/iPO40DaBhRWCnUjBwJRfTsYKSsQ1NxNDGfhOZxraLI6MHPPTmDzUemdbbIOP5pg5+p2ClLWGIL4udCBKsxOxkBtNtv6ekCJKQ4eCce5DQmNZJrdt62k9nD4bCOsw0GWCGmGEdkRBAn81aA4Qks+uErSUviVLDU8lMry+vZVnMQAZ/EhFR9Azk7ECv8TQmcJ8hoCEedNNWbRC1Gl6ZVdcqElrD1QxlYMjgb4MnyQgZueElhzYA/XM6k+I1HdGHjMgxHLqidYxg1cELUmxKwqv2TADIP7frMkky/T0lvGCIwqNC7dug9B33tQa3JmOsA2bhKG8JZUsvjrFTaME1bJtl9IOMSp2H+IsD3avf8XeC2UOzw9UHTRJVGYkRrYGBkvO8O+QP1IpiyBRLnENGJMV46PnGU+Dl/UYdesJG0iGPEigK03eDro6hZ6AJIW/cy14XIUqHYygZQJBF4lQzAPc4DcFFMRDVyDC5g5zc6Y89EWk+x2P04Sk+GyJu41i5NR6C0W2fR9KVEnh7vxt2eyGYuAgEvDRVx7+SV7qA+4CWhk5GlV5A6HYSq2ObTDXZpD4zyuy0q/QythFnxxAC6dMgocveR6na0lTtHoe2ywYKl+kjESgs2sYhGbjTceAM9V2OKzDE0DgKjekKan4FAxizmGen2RtjJA4Bx0CCiRyM6QCHFyiXQx5S0T5bpe9FA09JnTlTsmBTwToPqvoFck0i+Lu5GijaBMpMsEZ8DTqdyBK8YB6QSW60lZ4hF757S2DETLYTH+QD9GmiF2zVo+EUnivVTObLLayDHUtbr6D+B5vktk71PPCAaatOMmJPYL1S+yohEDqHne5jB7ryFy7OCAAXngHhMjEMZ8yiqO2HzsXgMPfqLdObWg1Z7r0XhLx109OZGj4q9ENn8sCJSZkADzcg4iMMO/pC4iXf2qgeaKoqInB2iZvbMzp86weH2iytTgQqlwt4dbSI6kaYOujDGN3Os/Hut6RQuYcIyyDsVYrWwtUe8TQFTktuRW3lQlDLhyl8K2/jogMVeGYbTeyOzR63qgBBKMGOleSHB6DsIEltx7BcUJKy/npkC22oDPLERGzbSIOu++JXregbavuVuVD4SgYNPQBUlkcTvjqgDbJkhhx+GSwsfJz4rz+1syhpIVIbqp6U9rkZYL6kxNVwNZp04jCrgHkrXwAX9NpK4aWBRCW6MiJ3zdQ3rzdC4hC9AL5nP64py4Gejtjh68AsMq7lbBcQgFi+o0MPpXhqRHud4UNw82wgp84qnwebJDABEnisqBN1gsxEmYFprwmLZh0R7UaafVadf1FFUPsJU+Q0beNLn8GNiw70ZIDhTcn2JqsirxssU8jWE8qiptLR+9JcXQLDHoYvfwWzCgYMeZkUfmZdVCQULxzTYMVnghV3qeNOhQ/kAEtuWJ6vEIIhG1kkLO3c3VBbnXGnA8ddejAgZkV9qQK2j006pGRcG1+Shp7q45Fg/FmWKra5dJ3ELKy9uEKSwgq9fot/YGAVNO5MiCHfE82FzKaYBIM2j1UiBMxk/gz1qdriw0ie+VgLcudCv9JNvHEo+E4UevjfuLidcyg36XsSYAp85IKD5URADv3YER0kSGjcsLjygbYDbWCdpLuE92puOegqK5OUVhyYdUcmrBhBlGmj2/pVs6R5HIUwrnS3t9YjApIafuuDsOjBOzkFsBwGzjiIRG/a2EUfemOoJZO++UBqTPk3PwuTcJcX+MBAnDLUrKp8RWtv0eOVGMaWW+LdNV42lTG5qhVP5yk/Dy51WqG5gBIKhZGlPl4KVRInwzAPR9dZFqNN2fb7uiIagCJsMLy0/RATsj0rgKZwp6Q1ElZo+aJFw+VQtxFsVgsuW8zbdkk01x7x5+6LW7FDTXh1LhlojI7AbbT5Vj1msMwWglxLUaWb+RYKCK14UWjLWeUWnRmtVafyWD6xuii08jO2O6uhle/AXVwTnejiiQrHijETjsnat0f5KJaxgkULBOgRXAAmn2PLsE+P/YaYlZ8xkATVKUwzfJBGNc95HB6UxG6WBnYN1laGdNALVo45RiaPDuTv8E6f8egsNRVYruyQO2V14k/CSOjsof3b03pwH8U5oKYM7en63IbirCggmcmsqcmboPoiZi8e91pfcDjXT4gC4dLywlPPL0fX9YM2UpQny4TAP/tIuEnG2IAJ8LuvNs9sOxACoInSOB4Ug9vPk888Ldc89TQcgtXnSbc0xVnt8APFLFJFtQbCeMvY1O1JCY1wJJs5yC6SS3/8whNDcEW/2vSah19hmdjue9NCGd2JSBQdXnFSiw7eVNKrX6xCKjB00UAH9+THDDE9faPNO5+Iu0kQjlOjCKorLR/0iNcD4UbfhptZvL0EQJJiQxe3sVD2OYGFm1WRrNLiwrP4+uO1SkhUg0acPk7FCm23vTrHdDBNofqly/qCMHRWhmHImr0ZYmI4+zA9axo7hPMlx/S2zCPHl46896///QwyJhmPBrJOOujzDw70OOvLR06O9EU6t1ecgxiipochg4HMsmtDVhIIIf4TzuiisTpEDh4IEnhggI3qT2G4j6Rmig/EkIjlT08jaNAeffiB5Q/8nh9cDq8Qo4qnkuu8BpYde4qkcVV1ImBvtHI+P7Mm2wd1zRW1itdVy4k0G9cgklkiWKl9j9okIEPgMeN5+P7J5YFnPBOXro2Sbem3gtjaCd5XPdOiRcQDpjZc7iPbRMACpyswH5LlgzFNAAM9hFUj3QSl7IBmNXSTDrErxCZsGhbpgandtDE89AYKcaLPoX32E4+bo+k8MzUy9Iez9OZLppbf06Pb+hae5yYadCmgMFqNJVRCa9AssQLoFaOc3dZjOpsERgfLA/oLVgEkeQD23ZeBDti4hjnTBlxfuiKRb3nDQ/JfP/WmX+U9kz21PiHRq5h3GD1YdihxDzzm9MrJWAHhxR+FD6eu3oWv+7ie/WloOSPTfkSQIIn/SCZdCfl5OIHvKcPEQq59kaLUjtGQTaqCp0+Jndti1xSOShK/8m53X8j6BmnzWyiitksSPIq63UmPEdtKzQ/5pQjBZQSoNt30fSo+5PJTZ5SEUA2SWXD37b2Ilcy5sBMAyWXffa7P/54wX1cDmACtL/KQFZ6xnWmrnNRWvWoXbfjQ2bhONbvk/a8xphWs6qamHhPRMiIxPEbqIbGL/IqvePXSPJdUfOawA5xit7uFYz8LjQdYjQy0JecEnf7yjmBkgLAMUyh6vYw3UO6Zckrm3D+WsObhBoLksve3AYJjB2VTS/MEFwJRNHGBW5Wpq2M5AFiR8t/UVsJ3ewixy++BQhXkWL6KdqMqGsO63bU0dHPwKHSK/j1gQUhlQpBvKW0GUXoQJEojs2dbNCg4gQfbZYCkB6c3ElD9LJHbXFIBo/AOlOohm3Ynp2gss9lls/iChe7ysjUu8d1yhrEbjFMqB94CxAPbehAzoqaNhvxsHzq5/Qlq0XMzjVigDRwvELF5aEcmiIrthBGV4FDCZA76Krpa8HxIZAArOtf0QnehD3Sgzd9dhB/Fbs4wI830s99zuyfgOuGjqzUi0/7LGmjDW8KrYg89lWEFueWANnK7D9zxX1maFExwFYZh4KBI0NcklDILg3OYr87UVpN3mWM357So2jVaDd9wFmiRxwTsgzaF8d1AI2cGiNndcVp5LWFTeIuVjllIwBuw1dzBs9mAn4iEkGTtXxSArqyqF9nq1ySG2pNP9GyjmQjDktLZkpHTReQqPuVcgjppkZSDbVZKbBAhzLxfoW/I4DfeuWq6WDGCYsGwGci9gQ/POIdndGkMUStuDvNWQq+sva1oSFIQaWuZaVbxMnRORJFndVkp1lbJmgC95wymEdI7kqphRbERFIVr9q7Ez7KaO4OnXv5Fsg5AUgjK+DtenVvQZgwAGe9GSZ9tgNx9fMi4N3qOC3bbphKBOFhZiSxCbdKIqxpJnZJRGT1voJW8AtB0w2prASku6Gf/y83CphpaSz/iXMw4NNq+3HnkNh/LOVT6Wjld+7PdGpzhH2cb6KT2VUNwYvDi41eMrXpEZRP+ogmdcA7tHQEPSgegX51PVG7iMxPU8QUS2zfJhmFbeDF7Fg88DQSUEAsn5dqUol8zMxgRNKcAl5ShQLiidKKwyjRn6tZ1iRCxkohQRMo9NJMaN6f+zOF7vl5hVwKSKpJzd4M7G05UJQ6r7rnoWTsSDZsiW4QTjNuD8CKNmqNjuF6cBA3Cs4UxsytiiktBcvdztaSFCSc6J2D5jyxfRRb9jiDqfM+BqwNyDAG60Wy5gEccPQ6xoZpgw1gVOcIKz3o2l62ExkI4qkzNYc8MExnyNkHRgI9tzPasS8Lg6JY1Ja+0T3KxCyin8GyumoFZIcboIAU27YJf8MkuRMHpoLaxgvA3Aj3gZrdsM1U3/NWxrLJyg68tKTtNLi3V7aRYsUkBbB13HFj9RNC35bAPEIV76p2JdZ3RHY1CgtefE10KWYQ8KfCyFdo85AFQLcVtMSsTktYrJxhpMa/aGFmFuPGP6tMLfd+42v514II3HcL9iqSNHYjNxrotVDwqc7E51qmBXB8rnxN6TTgMXJEbrQluoe4jcBa5BsloThggp1cdAkmAXxGbe+sUkVtAdUvWsL9Ho2qCmRkuAdaJiGZaxc1sa2CcEaGHwMbHkJxX/g39PZjmMZPR+LftMxIg7+1Y2zEkDwBE/ncy97TEDviz3eirUpKWFZTCWmQ8/BFjeO5BwC+g/ok9vucdYRgNVgMmNKWZWhZIvlmFHsWiCiDkSOYisK3+kLSuGLr1yCRAaxe2GXmHFa0NL91NBEcl8m72NcZ4MtjW8OFrl60VusCz3IkYbPwlcbcQuDTxdbOptgd5N7e/HYimiXZxtiCEzEhQ2BBCn7f7E8qsK37maireNUPeqoSV30HcIt/qKmFEV3aC63bbPk/g1hZnNiWZDvWbYLOQp9li5F1SkoAkZOXLvjNMJMSYkiQX8py0FuMTlK3iLEv0xLPSkbk1PwSUXC7rvtqxKFWcqKvZnNhAGe/0qY+t/H45mP0DfbvWfAsWYBukptTWIhc5AhVMZPgtO/BbjoOqwkQaTTcuT2gzrYKjOf2eMRkwa7CgzsGW35p6YLN6YqSCNL8KFgO8SG/jCE7zbcuDMi82VgbMVWrqmFKTt0hbIHgPRvABTxrNHxvsJasBEaZIuO3TqcUZrNO87Zlx4NeyOdFXODYVF5UOW2Q9bmUFLTOS2CJT5uaxzyCwCt96JYeA3bMf9RUuV/UkqfUNP5Rs5RHxtvLRx33iKV2KxZrgWF8203S7DFQv45Y68gz0F5rr5vdycHGo1fqyN2ASI+eGszY6xph5DAQDXOrxJfEruFCUSugKjnAZx9XIkK39KAGaQPa448bq4JpYtkHKO6Hh5Jdgc+9UPG0gCNG5EnBoHHg1NlQwOwvZ8InAj6kisiQyEUeAgKu/3gaMaJMa5yGurtpk0dDRVAUiAGV36rJpJbPvI3mR3/RqOy4eRBB1AC+VSaYkpqesMtt+lBrPPdHDbHYlouoGiP8AAEAASURBVLcd8o+9dfNjLbo8CU3PafUT9+jHiCQxk4HtBjK8HqhOgU/apGPmgd1XjigNKSRKZr4NAP37F1e0WuvHXetnbp0/tdjMcVmZ8Vf6kcP0VN25BD0Wx/ZwOKEt1H24ZnSINs8kZxSELzyBMfgVWDSDUmkDaGPYrl79BqUz6ujEYkgEIlxFAYlNKqWQmsqE1WkhIBx+BxFkYxDfdg8g5JNeuhSrSzP+xABBhubB5yQpWrBJkYkOae62JUX8YlUpZ8Kx6q7PULAQSL7s9VXSdJzYFpTN4JQcvr8hWq/qgiUZiagkQnOJbvTkPnY8IFjOS3T25cEJrP7QbcdsQ8YYYvhXDXObr9U9Ode3ap0deAtCYvuSM+IKX8uMkdkRBCbT40stANYJEB7XY4UOM+eCGzDGseDd75Uu9DK5HHVYZRPdWY6F1Ym3pfneO2htPva0E27To1EdWqMZhy1f+Nn9bkOKozzPvVmgsIVDXhaG5mzqVhZ6eg1pCmrDPHgr1JJWY6UnnOXpSvgSLWsVHzysjolTNlR2GAJlMC+xsILHJr1a0pM9qPQksG6t0qKPfupa9mOWOKp4YCWrMphUti+gFWzDbZgBOiHAFlYrI9Z6oKKYZfAVTJPjVN+Rx0fxzk6vLAeH2lsrH5xDEhvTNhe0SOJ60WNeGZJEKJ7Iz5ajlMYAEQ+HV2uStDJZoB4oRDgWmO5YDcZIv+esS86+HEABoiFvlgoqK0hgNWhlQshzyakr1KZ0OYd/Fqxk5oMJrQbeEm8ei4xAqSJQL1FEx+Ufozb0SqDlVLBQTd8rdsGyaonTSysyVMrfjiG15RhVyAJQOcegkD5vOUTP45I8AooahrYTiTTwizjRksicshNu6wRTyQs3WqVIfJkWscWJj1QnTEsnvthRfMVqkGPRssBXEXwUmsM9yeQnj/kORK3ae/re/f0regx1R19AgH/lES0KflIQ53jJ//E906LBhlheK7TdxXjrL0ciYzobiVg7ihIgpUsdtZC8QibeNFmZd/cOEqjmbhZbrU5bLxYc4KtbEbmjrOKrp9yFxrpAtdsIUhH8VN+Eygdyh21FG4pMilZftxFgND064IOWNyfo9Cv3BFsIldImnFqyxxMxKNs9ubESC9/WFmkqhA1jAbX0NLnie045SzN0dklwU6JMjbxgRFTuHa/7ZaW6CX3yUKGlCykLxueyw7uMIiAiXixEFDGlLz1ztqyuI7F7kW3fY4L9ZcKc6kc2z0+0Yl/RNkSr9Z7uhuzphSOvszooyMKsEVPibd2S2PKqrj00s70xGDG36W8WaKNigjsQFY0JPDd960aGZuVqWpsaMjuxcuzoMcf7X/EK2QaNh3RUDJolFJhgefbK9LOTu/pRGu3TkbfhVwYGFjyMDLUkyLLq5PxQoj77zPO6LGo4DUcUtNUpM0lkm9C4TXQJRhulBUm/6VdQ4yKeASMptcI6k/x5DJZlTTLSCznZbrjlSwjLtmKrpI9/wog3Gqk7BcQq3YEnDljXFnaDPjSY6UPtthGaZEAhB86I9KQ7Gt0tYcAoocuEkx96Uu5MP/x6ql9j2zs4dlI7uZXke/uV3G1wsdszB94Cx8kJnYQpyoHaati7hlWgCsYgxNDCz8oLlC9D5ytAxGt6OMII+XB0CvX+4ZXlm/+5X+3LUVP4Zjwy5QxWwMslHd9oI/xCn6TYZQ+tNrp8QEsbGtrwqJNpQRIECQxCbnv9zR/9qeVZfWImXMHDPRfITU+lw3lqoBGlj/ZabLVoNmI20GATG75wMbvZJCkkwMDzvcuUonQbZWxHDBPe9jSNgNsLUePhSPL55eQwzO9SKrD+cC4TC8FzohokoHR64ZDzkFAgHx01fVdpWIQHTQkSYolRYvN1cvxC1rE+3HGgF417JLVWbr+A5GaCEtyLrwaq/yw2Iuq2XXUs9aVOW0ZiE2ZxbIgoQO8n9/QxnX2+3Z9EkdNJLHEQgGL0MM2C1GZ2vvGdb1muXrsqDURNBXqtvJmcfCxKnILlp97yMCwLMwlK2PL5PLUFgxU4MPhJ6gFTI3YFTkK/9yf//vL0xXOlSwwvUjCbYvMRMsrsEPKD67gMsqlhWZ5V+Kv4MEMUJHtvHyIzLxhXRvzh2zaDlR5Wc9QJkApZEOkEcWecYcCJVkpqUk6c6iTyaiBoFOTpaiEwdKy24TNLnYrYNGCbYghxY0BLPj6zxz7SscOXrCsP+IKvfbYi2mt7v63k5m31Xd3+YyJ0PPKicFP+5T0bpVhsOMUgiXxjEMNuo+QA7wju663P3sRvkpYwVQ6HuwWr6HHLyCuEohpeJoRgIsuKI3014GMFoi8az2Q5SyIReJ6DIHjeH5IcarDQsW1gx+0tM3xnBEkKhUvKU2MhvbYPP5HWZYavMCekup3Mjbm3xiFBncDSpTaJRIoarHbetVu1AscxaicdQVHJ28S6jEsIds82Q7FTdNm8xAeouoUMvKXvlVU2ET9sCxQKzJU0M81QITDeRcj8q9cwNc0jfQ3CZ9qGU9MPkvG/0M8l6/cDliPBeF1DEnsrwnZEH+M70o9eHd28I8bt23azUKN1Gkq72QAI1J67zWPD9JC+Z5XeHdIKfXmZgm1RHdSiLqfiuRyznyhEQRQbpqy0JIEJ0qBQp4PGgHTb0hGhAizSQuC128td4KHSGbnmKUZribLWN2hHQ1aVD12DGm0Yq5gsJtgXwL2HhowVcFp/bQ+WOOGSbVp4Y9s5v2MHDriYO93WGJjTNEyERB35ZZB0EVcKe3IvANZhYUUPUv+wFC30awlwE98MMEWz6Xuch6AWWrXwloZd+n4YPpp3qiTHcihuHR0tx7duW9Rmpk3aWySCaDMIMRE+IMDu9aXvCPD524ODQ72Jkq/Oa3ozFr8FtKxoCUhEBDRawtF8rHjWW8Z4sVFsWJWy8MhJaBheC+CyqEbZSlL4iqvayYAu08k/yWRl928wzmrFjDr0rgUDAfRhihXt1gbDwMWHS3ACGerMyydFvI+V6LrhYhlO3Bgtu/AvCexPrEDhF44VQ9OtupyXllJpDgrTXaWBzDgsTW4mweEYMTBpEsqSPCiRMgSqW66AUIkd0Vw2IWc1z1TcHvSYOQmEZDxpU6QnE5dxjiav4oXeTOimEF/hpQttMQF5lOFUuhtnjNnXrbk9bTP8zIaxzMZa9ratR3w7hP5BFwui3UJ0Ekw08ZNaO2Lzk4wEO4Lg9HeeqW+IeGyBELwtbDUaaBYythxMBIIEH9mdlZCOEBZAQOlWYoNSMUr1Gh0TGfdSp7ZzpYmkPkeL5JJMsgf5tMFjZ1ZS6XJI8VFt/feiw1Yq1OLDcAsGdkkp8MoRvU0JP2+srD4KA7ETTILNn5hGVLwIIu14gBmzlGgEkkWwNYrOkzD9sTevsQXq26dRNhaj5k5CFzKhITHKXlMNZBmPRB1td0miyz6ZjfqeEnrdZoQ4g1iyzG4OcwfazpbwIX80Yryc9ReQlAF+F0tZydhyie3LZqRLVv7tE+PsxBUSOniS6OJzwLKndmIog5IosYcYW2Zmk+02BGD3pqA3bLvuZEZql5VtEmbtNbnwQb7xghZ7ccqUdMScK0p8t406DUkoss2CWQ44YWl7QiBPhb1qWqppyXvzrXDHzkToj4bGNi8ikkclzIoszZhAI99tm6L+JMCxrr5ze8LBgx+UthNLGpaEjm0mykkmFUV4Q9CDsWqPW3k7W8msDTpbDX4+2erEvA5WW0UteRYpk0Swqt9ubc7pzFbB/FvHTDyNqBXAJ1kkOzANPec9nfhUB6swxaSlnmBwC8wvoBw1CKASAf/FM8MsoB0qu5sMzpTYgrCVdPWrqS6r17kSeu+hcUQGATmXb31/p/USk3FFURtK/DV+rOCIACIpjQPklVwN2qmqHf2GKUZlgmWA4UDTVpCGBOPcM2fBw5kRjQTHaNi0WtDJSQDHCj0sTL4gYdilNn3K2HIgzj4bzKlJEkzjJdRQOlLGq828+6cf3VSbNzK8rknQmvwty0x0NoqNb1WuOa1uDz8ERXuTYqsTpgdKiLbf+2DRY4sDAiE2keglwCu6JObqnJWZydV9jLS8TnYAXURnMTqVuMlM/Ly8zDGBb5syi0hL1J0XjVhSQrbLDm+PtD/u0tFICMJH5KBwz401vdBoG8RgnvmWlQGRDEe60qBAcRWM1uhouyMZWEPgn9uNW2FprX1zkAQzKGoMW8EFNAD7JiKEOBn6rW855tsgSkrvRXEIIpcePAkQk7+/Ql56e+EkFswPG7VNCRr3KGuTp3qVhkiC2pA2iyFwm5OQxtMugqbvGjm+JIqAyzEDMK4qchZ/oeVobXiFFmhpk9yjT1uI8IQGHWvBkEijBWf33b3nFNoZ3Pt8MJeXVbItxB6MtV4lldCMfahWCyzLdIIJSZPJeVnxAtISZ0OKP6Dyv/ShPqNTMp1MULaOEmQ4MPozPnRhm+Eiu6yUuJY0SLCR3KGqmNgG+xomr9A87XSgF3EHelcGaqPKwTaaAPlNCiez3BtCEB1hTYsBTtpKakizHQh8GGjC9FpcErHlbVDe0/GUKa/94sds2KaGBAHrhI389k3JoZXHV2QPSq/U8YCVvawSoGyharCR6Fhhlh+mjfNlcJu8IWuDxR1EMwQeBuuJ7X0vGrn5ioLmLYGTTS2oVVFngoSHN9QzTi0DgsbRFp444njlhUMrSMiKuNgbOoRYnLlDv0luLvNsw21oCZ2qze1pIdq56o49NDeouTuxlcciy8Vm/nZKPyMhOLTrgCU9ZmeS9MSCJJsss3sbgNIimpZpJ+Vu1TN32vEaPHtIay+RY4qhV7g88B4urrKINDcNDdoZVyhBfRkTImK6kV4Su9oR5VVwhUwtOevEMSjwJI6dYa5ZCdWId8mcK/um00qnFh0VEivJlT5eEeOs4vi9lmiFolslh2RtUHHQbbpu59MvIMAUgxerVcdmC+2i0/6tLcmYlF6IhbasErfJP9zcALdPsHR7g0Cd2kMLjYJJeBviTZQIg4qYnuWdsBHaajKYK45Aw6cj7CHvM2xkGf86VhsIwYuXgUWmCGvYzdCW0Fk3PhASYyW/FPHQD2+Xm10wEoG7CMjyw+5qcEUywJw5AXGxTys2cEWtCOzzbIiYjANGMR30GwD1QehNKd0xYkUib0whMHcZbDcU6vuqhKxQKMHlgYjZ91JGjNItGJWI8q929FmHKXLqcWDrSOJlWQMHJQd8lJmzYUWNLyUokQ5Hs2T1n/kL/1VUG1xTZ7woHDIc4DZsohwEL9WAnkFqfvVqgOI4Q0JpvOpuCorvYQWoMPIKzQFJH84uBAhTkWdsj4D6wDZWQcdX8pSgvscZBhYQ7zv8Yqtg3EWgyWuEw6v8JilEAICude+3G84kx1fImzQMOY9FoIGItcjI7ReEXCWQcXhV9/Jlb77eK6TYy0NJfHTBfpSMjjeJJw/Hyug2tALFLlG0XtU0xy0RdwAkdqarNG7bkW+8z3VyoDcA1anpVMFwfLDNIkpOD+DM3mIvgW2DkIJNbRf4exM6ISlesdTNSgJeZhh376CBzeAU86XVZVRwRfbK4kHQ25xnOoy7hDGzPqsHi1IGTTtDv+EiBjNGOtsOvnXIL5aU4LzzRmEF5IOgu1mixcIqmAejHnz1K/wKn5uQ255ZtCW81GnlIrng6Yl2OVds5fN3r37klf6o2hkfVBAxS4H3kL34IcDiFYVKKnflF3pMDw2ljZWztqP7IPA7goqQCdVjbYm626JJpE+Y4IEx5tcp/2E3LPQ1rQRvAkhMUGeMUgko7fls+Mo7UBlgd8c8Mq30lqwa1sFSjZg+WSp4jO0a2V9d2SRsKTPvTLHK1cPffAZND4Bn8sxUE7c8Y0AZZ4LNvWVaudWUAYDTONfxPfRpw0zfPCJmW8KgPPrm1w2vhXZ5ESs2bOwVraQXnzgvc77lWnCks9N5y9e+QTaxQmNbHjRiK9R2216Rx2bZK5uxmyfPIDK86PMxLcC5LYkW85fs0YZPML+VLN7Uy3Ksxznv3OU322VYZ5LqLCiJ/+ocNMQPQZy6bDpfFI3cqmVp8c5ckbkK7RY0LW9jhYYgAmJq+g1pncIZFDENZU148SJaW4jElQ4JFqXaurqDILXP9RTV8e27anv3OGhBz8Ux5jTx46CfKtPqCyoewWWMcEoTtiBeyxgUDbvosA5bTrUyvvFtb1yu3nd1OTnWV1vFadEhDz6VgtEUuLrEZzLElEikKAkUB7AbJIWjYs96/wPXlq/9ujfbBpIKu5w+6FXGhb88kjyRuGSzJPswhiJn+Gre9JgWVaZGpJDG8Zu3zUFbhBrckb2jMeBo+aEdQla5tjL+twnQrgXLw9dXlbZupaEFXUrGtjryf/gGyEqIzGpLskt9OzbkpFHDNsgzUOBg266tgdMoGbQWSt3taqlLciSc2LdJwyOct2/c9GvGIXS70RNFNT4ggtWJwhB6sPHPPqYhqP5iiyD2L58MoQOEB4POl4de98jy5re9QduetlBoksoUX81pmzLpE85NXGKliaSr0td/w5uXRx59tRI6261cMeSPbOMvfrFq5wEm+2bXwJXfqtlOYTo1MXENnr7oVbnmLoZ/IEpA40hqEUfasrzwwq3lrp5Lzixsu6l12PBqy5AMh0dC+LUkqpzTgnV9UbvSdauoilw9ZIPsQNGsA3CXSmgxoMDQIWrtWRIyJXQSCMFmV4NdtOAIdMoKpOVeEZIejd2UzWxclhv+xEjLuaT28isJngwrPpNDQyIZIxFoi2QcaviyWoZSgcNPjgM9TP6u7363PznRzrBCv1RZ/W+v7qVfaVpSaEms6/cfLt/5Pe/2MzEMSE9y/CC4TDza2Yoo6cpW6iQ4KS8+/dkXtXur4RQVc08Ikhc+8J2C8MHfenhx/PSTz+oqRUIL4TIaSuC1PaNst3HCFw1yJyH38oKO8bSmwkIVPT53AKn5B2hEltoABzuYqDbIz0aEfjPhwnDv+CaprasVT7JtWMOnuptNSh99zz31rBOy4ffULAleFoSpYLjyQM++BElsYzP9ZskwGg6fEfqwrZa3t37T1y1vf9fbvEojbcxYDDQh/uYAnUhVywxpj3OEjC70iKLw82vf8m3fuLz17W/2ZxmdZII5mYVnD+0Ehli6SRqS0b/1rXZ5kbfMPVnhEZ35qMMTz6En2UneHPjvtumadnf50hef8t58dUeEdHRcvsriU6aIhyekOm+WS3klc9Wz0s+wuQ0Fdvek8Qot9ebkxYhbnSB2OTh4Li/Br8kOJbDAGS0PWHetPZICSgJlJdrUwKcTXvjy08vJ3aO6J4xYgjlZMzXL+KE7qrKiMbDy2oNLawwiMMlADIdXKwE80LrkH+jW3bd//3cvD7/21d6GwGuf3Ng8rTEAvho2Eh6H0TVQazKzvXjTWx5dvlefodzTM+RJ3MQGBq+YYsYur6qSseGD4N3nipTfJsy2gQ1W/pCjQ0K4c+HPLKrdfOvEwMzoZgv0uc9+yQkqFaPgCqvz5gptqDDloAe+fRA9PEPCSjaDzFpE99BvEHYHXX30Cm1cG0GHJV6O6lhJTaRTQ7oWNXQ1SlU1seuSXPmGmWvJrzoxsKu8gRXsuSe+stx45hnfFzYcwzjSqXrt9kCwPlD8pSsMouxm4LCfQaXwEBNwen35BZV+rWC6XfW6r33j8p2/6buX+x68z7cRve2AsM2wtI2OITkFXioF0kurIu2aW5MPv+ah5fv/he9ZHnn9I7oy6OfSsEPJhnUkMUmdFVa2SjEwDmxFthOVjo1CARM5qzf4cVhiohTP4YEfeYlHJzjibt++s3zx81/yR51M2CdkKn6zDOhdanyMjSk2C3zTzHzFVUhhishiOkiDCCEhyBhXPIvOKzTClVJZ+JBi+smSWdhkUsCrAZfptickq+T2PmhDHDiXfqGZHp/cPtEvWd258fzy1Oe+qITmbvB2KRsrgMaW/UitN8Q9WBngDBx0I6lFmMSQfdjIn+XFLyeOMukdv/qblu/4jd+53P/Q/ePFWoci8V3jYDu2T5hKjF03UiupkvkRrf4k8zve+XW6tOvLb21TJZcMIJFJNheUdcap9mpN8pbIJLZ4Tc4pE2JMArMn2ZnE2SvLqJCWFCrBFPMndYV8+kl9ULhv3BeFM6bi1MxelDaSDbmRbXMm6e3ODEqbTKxWjccGjeSPPJJQm20d0ZAXhc1R+nkTYtuA9XI61LVa143vukWO7YESd/sFVXS0vOaQbq1QJPOpvlmH/d+XP/m4It9D1nQvUw8H5KJUhDsDva7KISIJaBkuwsx81QJ6n6oGj8r+M9/zrct3/+bvXV7z+tfYLv8Eg/g2k7Tt2var4aWTZBToa3QX5ft/6/ct7/pV35ixt6EkXOzpzYKTT/SguXL2EcNN7C2Ef6ATJHSAZTtJiy+dvMDtm2i8taHvtmjEGz782l0+9fHHvUp7XCEyJXXWc1oVXDc5kV9d8DKeNgQJFrQCaAkUNrCV1F4It8gU7M4j07dNpXN9lsNCBS1Ei8maBRDOLeQ9/eZKzUDHdAxUZx75qZ1mZJ+d6Zt0jm/rRRH3frVI6JO9X/nsF5Y7N28th9eveQA2tbx4L4GLXILAJZKeV2C1Y5t0SBHDw+z27NeI9tN4PeB8cIAvyvnm7/wWffnNg8tH3v+Pl89pot25dZfb5FsrWHSSNHmHVd4LhD6/8aH2K171wPK2b3jL8u7v+OblTbrfTRJwq5C7Cl5O1Gc8aRsi/e4LPt69VdNvg6sGnLFSQyVXGYQQeVZpMwqTfnynDbzpjfYJv9k/f/Qff6o4gsOGYlGjyio6uAhvrOspTROIDSydCEY+tGMVNnwlblWGqMO4EtsuldCbFoSpYQnApqXg1sV9c1UGN2koTQR4VtwUrQUnzrUinx7z7ZT6cXsRoJlku/H0s8uTn/vC8uZvfke+a7itf7napujECuVIYYPawHX4IR7VrGJcUb04YqeQfrFTRvJiGWsYZL7N6W268/Gqhx9aXv/Rx5bPfeJzy1NffHK5rXu1vLALpWSEKbrgVp8vTrn/1Q8ur3vTa5e3feNbl699x1uXVz70gFZ71mEcztvz1iUeEpk2k43ihKZJcpdtQemNJ9hNlbpXMfsKsRsREmkQkzjFhCC3dWKJ1hXpad1h+sxjj+vqpE8hmYlRkm+rgLCoHzRn8Q+ZLduqDEfCPcUgoq7Stra928SDHfpOZsYsxQm9dlduYM1rJ9yDraErbVr3whPMZgHfaidegbipTzKf6yu82EPyToopOclB3jF8/Jc+sbz5G98+MX61TYRIN//oUp1kkFdcmnkyCV8neCDYJbTwXKp7+mIZCfbQow8vr3j4lcvXvP2ty5c//8Xlad3aeu7pF5ZbN27preIj30VA84Eey72i3yp/4IEHllfp+YxH3vjw8vo3vU7tV8nN3bzIFCGDw7POftRVfG7bMqyreKjvqwwG6qCiYJG/+8/tnNZEVV/OtU9zMgpTQiKpc4jegWb4x3/pMX0d2nP+OorWFZaWhmi1cZRTC6C7VfDAVsyCisaJqTa2NRqR3Z5F2a9CZNER90Q43vomUKwTlBBKZEnNpJFJzoSJG1pohmp3TGdH4ylUxTsYxMGqooeP+E1ubS8u2C87OMiIHDXcYlX8wkc/tdx67vnlui73vq9aOkegIL6kdLCUIsL2WmeL4m0lbS7RolAckOnEF0euLLlkk/t9NWISsqy/+g0PL69+/auXo9tHelfz1nL7pn6SWe+q8S4niXagDw1fu35Vb2ffv9z3wHVtm/Q9JQqa9+365klvJySXR1n90bHe/8o/R0E67AO6ZY8f8Bdt/MJSvMKuGjvajLqOfF3YujAJFZ+hoaNSaeY2Iwuc+khvpHzwF34pY2JsnUzQ3AXDNoHgc1YW2CtIk8jmEDRyrTutvM1QDkQFAi1xJVTLW8eC9BZyOCO4E9rhgbftdMDUJyhUoIwLkY1XczPBmxk7oAtP0sPdwHzmPulJvnXy9NgvAlFueRJubpSUSD7idVMrxRd0iX/H93ybf2GJQcuwRteqYbNFHMv4+INM2Ue6oYIU54UUX4LI3tS+xQILcqITBwny6kkiY5pWVyxI4u4sV5W01+6/vjyCAPgdO/1en682wKRLen3rbWwZSPkMIFcB6xgpxxTUJDSDmCVXJLaMicUHLhwptR0J1xhm1WKQXGalOdAPQXxGBbKINzG0BNOiQ0uNthuf/9QXlk9/7LP+rOiQAT/aCKr/pUOwJF7kSJgK7Uh2VydPsupsYgBiHzTw0YjMQCMtiC1OO5H4BU/MKJKDjC4ricLtjACzGkzC+hbNCD7McWKWAxcBiHACwaDqCbqzI/+4/Jn2y3wTjoMkS1icoiXyOHdhVX7sAx9ejvUtOSOoRmI8jZl67aJzo6DARcFR24e0Mp6+o8BgcwDzARy7c6IdPlF3EgjmNyr0IooXUjz7wReuY/Opvr2UW3N8vS/PR/CHACaK5SIP0WgUfXTLaONjV1SrLTx0RAzVfiOEdskoE0Onziofb1C7ymBy8SIUma5FYXoL2Vl+8f0fWm7phXh+lJ4gaszBqWzUGCI0vD7jAGUr8M4ju1VCQjWdZSPJowOKjHFyZiXCjpR4ZKsIp0pwTuistEXpqpWuAsIQ+Cb9RKNmZMscZ/aKI5HZXpxyB+OIL7rmq5zy4oZHrqHECf4uK3xh3xOffnx54pOf0Qqie9JtIvRuc+LogJYUgXA+f6EgAFAGQ3IocBxiTcow8OEnAZsXUHihL7yA5lc3eNFrkFcd4HUI6bGmDa0F0JEutQ2TL4iFLjxoziToM2xe6dWIHmhif2QIjwxkqmFZ6ECmavhXGdHTMGquPE8++dTyoV/4iK5ajEYnMi2Y/S8NVTNc8ImZHFZTJ1PSWov5JubGwGADIgNwyxrGNu1cW5EA8Epra3RCdwf6TsSaLEAAq0SC8zQAneVwoxWILPgCGMbejyCea5U6ViLf0U986dBv1/Vn1LxKFb+l066+WhsF6fyUwcfe/4uSxTPSTRiHTDz4GdKpFIlXFrPpJJh11jlpi706YnnaInJySZx3xe4rYrqcoMW0ypo1iQsuGG8/88AQesZBn45KdKWNEusRzglrDskqPcUinFJbApBBAs08TlgBsvpncthG6OQ8W6Y81KQ2+qWDv9ZnqAL9Qa3OT+kNFf+wD3rKRCroXaSHeNLDjoybGh4XAJeUWdAW2hw1pr2X3iKRolXAqiGt7teLwu5GBHKbzCJkefr0aKUHtSFisFMABGFfea77yRdn2id7iRCVWcJbdosyK0BLNTuEpgW6YqDlx4Ye/8cfXz79gX+yfP13vbtu4Zk4rBhBlwPWrWK04JEqIhKjaF1xEta/qKrVyZQitr3Npw57WJIBiqxbua6wKhJz6FVpP0cn94rVVZ+7JYKBnApJH1nIVbHu4lc3e2GxVeDQeVbZRBXeUmrliSyGOK1rcLLErOqRZ1NUk9R8lcXnP/OF5e/9rfc5mTthV44yerIf3Um0BiYioUw70SneuWoW1dhiWeAJ4igDGv8bB7jbpg2dftRCF0yWO/+vzJGeQYtsTV2hJwqDmbH8Uil7YW65UUumdTHAXRhKimNrIXGAAayu8TWkAt6rCdCF9qIf+dmf1z3pt+vBoavS4xQoXhS0wBU0Wg5c0yAfgWAlA5z6SQXVAtkEjSorrZOxyNnD+o14swkoGmihsY1Iljwss0S1CXE/O8IqMoXGOIEEszHcZnbpW3gS4rJvdJIkEJ3LpliPDSmWBQ6e4o/0IgA8jIBA9mlmve+nfm658fxNJ7fpm8kyECjSwUdbx6ggUiyAFWm3obm0IMuyi+lSIgFFF+kzQSkfoDwZpMmpBOTa5YKCFo6IOiSQH+Ihac/0xseZfhfjRPdbT47uaCugQ/ti34LjwRpdS5NoDDSDnMmgBv9ymT/R6A/pOXVDEOjoqkDP0YVX4E9//onlE//ggwp6D19jqSGGiap9Al6lQLEh+iEFDMyNtLxqsS0ARpVLPTS9nTCHfGUC1OUcNIeEWoca2RaoR0P/ettIRyKgpuiFM1/kZQsAQlp90OaFZ2jdCUPxATc0NiMPwdanlg0IL5j+ywgILTxf4/apj3xi+bBu1RFjyrgz8WLhnAZmHTEYY0uE+PySJ+KfYqs3xntgpKuvUA2LzjZOUCWd3gLiDa7zvWPtb/f8NVOVZMLDUCrUY0irVMCY4ewrh/kQI19HvhkU3FoYZCA2BBq3V7yRAyaqMbGQGUvCfb589Gd/YXnDO9+2vPK1D3uiNdbSRmdT/6RpmOx7v6WTpADhBFUHP7yy0hacuzAYTaVb47bfCV90rKxOFuUD94sdP+xGLhV0arJlYVtReeZ70GNqxggRhA0GPtzbJbapVwzBpcNo2Gh4bTPa4KWGRfUqShCsVRH49q1by3v/xs8sd3krvxaKwoZbhCurGPiXDnyaEEhzCTgSaL9Usa2eHKGc3DWbUaV8tUFqO7btlxKabdWZB0eXmzNuOfm2U24zneryfqan3s7O86tS3IrygUacsbpVhRdi26TQ2YpyQ7Akh2jBx+6uQiSCgZLsOZmLYDByK4lHSj/8d96nKwZvk5fAEP7yznHFPKsUfIp/Xj3pySYnr+Fq4z+Hguo/raSBiVaxZNVjBezVloEPHVsYtYWHnziyVLBio5W2a8sHPckQxjKpJZDjVAcf1Mof9Jp6dYS25XGbb/PwhJJ8rnT/8L3/cPn0Rz+jvTObqRoJx9WGS/4aHZpOZigxtovZsgiGPryxoIk26wxdZMuUSwv+uGwTTPSVAqea2jt8nNeXpf+7tjMP9uS66vt9+5t91Yxk7Yu1jWRb3gAvmMVxHEPKMZWFsKRISGUFQkEKUmUXhEAKikpRKYqqUIQ4yR+BBEwKcGGCZUs2GAlLlhdZljzaRtJII82MNPv61nw/33NOd/9+71kLIfe97nvv2e+5p2/fvt2/7mBLhzAcicEXSAgcOAo55XjzurGMErx/SJukQ5NsrjOSG+a9zRvZdfM5GW0+iMfSsD1MY556cH878GUtL+li5tWnka4xW6gK+wwIR6gBskXI2MIvDmo1voKFgCWxJ6giuKIObQQawR5ERRfBlH7EmUxZlDM/jydCklcMoT8CG30hq0P44IA3VkQSboskVylNXNsW4fDdwScOtns+fa8D3l2JkUoVrOMeizZBgI2RnLOj8ywEXGGTaE0mivKfSGMQk7byf9F72jUqra+VEcon2iJRyJQubShjGGFB1Ujbw03IHTUWj33eC1yNyIxY9I+DUvmIdQJ28zJwg1RNj6td0SHWyV5yiQaXHgh4xcGDd93TThw6HGvTybFu5t4JLaWrp4vTf9cZIwSqxL87CP8TzP5XhT+CjAtHQb3RfupRiQMBr3jJTD4IVFBTJkAZPZHLkiYw16G1zNABnc8KIqjluzigoIpDjIMIPTEax9nAclOSUEohlQemeFrw7j+8u508dsrrzvSvAzh1F23kwd3tEePUdZZqBZSULBYkiSOjkU7BG/2dvpLuYaoBcgjr1BhYshoj9KreIMLpvhfSBxPUgRvdGxw4eJOBjoSOeQzSFPZuFOVOelcQcJhSRqGjvQQwRAWtXBB1BhcyJ48ca1/65J+1Zf1Mi4Owp0jhg0C2HAQCK28XGZz6jxDlYO27xqXsAHxN6xxI+FFbhDKBSSUDW0VGawehHBOnTXCEV6SYGpjFgmDvgjYpCU5GHPKwjTx4nKsMD76nTil0QB0HBLguyBMLtZrS7r3zc+3xh5+MO4KwC45vPD91HapXk9ahK1AYtlZIwkf7GOAoQ4mxgC5ORqDuO7HFlAOURWiX9MGrvdnYeYMgygTxkBaGnsShDGgkgV+bAmpe7Upm5IYmLIK7pw5beFbi4MOPt4c+8xdhq/ZBM6apO+rF56gco1JVGKWA090ujZFBFHGrqQHB6w1euJlyBB5mIF2gEdSaVgRvjJyhT0Rw95WkSUEWEiOXg9LUcAAL/RxIlMmtDx7zaSeYJ//QDGzSmznbQ3qm+/N3f0FTHXxLQ2Oj5ZTCeiRGzaDajYFcZdfBRyrmKqlRET5JaMsrJuzT1k1Nk2WMU1OOiYmFXpHQOKIS1eQYgkHjwPFUwksp9djkTP5GRsWiHsoJ6ghmpIuHjhjosj2Wk/wiZonwkXsfaAe++JC/ZTdiVzVgBJiVEXusTholz390J7IHjJQrKiiq7lM7gVrBKt4YmYMRWdS9icG3ySWDi0LG0mUuJlNFtFV6xcoW0w57IZTBJ9oKbAevIfgoSHwxav6Qb5nIh5H5iDZeTv/MY0+1uz7+GU85+p9XQcTWZ1FhX/1FuTxEuZL47KySUXnhhR73t1DEniWn2p56tOTIkPw1ZBUGJl9d4sYKLy2zUAJp2P9mZgc+81JT04yqD/OeVCVkIkJ5FIoSqFIfva7aJx1YjR3DYwdvPBomaC7qx5xfvvPP2vy2ze3yG6/T7fa4NAi6Af1IA3t47yoU9NLjNcKxODlElJ1MG5jbE4DuHOU8CooaAhIN/EihEylGAhJYRHLYwOcmKEVNmiyXPGTRbqSQ4zOCwzINB+Sar2qwzc0MkPiQSkXBrB8Z8IOET33sTv1W8CXNm7mgTsJOO5C1MBE6+foKdBkbUIvpdAmPDUWCPOy3XIumvWVXyRJEoPKtxQ52XoceQ4aVkg3jxOQCk0W9QUSp1+yqd0Ed9cJDCvPLpcTTII8iyi1qnE10gHowhvVKQwz12EyXPKhPNRTVlsl2+viJ9sDH72pH9ZOtad0mX5skZyC/L8vKVAua54iRTTuDXFcFjpDe0o6BLkreGA2j7qBKuz0VMMDdaSh+YUUDVi7iY4VCc3NBODhIyWI8nDVqo6cTYhmxhMfozxPWhEodgiEHm3gsVMudL51ud37sk+3ZA8/lV3hpeymkfdo0ivONc+4lcCWkJxi0FIkk8BwA2viOzoRekM/GU8jK/W2dCb6xo02/cpkUbLLpa2gTs+JQ3vRGVZUnk0ZM0X7tCXcq4WeJXCfVmX+Iiv7BLtLKIpYs0nHhPEkcRonVFXGwvJp9x+FDNJ0vRlcHAooOleXTARoObUUVxf60FTbXAWCzdVF47PCRdt/H72zf/D3vbztfd6k6ZmykRmQlB6kqVoGdkklZxXBD6Y8AH7HFTIQliYDp7WR6wT+fbTZYXufQhZpOCX8jOw54cj9nwbRFZx90I2N4JRL+sQQHa3VuXL4iIRJS0UlHOwZVh4ZpxtmT5zQyf7I9+cgT0WRYym6bo4NB9yFmN25s1950Vdu0bYt4J7WatNiee/yZdlwX4FPT2c7iyzYCZck28hioLJ726C/6DUtov+jQ551aqsbFBIn2abMtqQchmQyuivJerjA4bXWCEXrlYtHEyDvOVthXmSM4U1eqwnjUjtdpeKe+CuRswpXgdfNQwurHSwefb/f/wafasUMvqAOGI7Uk2IkpgHJXD+l1gIROYAEnJHF7QSInDGPDPmixv0bzbg6sPmLk5S9GYEbbkBAShVfV9PSnInFV35uAhudk4IkUbSQAwHHtsCTG0oMMj94qxJ/qADUynz19rt31e3e2/V/5ugbgOKgczIzCqzHqsmS4ace2doderDMzM98OPf5se3b/0/5Z2U3f9IZ2pX4DubyELbRZf9nXEb6yrXwZZoZLEgbIZzzxxnM94vIoz2ezGbXndKd6XrD68jB6CPBM9pfKg/hKlxtmlROrFzlkYspRjEMG+BOO+FeTih5GbiuTOliVUkc5BIoKJFCx9Vwlo4f0JSvwDl2EHaNB849q7/v9O/VOD51au6AWooYveCjbROSJM2/9A8R/3qBzAlBlU/SVkRJEwU/OejGrITz4wzUZMrvgViVGJ+VwUVewMTqLOqYaCm4CEBmMuDGdQDIHGHYHXwR46CDA46AQhVYzzulho7s0Mj+ipxR5mF8f4BMBXc/BTh5yNCdpt7/rze3Yc4fboSee0S9wNre5TRva4acPtce/+HC79o2vbzv27IqDJJdI8TfJHswpSgQscit4w14ZXJpUCD4uh6D3qC39kw7ueR2DG1QmwCWH9qSS4bAWXhMCpyJZvx0R9STfBO8VwdilCA6TWyJ2hCGpoqN0ocNFpwUNamFOASrV6RJJsLgj6xQWggQDW85Wbtml20RjO+FSP04mkHhBzX1/cGd7/rEDo3PqEV2ICbn2S29myg/bjTMk6nGs9sQJTVklT/5LXRGACjjqGdgZtjnaph5JQBdBSQADZedb5QpG5tvAGLcZv9hIwEKHclXgn9ArxU6/eKrd9Tt/3PY/8HU9VKbzieav4Vd8SwpbOWh2X76nzczNtse//Kh+ALyzXbOPZ2V2tBvfdpsvJA9rcLj2Nt7zx+w/UvQtNXl90P80M5tqdcQlTI555dWdHtRwph0aMhzczL8n9WntSQX2lL6koGA3CQ2tNChjgY5TRmhNOdAmDel7k0Ngol7XiMGJNW3tTK+dpoKZCC1VrNglw6MRQVQd3vsCuLpmKCNtC/sDAT5oqCcstZIx98PZL2nacf/HP90OfOVh3eZlJABbkrJxZICdSl4PKbD9U+jsoGRaP0sjCTCCLZbsGHtVB+YCOI/HGZxCkKQHeNwKZ1wKxcAc1HJyBTSzAEZ/RnZgpCm9OfWoXuH1qf/5ifboVx/3CM/FWlzM1UUdjynQ95o7K9h36TVkx59/sV04f77NbJjXdGalHT96rF165es0Ys60wwdeaFv1S3eem7aBbl/FDvEjG2tLewnymJaBx2nqF+Wx8agEZS22GTaUEXb5Q67TcxqQNuoAndMBgQwSHun/omMnLnK4XsAGCIbJNQ4JCkEwRI+WE++jcgQj59PGEp10VpdiPecb4RlWxCie7kArxiFJlTucDRYf//F3Uj8p+uIff6ZdOHm6vV6vquWHAiuKgpryMN0JE82kNkf4WAjyha+zSvgjlXaG9UZUU4OtauoEm0XnIh752tQ2fONNqrEinoEWUP9e2jM0RmvoQHQjYUavfzQLSqOsH+VT8D310BPtvj/+bDt88IiCXXo0X0WrjyRLsTC4DMcXvCRyUb8owueQbt25ve37ljvaM48e0Nx5wY8Ne1AQDySWZwnDHS1Dtggqd5GdUmZGdYCiN6CnySoHAQcdqzTMtVcm9KaAFWbKaAptljsxdV6HRtMr8oViyFAlEoFA0r7soAXrJcELU9y9HDHoHMMVbtAUBQ5GJ1A6CMFB0fNm3Rl8hVfJDCUrUGFFwHrKxMmGMydOt69+9vPttF6FsO/b3q4r+B1tic5TqsAe6i6LbZ/EdhYMhXe2WYho4OoJqhZxr5rNA69NFY/S2X4eN3UKIheJTxLNBWubVBjqsV2BVJ/L11pu+9pfPNC+/Jkv5quIdVZioooc78WfcksqOT49oXXpa/RILhomZ7RixIsyT5xqW/VyHJ6y3HnZHr3BSr8J1YHEHVpMLpnVh8iOOTTKGE1ltYjCTqjdimSMei+FYxL6UbhrtlklTT2mpjS3XpnSAaag9m9TUSrcyuJCjNCdWRhBksuEH+mcTlFQ1N4jV7QmQdZsGUUTwhI+oPXIWIZ2xDgXIA2nKTGqdeiuAC5kDu0Eajay1EVG+bxuvjz2wEPt1Esn2m3v+ea299qr5ECWjepELYme5PX1EBZ62Ns0K0FRwIMGHIqA98kU+E6g7MooizbMU/tExAW0WXO+Bq5bohRtaOIEHQoI6kpMS6Y1DTij4HtQj4E+pou/86fOC1pTrKIkD73ojBR1LpyPPPNCu/72G9oNb7xRUzW9DerY6XZEK0bX3XaD3j+itz0J9/C9X5PdBCoGkvXtQJ7tFjzaZgi7NXUDA5M8yIn20VdhX29rxIR0uvlcPNI2nWkbi3R63TLGrDaN0JMr530E2wKos6VjnVPB0RsSJUY3uxsjDCoZ1iwIwUFZW/ybih1GW20HMVS75M1sBD1SGRPYKRgwDpTQhmW9hen5J55S559sN739Te26N9/eZvVTrrjQoQVs8Kds8eMKdj4AhR8NXNHDIvoKQDySQBCDRND2OLP1u/SfOlUknL188MDtXwSgIZbyBgI1JfaaRXtu/1Pty5+9X7+MP+RvwsRpWjyWNeSosqRhSibKSwtL7Wuff6i9/s23tDMnT7UXD77QtuzYynDsqcezjx1sR587Ip3MwXW4DPhDTAB6uUVAI4flpO4IaRk0MaK7pR0u2tDzBy/6+eNO5/TsknLd4FlZvTDdlibOlaokNWGMAGXgOMVQKCE7jq+6e6vDFhRb4wgsjZWrw4UcxKCa2Tsj2lhSgme0BqyHeK6KvBIPlrqOsZNHjuvR03vbi7pwuuUdb227dOETKwmsLUAYWTmu7AgbAhdtwK2RugDsCoIn0jb0u6EAl8sfyGeqEXrScubA+lvlDia5/si5jX1R79T7qh4y2q/XDpx+6aSmBuoN2ig5cKO+bB7qCBjYjko8E+344eNt/32P6AJxt29MoYcbK49/ZX879vwx9Y3mssRdl5BRydqkTxam6WBiRB/SVHmQp5HYXiliYSAoEaYwnUr6n5rZoIvgeRXaWUbosygciDHRN3puuZSRh+AhZD3lobR3HMEM55CWslyXRuCQ/BmqYTincENtfTn4o16yUlhP1JWQhbMunr+gd+Y9quB+SWus+9r1eqXtnNZeuVs2TBHMafGYLaElgiwcgu3QEgok7MkUgABhxABVJB6ZMyBCkjAi9bqCApsZEaMSB9+zjxxoX7vnSx6VL57Xqx0gTUdhUSX6l2lVogQeRmQZhVzoVttJHRjndCNmeiZG4uXFFT97Di6+rluSK0eGrO1E9X1ZFOvlWNizZKk6m5zUC436OnvHr3yiU4YCuk1fDNezz45BzXCUWUdIgfrZZhgQsmhedkdZXI5WPUbOkgABzqjmUdfmrHDw0LaiCZIgQk90H9SkV+GDpNMURKsdJ154sX3t5OfbC08+rdPt7e3ym69rU1qP5edolqcDsILagNyFvjhNhqVDLOXwyRqoidM/40jzVEsSKTEsyU1xQaTz/MnDx9r++7/annr4Cc+b/Toy5pRyUgQ0I2TJqHwYxKVUnhM6Yody719+PKF3Z0YSkf/sWORVu0J2+JtyyIOp4pGyk2UEZ0kI7iLo6Yre8sbQVR3y0uYpDr62oilHW1yp9VmvRtjW3uBoZN/QErg2amiyHOmnxlQeY3FzbQWNDoeHI6oTOsl2HjXIw5LeUT0kOihFjukzNLmjHHQFR3omQBrBGK1f0E+R+KbLQb1D7zrNI/dce4WXsphfdwu8tNJHFwEZNnTeckECkUnZk0zaWhSA8RMpDpKo9XgwfYBRwzxR6Yef57RS8/SDj2lNfb/Xh5kKkFhzD0eFZBsgH1cNGnxdcqn3qfetD4Jksl2dgCh0MA5wOlhgWuH5DQJV77R2vL2mamXlwRKE8pLYx5jGqh0aAcKVHAJ6xmvjPD7aJpdm9GSUiUXBgT2U476LyOstC3kjdSpuZCobEZKU4VAZbnk9YXQ4jk3NQwPKcsOSx3R5sZmywm6IMuAolRwKoTwtGc/QrdO4xJ/RnPS8piEvHjzU9t5wpaYit7bd3FiQw/hBbnQ6grEl9j7ouxExoZ3KoKMZPsjNFTuklJyAjI6iLMMxDTh36pSmF0+2p/SSnWPPH9WjsnqJj6Yc9Rzz8IAJOXghpFfdOTboLy0yaFjmwB4C+8Es3ZcXp4gesd0NAxLQ0LFOgIb00X2wyDcqlAiMSvgocdaKp+zVwb55fpaf9ug1BpNTixs3zuoHDCy8K7xHhBF864gcAHFP55QsrHu0jYkpEeG0agntCIm+kLBuCXXOTg5X5qr2kYfgzqeqlmwwHCRuUuZB3e+7gyhBptdC66ljmkd+6Vw7olWDPddc0a6+VUtX17xO3y7Uwr4flEC7JKsj6DpS6A0nJDbhqgXY9dj1gH7QAKbTp1YVCC5GZF4j/LTel3FMd/Aunr2oQNbZgumFaDoJKA4hnfzAhV0dULJ9XI+Di6AEJj6O0fTz0MFFz8NFSp24OqgF6AK0aIswmhj+6BhLSOji4jekRu4+UXFIDqY6Gvj2bRslc3JZQ3Nb3KrXwM5oDqI1+SQyuSpr/GQYAsr2QTgb553YPX0ZMWGAxrjo/UE/oFMOR7iDL+qSlIzRnKFfoc1wVaHoyMdGOkEKm8KchQkhF4pwJzZEmc9inHzxmN5LfbodfuLptuOKve3KG69ve/VVrI3bN5ljZTE8YCmlRBWKwAwawK246q64uSbmN5I8hHFS055n9z/ZDj36VDuhVYcLepEPqxdcuscdv2QcZm5MeKMH920LmBSn33uaQakzOGBRxdgK6p7W/VdBUOBSN56P4ZFWPi6Ucx3E9qb5tXMHh7AwO2zp+yq4Gai36XPSunLWlEMvat66da7N6d7/Eh8of6VkySU4mjoMahtLV0e0pcZqYflzwG/UwGni6LF9yVDa6G5Fr3BDtCAkj+wuURlMfY0Ti3j6Ph0GvogTge0VpkhdUmAzYp85daYdPfCsnmfY0S69/sp22Q36pIRedDOtC0g/7cboiU1uOwVEhl0jQyOgpIkbBFpxOXveXwJ47tGn9U2Z59uZ46fawgU+78a6NBtM4wGLBlLq6PIeWu0IyNp9cXaYIUDlqo74taDl/yJKIY6BXGLs5GaBZuOj8Esweq9diKONASerHkpvBqYCH5kSyJR5m77Aq2cadKdwaurC1s3zbeuW+XbmrN4Mqheo5fGYJohHTq2OiTuDKA8VHhmzGPJVoZ42ARsUJUvSh4AOK6AQIWog0Piox0VYCh+RgZbRBLpzTKJCtyy3V63OmBA10B3MnUD7QzBeAXz21KI/YPTSoSPtgN4LsvOyve3Sa69su6+6tG3ZtUProSypaaDVSGsf+Rxf9kuk5HhurAIrCcePHG6Hn3xGS2/PeW2cn5ItapksDjyNyaPO6mzqC2G9BfdAlyJ4Cj9KkV4UsMe748JUEw+DrhMNfdEQbSp38cJZEpxILNVnzQF96TISiRQqkpCiuv9DAevi4QdolVTJrlOF/oJutc3NTbXd+giT1jcU0MvtwuZNc23X9s3t4Av6nsZqXiAiYJ1kVTYojLHMIR0BO6yPlfs5cyGCurjKzBCSkjonhrfWygcinLK8VLRZRWc/Co0D+qDGP9KK00xogpBj5dBKZAqhjALs5wBfuHBBy1oL+rLAKb2z+hl9KmNz26ZnhfdceWnbqW3r7t16FFNPhym6+UMPsha1mnJKz0wcUQBzU+eknmY7rzXfBa1Y8AgnOli1wB9WiVqVSdgf8KALeJVNMrrrBYSErjFwCpn17qDBEXXhNyqpp8UOkYVFFEoJ8hThRgAj2ukNJevB8kQrN5cBgtdUV/WAWwicTkPaggUinjgkfnfu2MSHYbRsN9X2a+Z29qrX7d70xYcOalka9lGBI0JUsYJxYFcXb9fIDtgVIoi6al+gMVarBlJW0LDqVdZYpysCmg5WCtBD2AdAkA3qFmwJojdWPBGwlmJe4D3NcOWgRvTSZx7MkF7WgM+f1QdCtZ3QT5QO6cm0eV2TbN9zSdt9xZ62be8uPdyzw6P6Ya1zv6gXTZ588YQf8uE91zy2GcGu533d8QqEMgNFSmW+z1A02c+blL0AIvWlgii3b8iHMMoBCJ2JG9KAH9QpDs2ibHO7SUH624Sy1HrjotHSWXpMNTFSKNwFAOofzFhgEWS+Dix0godT9xHk/727N7YtG+f0W7upI1wUPqdz5NnXX3vpJj+oo18xhGmd+nQ0QhQEBrOr5g3LqCk49Ouldaw0Wc/nkdGSJLsODrUkOIf8NiaUDIohTnTVeo2Slg5NygkmRrxsUw3tQtRoDE2UzR0s4lgvRXAvK7CX2gVNG04paJ974kCbm5/R91c2+lMa5zS+rSp6AAAdBklEQVQH54XvTEdIzEsnJ9UFqlqP7VVlxEYRmlx6R1RHgISkRFV7LX2wK77Ch7ISPCBUsaNBJoxoCAFGYR4cuQsaAAkqcuH7pxgDWahOR/IAR14vV3UTGyIEwqCJMxTklPhn4NFgrEWNyeMCP0JA67Gs1eP7br16D58ZGxEk5MgRrHpopUCyKcpRnGWKL5PKX5CU7AG3oDFihYhqgM0PUOnpRgZxqFF2ngQxMsSSH6MELNTTKDJt9Kd5smP9RYHBiJ2KxjJ7dAwWcgDWiF6quJDkywUXzzY/Y2F8IrHHW3yzCUcM5A6HhHF4+TvIGVzqeEfG+hYiPuSUjdAGJOUP9AOxlkSFbVR6WnnbkyJbIXDQ+/wRho3LSGjZkRySwbQkJJe6JE11A6iLZbeoonM9nbvluj2ybvmEphfHCWhN3iY+d8dt19y0RVeKFxdivldKOwVV6LzmZgiKpioX0cvlZaQ6QAHlRgrUSwGuOk42acl2xYIDIqdyGuPn8lqT5QmwKc/hRCc4v7imM+JQoAPoBlkKjVKt4vJTLQe4Rmh/6EensHhxe/yOz8RWmLYaELsuQAYwfBH2AwybzY5ZgoTtBHQOHh1v0HZV8w5h0h+nR5OkSW5j8ax9lLcwkfcBNYAPgjn8NcBlMcIobVHmVSCZz0y/2gYp7c4mm9OiC6ZpUt8aSn3NxAWBqeOpQlJE17lSZnOH8C23Xy1pE58TYmFajVS/rN5/7ZW7f/gafW/v4SeORKAM9VmJhJN7SChF5KRocpQHe8ug8wYwWRt1gPAlktNJ0hd1hzMgdHKK5lY9qwk8pEMgExx1AGCe+STL1qX4CCZ1gAOJAM/kmwMQ0zkc3+JScHMDgwBnjra8qCcpNE3gZ052QTaoOyDhcm+WTARkWRkmqHXaAGok40EaoJYDDCxUbNSCbijEmECbzsFr6sFO8vDD0K4OmzZ39WEhcWFB2YA1UbbM1I2lvfMkRNVERXO6GgpGkaZDV/mmYxRpNTnZQsw4Qa8r/DnRdm7d0G65/lJG5ftnJ6ZZ0nD67NzMxLm3vum6jQ8+eqjNKliGCbF8+zrElxIoKBurbAgPcDmkOPuWRDgZX2w5cpbUUJajHSOubvzwEyEeRPfaLS+1FlHp6C/yBNd/hAnSSLp4G3OkzkOBqj0HlGGybUpleWZSVyv8pEcrQQ5s3sZEcMfTeKKWzD6Qq5ckcFC0+DBJRQ487shW+8HGucIHpIllrQ+usqeA5AObpZtaqbItVccuU3eKR2iFCtspKCEnJENftvW81qGqZQZhVuCLc5+twcck+xI5ZZ2BoSQMA+AUHLJXqytMQUoX8rjyKXXB3POAX9Rgc/O1l7Q9OzecmWkzfwbW1j/8sF4/2Va/+L5ve5NWPoadFAI03jgNzUuQsvWhjJRxDuopw6jexIG1QyJL9ICnkYwfa87rkU4urGZ1A4NnKvhtGQ0aSBK/6nSygVYuUG9bnA6Lo/IRtVlJ3o5VMnVGmJ7l4g5bNrR5/bTf682y1AHd0SbvuFiU6z+W4whq3I4NsbFnVA5u7dM8zzCKrIAD2dBHm5Ohk5hEPTivMQTAQRl4oGuLJbc60xFgsknIbrMu5OL3pCN8RMO1F1AOxLDHYZV6RJD94lZD67podQtfoxMC9K9BtOAIVUqpITtxHsy49S8ebjq9+23Xt7nJqcMifwIej9D79u1bUMf8wbvfdtO7Lr9sRzv04ummuQh4J0oE9SgEdwLroQbkLrDBQ38OxJlihG+IFDEBy903gshTCrW5j030uSsz11E8YgJuW0chUMnuaYcWCpntCDwHNZ0DPJPLOlPogGKbntOdVY3WS1o/XlzQHVbLjjNKcJSdWZOwum1doVs6bQkmm1R7/2sHYsSIXhYywocmKs6OPmT1/F09RKQuKmorBxgEqTJJRlSHrpASv1Eck4idgMhkkt8AVfYnKdWOqLPfwIAnXTW52MMPIjEgSJn+bd4w0977jltQeLegftiV3s+08Ilduzae+7Z33qoOGr4+K9Cpq4j7HMQQWda4gYFgOlDJR6dbXRDsEV43FcDNekTepFxv0mF6IVhcDIWiEF8KAwZ7n6gUvodSCt6CBe9aWoJ5fVrsKzkcdLMsyWnE3qDnCJgSfSM7Yo7vyQtWZHsIIsnzP+ESZTJSjYxRG91Hc5OwGCyrYKLPOpABVGVqslWj3KrOgKs8CEUUuG3CCt1tgRBH2OrHWDUy9gSDsmVIDvJrxK7RGK0Syp8v5C0OOki1Y/rIAI0M6iTjIjcMo5IPObwx6rYb97abrt61vHxx6X9Lvt2CiEyzj6mJ9/69D76zzWv0YUQup5JbgylToYTyF4eNET1WYDDV9uKtRhmZLNYhwmk9/rdhyyZPMTylcOt6ueuXaMNw1C3bYgwMnsDjj9EEoAcO8VEufE8DfwR1jODwc4HKVGjjVn2YXlMRf0EqIk7UGXq+8OS6JGUpG5FKZQSgqlgH40AEhAwL/QNyjC14ll2XSDq3RFs883cuSI1wdJjC/RJiRM8fJ3vw9GGc3qvdDuqiNR6a4IE2ymknIryJELnqZ5uYZQe3ZQU82gGPdFomU8uwRRQue4ri2FhtH/rO29rcTPvC1NzcPVLgJHWRJGBRUn77m++4vr1l31VtQT8mjXBRt+TQMzoCCS5jgiY6ztYiLqtxh43GDNKg6tOmjJ/duKHNaZv0GyvxgARYWUjvBJZgi0slKoddveAeA2GMuNUG6rGB69No23pZ6+uWBJNohxPUURyEcxvn2oatOih5NheB2vxyF711MyJUtMFoNrTXoTfaUugESdreyigJO+IJ06FL8NpMCX+3MQQGf93wKBTQLnAEdDA5+OAHGXIcnCVEFV8LcLBCSySN8foggNdBLbzoTGjZCUSO/yq3QtEKj0xG78pV5qDggv7aS7e297/rZgg+Kj0nVXCCtEtn29QfbZqf/voPf993SIZcPRoZbtfQlTWKxJRAtoqhDxzat1ZG34FaJJvRqLxZ0wsCgAbI9nr3T9FhHD4Z6h2Ww9cmgMiJGg0r6ChNhU7Qhiw6MerjbQbaT5kgqi3ovfcpDBmaW88wDdForY1fS0enozMUlEvxHal8R4SGP4POQaVi5AELBgMNt8+Qoc0P8pggd/KnYQoYTy0cTNHOLJqzC2SCrBAIDKc5pwrKmkxHu4LGZLIg5AgYAMdtbzt6I2AxFmr+vSF4uHn6AV4DkTsx8DFtAzCpL3+ttu/5a29oe7dtfF6AP9LWJSi6pMc7Dsurv/Jd733T6ttuv0Y/a+dip0NngGNJ2lKFABnunVsrVnV0BQONc5I8RPLqADo9vmClxnZ6oNOW9GTrBVkIS9qojO0ZsRC69qAKwsD1TMgiDek7owK17r6XEwdzjta6Fti4dYtWSJg793K69eNUx3PB/Ln6cs3BEcZLVtKRdX5SMQ5i+VLB3OHK7wK4SC7KPgCBmxpEF1xWpzqxFmjk0p/Drae3chngwGNaw8jNsG2eyF32yBtC/dSh5MXd3V6Z9UHCHweCADXnZ95w1Z7N7Xs/cAcqPioLCOou4YMuiVHemvrd7Vs33v1j//gDes5UR3dGU7yMxTNr0xMs7qa+r6IurGwJmj5KA4AsGchck4s+Xiwe4a2FXtNWXVU3qOREXfsA5L4OFuARFmFMSelPwsUG//iG7ODrqLLedTRc9jIUA+mi6+E4v8fTWbMbNvopPEZt/GiPdXKglVwOekb4hJOxjR/EcXCaw3yics4+Njo9LvLiPXERCCWPjnaAQN0zhf0g+8hNuaIm+PIuLL9pdD0F0m5vA/0EH1MEk6hI1TQ5VYgzAHBkBR1NZ7NNzlThgFRbYokO2pibYyIXdz/0wbe0y3dtevDChYXfkHyCsktSOZpEoHviy//+fd+678x3v/eOtsAo7ZTBkn3v0KbjUVLWuGhAcJg26u5M5plaFZjWY5WeG41ymgdZOIQe9R9517sIXF9+MsNoknCSDQgUxU5OT02JM0mhrDt1BAx9uMlGQa1NtTSj+AIeOMPy4otXAWzQBeOMliCT1fz2hwUNhBkTO8uXDkZwH+zO5RuTRw6lS0SOR8UwyjQWA1bBgf2OLjLBJNwbEVJ1yyWWFDwEsuECSn20Cl39ZgdAZ93QB0/ARUkDcuv4C2bbEMZBlwfeUC8oK2NHGXv1QwvdSHnbrZe1v/2dt51TkP/b+fn5gyYY7GTFemn6z7fMT//GT//I32yXX7ZdD9kQvpCG8rUcaTKKB0gblXVfNGlkntFlKT4oLznwBjy9ALcoGlNAgdzBSR/yQ3evOS0wOMo4JDw0VAQBW9K7PKyXIwsPb8kTp6I2LnoLDi7OFMylHWDQ65/lx/ltcbGYz/3FqAzrSOoPrPB3BB7luLsYOjA1SloFYFRWMJQf7RPUqmCfJIszO16l6EqIrL2C2yOsIL2/JEGy+7qQ6OLMnQeCA5+ytpKHF22gcx1OyNAGPnRlHR5viRNN0ZpO9F5lUU4Ebt000378B97Vdm+d+2+qflI0VoWaSjRtTRLhxZNnz/3CbTe/7p7/8JHvbzPSy6+MXynRnaMJRrVDhs5z8aflLbc0yWz0kAGfuM6+ZAGko+ke8oITVLmZuocPRVI2D2jJebmEPS+XQBeNbR/U4aspDj9gxVY3ISON3wtuUFAz1fLo3KnqCiHBVe0KDL8Ud3+UbQhBEURFajCDjgeewIedKSN5Cwa9XxwzBrc+C+vlW6faECN32OCPN8mGuPgM3yDPQamDh0EsymVz2pEB3tuReHkAjbEByymU5PDE7U/+4DvbO2573X0S/DPi1XOMa9O6AQ3Z9u3bj09NTP/Ed33HG0/96D/6Tt1sGXvR/zCaSu4wprBKdYKZ9WVGqR4dpYhNTMgm1DBjShqE4KC1Q91VQR+jSTiic4DwLOkQWKZCf3aWQJmQV9OuAFbf1bHS8RTLmrxslnWlQwqsmc7iNCoeIJUoM5rGsl4G9RBvBu2CMdjSsJAifheCwKNyCgfC4oBbHWjLiXaoiA8IfgRgOrZgI3BvATOeuimC3IO6DlBFZgJSjtsojcpjFM3RFQb0eBuTK1isUwtdOiqHnpFfwbuq5VtyDh4OiAXdkf3Qe65vf/e9t51UGP2EbH4JyeslN289RMIemJud/Mmf+ucfXPyeD7zZL8J2Dyaym0JTl0G1vknIcKFDfM5t2Rhvz6cFXRo2B2qSxi3AVe0Lxo7vGHXpjDWpQJ2coIgpAtOEIcdIxX0wxFZ5qCemGcVHQKR820sH6GkCAesPrPmrn9VRjNTTs7O0GGwIMB1F6v1W2NAT+hyMYsVftbTlKUkSD+21gRXMwlcgW5OjFWAGd2p2P3KW8cHJ04xmhNnl7gZK1sETqE4DGO0ArAcGtBH4TJFSLgcIBwqB6+AdPcA80gt+Ub+v/JZb97QP/9C3r2pJ+Wdb+8p9oWj9/csGtAzVqzqP/NbWTXM/98sf/oHV73jnLfpJfXxjqK6kSyzLUbUkRdPoqjktXXEx5FNTESqPpkPB1ifzdbugKuqeqi9VkIackFcfNWOkrnHYU46eLUvjwV361hB6ykKnxcEwardtMIvarxF4GMgONkYdie5aKiGcijfpN5zkTsYjHxsq8kNSBEV2k4Mmyg4Um6xdRE0Em4I3cIJnIGN7beHP4olcmtPN8Eg+m3hiKhE5ARujay8LmWF/ykGPAGymBY9PsMlygy4NVEYQowp8v/n5duEWFMz7rtzWfulH3t/2bN/waxL2mxMTb61VitA9tkf3K6bV1aNbVlZ2f/ip547+9D/9qV9vf3r/k21+XisVSuquGFmpZIPwz5Sec9i4Rb/ETYNBj6boYhplDwhpdxA1tqpGYCqjZnaOtEDkhCxXc7eCs1S2TNs4lEGoJ7YDRwEHf2N9pQeivlwl7nQS1IXySJfysbk7IASjvnhevyLXixHtN/xACgOyxbI+4Vz/xAM/MIeKaFvUHRTwxj+CiCqLDLFZTvmGGQsdfYi0GCVVSzuCJ8Rgixg6/sDF3oKEUq3wKqoHYehggSpvpbxgDRrIlbDj4sJyu+mKze1XfuID7eYrd9w9NTX9dyT/G041gtPaqvjy+erqsW0rK1t+7sDB4//qRz/y0fbpe76uEVgfdYHNhpQTOJNMav2VmwrqXNrDyJPGmnxQBuGqW0tjVcugtoOM7Z1QXblWDpByonILxaUef9LPpTj1iL78HwbWQWRR3lVAeZQv9kSn5VGToEk9r+1DfEAXbUiGsQzd509faBf0+jH7QYCi73M8DLz3bx8o2B/KnGcAF8zqhvjUX+YxDzdtAuyrpO+mEGhPmAohMuWQeeR1odvZ9x2P+69srH4M2hjMepj9KdILCuY7Xr+j/eK/+Ovtxit2Pqnpx4ck70G4XillU16JLPDq1O36FccvHDp88l9++Jd+u/3OJ76guSDfl0OMTvJqMB2/YetmXc3Puwxn3zjKQKoRjM4AIvACXiZVcAUeLhFrg5cOpl6p4CEJMkaZ0NvjgrpnDBl9HfzQ1mHdAW1AWEFxpKTR2XPB7MBR+4K626dJpeuM3pS/pNfh0ihgtQU9PhqqUiVpwFsGIIhMxy5S4Ab1QnD6J7nfkk9VZJiHcjUg85AC3kjtMmELReUxiAQ8BoLqKyiiP6rnQ1vQxqgYPbuoN77+jbdf3f7NP/jWdtklm+7W8sZH9FXgz8se3X175RR2vjJdR0FQq/KzL504/eO//t8/2X71v36qnTq/pDcvxSl+SnNmvkDq06OaSiB0zrEUnFLN6h0YzSlzxnk69Smr6Hp4lMKBONal7Ixxqh4ccrCvAnbU1r5jox1rJAVA/IzOHvEM6e0bl1fosDQO6GXdvDrz0ikvjXZzz1KlKUdMB8QhsV7jFs42u75WV6dTdvVYMRHI8OjPwZeOiNE4KANkojAVAMYq+JkKwE9VBvDfpdCZB4rZAzmkgbdLkGIEB5V+16mFjLZpbrL9w/ff3n7wA7ev6F11v6aHh39RVC9K9trnmTtBo4WhilHMy9RWV48rqLd+76nT537mz+9/8rJ/9x9/t33pkWe9zswnDHgw3x020poQOAoqh8sMBznm2F3usOToYO4KCVh7kARl7ZGAr7qOLYRy9HtNG1WZerrQXfDQRy0DfsCTgtTFwilQJqe1xt7hoxBt7YBDsWkIOG3q3Iv6bPEFvXCGZSqndJTn4SKY9EdBwTCNk988uoYYywiuaHPyWnOWzWNbRSgEnkd2aBsEZ/GSW4Ayw6jnNtSFuOQxQ/JQDnAJgTD9m/Lg4/7GgkblN169vf3Y972jveXGSw5v2jjzEf1W6WPC6671a0ud+tfGRlCs6nGydpvup//8oaPH3/eff+uu9j/+8D79bGBGga0FdRnbNzSkj9dLZ8BpbG9OOKOjUMFhqjznfRn4Q56iJkem3YdIbelKFenCmh5BGbRRokzbhjA4e7uKzlDAKkzqM2pamzRqpI1mS961IkIUfpJNvErh7FF9UoKPxhOshidJF7wBVzQHQvvSV7kbABwKGoOclOUzV5aDfhB0ZoBPBYkvftuGrKEN7gOA49MI8SVdCIBGCTuUWO4jUeM+HasYu7fPtr//7bdonfnGpUt3bv79ubnZXxX6C7LvPLSvNYWm18qV9Apq1p12rqwsfv+p0wv/+rGnj17+X37vT9un7n2knTq37DeaTrPWOJY65yd8vF7k4YcKKEztyzFtod7LLwrmzwQII7nOZs69riECOogHbXz2ZUlJShgVoa00ak/BB65ScWBJTjdwBX1nJSUKSPTgAOJidnJJhW/x3IV27vhZjZw5CsNNcJkIObFBG/ojWDvRQRixlCN9d3EnXL2pKMgymIuHQMRJpc9THaooRy//7HILaOzpAoGHieBNceETkMDkZ+bJO3Qb+71vvap93/ve2K6+ZOP++bmZn5+9ePFP2pYtJ9S+Vz3FGOq0inHAX6auYNikNwzeoAXCf3b63Pkf2P/k0c3/6xP3tbvve7QdPnbWvwsksOPica0GB8EYOPxcYQMSj2Vw0csqhw9jT0Au86tsv1dDT1V3AVqe7mWVPkaTSQX3tC7opvjKrGwsHBpDX89nkAwzpKZIWmye0oWxO9oE2tUoVXXyDJwClVUESX8B29o5fcp4QVf5cVMjqL1GC51khBjaXyIlCXiQxl7tcCAK6CkLJEnRta/sSV5XLaT0mMl8tdKDCAYE/isFnxlN29lS8kVIV/BgEW9RvWzX5vaeO65of+vdt7Rr9m45s2nD3G+uLJ/9T3NzW56RbfURjBL/mvOw5DWzrWVQQNHMbdretLCw8E/Onrv4wSMnzm349D0PtT/53CPt608fbadO6yyiYOQuEC/1rtEjnK1WD5yAhtEqphJKJDo2TOe9yUv6dQ3fSuGlMTFNo1OCkk5wKlYqyVsoaLCFGx3TeniKl7+HoCETfGZml2VE6ZvUuus3kjrBSai6bzqNNsgsbgdqoBGetelzx890B0XNqcH1AV0KzNQ1MU47IWekjeItfxXclmFP6iVQ48k+eqOHQzDCm8EMzH/IyBT2yU61hwGFl08yTu/YPNv2XXdJe+/brmvftO/KtnPT1KmNc3Mf11n2N6enz3xZD1qclLwxZ5fU15b31rw2vm9IrcBmMrlN77C4Va357vNnz3/o3MLS6w8dOdMe+NpT7QsPHWiPHjjcnn/pbDutN9Lz+RL8x8bbjuw8lR1g6fBeGYRqN3Cdz3jdFl9oircfCQbabo7Qp5qgPBTkbMFGB1AgwcuYz8jGjw5m9LvKyWm4A08ndX2HncKQmD9PcUGo5DmqS7kTXQ1mqSUQnSBVS5CL2LfazmoZb5k3WHleBAv2MV+VNIqx076iizOL4CnLgWU2EwueCJ/ZoEs4kgUb0ofspLf4aKsHH9dDJ+3BNeT13BoxOaMn2bZtmG17NBLffNWu9tabL21vuH6vnpCbX5yfmXxgfm7248sXlz89s2HmMbGeki1/6ekFJoyntHwc/P9ez8DepLfO7tCPU96+uLj8ngsXF25bXFp405nzi1uPnzrXnn7uRDvw3NF2UJ9bOKpOPK6bDGe1HnteoxS/aVzQN02W5S2O9LgtLLuwWMG8rNcH8FirHWtzo+QOEjQaxqgWLNEi6oVJiDohOOkofWlKnExfiHpeVTCtbwGCdwxUYIgm6iLTw/sTPL8Bt4DWDH+mCKbQmUY5S4ioBqU80hbPLrQLegG6R1woSq/xA/qU5AsxwElXZ74u3jOQMak7GEwbB4IDunRAU0c8MP1zRsWvnC2YNvK1hzn5ZoPOZps3TLZL9Lz33l1b2hV7t7fLd29uV1yypW3RneJN81OnZiYmvjK/Ye4h3Wz7PxL9eW3cRTqvNr2qdWXRvqbUe+c1sb02YgUI98n1zYCzyjddofL1egvnuy8uLN6wtLqyV6+UvVkxOq0gnlhYWJk4f/HipAIZV+oCQlMKXUQs67smnhcrVnhFF+9liPHh5ZsAtgsvFWK8KViHQZhTSTNGHaqZkZgCWrggjJqfx4DYNCMUJhvZOdCThmwQ+ND5YJC+Vc0348u2QHNEhFY8IxpcCcgonAAMiNmyjL4q9oXyBbLhyT1FHuFTciBrGkY+qy89TMj/01MTq3rD1sos+fT0ig6io7oU+frM5OQZ3Qh5VgH8GV1XPdNmFp5Wn/MA0DnZNPrIpqX/1e7C4r9amS8rTcHNcgBDmgKcn0OzsNqu0rZlqS3NTCzrHHRxSX6Z3D4xPfEGOf56RfIePZuxXb7eou7dqK7Vzx9X58P4V9MEh6dUrEdbOKGdsk5m8gioEVx/iCRRyYBhXEfhQkLgx2GFG+bIeTV0PU9PPW5DSNLkoiemRLWL8AEqDrQLaspZSTqnEfy0DobjGqSPqvseX1pdflBvxjgx3eaWVqeW9OUpXvKycli/FD0mKQw1TCNYdlv6/zUSS/a66f8CMZgjuaIw2GwAAAAASUVORK5CYII=",
    inspira: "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",
    virtua: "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",
  };
  const base64 = iconMap[String(brand || "").toLowerCase()];
  return base64 ? Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)) : null;
}

function contactsIconResponseBytesLegacy() {
  const base64 = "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";
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

function contactsIconResponseBytes() {
  const base64 = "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";
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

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

function formatUniformWeatherWindow(start, end) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  return `${formatter.format(start)} to ${formatter.format(end)}`;
}

async function fetchAnnouncements(env) {
  const object = env.STREETVIEW_CACHE ? await env.STREETVIEW_CACHE.get(ANNOUNCEMENTS_KEY) : null;
  if (!object) {
    return dedupeAnnouncements(DEFAULT_ANNOUNCEMENTS.slice());
  }

  try {
    const payload = await object.json();
    if (!Array.isArray(payload)) {
      return dedupeAnnouncements(DEFAULT_ANNOUNCEMENTS.slice());
    }
    return dedupeAnnouncements(payload.map(normalizeAnnouncementRecord));
  } catch {
    return dedupeAnnouncements(DEFAULT_ANNOUNCEMENTS.slice());
  }
}

async function saveAnnouncements(env, announcements) {
  if (!env.STREETVIEW_CACHE) return;
  const sorted = sortAnnouncementsForStorage(dedupeAnnouncements(announcements.map(normalizeAnnouncementRecord)));
  await env.STREETVIEW_CACHE.put(ANNOUNCEMENTS_KEY, JSON.stringify(sorted, null, 2), {
    httpMetadata: {
      contentType: "application/json; charset=utf-8",
      cacheControl: "no-store",
    },
  });
}

async function saveAnnouncementImageUpload(env, file, { origin, announcementId, nowIso }) {
  if (!env.STREETVIEW_CACHE || !file || typeof file !== "object" || !file.size) return "";

  const contentType = cleanText(file.type || "");
  if (!/^image\/(?:png|jpe?g|gif|webp|avif)$/i.test(contentType)) {
    throw new Error("Announcement image upload must be PNG, JPG, GIF, WebP, or AVIF.");
  }

  const maxBytes = 10 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error("Announcement image upload must be 10 MB or smaller.");
  }

  const extension = getImageExtension(contentType, file.name);
  const stamp = new Date(nowIso).toISOString().replace(/[^0-9]/g, "").slice(0, 14);
  const slug = normalizeKey(announcementId || file.name || crypto.randomUUID()).replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || crypto.randomUUID();
  const key = `${ANNOUNCEMENTS_ASSET_PREFIX}${stamp}-${slug}.${extension}`;
  const buffer = await file.arrayBuffer();

  await env.STREETVIEW_CACHE.put(key, buffer, {
    httpMetadata: {
      contentType,
      cacheControl: "public, max-age=31536000, immutable",
    },
    customMetadata: {
      originalName: cleanText(file.name || ""),
      announcementId: cleanText(announcementId || ""),
      uploadedAt: nowIso,
    },
  });

  return `${origin}/announcements-assets/${encodeURIComponent(key.slice(ANNOUNCEMENTS_ASSET_PREFIX.length))}`;
}

function getImageExtension(contentType, fileName = "") {
  const fromName = String(fileName || "").toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] || "";
  if (["png", "jpg", "jpeg", "gif", "webp", "avif"].includes(fromName)) return fromName === "jpeg" ? "jpg" : fromName;
  if (/png/i.test(contentType)) return "png";
  if (/jpe?g/i.test(contentType)) return "jpg";
  if (/gif/i.test(contentType)) return "gif";
  if (/webp/i.test(contentType)) return "webp";
  if (/avif/i.test(contentType)) return "avif";
  return "img";
}

async function serveAnnouncementAsset(env, assetName) {
  if (!env.STREETVIEW_CACHE) return new Response("Not found", { status: 404 });

  const decodedName = decodeURIComponent(String(assetName || ""));
  if (!decodedName || decodedName.includes("/") || decodedName.includes("..")) {
    return new Response("Not found", { status: 404 });
  }

  const object = await env.STREETVIEW_CACHE.get(`${ANNOUNCEMENTS_ASSET_PREFIX}${decodedName}`);
  if (!object) return new Response("Not found", { status: 404 });

  return new Response(object.body, {
    headers: {
      "Content-Type": object.httpMetadata?.contentType || "application/octet-stream",
      "Cache-Control": object.httpMetadata?.cacheControl || "public, max-age=31536000, immutable",
    },
  });
}

function normalizeAnnouncementRecord(input) {
  return {
    id: String(input.id || crypto.randomUUID()),
    title: cleanText(input.title || "Announcement"),
    summary: cleanText(input.summary || ""),
    body: cleanText(input.body || ""),
    embedUrl: cleanText(input.embedUrl || ""),
    startsAt: cleanText(input.startsAt || ""),
    expiresAt: cleanText(input.expiresAt || ""),
    pinned: Boolean(input.pinned),
    createdAt: cleanText(input.createdAt || ""),
    updatedAt: cleanText(input.updatedAt || ""),
  };
}

function normalizeAnnouncementForm(form, nowIso) {
  return {
    id: String(form.get("id") || crypto.randomUUID()),
    title: cleanText(form.get("title") || "Announcement"),
    summary: cleanText(form.get("summary") || ""),
    body: cleanText(form.get("body") || ""),
    embedUrl: cleanText(form.get("embedUrl") || ""),
    startsAt: normalizeAnnouncementDateInput(form.get("startsAt"), nowIso),
    expiresAt: normalizeAnnouncementDateInput(form.get("expiresAt"), nowIso),
    pinned: form.get("pinned") === "on",
    updatedAt: nowIso,
  };
}

function dedupeAnnouncements(announcements) {
  const deduped = new Map();

  for (const item of announcements.map(normalizeAnnouncementRecord)) {
    const record = { ...item };
    const keys = [record.id, getAnnouncementSignature(record)].filter(Boolean);
    const matchedKey = keys.find((key) => deduped.has(key));

    if (!matchedKey) {
      deduped.set(record.id, record);
      const signature = getAnnouncementSignature(record);
      if (signature && signature !== record.id) {
        deduped.set(signature, record);
      }
      continue;
    }

    const existing = deduped.get(matchedKey);
    const merged = mergeAnnouncementRecords(existing, record);

    for (const [key, value] of Array.from(deduped.entries())) {
      if (value === existing) {
        deduped.delete(key);
      }
    }

    deduped.set(merged.id, merged);
    const signature = getAnnouncementSignature(merged);
    if (signature && signature !== merged.id) {
      deduped.set(signature, merged);
    }
  }

  return Array.from(new Set(Array.from(deduped.values())));
}

function mergeAnnouncementRecords(existing, incoming) {
  const existingUpdated = parseAnnouncementDateValue(existing.updatedAt);
  const incomingUpdated = parseAnnouncementDateValue(incoming.updatedAt);
  const preferred = incomingUpdated >= existingUpdated ? incoming : existing;
  const fallback = preferred === incoming ? existing : incoming;

  return {
    ...fallback,
    ...preferred,
    id: preferred.id || fallback.id || crypto.randomUUID(),
    createdAt: fallback.createdAt || preferred.createdAt || "",
    updatedAt: preferred.updatedAt || fallback.updatedAt || "",
  };
}

function getAnnouncementSignature(item) {
  return [
    normalizeKey(item.title || ""),
    normalizeKey(item.embedUrl || ""),
    normalizeKey(item.startsAt || ""),
    normalizeKey(item.expiresAt || ""),
  ]
    .filter(Boolean)
    .join("|");
}

function parseAnnouncementDateValue(value) {
  const timestamp = value ? new Date(value).getTime() : NaN;
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function normalizeAnnouncementDateInput(value, fallbackIso) {
  const source = String(value || "").trim();
  if (!source) return fallbackIso;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(source)) return `${source}:00-04:00`;
  return source;
}

function filterActiveAnnouncements(announcements, now) {
  return announcements
    .filter((announcement) => {
      const startsAt = announcement.startsAt ? new Date(announcement.startsAt) : null;
      const expiresAt = announcement.expiresAt ? new Date(announcement.expiresAt) : null;
      if (startsAt && now < startsAt) return false;
      if (expiresAt && now > expiresAt) return false;
      return Boolean(announcement.title);
    })
    .sort(compareAnnouncementsForHomepage);
}

function compareAnnouncementsForHomepage(left, right) {
  if (Boolean(left.pinned) !== Boolean(right.pinned)) return left.pinned ? -1 : 1;
  const leftExpires = left.expiresAt ? new Date(left.expiresAt).getTime() : Number.MAX_SAFE_INTEGER;
  const rightExpires = right.expiresAt ? new Date(right.expiresAt).getTime() : Number.MAX_SAFE_INTEGER;
  if (leftExpires !== rightExpires) return leftExpires - rightExpires;
  const leftStarts = left.startsAt ? new Date(left.startsAt).getTime() : 0;
  const rightStarts = right.startsAt ? new Date(right.startsAt).getTime() : 0;
  return leftStarts - rightStarts;
}

function sortAnnouncementsForStorage(announcements) {
  return announcements
    .slice()
    .sort((left, right) => {
      const leftUpdated = left.updatedAt ? new Date(left.updatedAt).getTime() : 0;
      const rightUpdated = right.updatedAt ? new Date(right.updatedAt).getTime() : 0;
      return rightUpdated - leftUpdated;
    });
}

function renderAnnouncementsAdminPage(announcements, status = {}) {
  const normalized = announcements.map(normalizeAnnouncementRecord);
  const active = normalized
    .filter((item) => {
      const now = new Date();
      return new Date(item.startsAt) <= now && new Date(item.expiresAt) >= now;
    })
    .sort(compareAnnouncementsForHomepage);
  const upcoming = normalized
    .filter((item) => new Date(item.startsAt) > new Date())
    .sort(compareAnnouncementsForHomepage);
  const past = normalized
    .filter((item) => new Date(item.expiresAt) < new Date())
    .sort((left, right) => new Date(right.expiresAt).getTime() - new Date(left.expiresAt).getTime());
  const statusMarkup = status.error
    ? `<div class="notice error">${escapeHtml(status.error)}</div>`
    : status.saved
      ? '<div class="notice success">Announcement saved.</div>'
      : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Announcements Admin</title>
  <style>
    body{margin:0;font-family:Arial,Helvetica,sans-serif;background:#f4f7fb;color:#1f2a36}
    .page{max-width:1200px;margin:0 auto;padding:20px}
    .hero,.panel{background:#fff;border:1px solid #dbe3ee;border-radius:22px;box-shadow:0 18px 42px rgba(13,37,64,.08)}
    .hero{padding:22px;margin-bottom:18px}
    .hero h1,.panel h2,.announcement-form h3{margin:0;color:#14365a}
    .hero p,.muted{color:#5e6977;line-height:1.55}
    .panel{padding:18px;margin-bottom:18px}
    .grid{display:grid;grid-template-columns:1.1fr .9fr;gap:18px}
    .stack{display:grid;gap:14px}
    .announcement-form{border:1px solid #dbe3ee;border-radius:18px;padding:16px;background:linear-gradient(180deg,#fff 0%,#fbfcff 100%)}
    .announcement-form details summary{cursor:pointer;font-weight:700;color:#14365a}
    .fields{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px}
    .fields .full{grid-column:1 / -1}
    label{display:grid;gap:6px;font-size:13px;font-weight:700;color:#14365a}
    input[type="text"],input[type="url"],input[type="datetime-local"],input[type="file"],textarea{width:100%;padding:12px 14px;border:1px solid #d6dfeb;border-radius:14px;font:inherit;color:#1f2a36;background:#fff}
    input[type="file"]{padding:10px 12px}
    textarea{min-height:100px;resize:vertical}
    .checkrow{display:flex;align-items:center;gap:10px;margin-top:4px}
    .button-row{display:flex;flex-wrap:wrap;gap:10px;margin-top:14px}
    .button{display:inline-flex;align-items:center;justify-content:center;text-decoration:none;padding:11px 16px;border-radius:12px;font-weight:700;font-size:14px;border:0;cursor:pointer;background:linear-gradient(135deg,#1a5fb4 0%,#12498d 100%);color:#fff}
    .button.secondary{background:#f4f7fb;color:#14365a;border:1px solid #d4deea}
    .chip{display:inline-flex;align-items:center;border-radius:999px;padding:7px 11px;background:#edf4ff;color:#14365a;font-size:12px;font-weight:700}
    .chip.pinned{background:#fff1d7;color:#8b5a05}
    .meta{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 0}
    .notice{margin:0 0 18px;padding:12px 14px;border-radius:14px;font-weight:700}
    .notice.success{background:#e9f7ef;color:#145c32;border:1px solid #bfe8ce}
    .notice.error{background:#fff0f0;color:#8a1f1f;border:1px solid #f2c2c2}
    .empty{padding:16px;border:1px dashed #d6dfeb;border-radius:16px;color:#5e6977;background:#fbfcff}
    @media (max-width:900px){.grid,.fields{grid-template-columns:1fr}}
  </style>
</head>
<body>
  <div class="page">
    <section class="hero">
      <h1>Announcements Admin</h1>
      <p>Create, pin, schedule, and edit homepage announcements. Active cards appear on the landing page automatically and disappear after their end date passes.</p>
    </section>
    ${statusMarkup}
    <div class="grid">
      <section class="panel">
        <h2>New Announcement</h2>
        <div class="announcement-form">
          ${renderAnnouncementEditForm({
            id: "",
            title: "",
            summary: "",
            body: "",
            embedUrl: "",
            startsAt: "",
            expiresAt: "",
            pinned: false,
          }, "Create announcement")}
        </div>
      </section>
      <section class="panel">
        <h2>Homepage Order</h2>
        <p class="muted">Pinned announcements stay at the top. Everything else is ordered by the nearest expiration date first.</p>
        <div class="stack">
          ${active.length ? active.map(renderAnnouncementPreview).join("") : '<div class="empty">No active announcements right now.</div>'}
        </div>
      </section>
    </div>
    <section class="panel">
      <h2>Active</h2>
      <div class="stack">${active.length ? active.map((item) => `<div class="announcement-form">${renderAnnouncementEditForm(item, "Update announcement")}</div>`).join("") : '<div class="empty">No active announcements.</div>'}</div>
    </section>
    <section class="panel">
      <h2>Upcoming</h2>
      <div class="stack">${upcoming.length ? upcoming.map((item) => `<div class="announcement-form">${renderAnnouncementEditForm(item, "Update announcement")}</div>`).join("") : '<div class="empty">No upcoming announcements.</div>'}</div>
    </section>
    <section class="panel">
      <h2>Past</h2>
      <div class="stack">${past.length ? past.map((item) => `<div class="announcement-form">${renderAnnouncementEditForm(item, "Update announcement")}</div>`).join("") : '<div class="empty">No past announcements yet.</div>'}</div>
    </section>
  </div>
</body>
</html>`;
}

function renderAnnouncementPreview(item) {
  return `<div class="announcement-form">
    <h3>${escapeHtml(item.title)}</h3>
    <p class="muted">${escapeHtml(item.summary || item.body || "No preview text")}</p>
    <div class="meta">
      ${item.pinned ? '<span class="chip pinned">Pinned</span>' : ""}
      <span class="chip">Starts ${escapeHtml(formatAdminAnnouncementDate(item.startsAt))}</span>
      <span class="chip">Ends ${escapeHtml(formatAdminAnnouncementDate(item.expiresAt))}</span>
    </div>
  </div>`;
}

function renderAnnouncementEditForm(item, submitLabel) {
  return `<form method="post" action="/announcements-admin" enctype="multipart/form-data">
    <input type="hidden" name="id" value="${escapeHtml(item.id || "")}" />
    <input type="hidden" name="originalId" value="${escapeHtml(item.id || "")}" />
    <div class="fields">
      <label><span>Title</span><input type="text" name="title" value="${escapeHtml(item.title || "")}" required /></label>
      <label><span>Summary</span><input type="text" name="summary" value="${escapeHtml(item.summary || "")}" /></label>
      <label class="full"><span>Body</span><textarea name="body">${escapeHtml(item.body || "")}</textarea></label>
      <label class="full"><span>Embed URL</span><input type="url" name="embedUrl" value="${escapeHtml(item.embedUrl || "")}" placeholder="https://player.vimeo.com/video/... or uploaded image URL" /></label>
      <label class="full"><span>Upload Image</span><input type="file" name="imageFile" accept="image/png,image/jpeg,image/gif,image/webp,image/avif" /></label>
      <label><span>Start</span><input type="datetime-local" name="startsAt" value="${escapeHtml(toDateTimeLocalValue(item.startsAt))}" required /></label>
      <label><span>End</span><input type="datetime-local" name="expiresAt" value="${escapeHtml(toDateTimeLocalValue(item.expiresAt))}" required /></label>
      <div class="full checkrow"><input id="pinned-${escapeHtml(item.id || "new")}" type="checkbox" name="pinned" ${item.pinned ? "checked" : ""} /><label for="pinned-${escapeHtml(item.id || "new")}">Pin to top of the homepage stack</label></div>
    </div>
    <div class="button-row">
      <button class="button" type="submit">${escapeHtml(submitLabel)}</button>
      ${
        item.id
          ? `<button class="button secondary" type="submit" formaction="/announcements-admin" formmethod="post" name="action" value="delete">Delete</button>`
          : ""
      }
    </div>
  </form>`;
}

function toDateTimeLocalValue(value) {
  if (!value) return "";
  const date = new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hour}:${minute}`;
}

function formatAdminAnnouncementDate(value) {
  if (!value) return "not set";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "numeric",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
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

async function readHospitalContacts(env) {
  const object = await env.STREETVIEW_CACHE.get(HOSPITAL_CONTACTS_KEY);
  if (!object) return [];
  const payload = await object.json();
  return Array.isArray(payload.contacts) ? payload.contacts.map((item) => ({
    ...item,
    capabilities: item.managerName || item.manager || "",
    doorCode: item.profession || "",
    loungeCode: item.mileage || "",
    workAddress: formatAddress(item.busAddress || item.workAddress || {}),
  })) : [];
}

async function refreshHospitalContacts(env) {
  const response = await fetch(CONTACTS_FEED_URL, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(30000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Hospital contacts refresh failed: ${response.status}`);
  const payload = await response.json();
  if (!Array.isArray(payload)) throw new Error("Hospital contacts feed was not an array");
  const hospitalIds = new Set(normalizeContactsForDisplay(payload)
    .filter((contact) => contact.group === "Hospitals").map((contact) => contact.id));
  const contacts = payload.filter((contact) => hospitalIds.has(String(contact.id || "")));
  if (!contacts.length) throw new Error("Hospital contacts feed was empty; preserving snapshot");
  const existingObject = await env.STREETVIEW_CACHE.get(HOSPITAL_CONTACTS_KEY);
  const existing = existingObject ? (await existingObject.json()).contacts : [];
  if (JSON.stringify(existing) === JSON.stringify(contacts)) return;
  await env.STREETVIEW_CACHE.put(HOSPITAL_CONTACTS_KEY,
    JSON.stringify({ updatedAt: new Date().toISOString(), contacts }),
    { httpMetadata: { contentType: "application/json" } },
  );
}

async function fetchDivertStatus(now, env) {
  const nowMs = now.getTime();
  const cacheAge = nowMs - divertCache.fetchedAt;
  const attemptAge = nowMs - divertCache.lastAttemptAt;

  if (divertCache.data && cacheAge < DIVERT_CACHE_TTL_MS) {
    return divertCache.data;
  }

  if (attemptAge < DIVERT_RETRY_BACKOFF_MS) {
    return divertCache.data;
  }

  divertCache.lastAttemptAt = nowMs;

  try {
    const [contacts, response] = await Promise.all([
      readHospitalContacts(env),
      fetch(DIVERT_FEED_URL, {
      headers: {
        Accept: "application/json,text/plain;q=0.9,*/*;q=0.8",
      },
      cf: {
        cacheTtl: 60,
        cacheEverything: true,
      },
      }),
    ]);

    if (!response.ok) {
      return divertCache.data;
    }

    const payload = await response.json();
    if (!payload || !Array.isArray(payload.statuses)) {
      return divertCache.data;
    }

    const data = normalizeDivertFeed(payload, contacts);

    divertCache = {
      data,
      fetchedAt: nowMs,
      lastAttemptAt: nowMs,
    };

    return data;
  } catch {
    return divertCache.data;
  }
}

async function fetchContactsFeed(now) {
  const nowMs = now.getTime();
  const cacheAge = nowMs - contactsCache.fetchedAt;
  const attemptAge = nowMs - contactsCache.lastAttemptAt;

  if (contactsCache.data.length && cacheAge < CONTACTS_CACHE_TTL_MS) {
    return contactsCache.data;
  }

  if (attemptAge < CONTACTS_RETRY_BACKOFF_MS) {
    return contactsCache.data;
  }

  contactsCache.lastAttemptAt = nowMs;

  try {
    const response = await fetch(CONTACTS_FEED_URL, {
      headers: {
        Accept: "application/json,text/plain;q=0.9,*/*;q=0.8",
        "User-Agent": "Mozilla/5.0 (compatible; GCEMSWorker/1.0; +https://ceu-image.gcemstrainingacademy.org)",
      },
      cf: {
        cacheTtl: 60,
        cacheEverything: true,
      },
    });

    if (!response.ok) {
      return contactsCache.data;
    }

    const payload = await response.json();
    if (!Array.isArray(payload)) {
      return contactsCache.data;
    }

    const data = payload.map((item) => ({
      id: cleanText(item.id || ""),
      name: cleanText(item.name || ""),
      subtitle: cleanText(item.subtitle || ""),
      jobTitle: cleanText(item.jobTitle || item.job_title || ""),
      group: cleanText(item.group || ""),
      company: cleanText(item.company || item.organization || ""),
      notes: cleanText(item.notes || item.note || item.Notes || ""),
      capabilities: cleanText(item.managerName || item.manager || ""),
      doorCode: cleanText(item.profession || ""),
      loungeCode: cleanText(item.mileage || ""),
      workAddress: formatAddress(item.busAddress || item.workAddress || {}),
      phones: Array.isArray(item.phones) ? item.phones.map((phone) => cleanText(phone)).filter(Boolean) : [],
      emails: Array.isArray(item.emails) ? item.emails.map((email) => cleanText(email)).filter(Boolean) : [],
      photoBase64: cleanText(item.photoBase64 || ""),
    }));

    contactsCache = {
      data,
      fetchedAt: nowMs,
      lastAttemptAt: nowMs,
    };

    return data;
  } catch {
    return contactsCache.data;
  }
}

async function fetchEmployeeDirectorySubmissions(now, env, options = {}) {
  if (!env.JOTFORM_API_KEY) {
    const error = new Error("JOTFORM_API_KEY secret is not configured");
    error.status = 503;
    throw error;
  }

  const forceRefresh = Boolean(options.forceRefresh);
  const nowMs = now.getTime();
  const cacheAge = nowMs - employeeDirectoryCache.fetchedAt;
  const attemptAge = nowMs - employeeDirectoryCache.lastAttemptAt;

  if (!forceRefresh && employeeDirectoryCache.data.length && cacheAge < EMPLOYEE_DIRECTORY_CACHE_TTL_MS) {
    return employeeDirectoryCache.data;
  }

  if (!forceRefresh && attemptAge < EMPLOYEE_DIRECTORY_RETRY_BACKOFF_MS && employeeDirectoryCache.data.length) {
    return employeeDirectoryCache.data;
  }

  employeeDirectoryCache.lastAttemptAt = nowMs;

  const apiUrl = new URL(EMPLOYEE_DIRECTORY_SUBMISSIONS_URL);
  apiUrl.searchParams.set("limit", "1000");
  apiUrl.searchParams.set("orderby", "created_at");

  const response = await fetch(apiUrl.toString(), {
    headers: {
      Accept: "application/json",
      APIKEY: env.JOTFORM_API_KEY,
      "User-Agent": "GCEMS Employee Directory/1.0",
    },
  });

  if (!response.ok) {
    const error = new Error(`Jotform submissions returned HTTP ${response.status}`);
    error.status = response.status === 401 || response.status === 403 ? 502 : response.status;
    throw error;
  }

  const payload = await response.json();
  const submissions = Array.isArray(payload?.content) ? payload.content : [];
  const rawData = submissions
    .map(normalizeEmployeeDirectorySubmission)
    .filter((record) => record.hasContent)
    .map(({ hasContent, ...record }) => record);
  const data = dedupeEmployeeDirectoryRecords(rawData).records;

  employeeDirectoryCache = {
    data,
    fetchedAt: nowMs,
    lastAttemptAt: nowMs,
  };

  return data;
}

function dedupeEmployeeDirectoryRecords(records) {
  const grouped = new Map();
  const duplicates = [];
  const deduped = [];

  for (const record of records) {
    const key = employeeDirectoryDedupeKey(record);
    if (!key) {
      deduped.push(record);
      continue;
    }

    const existing = grouped.get(key);
    if (!existing) {
      grouped.set(key, record);
      continue;
    }

    if (isEmployeeDirectoryRecordNewer(record, existing)) {
      grouped.set(key, record);
      duplicates.push(existing);
    } else {
      duplicates.push(record);
    }
  }

  return {
    records: [...deduped, ...grouped.values()],
    duplicates,
  };
}

function employeeDirectoryDedupeKey(record) {
  const nameKey = normalizeEmployeeDirectoryNameKey(record?.name);
  if (nameKey) return `name:${nameKey}`;

  const emailKey = (record?.emails || []).map(normalizeEmployeeDirectoryEmailKey).find(Boolean);
  if (emailKey) return `email:${emailKey}`;

  const phoneKey = (record?.phones || []).map(normalizeEmployeeDirectoryPhoneKey).find(Boolean);
  if (phoneKey) return `phone:${phoneKey}`;

  return "";
}

function isEmployeeDirectoryRecordNewer(candidate, current) {
  const candidateTime = Date.parse(candidate?.createdAt || candidate?.updatedAt || "") || 0;
  const currentTime = Date.parse(current?.createdAt || current?.updatedAt || "") || 0;
  if (candidateTime !== currentTime) return candidateTime > currentTime;
  return String(candidate?.id || "").localeCompare(String(current?.id || "")) > 0;
}

function normalizeEmployeeDirectoryNameKey(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeEmployeeDirectoryEmailKey(value) {
  return String(value || "").trim().toLowerCase();
}

function normalizeEmployeeDirectoryPhoneKey(value) {
  return String(value || "").replace(/\D/g, "");
}

async function handleEmployeeDirectoryRemovalRequest(request, env, origin, now) {
  try {
    requireEmployeeDirectoryRemovalConfig(env);

    const payload = await request.json().catch(() => ({}));
    const submissionId = cleanText(payload.submissionId || payload.id || "");
    const email = cleanText(payload.email || "").toLowerCase();

    if (!submissionId || !email) {
      return jsonResponse({ ok: false, error: "A directory record and email address are required." }, 400);
    }

    const record = await findEmployeeDirectoryRecord(env, now, submissionId);
    if (!record) {
      return jsonResponse({ ok: false, error: "This directory record could not be found." }, 404);
    }

    const recordEmails = (record.emails || []).map((value) => String(value || "").toLowerCase());
    if (!recordEmails.includes(email)) {
      return jsonResponse({ ok: false, error: "That email does not match this directory record." }, 403);
    }

    const confirmToken = await signEmployeeDirectoryRemovalToken(env, {
      action: "confirm",
      submissionId: record.id,
      email,
      name: record.name,
      exp: Math.floor(now.getTime() / 1000) + DIRECTORY_REMOVAL_TOKEN_TTL_SECONDS,
    });
    const cancelToken = await signEmployeeDirectoryRemovalToken(env, {
      action: "cancel",
      submissionId: record.id,
      email,
      name: record.name,
      exp: Math.floor(now.getTime() / 1000) + DIRECTORY_REMOVAL_TOKEN_TTL_SECONDS,
    });

    await sendEmployeeDirectoryRemovalEmail(env, {
      to: email,
      name: record.name,
      confirmUrl: `${origin}/employee-directory-removal?token=${encodeURIComponent(confirmToken)}`,
      cancelUrl: `${origin}/employee-directory-removal/cancel?token=${encodeURIComponent(cancelToken)}`,
    });

    return jsonResponse({
      ok: true,
      message: "A confirmation email has been sent to the address listed in the directory.",
    });
  } catch (error) {
    console.warn("Employee directory removal request failed", { message: error?.message || String(error) });
    return jsonResponse(
      {
        ok: false,
        error: error?.publicMessage || "Unable to start the removal request right now.",
      },
      error?.status || 502,
    );
  }
}

async function renderEmployeeDirectoryRemovalPage(url, env, now) {
  try {
    const token = url.searchParams.get("token") || "";
    const claims = await verifyEmployeeDirectoryRemovalToken(env, token, now);

    if (claims.action !== "confirm") {
      throw publicError("This confirmation link is not valid.", 400);
    }

    const record = await findEmployeeDirectoryRecord(env, now, claims.submissionId);
    if (!record) {
      return htmlResponse(renderRemovalResultPage({
        title: "Already Removed",
        heading: "This directory entry is no longer listed.",
        body: "No further action is needed.",
      }));
    }

    return htmlResponse(renderRemovalConfirmPage({ token, record, email: claims.email }));
  } catch (error) {
    return htmlResponse(
      renderRemovalResultPage({
        title: "Invalid Link",
        heading: "This removal link cannot be used.",
        body: error?.publicMessage || "The link may be expired or malformed.",
      }),
      error?.status || 400,
    );
  }
}

async function handleEmployeeDirectoryRemovalConfirm(request, env, origin, now) {
  try {
    requireEmployeeDirectoryRemovalConfig(env);

    const form = await request.formData();
    const token = cleanText(form.get("token") || "");
    const claims = await verifyEmployeeDirectoryRemovalToken(env, token, now);

    if (claims.action !== "confirm") {
      throw publicError("This confirmation link is not valid.", 400);
    }

    const record = await findEmployeeDirectoryRecord(env, now, claims.submissionId);
    if (!record) {
      return htmlResponse(renderRemovalResultPage({
        title: "Already Removed",
        heading: "This directory entry is no longer listed.",
        body: "No further action is needed.",
      }));
    }

    const recordEmails = (record.emails || []).map((value) => String(value || "").toLowerCase());
    if (!recordEmails.includes(String(claims.email || "").toLowerCase())) {
      throw publicError("This removal link no longer matches the listed email address.", 403);
    }

    await deleteJotformSubmission(env, claims.submissionId);
    employeeDirectoryCache = {
      data: employeeDirectoryCache.data.filter((item) => item.id !== claims.submissionId),
      fetchedAt: now.getTime(),
      lastAttemptAt: now.getTime(),
    };

    return htmlResponse(renderRemovalResultPage({
      title: "Removed",
      heading: "You have been removed from the Employee Directory.",
      body: "Your directory submission has been deleted. It may take a moment for any open browser windows to refresh.",
      homeUrl: "",
    }));
  } catch (error) {
    return htmlResponse(
      renderRemovalResultPage({
        title: "Removal Failed",
        heading: "We could not remove this directory entry.",
        body: error?.publicMessage || "The request could not be completed right now.",
      }),
      error?.status || 502,
    );
  }
}

async function renderEmployeeDirectoryRemovalCancelPage(url, env, now) {
  try {
    const token = url.searchParams.get("token") || "";
    const claims = await verifyEmployeeDirectoryRemovalToken(env, token, now);

    if (claims.action !== "cancel") {
      throw publicError("This cancellation link is not valid.", 400);
    }

    return htmlResponse(renderRemovalResultPage({
      title: "Request Canceled",
      heading: "Your removal request was canceled.",
      body: "Your Employee Directory entry remains active.",
    }));
  } catch (error) {
    return htmlResponse(
      renderRemovalResultPage({
        title: "Invalid Link",
        heading: "This cancellation link cannot be used.",
        body: error?.publicMessage || "The link may be expired or malformed.",
      }),
      error?.status || 400,
    );
  }
}

function requireEmployeeDirectoryRemovalConfig(env) {
  if (!env.JOTFORM_API_KEY) throw publicError("JOTFORM_API_KEY secret is not configured.", 503);
  if (!env.DIRECTORY_REMOVAL_JWT_SECRET) {
    throw publicError("DIRECTORY_REMOVAL_JWT_SECRET secret is not configured.", 503);
  }
  if (!env.SM_PASSWORD) throw publicError("SM_PASSWORD secret is not configured.", 503);
}

async function findEmployeeDirectoryRecord(env, now, submissionId) {
  const records = await fetchEmployeeDirectorySubmissions(now, env);
  return records.find((record) => record.id === submissionId) || null;
}

async function deleteJotformSubmission(env, submissionId) {
  const response = await fetch(`https://api.jotform.com/submission/${encodeURIComponent(submissionId)}`, {
    method: "DELETE",
    headers: {
      Accept: "application/json",
      APIKEY: env.JOTFORM_API_KEY,
      "User-Agent": "GCEMS Employee Directory/1.0",
    },
  });

  if (!response.ok) {
    throw publicError(`Jotform delete returned HTTP ${response.status}.`, 502);
  }

  const payload = await response.json().catch(() => ({}));
  if (payload?.responseCode && Number(payload.responseCode) >= 400) {
    throw publicError("Jotform did not accept the delete request.", 502);
  }

  return payload;
}

async function sendEmployeeDirectoryRemovalEmail(env, { to, name, confirmUrl, cancelUrl }) {
  const token = await authenticateSmarterMail(env);
  const displayName = cleanText(name || "there");
  const subject = "Confirm your GCEMS Employee Directory removal request";
  const messagePlainText = [
    `Hello ${displayName},`,
    "",
    "We received a request to remove your contact information from the GCEMS Employee Directory.",
    "",
    "Confirm removal:",
    confirmUrl,
    "",
    "Cancel this request:",
    cancelUrl,
    "",
    "If you did not request this, use the cancellation link or ignore this email.",
  ].join("\n");
  const messageHTML = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f4f7fb;font-family:Arial,Helvetica,sans-serif;color:#1f2a36;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #dbe3ee;border-radius:16px;padding:22px;">
      <h1 style="margin:0 0 12px;color:#14365a;font-size:22px;">Confirm Directory Removal</h1>
      <p>Hello ${escapeHtml(displayName)},</p>
      <p>We received a request to remove your contact information from the GCEMS Employee Directory.</p>
      <p style="margin:22px 0;">
        <a href="${escapeHtml(confirmUrl)}" style="display:inline-block;background:#1a5fb4;color:#ffffff;text-decoration:none;font-weight:bold;border-radius:12px;padding:12px 16px;">Confirm removal</a>
      </p>
      <p style="margin:22px 0;">
        <a href="${escapeHtml(cancelUrl)}" style="display:inline-block;background:#f4f7fb;color:#14365a;text-decoration:none;font-weight:bold;border:1px solid #d4deea;border-radius:12px;padding:12px 16px;">Cancel request</a>
      </p>
      <p style="color:#5e6977;font-size:13px;line-height:1.5;">If you did not request this, use the cancellation link or ignore this email.</p>
    </div>
  </body>
</html>`;

  const response = await fetch(buildSmarterMailUrl(env.SM_BASE_URL || SMARTERMAIL_BASE_URL, env.SM_SEND_EMAIL || SMARTERMAIL_SEND_EMAIL_PATH), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      from: env.FROM_ADDRESS || DIRECTORY_REMOVAL_FROM_ADDRESS,
      replyTo: env.REPLY_TO_ADDRESS || DIRECTORY_REMOVAL_REPLY_TO_ADDRESS,
      subject,
      to,
      messagePlainText,
      messageHTML,
    }),
  });

  if (!response.ok) {
    throw publicError(`SmarterMail send returned HTTP ${response.status}.`, 502);
  }

  return response.json().catch(() => ({}));
}

async function authenticateSmarterMail(env) {
  const response = await fetch(buildSmarterMailUrl(env.SM_BASE_URL || SMARTERMAIL_BASE_URL, env.SM_AUTH || SMARTERMAIL_AUTH_PATH), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      username: env.SM_USERNAME || SMARTERMAIL_USERNAME,
      password: env.SM_PASSWORD,
    }),
  });

  if (!response.ok) {
    throw publicError(`SmarterMail auth returned HTTP ${response.status}.`, 502);
  }

  const payload = await response.json().catch(() => ({}));
  const token =
    payload?.accessToken ||
    payload?.access_token ||
    payload?.token ||
    payload?.data?.accessToken ||
    payload?.data?.token;

  if (!token) {
    throw publicError("SmarterMail auth did not return an access token.", 502);
  }

  return token;
}

function buildSmarterMailUrl(baseUrl, path) {
  const base = String(baseUrl || SMARTERMAIL_BASE_URL).replace(/\/+$/, "");
  const cleanPath = String(path || "").replace(/^\/+/, "");
  return `${base}/${cleanPath}`;
}

async function signEmployeeDirectoryRemovalToken(env, claims) {
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64UrlEncode(JSON.stringify(claims));
  const unsigned = `${header}.${payload}`;
  const signature = await hmacSha256Base64Url(env.DIRECTORY_REMOVAL_JWT_SECRET, unsigned);
  return `${unsigned}.${signature}`;
}

async function verifyEmployeeDirectoryRemovalToken(env, token, now) {
  if (!env.DIRECTORY_REMOVAL_JWT_SECRET) {
    throw publicError("DIRECTORY_REMOVAL_JWT_SECRET secret is not configured.", 503);
  }

  const parts = String(token || "").split(".");
  if (parts.length !== 3) throw publicError("The removal link is malformed.", 400);

  const [header, payload, signature] = parts;
  const expected = await hmacSha256Base64Url(env.DIRECTORY_REMOVAL_JWT_SECRET, `${header}.${payload}`);
  if (signature !== expected) throw publicError("The removal link signature is invalid.", 400);

  const claims = JSON.parse(base64UrlDecode(payload));
  const expiresAt = Number(claims.exp || 0);
  if (!expiresAt || expiresAt < Math.floor(now.getTime() / 1000)) {
    throw publicError("This removal link has expired.", 400);
  }

  if (!claims.submissionId || !claims.email || !claims.action) {
    throw publicError("This removal link is missing required details.", 400);
  }

  return claims;
}

async function hmacSha256Base64Url(secret, value) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(String(secret || "")),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return base64UrlEncodeBytes(new Uint8Array(signature));
}

function base64UrlEncode(value) {
  return base64UrlEncodeBytes(new TextEncoder().encode(String(value || "")));
}

function base64UrlEncodeBytes(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(value) {
  const base64 = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  return atob(padded);
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function htmlResponse(markup, status = 200) {
  return new Response(markup, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function publicError(message, status = 400) {
  const error = new Error(message);
  error.publicMessage = message;
  error.status = status;
  return error;
}

function renderRemovalConfirmPage({ token, record, email }) {
  return renderRemovalPageShell({
    title: "Confirm Removal",
    body: `<div class="panel">
      <h1>Confirm Directory Removal</h1>
      <p>This will permanently remove the Employee Directory submission for <strong>${escapeHtml(record.name)}</strong>.</p>
      <div class="details">
        <div><strong>Email</strong><br />${escapeHtml(email)}</div>
        ${
          record.phones?.length
            ? `<div><strong>Phone</strong><br />${escapeHtml(record.phones.join(", "))}</div>`
            : ""
        }
      </div>
      <form method="post" action="/employee-directory-removal/confirm">
        <input type="hidden" name="token" value="${escapeHtml(token)}" />
        <div class="button-row">
          <button class="button danger" type="submit">Confirm Removal</button>
          <a class="button secondary" href="/landing">Keep My Listing</a>
        </div>
      </form>
    </div>`,
  });
}

function renderRemovalResultPage({ title, heading, body, homeUrl = "/landing" }) {
  const action = homeUrl
    ? `<div class="button-row">
        <a class="button" href="${escapeHtml(homeUrl)}">Return to Landing Page</a>
      </div>`
    : "";

  return renderRemovalPageShell({
    title,
    body: `<div class="panel">
      <h1>${escapeHtml(heading)}</h1>
      <p>${escapeHtml(body)}</p>
      ${action}
    </div>`,
  });
}

function renderRemovalPageShell({ title, body }) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)} | GCEMS Employee Directory</title>
  <style>
    *{box-sizing:border-box}
    body{margin:0;min-height:100vh;display:grid;place-items:center;padding:22px;font-family:Arial,Helvetica,sans-serif;color:#1f2a36;background:linear-gradient(180deg,#fbfcfe 0%,#f4f7fb 100%)}
    .panel{width:min(620px,100%);border:1px solid #dbe3ee;border-radius:20px;background:#fff;padding:22px;box-shadow:0 18px 42px rgba(13,37,64,.1)}
    h1{margin:0 0 12px;color:#14365a;font-size:28px;line-height:1.12}
    p{margin:0 0 16px;color:#5e6977;line-height:1.55}
    .details{display:grid;gap:10px;margin:16px 0;padding:14px;border:1px solid #e4ebf4;border-radius:16px;background:#f8fbff;color:#5e6977}
    .details strong{color:#1f2a36}
    .button-row{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}
    .button{display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:12px;padding:12px 16px;background:#1a5fb4;color:#fff;text-decoration:none;font-weight:700;font:inherit;cursor:pointer}
    .button.secondary{background:#f4f7fb;color:#14365a;border:1px solid #d4deea}
    .button.danger{background:#b94141}
  </style>
</head>
<body>${body}</body>
</html>`;
}

function normalizeEmployeeDirectorySubmission(submission) {
  const fields = flattenJotformAnswers(submission?.answers || {});
  const pick = (matcher) => fields.find((field) => matcher(field.keywords, field.label, field.value))?.value || "";
  const pickMany = (matcher) =>
    dedupeStrings(fields.filter((field) => matcher(field.keywords, field.label, field.value)).map((field) => field.value));

  const name =
    pick((keywords) => keywords.includes("name") && !keywords.includes("emergency")) ||
    [pick((keywords) => keywords.includes("first") && keywords.includes("name")), pick((keywords) => keywords.includes("last") && keywords.includes("name"))]
      .filter(Boolean)
      .join(" ")
      .trim();
  const jobTitle = pick((keywords) =>
    keywords.some((keyword) => ["title", "rank", "position", "role"].includes(keyword)),
  );
  const group = pick((keywords) =>
    keywords.some((keyword) => ["station", "assignment", "unit", "division", "agency", "shift"].includes(keyword)),
  );
  const notes = pick((keywords) => keywords.some((keyword) => ["note", "notes", "comment", "comments"].includes(keyword)));
  const preferredContactMethod = pick((keywords) =>
    keywords.includes("preferred") && keywords.some((keyword) => ["contact", "method"].includes(keyword)),
  );
  const phones = pickMany(
    (keywords) =>
      keywords.some((keyword) => ["phone", "cell", "mobile", "telephone"].includes(keyword)) &&
      !keywords.includes("emergency"),
  );
  const emails = pickMany((keywords, _label, value) => keywords.includes("email") || /@/.test(value));
  const visibleFields = fields
    .filter((field) => field.value && !isEmployeeDirectoryHousekeepingField(field.label))
    .map((field) => ({
      label: field.label,
      value: field.value,
    }));

  return {
    hasContent: Boolean(name || phones.length || emails.length || visibleFields.length),
    id: cleanText(submission?.id || submission?.submission_id || ""),
    createdAt: cleanText(submission?.created_at || submission?.createdAt || ""),
    updatedAt: cleanText(submission?.updated_at || submission?.updatedAt || ""),
    name: cleanText(name || "Directory Contact"),
    jobTitle: cleanText(jobTitle),
    group: cleanText(group),
    company: "GCEMS",
    notes: cleanText(notes),
    preferredContactMethod: cleanText(preferredContactMethod),
    phones,
    emails,
    fields: visibleFields,
  };
}

function isEmployeeDirectoryHousekeepingField(label) {
  const normalized = String(label || "").toLowerCase();
  return (
    normalized.includes("preferred method of contact") ||
    normalized.includes("employee directory terms") ||
    normalized.includes("terms and conditions")
  );
}

function flattenJotformAnswers(answers) {
  return Object.values(answers)
    .map((answer) => {
      const label = cleanText(answer?.text || answer?.name || answer?.label || answer?.prettyFormat || "");
      const value = cleanText(jotformAnswerToText(answer?.answer ?? answer?.prettyFormat ?? ""));

      return {
        label,
        value,
        keywords: tokenizeFieldLabel(label),
      };
    })
    .filter((field) => field.label && field.value);
}

function jotformAnswerToText(value) {
  if (value === null || value === undefined) return "";

  if (Array.isArray(value)) {
    return value.map(jotformAnswerToText).filter(Boolean).join(", ");
  }

  if (typeof value === "object") {
    const preferredParts = ["prefix", "first", "middle", "last", "suffix"]
      .map((key) => jotformAnswerToText(value[key]))
      .filter(Boolean);
    if (preferredParts.length) return preferredParts.join(" ");

    return Object.values(value).map(jotformAnswerToText).filter(Boolean).join(" ");
  }

  return String(value).replace(/\s+/g, " ").trim();
}

function tokenizeFieldLabel(label) {
  return String(label || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function dedupeStrings(values) {
  const seen = new Set();
  return values
    .map((value) => cleanText(value))
    .filter(Boolean)
    .filter((value) => {
      const key = value.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

async function fetchCalendarEvents(now, origin) {
  const nowMs = now.getTime();
  const cacheAge = nowMs - calendarCache.fetchedAt;
  const attemptAge = nowMs - calendarCache.lastAttemptAt;
  const edgeCache = await readCalendarEdgeCache(origin);

  if ((!calendarCache.events.length && !calendarCache.refresherEvents.length) && edgeCache) {
    calendarCache = {
      events: edgeCache.events,
      yearEvents: edgeCache.yearEvents || edgeCache.events,
      refresherEvents: edgeCache.refresherEvents,
      fetchedAt: edgeCache.fetchedAt,
      lastAttemptAt: calendarCache.lastAttemptAt,
    };
  }

  if ((calendarCache.events.length || calendarCache.refresherEvents.length) && cacheAge < CALENDAR_CACHE_TTL_MS) {
    return {
      events: calendarCache.events,
      yearEvents: calendarCache.yearEvents,
      refresherEvents: calendarCache.refresherEvents,
    };
  }

  if (attemptAge < CALENDAR_RETRY_BACKOFF_MS) {
    return {
      events: calendarCache.events,
      yearEvents: calendarCache.yearEvents,
      refresherEvents: calendarCache.refresherEvents,
    };
  }

  calendarCache.lastAttemptAt = nowMs;

  try {
    const response = await fetch(CALENDAR_FEED_URL, {
      headers: {
        Accept: "text/calendar,text/plain;q=0.9,*/*;q=0.8",
        "User-Agent": "Mozilla/5.0 (compatible; GCEMSWorker/1.0; +https://ceu-image.gcemstrainingacademy.org)",
      },
    });

    if (!response.ok) {
      return {
        events: calendarCache.events,
        yearEvents: calendarCache.yearEvents,
        refresherEvents: calendarCache.refresherEvents,
      };
    }

    const text = await response.text();
    if (!text.includes("BEGIN:VEVENT")) {
      return {
        events: calendarCache.events,
        yearEvents: calendarCache.yearEvents,
        refresherEvents: calendarCache.refresherEvents,
      };
    }

    const events = parseIcsEvents(text)
      .map((event) => normalizeEvent(event))
      .filter(Boolean);

    const upcoming = events
      .filter((event) => event.end >= now)
      .sort((a, b) => a.start - b.start);
    const yearEvents = events
      .filter((event) => event.start.getFullYear() === now.getFullYear())
      .sort((a, b) => a.start - b.start);

    const refresherEvents = upcoming
      .filter((event) => isRefresherClass(event))
      .filter((event, index, list) => {
        const key = `${event.title}|${event.start.toISOString()}|${event.location}`.toLowerCase();
        return list.findIndex((candidate) =>
          `${candidate.title}|${candidate.start.toISOString()}|${candidate.location}`.toLowerCase() === key,
        ) === index;
      })
      .map((event) => ({
        title: event.title,
        dateLabel: event.dateLabel,
        timeLabel: event.timeLabel,
        location: event.location,
        mapQuery: event.location || `${event.title}, Gloucester County EMS`,
      }));

    const selectedEvents = upcoming.length
      ? upcoming.slice(0, 7)
      : events
          .sort((a, b) => b.start - a.start)
          .slice(0, 7)
          .reverse();

    calendarCache = {
      events: selectedEvents,
      yearEvents,
      refresherEvents,
      fetchedAt: nowMs,
      lastAttemptAt: nowMs,
    };

    await writeCalendarEdgeCache(origin, {
      events: selectedEvents,
      yearEvents,
      refresherEvents,
      fetchedAt: nowMs,
    });

    return {
      events: selectedEvents,
      yearEvents,
      refresherEvents,
    };
  } catch {
    return {
      events: calendarCache.events,
      yearEvents: calendarCache.yearEvents,
      refresherEvents: calendarCache.refresherEvents,
    };
  }
}

async function readCalendarEdgeCache(origin) {
  try {
    const cacheKey = new Request(`${origin}/__calendar_cache`);
    const response = await caches.default.match(cacheKey);
    if (!response) return null;

    const payload = await response.json();
    if (!payload || !Array.isArray(payload.events) || !Array.isArray(payload.refresherEvents)) {
      return null;
    }

    return {
      events: payload.events,
      yearEvents: Array.isArray(payload.yearEvents) ? payload.yearEvents : payload.events,
      refresherEvents: payload.refresherEvents,
      fetchedAt: Number(payload.fetchedAt || 0),
    };
  } catch {
    return null;
  }
}

async function writeCalendarEdgeCache(origin, payload) {
  try {
    const cacheKey = new Request(`${origin}/__calendar_cache`);
    await caches.default.put(
      cacheKey,
      new Response(JSON.stringify(payload), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": `public, max-age=${CALENDAR_EDGE_CACHE_TTL_S}`,
        },
      }),
    );
  } catch {
    // Ignore cache write failures and keep serving in-memory data.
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
  const now = new Date();
  const summary = cleanText(event.SUMMARY || "");
  const description = cleanText(event.DESCRIPTION || "");
  const location = cleanText(event.LOCATION || "");
  const title = summary.replace(/\s*@\s*Gloucester County EMS$/i, "").trim();

  if (!start || !title) {
    return null;
  }

  const registrationUrl = extractFirstUrl(description);
  const cancelled = /\bcancel+ed\b|\bcanceled\b/i.test(title);

  return {
    start,
    end,
    dayKey: getEasternDateKey(start),
    happeningNow: !cancelled && start <= now && end >= now,
    title,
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

function getEasternDateKey(value) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(value);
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

function isRefresherClass(event) {
  if (!event || event.cancelled) return false;

  const source = `${event.title || ""} ${event.description || ""}`;
  return /\bemt\s*(?:[-:]\s*)?refresher\b/i.test(source);
}

function normalizeDivertFeed(payload, contacts = []) {
  const hospitalContactMap = buildHospitalContactMap(contacts);
  const statuses = payload.statuses
    .map((item) => normalizeDivertStatusItem(item, hospitalContactMap))
    .filter(Boolean);
  const allItems = statuses
    .slice()
    .sort((left, right) => {
      if (left.toneRank !== right.toneRank) {
        return left.toneRank - right.toneRank;
      }
      if (left.county !== right.county) {
        return left.county.localeCompare(right.county);
      }
      return left.facility.localeCompare(right.facility);
    });
  const includedStatuses = statuses
    .filter((item) => shouldIncludeHospital(item))
    .sort((left, right) => {
      if (left.toneRank !== right.toneRank) {
        return left.toneRank - right.toneRank;
      }
      if (left.county !== right.county) {
        return left.county.localeCompare(right.county);
      }
      return left.facility.localeCompare(right.facility);
    });
  const includedAlerts = includedStatuses.filter((item) => item.tone !== "normal");

  return {
    title: "Regional Hospital Status",
    updatedLabel: payload.updateDateTime
      ? new Intl.DateTimeFormat("en-US", {
          timeZone: "America/New_York",
          month: "short",
          day: "numeric",
          year: "numeric",
          hour: "numeric",
          minute: "2-digit",
        }).format(new Date(payload.updateDateTime))
      : "Unavailable",
    facilityCount: includedStatuses.length,
    alertCount: includedAlerts.length,
    normalCount: includedStatuses.filter((item) => item.tone === "normal").length,
    items: includedStatuses,
    allItems,
    allCount: allItems.length,
  };
}

function normalizeDivertStatusItem(item, hospitalContactMap = new Map()) {
  const facility = normalizeHospitalName(cleanText(item.resourceName || ""));
  const county = cleanText(item.county || "");
  const status = cleanText(item.edStatus || "");
  const reason = cleanText(item.edStatusReason || "");
  const comments = cleanText(item.comments || "");
  const colorCode = cleanText(item.colorCode || "GREEN").toUpperCase();

  if (!facility || !status) {
    return null;
  }

  const hospitalContact = lookupHospitalContact(facility, hospitalContactMap);
  const phones = hospitalContact.phones || [];
  const phoneDisplay = phones.length
    ? phones.map((entry) => `${entry.label}: ${entry.display}`).join(" • ")
    : "Phone not listed";
  const primaryPhone = phones.find((entry) => entry.href) || null;
  const noteChips = Array.isArray(hospitalContact.noteChips) ? hospitalContact.noteChips : [];
  const noteSearchText = noteChips.map((chip) => `${chip.category} ${chip.text}`).join(" ");

  return {
    id: cleanText(item.id || facility),
    facility,
    county,
    status,
    reason,
    comments,
    colorCode,
    tone: mapDivertTone(status, colorCode),
    toneRank: mapDivertToneRank(status, colorCode),
    brand: inferHospitalBrand(facility),
    photoUrl: hospitalContact.photoUrl || "",
    noteChips,
    statusLabel: [status, reason].filter(Boolean).join(" • "),
    detail: comments || "No additional notes provided.",
    phones,
    phoneDisplay,
    phoneHref: primaryPhone?.href || "",
    searchText: [facility, county, status, reason, comments, noteSearchText, phoneDisplay].filter(Boolean).join(" "),
    mapQuery: `${facility}, ${county} County, NJ`,
    erQuery: `${facility} emergency room, ${county} County, NJ`,
  };
}

function shouldIncludeHospital(item) {
  return (
    ["Gloucester", "Camden"].includes(item.county) ||
    ["Inspira Medical Center Elmer", "Inspira Medical Center Vineland", "Inspira Medical Center Mannington"].includes(item.facility)
  );
}

function inferHospitalBrand(facility) {
  const source = String(facility || "").toLowerCase();
  if (source.includes("cooper")) return "cooper";
  if (source.includes("jefferson")) return "jefferson";
  if (source.includes("inspira")) return "inspira";
  if (source.includes("virtua")) return "virtua";
  return "";
}

function mapDivertTone(status, colorCode) {
  const normalizedStatus = cleanText(status || "");
  if (normalizedStatus.toLowerCase() === "normal") return "normal";
  return "critical";
}

function mapDivertToneRank(status, colorCode) {
  const tone = mapDivertTone(status, colorCode);
  if (tone === "critical") return 0;
  if (tone === "warning") return 1;
  return 2;
}

function buildHospitalContactMap(contacts) {
  const map = new Map();

  for (const contact of normalizeContactsForDisplay(contacts)) {
    if (String(contact.group || "").toLowerCase() !== "hospitals") continue;
    const phoneEntries = Array.isArray(contact.phones)
      ? contact.phones.map((phone) => buildHospitalPhoneEntry(contact, phone)).filter(Boolean)
      : [];

    const contactData = {
      phones: phoneEntries,
      photoUrl: contact.photoUrl || toDataUri(contact.photoBase64),
      noteChips: buildHospitalMetaChips(contact),
    };

    if (!contactData.phones.length && !contactData.photoUrl && !contactData.noteChips.length) continue;

    const aliases = new Set([
      String(contact.company || ""),
      String(contact.name || ""),
    ]);

    for (const alias of aliases) {
      addHospitalContactAlias(map, alias, contactData);
    }
  }

  copyHospitalContactAlias(map, "Cooper Norcross University Hospital", "Cooper Emergency Department");
  copyHospitalContactAlias(map, "Cooper Norcross University Hospital", "Cooper TRAUMA");
  copyHospitalContactAlias(map, "Jefferson Cherry Hill Hospital", "Jefferson Cherry Hill");
  copyHospitalContactAlias(map, "Jefferson Stratford Hospital", "Jefferson Stratford");
  copyHospitalContactAlias(map, "Jefferson Washington Township Hospital", "Jefferson Washington Twp");
  copyHospitalContactAlias(map, "Inspira Medical Center Mullica Hill", "Inspira - Mullica Hill");
  copyHospitalContactAlias(map, "Inspira Medical Center Vineland", "Inspira Vineland");
  copyHospitalContactAlias(map, "Inspira Medical Center Elmer", "Inspira Elmer");
  copyHospitalContactAlias(map, "Inspira Medical Center Mannington", "Inspira Mannington");
  copyHospitalContactAlias(map, "Inspira Woodbury SED", "Inspira Woodbury");
  copyHospitalContactAlias(map, "Virtua Our Lady of Lourdes Hospital", "Virtua Our Lady of Lourdes");
  copyHospitalContactAlias(map, "Virtua Voorhees Hospital", "Virtua Voorhees");

  return map;
}

function buildHospitalPhoneEntry(contact, phone) {
  const display = formatPhoneDisplay(phone);
  const href = toPhoneHref(phone);
  if (!display && !href) return null;

  return {
    label: cleanText(contact.name || "Hospital"),
    display: display || cleanText(phone || ""),
    href,
  };
}

function addHospitalContactAlias(map, name, contactData) {
  const normalizedName = normalizeKey(name);
  const cleanPhones = Array.isArray(contactData?.phones) ? contactData.phones.filter(Boolean) : [];
  const cleanChips = Array.isArray(contactData?.noteChips) ? contactData.noteChips.filter(Boolean) : [];
  const photoUrl = contactData?.photoUrl || "";
  if (!normalizedName || (!cleanPhones.length && !cleanChips.length && !photoUrl)) return;

  const existing = map.get(normalizedName) || { phones: [], photoUrl: "", noteChips: [] };
  const seen = new Set(existing.phones.map((entry) => `${entry.label}|${entry.display}|${entry.href}`));

  for (const phone of cleanPhones) {
    const key = `${phone.label}|${phone.display}|${phone.href}`;
    if (!seen.has(key)) {
      existing.phones.push(phone);
      seen.add(key);
    }
  }

  if (!existing.photoUrl && photoUrl) {
    existing.photoUrl = photoUrl;
  }

  if (cleanChips.length) {
    const seenChipKeys = new Set(existing.noteChips.map((chip) => `${chip.category}|${chip.text}`));
    for (const chip of cleanChips) {
      const key = `${chip.category}|${chip.text}`;
      if (!seenChipKeys.has(key)) {
        existing.noteChips.push(chip);
        seenChipKeys.add(key);
      }
    }
  }

  map.set(normalizedName, existing);
}

function copyHospitalContactAlias(map, targetName, sourceName) {
  const sourceContact = map.get(normalizeKey(sourceName));
  if (!sourceContact) return;
  addHospitalContactAlias(map, targetName, sourceContact);
}

function lookupHospitalContact(facility, hospitalContactMap) {
  return hospitalContactMap.get(normalizeKey(facility)) || { phones: [], photoUrl: "", noteChips: [] };
}

function buildHospitalMetaChips(contact) {
  const chips = [];

  if (contact.workAddress) {
    chips.push({ category: "Address", text: cleanText(contact.workAddress) });
  }

  addHospitalAccessChips(chips, "Door", contact.doorCode);
  addHospitalAccessChips(chips, "Lounge", contact.loungeCode);

  if (contact.capabilities) {
    contact.capabilities
      .split(/,|\//g)
      .map((item) => cleanText(item))
      .filter(Boolean)
      .forEach((item) => chips.push({ category: "Capability", text: item }));
  }

  return [...chips, ...parseHospitalNoteChips(contact.notes || "")];
}

function addHospitalAccessChips(chips, fallbackCategory, value) {
  const source = cleanText(value || "");
  if (!source) return;

  const labeledPattern = /\b(door(?:\s+code)?|ems\s+lounge|lounge)(?:\s+code)?\s*:\s*([^,;|]+)/gi;
  let matched = false;
  let match;

  while ((match = labeledPattern.exec(source)) !== null) {
    const label = match[1].toLowerCase();
    const text = cleanText(match[2] || "");
    if (!text) continue;
    chips.push({ category: label.includes("lounge") ? "Lounge" : "Door", text });
    matched = true;
  }

  if (!matched) {
    chips.push({ category: fallbackCategory, text: source });
  }
}

function parseHospitalNoteChips(notes) {
  const source = cleanText(notes || "");
  if (!source) return [];

  const parts = source
    .split(/\n|;|\|/g)
    .map((part) => cleanText(part))
    .filter(Boolean);

  const chips = [];
  for (const part of parts) {
    const match = part.match(/^\s*([^:]+):\s*(.+)\s*$/);
    if (!match) continue;

    const rawLabel = match[1].trim();
    const rawValue = match[2].trim();
    const labelKey = rawLabel.toLowerCase();
    if (!rawValue) continue;

    if (labelKey.includes("address")) {
      chips.push({ category: "Address", text: rawValue });
      continue;
    }
    if (labelKey.includes("door")) {
      chips.push({ category: "Door", text: rawValue });
      continue;
    }
    if (labelKey.includes("lounge")) {
      chips.push({ category: "Lounge", text: rawValue });
      continue;
    }
    if (labelKey.includes("capab")) {
      rawValue
        .split(/,|\//g)
        .map((item) => cleanText(item))
        .filter(Boolean)
        .forEach((item) => chips.push({ category: "Capability", text: item }));
      continue;
    }

    chips.push({ category: rawLabel, text: rawValue });
  }

  return chips;
}

function formatAddress(address) {
  if (!address || typeof address !== "object") return "";
  return [address.street, address.city, address.state, address.zip, address.country]
    .map((part) => cleanText(part || ""))
    .filter(Boolean)
    .join(", ");
}

function toPhoneHref(value) {
  const normalized = String(value || "").replace(/[^\d+]/g, "");
  return normalized ? `tel:${normalized}` : "";
}

function formatPhoneDisplay(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (!digits) return "";

  if (digits.length === 11 && digits.startsWith("1")) {
    return formatPhoneDisplay(digits.slice(1));
  }

  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }

  return cleanText(value || "");
}

function renderEventsPage(events, currentYear, { embedded = false, now = new Date() } = {}) {
  const cards = events.length
    ? events
        .map(
          (event) => `<article class="event-card${event.cancelled ? " canceled" : event.happeningNow ? " happening-now" : ""}">
            <div class="event-meta">
              ${event.cancelled ? '<span class="event-pill canceled">Canceled</span>' : `<span class="event-pill">${escapeHtml(event.kind)}</span>`}
              ${!event.cancelled && event.happeningNow ? '<span class="event-pill live">Happening Now</span>' : ""}
            </div>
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
    html,body{width:100%;min-height:100%;}
    body{margin:0;font-family:Arial,Helvetica,sans-serif;background:#f4f8fc;color:#182433;}
    .page{width:100%;max-width:${embedded ? "none" : "1100px"};margin:0 auto;padding:${embedded ? "0" : "18px"};min-height:100vh;}
    .hero{background:linear-gradient(135deg,#091a30,#0f2744 50%,#245c9d);color:#fff;border-radius:${embedded ? "0" : "24px"};padding:24px;box-shadow:${embedded ? "none" : "0 18px 42px rgba(9,26,48,.12)"};}
    .grid{display:grid;grid-template-columns:1fr;gap:16px;margin-top:20px;}
    .event-card{border:1px solid #d4dfeb;border-radius:18px;padding:18px;background:#fff;box-shadow:0 10px 24px rgba(13,37,64,.05);}
    .event-card.happening-now{border-color:#f0c96c;background:linear-gradient(180deg,#fffdf5 0%,#fff6da 100%);box-shadow:0 14px 30px rgba(203,157,48,.14);}
    .event-card.canceled{border-color:#efc3c3;background:linear-gradient(180deg,#fffafa 0%,#ffe9e9 100%);box-shadow:0 14px 30px rgba(192,63,63,.12);}
    .event-meta{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px;}
    .event-pill{display:inline-flex;align-items:center;padding:6px 10px;border-radius:999px;background:#eaf2ff;color:#1f5ea7;font-size:12px;font-weight:bold;letter-spacing:.04em;text-transform:uppercase;}
    .event-pill.live{background:#fff1c9;color:#8b5d00;}
    .event-pill.canceled{background:#fde9e9;color:#b94141;}
    h1{margin:0;font-size:42px;letter-spacing:-.04em;}
    p{line-height:1.65;}
  </style>
</head>
<body>
  <div class="page">
    <section class="hero">
      <p style="margin:0 0 6px;font-size:12px;font-weight:bold;letter-spacing:.12em;text-transform:uppercase;color:rgba(255,255,255,.7);">Gloucester County EMS</p>
      <h1>${escapeHtml(String(currentYear))} Events</h1>
      <p style="margin:10px 0 0;color:rgba(255,255,255,.88);">Upcoming events from today through the end of the year, updated from the live calendar feed.</p>
    </section>
    <section class="grid">${cards}</section>
  </div>
</body>
</html>`;
}
