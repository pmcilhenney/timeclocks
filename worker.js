const TIMECLOCK_URL = "https://kiosk-secure4.aladtec.com/gcems/kiosk";
const DEFAULT_POLL_TIMEOUT_MS = 180000;
const DEFAULT_POLL_INTERVAL_MS = 5000;
const DEFAULT_POST_UPDATE_DELAY_MS = 15000;

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);

      if (request.method === "GET" && url.pathname === "/api/config") {
        return jsonResponse({
          timeclockUrl: env.TIMECLOCK_URL || TIMECLOCK_URL,
          locations: {
            clayton: "EMS Academy: Clayton",
            offsite: "Offsite",
          },
        });
      }

      if (request.method === "POST" && url.pathname === "/api/process-location") {
        const body = await request.json().catch(() => {
          throw httpError(400, "Invalid JSON request body.");
        });
        const payload = await processLocationSelection(body, env);
        return jsonResponse(payload);
      }

      return env.ASSETS.fetch(request);
    } catch (error) {
      const status = error.statusCode || 500;
      if (status >= 500) {
        console.error(error);
      }
      return jsonResponse(
        { error: error.publicMessage || error.message || "Unexpected error." },
        status,
      );
    }
  },
};

async function processLocationSelection(body, env) {
  const jamfBaseUrl = requireEnv(env, "JAMF_BASE_URL").replace(/\/+$/, "");
  const authConfig = getAuthConfig(env);
  const jamfExtensionAttributeId = Number(env.JAMF_EXTENSION_ATTRIBUTE_ID || 20);
  const jamfExtensionAttributeName =
    env.JAMF_EXTENSION_ATTRIBUTE_NAME || "No KRONOS";
  const pollTimeoutMs = Number(
    env.JAMF_PROFILE_POLL_TIMEOUT_MS || DEFAULT_POLL_TIMEOUT_MS,
  );
  const pollIntervalMs = Number(
    env.JAMF_PROFILE_POLL_INTERVAL_MS || DEFAULT_POLL_INTERVAL_MS,
  );
  const postUpdateDelayMs = Number(
    env.JAMF_POST_UPDATE_DELAY_MS || DEFAULT_POST_UPDATE_DELAY_MS,
  );
  const claytonSmartGroup =
    env.JAMF_CLAYTON_SMART_GROUP_NAME || "Academy iPads";
  const offsiteSmartGroup = env.JAMF_OFFSITE_SMART_GROUP_NAME || "No_Kronos";
  const enableGroupCheck = normalizeCompare(env.JAMF_ENABLE_GROUP_CHECK) === "true";

  const locationKey = String(body?.location || "").toLowerCase();
  const serialNumber = normalizeSerial(body?.serialNumber);
  const locationConfig = {
    clayton: {
      label: "EMS Academy: Clayton",
      extensionAttributeValue: "False",
      destinationGroupName: claytonSmartGroup,
      oppositeGroupName: offsiteSmartGroup,
      requiredGroups: enableGroupCheck ? [claytonSmartGroup] : [],
      excludedGroups: enableGroupCheck ? [offsiteSmartGroup] : [],
      requiredProfileNames: parseCsv(env.JAMF_REQUIRED_PROFILE_NAMES_CLAYTON),
      requiredProfileIdentifiers: parseCsv(
        env.JAMF_REQUIRED_PROFILE_IDENTIFIERS_CLAYTON,
      ),
    },
    offsite: {
      label: "Offsite",
      extensionAttributeValue: "True",
      destinationGroupName: offsiteSmartGroup,
      oppositeGroupName: claytonSmartGroup,
      requiredGroups: enableGroupCheck ? [offsiteSmartGroup] : [],
      excludedGroups: enableGroupCheck ? [claytonSmartGroup] : [],
      requiredProfileNames: parseCsv(env.JAMF_REQUIRED_PROFILE_NAMES_OFFSITE),
      requiredProfileIdentifiers: parseCsv(
        env.JAMF_REQUIRED_PROFILE_IDENTIFIERS_OFFSITE,
      ),
    },
  }[locationKey];

  if (!locationConfig) {
    throw httpError(400, "Select a valid location.");
  }

  if (!serialNumber) {
    throw httpError(
      400,
      "A device serial number was not found in the launch URL.",
    );
  }

  const accessToken = await fetchAccessToken(
    jamfBaseUrl,
    authConfig,
  );
  const device = await fetchMobileDevice(accessToken, jamfBaseUrl, serialNumber);
  const destinationGroupState = await tryFetchGroupMembership(
    accessToken,
    jamfBaseUrl,
    locationConfig.destinationGroupName,
    device.id,
  );
  const oppositeGroupState = await tryFetchGroupMembership(
    accessToken,
    jamfBaseUrl,
    locationConfig.oppositeGroupName,
    device.id,
  );
  const desiredExtensionAttributeValue = locationConfig.extensionAttributeValue;
  const currentValue = getExtensionAttributeValue(
    device.raw,
    jamfExtensionAttributeId,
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
      location: locationConfig.label,
      redirectUrl: env.TIMECLOCK_URL || TIMECLOCK_URL,
      redirectDelayMs: 150,
      readiness: {
        checked: true,
        ready: true,
        reason: `Device already matches ${locationConfig.label}.`,
      },
    };
  }

  const updated =
    normalizeCompare(currentValue) !== normalizeCompare(desiredExtensionAttributeValue)
      ? await updateExtensionAttribute(
          accessToken,
          jamfBaseUrl,
          serialNumber,
          jamfExtensionAttributeId,
          jamfExtensionAttributeName,
          desiredExtensionAttributeValue,
        )
      : false;

  await Promise.allSettled([
    sendBlankPush(accessToken, jamfBaseUrl, device.id),
    sendInventoryUpdate(accessToken, jamfBaseUrl, device.id),
  ]);

  if (postUpdateDelayMs > 0) {
    await delay(postUpdateDelayMs);
  }

  const readiness = await waitForDesiredState({
    accessToken,
    jamfBaseUrl,
    deviceId: device.id,
    locationConfig,
    pollIntervalMs,
    pollTimeoutMs,
  });

  return {
    ok: true,
    deviceId: device.id,
    serialNumber,
    location: locationConfig.label,
    extensionAttribute: {
      id: jamfExtensionAttributeId,
      value: desiredExtensionAttributeValue,
      changed: updated,
    },
    readiness,
    redirectUrl: env.TIMECLOCK_URL || TIMECLOCK_URL,
    redirectDelayMs: 900,
  };
}

async function fetchAccessToken(jamfBaseUrl, authConfig) {
  if (authConfig.mode === "user") {
    const response = await fetch(`${jamfBaseUrl}/api/v1/auth/token`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Basic ${authConfig.basicAuth}`,
      },
    });

    const payload = await readResponseJson(response);
    if (!response.ok || !payload.token) {
      throw httpError(
        502,
        "Jamf user token request failed.",
        payload.error_description || payload.error || JSON.stringify(payload),
      );
    }

    return payload.token;
  }

  const params = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: authConfig.clientId,
    client_secret: authConfig.clientSecret,
  });

  const response = await fetch(`${jamfBaseUrl}/api/oauth/token`, {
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

async function fetchMobileDevice(accessToken, jamfBaseUrl, serialNumber) {
  const response = await fetch(
    `${jamfBaseUrl}/JSSResource/mobiledevices/serialnumber/${encodeURIComponent(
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

async function fetchMobileDeviceById(accessToken, jamfBaseUrl, deviceId) {
  const response = await fetch(
    `${jamfBaseUrl}/JSSResource/mobiledevices/id/${encodeURIComponent(
      deviceId,
    )}/subset/General&ExtensionAttributes&ConfigurationProfiles`,
    {
      headers: jamfHeaders(accessToken),
    },
  );

  const payload = await readResponseJson(response);
  if (!response.ok) {
    throw httpError(
      502,
      "Unable to refresh Jamf mobile device state.",
      JSON.stringify(payload),
    );
  }

  const mobileDevice = payload.mobile_device || payload;
  return {
    id: extractDeviceId(mobileDevice) || deviceId,
    raw: mobileDevice,
  };
}

function getExtensionAttributeValue(device, attributeId) {
  const attributes =
    device.extension_attributes ||
    device.general?.extension_attributes ||
    [];
  const match = attributes.find(
    (attribute) => Number(attribute.id) === Number(attributeId),
  );
  return match ? String(match.value ?? "") : "";
}

async function updateExtensionAttribute(
  accessToken,
  jamfBaseUrl,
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
    `${jamfBaseUrl}/JSSResource/mobiledevices/serialnumber/${encodeURIComponent(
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

  const payload = await response.text();
  if (!response.ok) {
    throw httpError(
      502,
      summarizeJamfFailure("Jamf extension attribute update failed.", payload),
      payload,
    );
  }

  return true;
}

async function sendBlankPush(accessToken, jamfBaseUrl, deviceId) {
  const response = await fetch(
    `${jamfBaseUrl}/JSSResource/mobiledevicecommands/command/BlankPush/id/${encodeURIComponent(
      deviceId,
    )}`,
    {
      method: "POST",
      headers: jamfHeaders(accessToken),
    },
  );

  if (!response.ok) {
    const payload = await response.text();
    throw httpError(502, "Unable to send blank push to the iPad.", payload);
  }
}

async function sendInventoryUpdate(accessToken, jamfBaseUrl, deviceId) {
  const response = await fetch(
    `${jamfBaseUrl}/JSSResource/mobiledevicecommands/command/UpdateInventory/id/${encodeURIComponent(
      deviceId,
    )}`,
    {
      method: "POST",
      headers: jamfHeaders(accessToken),
    },
  );

  if (!response.ok) {
    const payload = await response.text();
    throw httpError(502, "Unable to request Jamf inventory refresh.", payload);
  }
}

async function waitForDesiredState({
  accessToken,
  jamfBaseUrl,
  deviceId,
  locationConfig,
  pollIntervalMs,
  pollTimeoutMs,
}) {
  const requiredNames = locationConfig.requiredProfileNames || [];
  const requiredIdentifiers = locationConfig.requiredProfileIdentifiers || [];
  const requiredGroups = locationConfig.requiredGroups || [];
  const excludedGroups = locationConfig.excludedGroups || [];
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

  const deadline = Date.now() + pollTimeoutMs;
  let lastSeenProfiles = [];
  let lastGroupStates = [];

  while (Date.now() < deadline) {
    const device = await fetchMobileDeviceById(accessToken, jamfBaseUrl, deviceId);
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
            fetchGroupMembership(accessToken, jamfBaseUrl, groupName, deviceId),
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

    await delay(pollIntervalMs);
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

async function fetchGroupMembership(accessToken, jamfBaseUrl, groupName, deviceId) {
  const response = await fetch(
    `${jamfBaseUrl}/JSSResource/mobiledevicegroups/name/${encodeURIComponent(groupName)}`,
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

  const group = payload.mobile_device_group || payload.mobiledevicegroup || payload;
  const members = Array.isArray(group.mobile_devices)
    ? group.mobile_devices
    : Array.isArray(group.mobile_device_group?.mobile_devices)
      ? group.mobile_device_group.mobile_devices
      : [];

  return {
    name: groupName,
    isMember: members.some((member) => Number(member.id) === Number(deviceId)),
  };
}

async function tryFetchGroupMembership(accessToken, jamfBaseUrl, groupName, deviceId) {
  if (!groupName) {
    return null;
  }

  try {
    return await fetchGroupMembership(accessToken, jamfBaseUrl, groupName, deviceId);
  } catch (error) {
    console.warn(`Skipping fast-path smart-group check for ${groupName}: ${error.message}`);
    return null;
  }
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

  return {
    checked: true,
    ready: [...nameMatches, ...identifierMatches].every(Boolean),
    matchedProfiles: [...nameMatches, ...identifierMatches]
      .filter(Boolean)
      .map((profile) => ({
        id: profile.id,
        name: profile.name,
        identifier: profile.identifier,
      })),
  };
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

function parseCsv(value) {
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeSerial(value) {
  return String(value || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

function normalizeCompare(value) {
  return String(value || "").trim().toLowerCase();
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

function getAuthConfig(env) {
  return {
    mode: "client",
    clientId: env.JAMF_CLIENT_ID || "3bfc2526-7457-4e76-8cd2-a315bfa00ee0",
    clientSecret: requireEnv(env, "JAMF_CLIENT_SECRET"),
  };
}

function requireEnv(env, name) {
  const value = env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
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

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function httpError(statusCode, publicMessage, internalMessage) {
  const error = new Error(internalMessage || publicMessage);
  error.statusCode = statusCode;
  error.publicMessage = publicMessage;
  return error;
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

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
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
