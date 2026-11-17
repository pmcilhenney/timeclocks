const STATION_ID_PATTERN = /\b(?:ODS|Office|\d{2}-\d)\b/i;
const ALADETEC_4523_GRID_ROWS = [
  ...buildAladtecRows("82-1", "82-1", [
    [550404, 550408, 550412],
    [550405, 550409, 550413],
    [550406, 550410, 550414],
  ]),
  ...buildAladtecRows("82-2", "82-2", [
    [550407, 550411, 550415],
    [550425, 550426, 550427],
  ]),
  ...buildAladtecRows("82-3", "82-3", [
    [550431, 550432, 550433],
    [550437, 550438, 550439],
  ]),
  ...buildAladtecRows("82-4", "82-4", [
    [550443, 550444, 550445],
    [550449, 550450, 550451],
  ]),
  ...buildAladtecRows("82-5", "82-5", [
    [550455, 550456, 550457],
    [550461, 550462, 550463],
    [550467, 550468, 550469],
  ]),
  ...buildAladtecRows("82-6", "82-6", [
    [550473, 550474, 550475],
    [550479, 550480, 550481],
  ]),
  ...buildAladtecRows("82-7", "82-7", [
    [550485, 550486, 550487],
    [550491, 550492, 550493],
    [550497, 550498, 550499],
  ]),
  ...buildAladtecRows("82-8", "82-8", [
    [550503, 550504, 550505],
    [550509, 550510, 550511],
    [550515, 550516, 550517],
  ]),
  ...buildAladtecRows("83-1", "83-1", [
    [550527, 550528, 550529],
    [550533, 550534, 550535],
  ]),
  ...buildAladtecRows("83-2", "83-2", [
    [550539, 550540, 550541],
    [550545, 550546, 550547],
  ]),
  ...buildAladtecRows("83-3", "83-3", [
    [550551, 550552, 550553],
    [550557, 550558, 550559],
  ]),
  ...buildAladtecRows("83-4", "83-4", [
    [550563, 550564, 550565],
    [550569, 550570, 550571],
  ]),
  ...buildAladtecRows("83-5", "83-5", [
    [550575, 550576, 550577],
    [550581, 550582, 550583],
  ]),
  ...buildAladtecRows("83-6", "83-6", [
    [550587, 550588, 550589],
  ]),
  ...buildAladtecRows("83-7", "83-7", [
    [550599, 550600, 550601],
    [550605, 550606, 550607],
  ]),
  ...buildAladtecRows("83-8", "83-8", [
    [550617, 550618, 550619],
    [550623, 550624, 550625],
  ]),
  ...buildAladtecRows("84-1", "84-1", [
    [551464, 551465, 551466],
  ]),
  ...buildAladtecRows("84-2", "84-2", [
    [551470, 551471, 551472],
    [551476, 551477, 551478],
    [551482, 551483, 551484],
  ]),
  ...buildAladtecRows("84-3", "84-3", [
    [551488, 551489, 551490],
    [551494, 551495, 551496],
  ]),
  ...buildAladtecRows("__fenceline__", "Fenceline", [
    [550642, 550643, 550644],
    [550654, 550655, 550656],
    [550732, 550733, 550734],
    [550738, 550739, 550740],
    [550744, 550745, 550746],
    [550750, 550751, 550752],
    [550786, 550787, 550788],
    [550810, 550811, 550812],
    [550816, 550817, 550818],
    [571881, 571882, 571883],
    [571887, 571888, 571889],
    [626607, 626608, 626609],
  ]),
  ...buildAladtecRows("ODS", "Off Site Vehicles", [
    [550904, 550914, 550921],
    [550906, 550915, 550922],
    [550908, 550916, 550923],
    [550912, 550918, 550925],
    [560736, 560737, 560738],
  ]),
  ...buildAladtecHqRows([
    ["SUV-8202", 550837],
    ["SUV-8807", 550839],
    ["SUV-8804", 550843],
    ["SUV-8806", 550845],
    ["SUV-8600", 550849],
    ["LOGISTICS VAN LV-1", 550851],
    ["LOGISTICS VAN LV-2", 550871],
    ["EMS TRAINING VAN LV-3", 550885],
    ["SUV-8808", 563909],
    ["FOCUS", 590125],
    ["SUV-8805", 590729],
  ]),
];

function buildAladtecRows(stationId, stationLabel, rows) {
  return rows.map(([vehicleField, statusField, issuesField]) => ({
    stationId,
    stationLabel,
    vehicleField,
    statusField,
    issuesField,
  }));
}

function buildAladtecHqRows(rows) {
  return rows.map(([vehicle, statusField]) => ({
    stationId: "ODS",
    stationLabel: "HQ Vehicles",
    vehicleField: null,
    vehicle,
    statusField,
    issuesField: null,
  }));
}

export function parseVehicleStatusText(text, { receivedAt = new Date().toISOString(), source = {} } = {}) {
  const normalizedText = String(text || "").replace(/\r\n?/g, "\n");
  const lines = normalizedText.split("\n").map((line) => line.trim());
  const submittedLabel = lines.find((line) => /Resource List\s*-\s*Updated/i.test(line)) || "";
  const tableParse = parseResourceListTableText(lines, { receivedAt, source, submittedLabel });

  if (tableParse.records.length > 0) {
    return tableParse;
  }

  const records = [];
  let current = null;

  function flushCurrent() {
    if (!current) return;

    const stationId = cleanStationId(current.stationId || extractStationId(current.station) || extractStationId(current.schedule));
    const vehicleId = cleanVehicleId(current.vehicle || current.unit);
    const normalizedStatus = normalizeVehicleStatus(current.status);

    if (!stationId || !vehicleId || !normalizedStatus.label) {
      current = null;
      return;
    }

    records.push({
      id: `${stationId}|${vehicleId}`,
      stationId,
      stationLabel: cleanText(current.station || current.schedule || ""),
      vehicleId,
      status: normalizedStatus.label,
      statusKey: normalizedStatus.key,
      issues: cleanText(current.issues || current.issue || ""),
    ...parseVehicleAssignmentNotes(current.issues || current.issue || ""),
      reportedBy: cleanText(current.reportedBy || ""),
      submittedLabel: cleanText(submittedLabel),
      sourceFrom: cleanText(source.from || ""),
      sourceSubject: cleanText(source.subject || ""),
      updatedAt: receivedAt,
    });

    current = null;
  }

  for (const line of lines) {
    if (!line) continue;

    const headingMatch = line.includes("=") ? null : line.match(/^Station\s+(.+)$/i);
    if (headingMatch && STATION_ID_PATTERN.test(headingMatch[1])) {
      flushCurrent();
      current = { stationId: cleanStationId(headingMatch[1]) };
      continue;
    }

    if (!current) continue;

    const fieldMatch = line.match(/^([^=]+?)\s*=\s*(.*)$/);
    if (!fieldMatch) continue;

    const key = normalizeFieldKey(fieldMatch[1]);
    const value = cleanText(fieldMatch[2]);

    if (key === "station") current.station = value;
    if (key === "schedules" || key === "schedule") current.schedule = value;
    if (key === "vehicle" || key === "vehilce" || key === "unit") current.vehicle = value;
    if (key === "status") current.status = value;
    if (["issues", "issue", "notes", "note"].includes(key)) current.issues = value;
    if (key === "reportedby") current.reportedBy = value;
  }

  flushCurrent();

  return {
    submittedLabel: cleanText(submittedLabel),
    records,
  };
}

function parseResourceListTableText(lines, { receivedAt, source, submittedLabel }) {
  const records = [];
  let section = "";
  let outOfServicePending = false;

  for (const line of lines) {
    if (!line) continue;

    if (/^Stations$/i.test(line)) {
      section = "stations";
      continue;
    }
    if (/^HQ Vehicles$/i.test(line)) {
      section = "hq";
      outOfServicePending = false;
      continue;
    }
    if (/^Off Site Vehicles$/i.test(line)) {
      section = "offsite";
      outOfServicePending = false;
      continue;
    }
    if (/^(?:Fence Line|In Fleet|Fleet Clayton Fence Line|Spare Fence Line Spare Ambulances)/i.test(line)) {
      if (section !== "hq" && section !== "offsite") section = "fenceline";
    }

    if (/^Out of$/i.test(line)) {
      outOfServicePending = true;
      continue;
    }
    if (/^Service$/i.test(line)) {
      continue;
    }

    const stationRecord = parseStationTableRow(line, { receivedAt, source, submittedLabel });
    if (stationRecord) {
      records.push(stationRecord);
      continue;
    }

    const hqRecord = section === "hq" ? parseHqTableRow(line, { receivedAt, source, submittedLabel }) : null;
    if (hqRecord) {
      records.push(hqRecord);
      continue;
    }

    const offsiteRecord = section === "offsite" ? parseOffsiteTableRow(line, { receivedAt, source, submittedLabel }) : null;
    if (offsiteRecord) {
      records.push(offsiteRecord);
      continue;
    }

    const fencelineRecord = parseFencelineTableRow(line, {
      receivedAt,
      source,
      submittedLabel,
      outOfServicePending,
    });
    if (fencelineRecord) {
      records.push(fencelineRecord);
      outOfServicePending = false;
    }
  }

  return {
    submittedLabel: cleanText(submittedLabel),
    records: dedupeParsedVehicleRecords(records),
    completeSnapshot: records.length >= 40,
  };
}

function parseStationTableRow(line, { receivedAt, source, submittedLabel }) {
  if (!/^\d{2}-\d\s+/.test(line)) return null;

  const tokens = line.split(/\s+/);
  const stationId = cleanStationId(tokens.shift());
  const statusRange = findStatusTokenRange(tokens);
  if (!stationId || !statusRange) return null;

  const beforeStatus = tokens.slice(0, statusRange.start);
  const afterStatus = tokens.slice(statusRange.end);
  const vehicle = findLastVehicleToken(beforeStatus);
  const normalizedStatus = normalizeVehicleStatus(statusRange.value);
  const issues = extractIssueTextBeforeDate(afterStatus);

  return buildParsedVehicleRecord({
    stationId,
    stationLabel: stationId,
    vehicle,
    status: normalizedStatus.label,
    issues,
    receivedAt,
    source,
    submittedLabel,
  });
}

function parseFencelineTableRow(line, { receivedAt, source, submittedLabel, outOfServicePending }) {
  const match = line.match(/^(Fleet Fence Line|In Fleet|New Ambulance Build|EMS Warehouse|Decommissioned)\s+(.+)$/i);
  if (!match) return null;

  const rest = match[2];
  const vehicle = rest.match(/\b(?:\d{3}|88\d{2}|8600|8202|Focus)\b/i)?.[0] || "";
  if (!vehicle) return null;

  const afterVehicle = rest.slice(rest.indexOf(vehicle) + vehicle.length).trim().split(/\s+/);
  const issues = extractIssueTextBeforeDate(afterVehicle).replace(/\b(?:Out of Service|In Service)\b/gi, "").trim();
  const status = /decommissioned/i.test(match[1]) || outOfServicePending ? "Out of Service" : "Out of Service";

  return buildParsedVehicleRecord({
    stationId: "__fenceline__",
    stationLabel: "Fenceline",
    vehicle,
    status,
    issues,
    receivedAt,
    source,
    submittedLabel,
  });
}

function parseHqTableRow(line, { receivedAt, source, submittedLabel }) {
  const match = line.match(/^(8600|8202|880[4-8]|Logistics Van LV-\d|EMS Training Van LV-3|Focus)\s+(.+)$/i);
  if (!match) return null;

  const vehicle = match[1];
  const rest = match[2].trim();
  const locationMatch = rest.match(/\b(?:HQ Front Line|EMS Warehouse Fence Line|EMS Warehouse|Fence Line)\b/i);
  const status = cleanText(locationMatch ? rest.slice(0, locationMatch.index) : rest);

  return buildParsedVehicleRecord({
    stationId: "ODS",
    stationLabel: "HQ Vehicles",
    vehicle,
    status: status || "Assigned",
    issues: "",
    receivedAt,
    source,
    submittedLabel,
  });
}

function parseOffsiteTableRow(line, { receivedAt, source, submittedLabel }) {
  const match = line.match(/^Vehicle Number\s+(\d{1,4})\s+(.+)$/i);
  if (!match) return null;

  return buildParsedVehicleRecord({
    stationId: "ODS",
    stationLabel: "Off Site Vehicles",
    vehicle: match[1],
    status: "Other, see note",
    issues: extractIssueTextBeforeDate(match[2].split(/\s+/)),
    receivedAt,
    source,
    submittedLabel,
  });
}

function buildParsedVehicleRecord({ stationId, stationLabel, vehicle, status, issues, receivedAt, source, submittedLabel }) {
  const cleanedStationId = cleanStationId(stationId);
  const vehicleId = cleanVehicleId(vehicle);
  const normalizedStatus = normalizeVehicleStatus(status);

  if (!cleanedStationId || !vehicleId || !normalizedStatus.label) return null;

  return {
    id: `${cleanedStationId}|${vehicleId}`,
    stationId: cleanedStationId,
    stationLabel: cleanText(stationLabel || cleanedStationId),
    vehicleId,
    status: normalizedStatus.label,
    statusKey: normalizedStatus.key,
    issues: cleanText(issues || ""),
    ...parseVehicleAssignmentNotes(issues || ""),
    reportedBy: "",
    submittedLabel: cleanText(submittedLabel || ""),
    sourceFrom: cleanText(source.from || ""),
    sourceSubject: cleanText(source.subject || ""),
    updatedAt: receivedAt,
  };
}

function findStatusTokenRange(tokens) {
  for (let index = 0; index < tokens.length; index += 1) {
    if (/^Reserved$/i.test(tokens[index])) {
      const rest = tokens.slice(index).join(" ");
      const match = rest.match(/^Reserved for Special Event(?:\s*-\s*Do Not[^]*?)?(?=\s+(?:Event Crew|BLS|QRV|Spare|Sapre)\b|$)/i);
      if (match) return { start: index, end: index + match[0].trim().split(/\s+/).length, value: match[0].trim() };
    }
    if (/^In$/i.test(tokens[index]) && /^Service$/i.test(tokens[index + 1] || "")) return { start: index, end: index + 2, value: "In Service" };
    if (/^In-Service$/i.test(tokens[index])) return { start: index, end: index + 1, value: "In Service" };
    if (/^Out(?:-|\s)?of(?:-|\s)?Service$/i.test(tokens[index])) {
      return { start: index, end: index + 1, value: "Out of Service" };
    }
    if (/^Out$/i.test(tokens[index]) && /^of$/i.test(tokens[index + 1] || "") && /^Service$/i.test(tokens[index + 2] || "")) {
      return { start: index, end: index + 3, value: "Out of Service" };
    }
  }

  return null;
}

function findLastVehicleToken(tokens) {
  for (let index = tokens.length - 1; index >= 0; index -= 1) {
    if (/^(?:\d{1,4}|88\d{2}|8600|8202|Focus)$/i.test(tokens[index])) return tokens[index];
  }

  return "";
}

function extractIssueTextBeforeDate(tokens) {
  const dateIndex = tokens.findIndex((token) => /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(token));
  const issueTokens = dateIndex >= 0 ? tokens.slice(0, dateIndex) : tokens;
  return cleanText(issueTokens.join(" "));
}

function dedupeParsedVehicleRecords(records) {
  const map = new Map();

  for (const record of records) {
    if (record) map.set(record.id, record);
  }

  return Array.from(map.values());
}

export function parseAladtecSubmissionPayload(payload, { receivedAt = new Date().toISOString(), source = {} } = {}) {
  const gridRecords = parseAladtecGridDataPayload(payload, { receivedAt, source });
  if (gridRecords.records.length) return gridRecords;

  const fields = collectSubmissionFields(payload);
  const rows = new Map();

  for (const field of fields) {
    const section = cleanText(field.section || "");
    const label = cleanText(field.label || "");
    const value = cleanText(field.value || "");
    const stationId = resolveSubmissionStationId(section, label, value);
    const sectionStationId = resolveSubmissionSectionStationId(section);
    const rowKey = cleanText(field.rowKey || `${section}|${field.index || ""}|${label}`);

    if (!value || !rowKey) continue;

    const row = rows.get(rowKey) || {
      section,
      stationId: sectionStationId,
      stationLabel: "",
      vehicle: "",
      status: "",
      issues: "",
    };

    const fieldType = classifySubmissionField(label, value);

    if (fieldType === "station") row.stationLabel = value;
    if (fieldType === "station" && stationId) row.stationId = stationId;
    if (fieldType === "vehicle") row.vehicle = value;
    if (fieldType === "status") row.status = value;
    if (fieldType === "issues") row.issues = [row.issues, value].filter(Boolean).join("\n");

    rows.set(rowKey, row);
  }

  const records = [];

  for (const row of rows.values()) {
    const stationId = cleanStationId(row.stationId);
    const vehicleId = cleanVehicleId(row.vehicle);
    const normalizedStatus = normalizeVehicleStatus(row.status);

    if (!stationId || !vehicleId || !normalizedStatus.label) continue;

    records.push({
      id: `${stationId}|${vehicleId}`,
      stationId,
      stationLabel: cleanText(row.stationLabel || row.section || ""),
      vehicleId,
      status: normalizedStatus.label,
      statusKey: normalizedStatus.key,
      issues: cleanText(row.issues || ""),
    ...parseVehicleAssignmentNotes(row.issues || ""),
      reportedBy: "",
      submittedLabel: cleanText(source.submittedLabel || ""),
      sourceFrom: cleanText(source.from || ""),
      sourceSubject: cleanText(source.subject || ""),
      updatedAt: receivedAt,
    });
  }

  return {
    submittedLabel: cleanText(source.submittedLabel || ""),
    records,
  };
}

export function parseAladtecReportCsv(csvText, { receivedAt = new Date().toISOString(), source = {} } = {}) {
  const rows = parseCsvRows(csvText);
  const headerIndex = rows.findIndex((row) => row.includes("Date/Time Submitted") && row.includes("Submitted By"));
  if (headerIndex < 0) return { submittedLabel: "", records: [] };

  const headers = rows[headerIndex];
  const dataRows = rows.slice(headerIndex + 1).filter((row) => row.some((value) => cleanText(value)));
  const row = dataRows
    .slice()
    .sort((left, right) => parseAladtecReportDate(right[0]) - parseAladtecReportDate(left[0]))[0];

  if (!row) return { submittedLabel: "", records: [] };

  const submittedLabel = cleanText([row[0], row[1]].filter(Boolean).join(" >>> "));
  const records = [];

  for (let index = 2; index < headers.length; index += 1) {
    const field = parseAladtecReportFieldHeader(headers[index]);
    if (!field) continue;

    if (field.kind === "vehicle") {
      const station = resolveReportFieldStation(field.label, index);
      const record = buildParsedVehicleRecord({
        stationId: station.stationId,
        stationLabel: station.stationLabel,
        vehicle: row[index],
        status: row[index + 1],
        issues: row[index + 2],
        receivedAt,
        source,
        submittedLabel,
      });
      if (record) records.push(record);
      continue;
    }

    if (field.kind === "hqStatus") {
      const notes = [row[index + 1], row[index + 2]].filter(Boolean).join(" | ");
      const record = buildParsedVehicleRecord({
        stationId: "ODS",
        stationLabel: "HQ Vehicles",
        vehicle: field.label,
        status: row[index],
        issues: notes,
        receivedAt,
        source,
        submittedLabel,
      });
      if (record) records.push(record);
    }
  }

  return {
    submittedLabel,
    records: dedupeParsedVehicleRecords(records),
    completeSnapshot: records.length >= 40,
  };
}

function parseCsvRows(csvText) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  const text = String(csvText || "");

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (quoted) {
      if (char === '"' && next === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") {
      field += char;
    }
  }

  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

function parseAladtecReportDate(value) {
  const timestamp = Date.parse(cleanText(value).replace(/\bat\b/i, ""));
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function parseAladtecReportFieldHeader(header) {
  const cleaned = cleanText(header);
  const match = cleaned.match(/^(.+?)\s+-\s+(.+)$/);
  if (!match) return null;

  const label = cleanText(match[1]);
  const field = cleanText(match[2]);
  const normalizedField = normalizeFieldKey(field);

  if (/^vehiclenumberpresent$|^vehiclenumber$/.test(normalizedField)) {
    return { kind: "vehicle", label };
  }

  if (normalizedField === "status" && isHqReportVehicleLabel(label)) {
    return { kind: "hqStatus", label };
  }

  return null;
}

function resolveReportFieldStation(label, columnIndex) {
  const stationId = cleanStationId(label);
  if (stationId) {
    return {
      stationId,
      stationLabel: cleanText(label),
    };
  }

  if (columnIndex >= 482) {
    return {
      stationId: "ODS",
      stationLabel: "Off Site Vehicles",
    };
  }

  return {
    stationId: "__fenceline__",
    stationLabel: "Fenceline",
  };
}

function isHqReportVehicleLabel(label) {
  return /^(?:8600|8202|880[4-8]|Logistics Van LV-\d|EMS Training Van LV-3|Focus)$/i.test(cleanText(label));
}

function parseAladtecGridDataPayload(payload, { receivedAt, source }) {
  const data = payload?.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { submittedLabel: cleanText(source.submittedLabel || ""), records: [] };
  }

  const records = [];

  for (const row of ALADETEC_4523_GRID_ROWS) {
    const vehicle = row.vehicle || getAladtecDataValue(data, row.vehicleField);
    const status = getAladtecDataValue(data, row.statusField);
    const issues = getAladtecDataValue(data, row.issuesField);
    const normalized = buildAladtecGridRecord({
      stationId: row.stationId,
      stationLabel: row.stationLabel,
      vehicle,
      status,
      issues,
      receivedAt,
      source,
    });

    if (normalized) records.push(normalized);
  }

  return {
    submittedLabel: cleanText(source.submittedLabel || ""),
    records,
  };
}

function buildAladtecGridRecord({ stationId, stationLabel, vehicle, status, issues, receivedAt, source }) {
  const cleanedStationId = cleanStationId(stationId);
  const vehicleId = cleanVehicleId(vehicle);
  const normalizedStatus = normalizeVehicleStatus(status);

  if (!cleanedStationId || !vehicleId || !normalizedStatus.label) return null;

  return {
    id: `${cleanedStationId}|${vehicleId}`,
    stationId: cleanedStationId,
    stationLabel: cleanText(stationLabel || cleanedStationId),
    vehicleId,
    status: normalizedStatus.label,
    statusKey: normalizedStatus.key,
    issues: cleanText(issues || ""),
    ...parseVehicleAssignmentNotes(issues || ""),
    reportedBy: "",
    submittedLabel: cleanText(source.submittedLabel || ""),
    sourceFrom: cleanText(source.from || ""),
    sourceSubject: cleanText(source.subject || ""),
    updatedAt: receivedAt,
  };
}

function getAladtecDataValue(data, fieldId) {
  if (!fieldId) return "";
  return cleanText(data[String(fieldId)]?.data_value || "");
}

export function mergeVehicleStatusRecords(existingRecords = [], incomingRecords = []) {
  const map = new Map();

  for (const record of existingRecords) {
    const normalized = normalizeVehicleStatusRecord(record);
    if (normalized) map.set(normalized.id, normalized);
  }

  for (const record of incomingRecords) {
    const normalized = normalizeVehicleStatusRecord(record);
    if (normalized) map.set(normalized.id, normalized);
  }

  return Array.from(map.values()).sort((a, b) => {
    const stationCompare = a.stationId.localeCompare(b.stationId, undefined, { numeric: true });
    if (stationCompare) return stationCompare;
    return a.vehicleId.localeCompare(b.vehicleId, undefined, { numeric: true });
  });
}

function collectSubmissionFields(value, context = {}, fields = []) {
  if (value == null) return fields;

  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      collectSubmissionFields(item, { ...context, index }, fields);
    });
    return fields;
  }

  if (typeof value !== "object") return fields;

  const nextContext = { ...context };
  const sectionCandidate = getFirstString(value, [
    "section",
    "section_title",
    "sectionTitle",
    "section_name",
    "sectionName",
    "category",
    "group",
    "group_title",
    "groupTitle",
    "fieldset",
  ]);
  const titleCandidate = getFirstString(value, ["title", "heading", "header", "legend"]);

  if (isFleetSectionName(sectionCandidate) || cleanStationId(sectionCandidate)) nextContext.section = cleanText(sectionCandidate);
  if (!nextContext.section && (isFleetSectionName(titleCandidate) || cleanStationId(titleCandidate))) nextContext.section = cleanText(titleCandidate);

  const rowCandidate = getFirstString(value, [
    "row_id",
    "rowId",
    "row",
    "row_key",
    "rowKey",
    "instance_id",
    "instanceId",
    "entry_id",
    "entryId",
    "field_group_id",
    "fieldGroupId",
  ]);

  if (rowCandidate) nextContext.rowKey = cleanText(rowCandidate);

  if (nextContext.section) {
    const directStation = getFirstString(value, ["station", "schedule", "schedules"]);
    const directVehicle = getFirstString(value, ["vehicle", "vehilce", "unit"]);
    const directStatus = getFirstString(value, ["status"]);
    const directIssues = getFirstString(value, ["issues", "issue", "notes", "note"]);
    const rowKey = nextContext.rowKey || [nextContext.section, nextContext.index, directStation, directVehicle].filter(Boolean).join("|");

    if (rowKey && (directStation || directVehicle || directStatus || directIssues)) {
      if (directStation) fields.push({ section: nextContext.section, rowKey, index: nextContext.index, label: "Station", value: directStation });
      if (directVehicle) fields.push({ section: nextContext.section, rowKey, index: nextContext.index, label: "Vehicle", value: directVehicle });
      if (directStatus) fields.push({ section: nextContext.section, rowKey, index: nextContext.index, label: "Status", value: directStatus });
      if (directIssues) fields.push({ section: nextContext.section, rowKey, index: nextContext.index, label: "Issues", value: directIssues });
    }
  }

  const label = getFirstString(value, [
    "label",
    "field_label",
    "fieldLabel",
    "question",
    "name",
    "caption",
    "prompt",
    "display_name",
    "displayName",
  ]);
  const fieldValue = getSubmissionFieldValue(value);

  if (nextContext.section && label && fieldValue) {
    const normalizedLabel = normalizeFieldKey(label);
    if (isFleetFieldLabel(normalizedLabel, fieldValue)) {
      fields.push({
        section: nextContext.section,
        rowKey: nextContext.rowKey || inferRowKey(value, nextContext, label),
        index: nextContext.index,
        label,
        value: fieldValue,
      });
    }
  }

  for (const [key, childValue] of Object.entries(value)) {
    if (key === "value" || key === "answer" || key === "display_value" || key === "displayValue") continue;
    collectSubmissionFields(childValue, nextContext, fields);
  }

  return fields;
}

function getSubmissionFieldValue(value) {
  const directValue = getFirstString(value, [
    "value",
    "answer",
    "display_value",
    "displayValue",
    "response",
    "text",
    "content",
    "formatted_value",
    "formattedValue",
  ]);

  if (directValue) return directValue;

  const selected = value?.selected || value?.option || value?.choice;
  if (selected && typeof selected === "object") {
    return getFirstString(selected, ["label", "name", "value", "text"]);
  }

  return "";
}

function getFirstString(value, keys) {
  for (const key of keys) {
    const item = value?.[key];
    if (typeof item === "string" || typeof item === "number") {
      const cleaned = cleanText(item);
      if (cleaned) return cleaned;
    }
  }

  return "";
}

function isFleetSectionName(value) {
  const normalized = cleanText(value).toLowerCase();
  return /^(stations|at clayton|hq vehicles|off site vehicles|fenceline|fence line)$/.test(normalized);
}

function isFleetFieldLabel(normalizedLabel, value) {
  if (/^(station|schedules|schedule|vehicle|vehilce|unit|status|issues|issue|notes|note)$/.test(normalizedLabel)) return true;
  if (cleanStationId(value)) return true;
  return false;
}

function inferRowKey(value, context, label) {
  const stationCandidate = getFirstString(value, ["station", "schedule", "schedules"]);
  const vehicleCandidate = getFirstString(value, ["vehicle", "vehilce", "unit"]);
  return [context.section, context.index, stationCandidate, vehicleCandidate, normalizeFieldKey(label)].filter(Boolean).join("|");
}

function resolveSubmissionStationId(section, label, value) {
  return cleanStationId(value) || cleanStationId(label) || resolveSubmissionSectionStationId(section);
}

function resolveSubmissionSectionStationId(section) {
  const sectionName = cleanText(section).toLowerCase();
  if (sectionName === "at clayton" || sectionName === "fenceline" || sectionName === "fence line") return "__fenceline__";
  if (sectionName === "hq vehicles" || sectionName === "off site vehicles") return "ODS";
  return cleanStationId(section);
}

function classifySubmissionField(label, value) {
  const key = normalizeFieldKey(label);

  if (key === "station" || key === "schedules" || key === "schedule") return "station";
  if (key === "vehicle" || key === "vehilce" || key === "unit") return "vehicle";
  if (key === "status") return "status";
  if (key === "issues" || key === "issue" || key === "notes" || key === "note") return "issues";

  if (cleanStationId(value)) return "station";
  return "";
}

export function groupVehicleStatusByStation(records = []) {
  const grouped = {};

  for (const record of records) {
    const normalized = normalizeVehicleStatusRecord(record);
    if (!normalized) continue;

    if (!grouped[normalized.stationId]) grouped[normalized.stationId] = [];
    grouped[normalized.stationId].push(normalized);
  }

  for (const stationRecords of Object.values(grouped)) {
    stationRecords.sort((a, b) => a.vehicleId.localeCompare(b.vehicleId, undefined, { numeric: true }));
  }

  return grouped;
}

export function normalizeVehicleStatus(value) {
  const cleaned = cleanText(value);
  const normalized = cleaned.toLowerCase().replace(/[-_]+/g, " ");

  if (/\bout\b/.test(normalized) || /\boos\b/.test(normalized)) {
    return { key: "out_of_service", label: "Out of Service" };
  }

  if (/\bin\b/.test(normalized) || /\bis\b/.test(normalized)) {
    return { key: "in_service", label: "In Service" };
  }

  if (!cleaned) return { key: "", label: "" };
  return { key: "other", label: cleaned };
}

function normalizeVehicleStatusRecord(record) {
  const stationId = cleanStationId(record?.stationId);
  const vehicleId = cleanVehicleId(record?.vehicleId);
  const normalizedStatus = normalizeVehicleStatus(record?.status || record?.statusKey);

  if (!stationId || !vehicleId || !normalizedStatus.label) return null;

  return {
    id: `${stationId}|${vehicleId}`,
    stationId,
    stationLabel: cleanText(record.stationLabel || ""),
    vehicleId,
    status: normalizedStatus.label,
    statusKey: normalizedStatus.key,
    issues: cleanText(record.issues || ""),
    ...parseVehicleAssignmentNotes(record.notes ?? record.issues ?? ""),
    reportedBy: cleanText(record.reportedBy || ""),
    submittedLabel: cleanText(record.submittedLabel || ""),
    sourceFrom: cleanText(record.sourceFrom || ""),
    sourceSubject: cleanText(record.sourceSubject || ""),
    updatedAt: cleanText(record.updatedAt || ""),
  };
}

function normalizeFieldKey(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function cleanStationId(value) {
  if (String(value || "").trim() === "__fenceline__") return "__fenceline__";
  const match = String(value || "").match(STATION_ID_PATTERN);
  return match ? match[0].replace(/^office$/i, "Office").replace(/^ods$/i, "ODS") : "";
}

function extractStationId(value) {
  return cleanStationId(value);
}

function cleanVehicleId(value) {
  const cleaned = cleanText(value).toUpperCase().replace(/\s*-\s*/g, "-").replace(/\s+/g, " ");
  const duplicateNumberMatch = cleaned.match(/^(\d{1,4})\s+\1$/);

  if (duplicateNumberMatch) {
    return cleanVehicleId(duplicateNumberMatch[1]);
  }

  const ambulanceMatch = cleaned.match(/^AMB-(\d{3})(?:\s*\(BARIATRIC\))?$/);

  if (ambulanceMatch) {
    const ambulanceId = ambulanceMatch[1];
    const suffix = ambulanceId === "101" || ambulanceId === "102" ? " (Bariatric)" : "";
    return `AMB-${ambulanceId}${suffix}`;
  }

  if (/^\d{1,3}$/.test(cleaned)) {
    const ambulanceId = cleaned.padStart(3, "0");
    const suffix = ambulanceId === "101" || ambulanceId === "102" ? " (Bariatric)" : "";
    return `AMB-${ambulanceId}${suffix}`;
  }

  const suvMatch = cleaned.match(/^(?:SUV-)?(88\d{2}|8600|8202)(?:\s*\(OLD\))?$/);

  if (suvMatch) {
    return `SUV-${suvMatch[1]}`;
  }

  return cleaned;
}

function cleanText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

// Notes describes the operational assignment; station and static row labels do not.
// Preserve unrecognized text for review instead of extracting a unit from prose.
export function parseVehicleAssignmentNotes(value) {
  const notes = cleanText(value || "");
  const candidateUnits = [...new Set([...notes.matchAll(/\b(BLS|QRV)\s*-?\s*(\d{1,3})\b/gi)]
    .map((match) => `${match[1].toUpperCase()}${Number(match[2])}`))];
  const explicit = notes.match(/^(?:(?:assigned\s+to|operating\s+as|unit)\s*:?\s*)?(BLS|QRV)\s*-?\s*(\d{1,3})[.!]?$/i);
  const assignedUnit = explicit ? `${explicit[1].toUpperCase()}${Number(explicit[2])}` : null;
  const assignmentState = assignedUnit ? "assigned"
    : !notes ? "unspecified"
    : /^(?:spare|sapre)$/i.test(notes) ? "spare"
    : /^event\s+crew\s*\d+$/i.test(notes) ? "event"
    : candidateUnits.length ? "needs_review" : "other";
  return { notes, assignedUnit, assignmentState, candidateUnits, assignmentSource: assignedUnit ? "form_notes" : null };
}
