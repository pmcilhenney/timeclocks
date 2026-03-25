const buttons = Array.from(document.querySelectorAll(".location-button"));
const statusPanel = document.querySelector(".status-panel");
const statusTitle = document.querySelector(".status-title");
const statusCopy = document.querySelector(".status-copy");
const processingOverlay = document.querySelector(".processing-overlay");
const processingTitle = document.querySelector(".processing-title");
const processingCopy = document.querySelector(".processing-copy");
const launchOverlay = document.querySelector(".launch-overlay");

const STATUS_STEPS = {
  locating: {
    title: "Getting things ready",
    copy: "Finding your iPad and preparing your timeclock.",
  },
  attribute: {
    title: "Saving your location",
    copy: "Updating this iPad for the correct timeclock access.",
  },
  profiles: {
    title: "Finishing setup",
    copy: "Please wait while the required access finishes downloading.",
  },
  redirect: {
    title: "Opening timeclock",
    copy: "Everything is ready. Opening your timeclock now.",
  },
};

buttons.forEach((button) => {
  button.addEventListener("click", async () => {
    const location = button.dataset.location;
    const serialNumber = extractSerialNumber(window.location.href);
    let overlayTimer = 0;

    if (!serialNumber) {
      setStatus(
        "error",
        "Serial number missing",
        "This iPad launch link is missing its device serial number.",
      );
      return;
    }

    setStatus("default", STATUS_STEPS.locating.title, STATUS_STEPS.locating.copy);
    let profileStatusTimer = 0;
    setButtonsDisabled(true);

    try {
      overlayTimer = window.setTimeout(() => {
        setBusy(true);
        setStatus("default", STATUS_STEPS.attribute.title, STATUS_STEPS.attribute.copy);
        profileStatusTimer = window.setTimeout(() => {
          setStatus("default", STATUS_STEPS.profiles.title, STATUS_STEPS.profiles.copy);
        }, 2200);
      }, 650);

      const response = await fetch("/api/process-location", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ location, serialNumber }),
      });

      const payload = await response.json();
      window.clearTimeout(overlayTimer);
      window.clearTimeout(profileStatusTimer);

      if (!response.ok) {
        throw new Error(payload.error || "Unable to process device selection.");
      }

      setStatus("success", STATUS_STEPS.redirect.title, STATUS_STEPS.redirect.copy);
      setBusy(false);
      beginLaunch();
      window.setTimeout(() => {
        window.location.replace(payload.redirectUrl);
      }, payload.redirectDelayMs || 900);
    } catch (error) {
      window.clearTimeout(overlayTimer);
      window.clearTimeout(profileStatusTimer);
      setBusy(false);
      setButtonsDisabled(false);
      setStatus(
        "error",
        "Unable to finish setup",
        error.message || "The Jamf request did not complete successfully.",
      );
    }
  });
});

function setBusy(isBusy) {
  document.body.classList.toggle("processing", isBusy);
  setButtonsDisabled(isBusy);
  processingOverlay.hidden = !isBusy;
  processingOverlay.setAttribute("aria-hidden", String(!isBusy));
  if (isBusy) {
    document.body.classList.remove("launching");
    launchOverlay.hidden = true;
    launchOverlay.setAttribute("aria-hidden", "true");
  }
}

function setButtonsDisabled(isDisabled) {
  buttons.forEach((button) => {
    button.disabled = isDisabled;
    button.setAttribute("aria-disabled", String(isDisabled));
  });
}

function setStatus(tone, title, copy) {
  statusPanel.dataset.tone = tone;
  statusTitle.textContent = title;
  statusCopy.textContent = copy;
  processingTitle.textContent = title;
  processingCopy.textContent = copy;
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

function beginLaunch() {
  document.body.classList.add("launching");
  launchOverlay.hidden = false;
  launchOverlay.setAttribute("aria-hidden", "false");
}

function safeDecodeURIComponent(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
