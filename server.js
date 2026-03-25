const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

loadDotEnv(path.join(__dirname, ".env"));

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, "public");

const JAMF_BASE_URL = requireEnv("JAMF_BASE_URL").replace(/\/+$/, "");
const JAMF_CLIENT_ID =
  process.env.JAMF_CLIENT_ID || "3bfc2526-7457-4e76-8cd2-a315bfa00ee0";
const JAMF_CLIENT_SECRET = requireEnv("JAMF_CLIENT_SECRET");
const JAMF_EXTENSION_ATTRIBUTE_ID = Number(
  process.env.JAMF_EXTENSION_ATTRIBUTE_ID || 20,
);
const JAMF_EXTENSION_ATTRIBUTE_NAME =
  process.env.JAMF_EXTENSION_ATTRIBUTE_NAME || "No KRONOS";
const TIMECLOCK_URL =
  process.env.TIMECLOCK_URL || "https://kiosk-secure4.aladtec.com/gcems/kiosk";
const PROFILE_POLL_TIMEOUT_MS = Number(
  process.env.JAMF_PROFILE_POLL_TIMEOUT_MS || 180000,
);
const PROFILE_POLL_INTERVAL_MS = Number(
  process.env.JAMF_PROFILE_POLL_INTERVAL_MS || 5000,
);
const POST_UPDATE_DELAY_MS = Number(
  process.env.JAMF_POST_UPDATE_DELAY_MS || 15000,
);
const CLAYTON_SMART_GROUP_NAME =
  process.env.JAMF_CLAYTON_SMART_GROUP_NAME || "Academy iPads";
const OFFSITE_SMART_GROUP_NAME =
  process.env.JAMF_OFFSITE_SMART_GROUP_NAME || "No_Kronos";
const ENABLE_GROUP_CHECK =
  normalizeCompare(process.env.JAMF_ENABLE_GROUP_CHECK) === "true";

const LOCATION_CONFIG = {
  clayton: {
    label: "EMS Academy: Clayton",
    extensionAttributeValue: "False",
    destinationGroupName: CLAYTON_SMART_GROUP_NAME,
    oppositeGroupName: OFFSITE_SMART_GROUP_NAME,
    requiredGroups: ENABLE_GROUP_CHECK ? [CLAYTON_SMART_GROUP_NAME] : [],
    excludedGroups: ENABLE_GROUP_CHECK ? [OFFSITE_SMART_GROUP_NAME] : [],
    requiredProfileNames: parseCsv(process.env.JAMF_REQUIRED_PROFILE_NAMES_CLAYTON),
    requiredProfileIdentifiers: parseCsv(
      process.env.JAMF_REQUIRED_PROFILE_IDENTIFIERS_CLAYTON,
    ),
  },
  offsite: {
    label: "Offsite",
    extensionAttributeValue: "True",
    destinationGroupName: OFFSITE_SMART_GROUP_NAME,
    oppositeGroupName: CLAYTON_SMART_GROUP_NAME,
    requiredGroups: ENABLE_GROUP_CHECK ? [OFFSITE_SMART_GROUP_NAME] : [],
    excludedGroups: ENABLE_GROUP_CHECK ? [CLAYTON_SMART_GROUP_NAME] : [],
    requiredProfileNames: parseCsv(process.env.JAMF_REQUIRED_PROFILE_NAMES_OFFSITE),
    requiredProfileIdentifiers: parseCsv(
      process.env.JAMF_REQUIRED_PROFILE_IDENTIFIERS_OFFSITE,
    ),
  },
};

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (req.method === "GET" && url.pathname === "/api/config") {
      return sendJson(res, 200, {
        timeclockUrl: TIMECLOCK_URL,
        locations: {
          clayton: LOCATION_CONFIG.clayton.label,
          offsite: LOCATION_CONFIG.offsite.label,
        },
      });
    }

    if (req.method === "POST" && url.pathname === "/api/process-location") {
      const body = await readJsonBody(req);
      const result = await processLocationSelection(body);
      return sendJson(res, 200, result);
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      return sendJson(res, 405, { error: "Method not allowed." });
    }

    return serveStatic(req, res, url.pathname);
  } catch (error) {
    const status = error.statusCode || 500;
    if (status >= 500) {
      console.error(error);
    }
    return sendJson(res, status, { error: error.publicMessage || error.message });
  }
});

server.listen(PORT, () => {
  console.log(`GCEMS Academy landing page listening on http://localhost:${PORT}`);
});

async function processLocationSelection(body) {
  const locationKey = String(body?.location || "").toLowerCase();
  const serialNumber = normalizeSerial(body?.serialNumber);
  const location = LOCATION_CONFIG[locationKey];

  if (!location) {
    throw httpError(400, "Select a valid location.");
  }

  if (!serialNumber) {
    throw httpError(
      400,
      "A device serial number was not found in the launch URL.",
    );
  }

  const accessToken = await fetchAccessToken();
  const device = await fetchMobileDevice(accessToken, serialNumber);
  const destinationGroupState = await tryFetchGroupMembership(
    accessToken,
    location.destinationGroupName,
    device.id,
  );
  const oppositeGroupState = await tryFetchGroupMembership(
    accessToken,
    location.oppositeGroupName,
    device.id,
  );
  const desiredExtensionAttributeValue = location.extensionAttributeValue;
  const currentValue = getExtensionAttributeValue(
    device,
    JAMF_EXTENSION_ATTRIBUTE_ID,
  );

  if (
    destinationGroupState?.isMember &&
    oppositeGroupState?.isMember === false &&
    normalizeCompare(currentValue) === normalizeCompare(desiredExtensionAttributeValue)
  ) {
    return {
      ok: true,
      fastPath: true,
      deviceId: device.id,
      serialNumber,
      location: location.label,
      redirectUrl: TIMECLOCK_URL,
      redirectDelayMs: 150,
      readiness: {
        checked: true,
        ready: true,
        reason: `Device already matches ${location.label}.`,
      },
    };
  }
  const updated =
    normalizeCompare(currentValue) !== normalizeCompare(desiredExtensionAttributeValue)
      ? await updateExtensionAttribute(
          accessToken,
          serialNumber,
          JAMF_EXTENSION_ATTRIBUTE_ID,
          JAMF_EXTENSION_ATTRIBUTE_NAME,
          desiredExtensionAttributeValue,
        )
      : false;

  await Promise.allSettled([
    sendBlankPush(accessToken, device.id),
    sendInventoryUpdate(accessToken, device.id),
  ]);

  if (POST_UPDATE_DELAY_MS > 0) {
    await delay(POST_UPDATE_DELAY_MS);
  }

  const readinessResult = await waitForDesiredState(
    accessToken,
    device.id,
    location,
  );

  return {
    ok: true,
    deviceId: device.id,
    serialNumber,
    location: location.label,
    extensionAttribute: {
      id: JAMF_EXTENSION_ATTRIBUTE_ID,
      value: desiredExtensionAttributeValue,
      changed: updated,
    },
    readiness: readinessResult,
    redirectUrl: TIMECLOCK_URL,
    redirectDelayMs: 900,
  };
}

async function fetchAccessToken() {
  const params = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: JAMF_CLIENT_ID,
    client_secret: JAMF_CLIENT_SECRET,
  });

  const response = await fetch(`${JAMF_BASE_URL}/api/oauth/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: params.toString(),
  });

  const payload = await readResponseJson(response);

  if (!response.ok || !payload.access_token) {
    throw httpError(
      502,
      "Jamf token request failed.",
      payload.error_description || payload.error || JSON.stringify(payload),
    );
  }

  return payload.access_token;
}

async function fetchMobileDevice(accessToken, serialNumber) {
  const response = await fetch(
    `${JAMF_BASE_URL}/JSSResource/mobiledevices/serialnumber/${encodeURIComponent(
      serialNumber,
    )}/subset/General&ExtensionAttributes`,
    {
      headers: jamfHeaders(accessToken),
    },
  );

  const payload = await readResponseJson(response);

  if (!response.ok) {
    throw httpError(
      response.status === 404 ? 404 : 502,
      `Unable to find a Jamf mobile device for serial number ${serialNumber}.`,
      JSON.stringify(payload),
    );
  }

  const mobileDevice = payload.mobile_device || payload;
  const deviceId = extractDeviceId(mobileDevice);

  if (!deviceId) {
    throw httpError(
      502,
      "Jamf returned a mobile device without an ID.",
      JSON.stringify(mobileDevice),
    );
  }

  return {
    id: deviceId,
    raw: mobileDevice,
  };
}

function getExtensionAttributeValue(device, attributeId) {
  const attributes =
    device.raw.extension_attributes ||
    device.raw.general?.extension_attributes ||
    [];
  const match = attributes.find(
    (attribute) => Number(attribute.id) === Number(attributeId),
  );
  return match ? String(match.value ?? "") : "";
}

async function updateExtensionAttribute(
  accessToken,
  serialNumber,
  attributeId,
  attributeName,
  value,
) {
  const xmlBody = [
    "<mobile_device>",
    "  <extension_attributes>",
    "    <extension_attribute>",
    `      <id>${escapeXml(attributeId)}</id>`,
    `      <name>${escapeXml(attributeName)}</name>`,
    `      <value>${escapeXml(value)}</value>`,
    "    </extension_attribute>",
    "  </extension_attributes>",
    "</mobile_device>",
  ].join("\n");

  const response = await fetch(
    `${JAMF_BASE_URL}/JSSResource/mobiledevices/serialnumber/${encodeURIComponent(
      serialNumber,
    )}`,
    {
      method: "PUT",
      headers: {
        ...jamfHeaders(accessToken),
        "Content-Type": "application/xml",
      },
      body: xmlBody,
    },
  );

  const payload = await readResponseText(response);

  if (!response.ok) {
    throw httpError(
      502,
      summarizeJamfFailure("Jamf extension attribute update failed.", payload),
      payload,
    );
  }

  return true;
}

async function sendBlankPush(accessToken, deviceId) {
  const response = await fetch(
    `${JAMF_BASE_URL}/JSSResource/mobiledevicecommands/command/BlankPush/id/${encodeURIComponent(
      deviceId,
    )}`,
    {
      method: "POST",
      headers: jamfHeaders(accessToken),
    },
  );

  if (!response.ok) {
    const payload = await readResponseText(response);
    throw httpError(502, "Unable to send blank push to the iPad.", payload);
  }
}

async function sendInventoryUpdate(accessToken, deviceId) {
  const response = await fetch(
    `${JAMF_BASE_URL}/JSSResource/mobiledevicecommands/command/UpdateInventory/id/${encodeURIComponent(
      deviceId,
    )}`,
    {
      method: "POST",
      headers: jamfHeaders(accessToken),
    },
  );

  if (!response.ok) {
    const payload = await readResponseText(response);
    throw httpError(502, "Unable to request Jamf inventory refresh.", payload);
  }
}

async function waitForDesiredState(accessToken, deviceId, location) {
  const requiredNames = location.requiredProfileNames;
  const requiredIdentifiers = location.requiredProfileIdentifiers;
  const requiredGroups = location.requiredGroups || [];
  const excludedGroups = location.excludedGroups || [];
  const wantsGroupCheck = requiredGroups.length > 0 || excludedGroups.length > 0;
  const wantsProfileCheck =
    requiredNames.length > 0 || requiredIdentifiers.length > 0;

  if (!wantsGroupCheck && !wantsProfileCheck) {
    return {
      checked: false,
      ready: true,
      groupState: {
        checked: false,
        ready: true,
        matchedGroups: [],
        states: [],
      },
      profileState: {
        checked: false,
        ready: true,
        matchedProfiles: [],
      },
      matchedProfiles: [],
      reason:
        "No group or profile readiness checks are configured. Redirecting after Jamf update and push.",
    };
  }

  const deadline = Date.now() + PROFILE_POLL_TIMEOUT_MS;
  let lastSeenProfiles = [];
  let lastGroupStates = [];

  while (Date.now() < deadline) {
    const device = await fetchMobileDeviceById(accessToken, deviceId);
    const installedProfiles = extractInstalledProfiles(device.raw);
    lastSeenProfiles = installedProfiles;
    const profileMatch = wantsProfileCheck
      ? matchProfiles(installedProfiles, requiredNames, requiredIdentifiers)
      : {
          checked: false,
          ready: true,
          matchedProfiles: [],
        };
    const groupStates = wantsGroupCheck
      ? await Promise.all(
          [...requiredGroups, ...excludedGroups].map((groupName) =>
            fetchGroupMembership(accessToken, groupName, deviceId),
          ),
        )
      : [];
    lastGroupStates = groupStates;
    const groupMatch = wantsGroupCheck
      ? evaluateGroupStates(groupStates, requiredGroups)
      : {
          checked: false,
          ready: true,
          matchedGroups: [],
          states: [],
        };

    if (groupMatch.ready && profileMatch.ready) {
      return {
        checked: true,
        ready: true,
        groupState: groupMatch,
        profileState: profileMatch,
        matchedProfiles: profileMatch.matchedProfiles,
      };
    }

    await delay(PROFILE_POLL_INTERVAL_MS);
  }

  throw httpError(
    504,
    "Jamf did not reach the expected smart-group or profile state before timeout.",
    JSON.stringify({
      groups: lastGroupStates,
      profiles: lastSeenProfiles.slice(0, 10),
    }),
  );
}

async function fetchMobileDeviceById(accessToken, deviceId) {
  const response = await fetch(
    `${JAMF_BASE_URL}/JSSResource/mobiledevices/id/${encodeURIComponent(
      deviceId,
    )}/subset/General&ExtensionAttributes&ConfigurationProfiles`,
    {
      headers: jamfHeaders(accessToken),
    },
  );

  const payload = await readResponseJson(response);

  if (!response.ok) {
    throw httpError(502, "Unable to refresh Jamf mobile device state.", JSON.stringify(payload));
  }

  const mobileDevice = payload.mobile_device || payload;
  return {
    id: extractDeviceId(mobileDevice) || deviceId,
    raw: mobileDevice,
  };
}

function extractInstalledProfiles(device) {
  const pools = [
    device.configuration_profiles,
    device.mobile_device_configuration_profiles,
    device.installed_profiles,
    device.profiles,
    device.general?.configuration_profiles,
  ].filter(Array.isArray);

  const profiles = [];

  for (const pool of pools) {
    for (const profile of pool) {
      profiles.push({
        id: stringOrEmpty(profile.id),
        name: stringOrEmpty(
          profile.display_name || profile.name || profile.profile_name,
        ),
        identifier: stringOrEmpty(
          profile.identifier || profile.profile_identifier || profile.uuid,
        ),
      });
    }
  }

  return dedupeProfiles(profiles.filter((profile) => profile.name || profile.identifier));
}

function matchProfiles(installedProfiles, requiredNames, requiredIdentifiers) {
  if (requiredNames.length === 0 && requiredIdentifiers.length === 0) {
    return {
      checked: false,
      ready: true,
      reason: "No required profile names or identifiers were configured.",
      matchedProfiles: [],
    };
  }

  const nameMatches = requiredNames.map((requiredName) =>
    installedProfiles.find(
      (profile) => normalizeCompare(profile.name) === normalizeCompare(requiredName),
    ),
  );
  const identifierMatches = requiredIdentifiers.map((requiredIdentifier) =>
    installedProfiles.find(
      (profile) =>
        normalizeCompare(profile.identifier) ===
        normalizeCompare(requiredIdentifier),
    ),
  );

  const ready = [...nameMatches, ...identifierMatches].every(Boolean);
  const matchedProfiles = [...nameMatches, ...identifierMatches]
    .filter(Boolean)
    .map((profile) => ({
      id: profile.id,
      name: profile.name,
      identifier: profile.identifier,
    }));

  return { ready, matchedProfiles };
}

async function fetchGroupMembership(accessToken, groupName, deviceId) {
  const response = await fetch(
    `${JAMF_BASE_URL}/JSSResource/mobiledevicegroups/name/${encodeURIComponent(groupName)}`,
    {
      headers: jamfHeaders(accessToken),
    },
  );

  const payload = await readResponseJson(response);

  if (!response.ok) {
    throw httpError(
      502,
      `Unable to read Jamf mobile device group "${groupName}".`,
      JSON.stringify(payload),
    );
  }

  const group =
    payload.mobile_device_group ||
    payload.mobiledevicegroup ||
    payload;
  const members = Array.isArray(group.mobile_devices)
    ? group.mobile_devices
    : Array.isArray(group.mobile_device_group?.mobile_devices)
      ? group.mobile_device_group.mobile_devices
      : [];
  const containsDevice = members.some(
    (member) => Number(member.id) === Number(deviceId),
  );

  return {
    name: groupName,
    isMember: containsDevice,
  };
}

async function tryFetchGroupMembership(accessToken, groupName, deviceId) {
  if (!groupName) {
    return null;
  }

  try {
    return await fetchGroupMembership(accessToken, groupName, deviceId);
  } catch (error) {
    console.warn(`Skipping fast-path smart-group check for ${groupName}: ${error.message}`);
    return null;
  }
}

function evaluateGroupStates(groupStates, requiredGroups) {
  const requiredGroupSet = new Set(requiredGroups.map(normalizeCompare));
  const matched = [];
  let ready = true;

  for (const state of groupStates) {
    const shouldBeMember = requiredGroupSet.has(normalizeCompare(state.name));
    const isCorrect = shouldBeMember ? state.isMember : !state.isMember;
    if (shouldBeMember && state.isMember) {
      matched.push(state.name);
    }
    if (!isCorrect) {
      ready = false;
    }
  }

  return {
    ready,
    matchedGroups: matched,
    states: groupStates,
  };
}

function jamfHeaders(accessToken) {
  return {
    Accept: "application/json",
    Authorization: `Bearer ${accessToken}`,
  };
}

function normalizeSerial(value) {
  const serial = String(value || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  return serial || "";
}

function parseCsv(value) {
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function stringOrEmpty(value) {
  return value == null ? "" : String(value).trim();
}

function extractDeviceId(mobileDevice) {
  const candidates = [
    mobileDevice?.id,
    mobileDevice?.general?.id,
    mobileDevice?.general?.mobile_device_id,
  ];

  for (const candidate of candidates) {
    const parsed = Number(candidate);
    if (parsed) {
      return parsed;
    }
  }

  return 0;
}

function normalizeCompare(value) {
  return String(value || "").trim().toLowerCase();
}

function dedupeProfiles(profiles) {
  const seen = new Set();
  return profiles.filter((profile) => {
    const key = `${normalizeCompare(profile.name)}::${normalizeCompare(
      profile.identifier,
    )}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function serveStatic(req, res, pathname) {
  if (pathname === "/logo.png") {
    return streamFile(req, res, path.join(__dirname, "logo.png"));
  }

  const safePath = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.normalize(path.join(PUBLIC_DIR, safePath));

  if (!filePath.startsWith(PUBLIC_DIR)) {
    return sendJson(res, 403, { error: "Forbidden." });
  }

  return streamFile(req, res, filePath);
}

function streamFile(req, res, filePath) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return sendJson(res, 404, { error: "Not found." });
  }

  if (stat.isDirectory()) {
    return sendJson(res, 404, { error: "Not found." });
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
    "Content-Length": stat.size,
  });

  if (req.method === "HEAD") {
    res.end();
    return;
  }

  fs.createReadStream(filePath).pipe(res);
}

async function readJsonBody(req) {
  const chunks = [];

  for await (const chunk of req) {
    chunks.push(chunk);
  }

  if (chunks.length === 0) {
    return {};
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw httpError(400, "Invalid JSON request body.");
  }
}

async function readResponseJson(response) {
  const text = await response.text();
  if (!text) {
    return {};
  }

  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

async function readResponseText(response) {
  return response.text();
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function httpError(statusCode, publicMessage, internalMessage) {
  const error = new Error(internalMessage || publicMessage);
  error.statusCode = statusCode;
  error.publicMessage = publicMessage;
  return error;
}

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) {
    return;
  }

  const source = fs.readFileSync(filePath, "utf8");
  for (const line of source.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const separatorIndex = trimmed.indexOf("=");
    if (separatorIndex === -1) {
      continue;
    }

    const key = trimmed.slice(0, separatorIndex).trim();
    const value = trimmed.slice(separatorIndex + 1).trim();

    if (!process.env[key]) {
      process.env[key] = stripWrappingQuotes(value);
    }
  }
}

function stripWrappingQuotes(value) {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }

  return value;
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function summarizeJamfFailure(prefix, rawPayload) {
  const text = String(rawPayload || "").replace(/\s+/g, " ").trim();
  if (!text) {
    return prefix;
  }

  const messageMatch =
    text.match(/<message>(.*?)<\/message>/i) ||
    text.match(/<p>(.*?)<\/p>/i) ||
    text.match(/"message"\s*:\s*"([^"]+)"/i);
  const detail = messageMatch ? messageMatch[1] : text.slice(0, 220);
  return `${prefix} ${detail}`.trim();
}
