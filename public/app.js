const buttons = Array.from(document.querySelectorAll(".location-button"));
const statusPanel = document.querySelector(".status-panel");
const spinnerWrap = document.querySelector(".spinner-wrap");
const statusTitle = document.querySelector(".status-title");
const statusCopy = document.querySelector(".status-copy");

const STATUS_STEPS = {
  locating: {
    title: "Looking up iPad",
    copy: "Checking Jamf for this device using the serial number from the web clip URL.",
  },
  attribute: {
    title: "Confirming device status",
    copy: "Verifying the Timeclock extension attribute and updating it only if needed.",
  },
  profiles: {
    title: "Waiting for certificate profile",
    copy: "Jamf is being polled until the required configuration profile appears on the iPad.",
  },
  redirect: {
    title: "Opening timeclock",
    copy: "The device is ready. Redirecting to the GCEMS Academy timeclock now.",
  },
};

buttons.forEach((button) => {
  button.addEventListener("click", async () => {
    const location = button.dataset.location;
    const serialNumber = extractSerialNumber(window.location.href);

    if (!serialNumber) {
      setStatus(
        "error",
        "Serial number missing",
        "This web clip URL does not include a readable serial number. Add it as ?sn=SERIAL or ?serialNumber=SERIAL.",
      );
      return;
    }

    setBusy(true);
    setStatus("default", STATUS_STEPS.locating.title, STATUS_STEPS.locating.copy);
    let profileStatusTimer = 0;

    try {
      await pause(450);
      setStatus("default", STATUS_STEPS.attribute.title, STATUS_STEPS.attribute.copy);
      profileStatusTimer = window.setTimeout(() => {
        setStatus("default", STATUS_STEPS.profiles.title, STATUS_STEPS.profiles.copy);
      }, 2200);

      const response = await fetch("/api/process-location", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ location, serialNumber }),
      });

      const payload = await response.json();
      window.clearTimeout(profileStatusTimer);

      if (!response.ok) {
        throw new Error(payload.error || "Unable to process device selection.");
      }

      setStatus("success", STATUS_STEPS.redirect.title, STATUS_STEPS.redirect.copy);
      window.setTimeout(() => {
        window.location.assign(payload.redirectUrl);
      }, 900);
    } catch (error) {
      window.clearTimeout(profileStatusTimer);
      setBusy(false);
      setStatus(
        "error",
        "Unable to finish setup",
        error.message || "The Jamf request did not complete successfully.",
      );
    }
  });
});

function setBusy(isBusy) {
  buttons.forEach((button) => {
    button.disabled = isBusy;
    button.setAttribute("aria-disabled", String(isBusy));
  });
  spinnerWrap.hidden = !isBusy;
}

function setStatus(tone, title, copy) {
  statusPanel.dataset.tone = tone;
  statusTitle.textContent = title;
  statusCopy.textContent = copy;
}

function extractSerialNumber(rawUrl) {
  try {
    const url = new URL(rawUrl);
    const queryCandidates = [
      "sn",
      "serial",
      "serialnumber",
      "serialNumber",
      "deviceSerialNumber",
    ];

    for (const key of queryCandidates) {
      const value = url.searchParams.get(key);
      if (isLikelySerial(value)) {
        return normalizeSerial(value);
      }
    }

    const pathCandidates = url.pathname
      .split("/")
      .map((segment) => safeDecodeURIComponent(segment))
      .filter(Boolean);

    for (const segment of pathCandidates.reverse()) {
      if (isLikelySerial(segment)) {
        return normalizeSerial(segment);
      }
    }
  } catch {
    const fallback = String(rawUrl || "").match(/[A-Z0-9]{8,20}/i);
    return fallback ? normalizeSerial(fallback[0]) : "";
  }

  return "";
}

function isLikelySerial(value) {
  const normalized = normalizeSerial(value);
  return normalized.length >= 8 && normalized.length <= 20;
}

function normalizeSerial(value) {
  return String(value || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

function pause(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function safeDecodeURIComponent(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
