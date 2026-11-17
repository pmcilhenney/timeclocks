import test from 'node:test';
import assert from 'node:assert/strict';
import { parseVehicleAssignmentNotes, parseVehicleStatusText, parseAladtecReportCsv,
  parseAladtecSubmissionPayload, mergeVehicleStatusRecords } from './vehicle-status.js';

const receivedAt = '2026-09-13T16:00:00.000Z';
test('explicit Notes units normalize; spare/event/free text never invent an assignment', () => {
  for (const [notes, unit] of [['BLS 11','BLS11'], ['QRV 1','QRV1'], ['bls-030','BLS30'], ['Assigned to BLS 31','BLS31']]) {
    assert.equal(parseVehicleAssignmentNotes(notes).assignedUnit, unit);
  }
  for (const notes of ['Spare', 'Sapre', 'Event Crew 1', '', 'Not BLS30', 'was BLS30', 'BLS30 / BLS31', 'BLS20 day / QRV1 night']) {
    assert.equal(parseVehicleAssignmentNotes(notes).assignedUnit, null, notes);
  }
  assert.equal(parseVehicleAssignmentNotes('Spare').assignmentState, 'spare');
  assert.equal(parseVehicleAssignmentNotes('Event Crew 1').assignmentState, 'event');
});
test('small table uses editable vehicle number, not stale row label; notes exclude date/editor', () => {
  const parsed = parseVehicleStatusText('Stations\n82-4 047 015 In-Service BLS 18 09/08/2026 aja', {receivedAt});
  assert.equal(parsed.records.length, 1);
  assert.equal(parsed.completeSnapshot, false);
  assert.equal(parsed.records[0].vehicleId, 'AMB-015');
  assert.equal(parsed.records[0].notes, 'BLS 18');
  assert.equal(parsed.records[0].assignedUnit, 'BLS18');
});
test('CSV Notes survive parsing, merge, storage normalization and endpoint reads', () => {
  const headers = ['Date/Time Submitted','Submitted By','82-4 047 - Vehicle Number Present:', '82-4 047 - Status:', '82-4 047 - Notes:', '82-4 047 - Latest Update Change Date:', '82-4 047 - Editor:'];
  const csv = headers.join(',')+'\n'+['09/13/2026','aja','015','In-Service','BLS 18','09/08/2026','aja'].join(',');
  const record = parseAladtecReportCsv(csv, {receivedAt}).records[0];
  assert.equal(record.vehicleId, 'AMB-015');
  assert.equal(record.assignedUnit, 'BLS18');
  const reread = mergeVehicleStatusRecords([], JSON.parse(JSON.stringify([record])))[0];
  assert.equal(reread.notes, 'BLS 18');
  assert.equal(reread.issues, 'BLS 18');
  assert.equal(reread.assignedUnit, 'BLS18');
});
test('known JSON grid extracts Notes from the existing notes/issues field', () => {
  const {records} = parseAladtecSubmissionPayload({data:{550404:{data_value:'052'},550408:{data_value:'In-Service'},550412:{data_value:'BLS 11'}}}, {receivedAt});
  assert.equal(records[0].assignedUnit, 'BLS11');
  assert.equal(records[0].notes, 'BLS 11');
});
test('labelled text Notes and legacy issues both expose assignments', () => {
  const result = parseVehicleStatusText('Station 82-8\nVehicle = 049\nStatus = In-Service\nNotes = BLS 31', {receivedAt});
  assert.equal(result.records[0].assignedUnit, 'BLS31');
  const legacy = mergeVehicleStatusRecords([], [{stationId:'82-8',vehicleId:'049',status:'In-Service',issues:'BLS 30'}]);
  assert.equal(legacy[0].assignedUnit, 'BLS30');
});
test('multiple units at one station stay explicit and do not collapse to a station default', () => {
  const parsed = parseVehicleStatusText('Stations\n82-8 001 001 In-Service BLS 30 09/11/2026 aja\n82-8 002 002 In-Service BLS 31 09/11/2026 aja\n82-5 045 045 In-Service BLS 20 09/11/2026 aja\n82-5 8809 QRV 1 8809 In-Service QRV 1 09/11/2026 aja', {receivedAt});
  assert.deepEqual(parsed.records.map(r=>r.assignedUnit), ['BLS30','BLS31','BLS20','QRV1']);
});
test('reserved special-event rows remain visible and unassigned', () => {
  const result = parseVehicleStatusText('Stations\n82-2 044 020 Reserved for Special Event - Do Not Fill Event Crew 1 09/11/2026 aja', {receivedAt});
  assert.equal(result.records.length, 1);
  assert.equal(result.records[0].vehicleId, 'AMB-020');
  assert.equal(result.records[0].notes, 'Event Crew 1');
  assert.equal(result.records[0].assignedUnit, null);
});
test('generic JSON rows preserve Notes under station-labelled sections', () => {
  const parsed = parseAladtecSubmissionPayload({section:'82-8', rows:[{vehicle:'015',status:'In-Service',notes:'BLS 30'}]}, {receivedAt});
  assert.equal(parsed.records.length, 1);
  assert.equal(parsed.records[0].assignedUnit, 'BLS30');
});
