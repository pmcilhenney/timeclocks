// Dates are local to the Academy. Update this schedule when a course is rescheduled.
export const MONTHLY_TRAINING = [
  {"date": "2027-01-19", "hours": "8:00 a.m.–noon", "credits": 4, "title": "Family Communications in Cardiac Arrest", "image": "/monthly-training/2027/01-family-communications-in-cardiac-arrest.jpg"},
  {"date": "2027-01-26", "hours": "7:00–9:00 p.m.", "credits": 2, "title": "EKG Essentials: Rhythm Recognition & BLS Management", "image": "/monthly-training/2027/02-ekg-essentials-rhythm-recognition-bls-management.jpg"},
  {"date": "2027-02-09", "hours": "1:00–5:00 p.m.", "credits": 4, "title": "Crew Resource Management", "image": "/monthly-training/2027/03-crew-resource-management.jpg"},
  {"date": "2027-02-16", "hours": "7:00–9:00 p.m.", "credits": 2, "title": "ALS Assisting", "image": "/monthly-training/2027/04-als-assisting.jpg"},
  {"date": "2027-02-24", "hours": "8:00 a.m.–5:00 p.m.", "credits": 8, "title": "PEPP ALS/BLS Hybrid", "image": "/monthly-training/2027/05-pepp-als-bls-hybrid.jpg"},
  {"date": "2027-03-23", "hours": "8:00 a.m.–noon", "credits": 4, "title": "Beyond the Checkbox: Writing Better EMS Reports", "image": "/monthly-training/2027/06-beyond-the-checkbox-writing-better-ems-reports.jpg"},
  {"date": "2027-03-30", "hours": "7:00–9:00 p.m.", "credits": 2, "title": "Splinting Tips & Tricks", "image": "/monthly-training/2027/07-splinting-tips-tricks.jpg"},
  {"date": "2027-04-06", "hours": "8:00 a.m.–5:00 p.m.", "credits": 8, "title": "EMS Safety", "image": "/monthly-training/2027/08-ems-safety.jpg"},
  {"date": "2027-04-13", "hours": "7:00–9:00 p.m.", "credits": 2, "title": "The Right Rites: 9 Rights of Medication Administration", "image": "/monthly-training/2027/09-the-right-rites-9-rights-of-medication-administration.jpg"},
  {"date": "2027-04-27", "hours": "1:00–5:00 p.m.", "credits": 4, "title": "5 Minutes to Help", "image": "/monthly-training/2027/10-5-minutes-to-help.jpg"},
  {"date": "2027-05-04", "hours": "8:00 a.m.–5:00 p.m.", "credits": 8, "title": "MedicoLegal & Ethics in EMS", "image": "/monthly-training/2027/11-medicolegal-ethics-in-ems.jpg"},
  {"date": "2027-05-11", "hours": "8:00 a.m.–noon", "credits": 4, "title": "Rehab Ready: EMS Support at Emergency Incidents", "image": "/monthly-training/2027/12-rehab-ready-ems-support-at-emergency-incidents.jpg"},
  {"date": "2027-05-18", "hours": "7:00–9:00 p.m.", "credits": 2, "title": "Implanted Cardiac Devices", "image": "/monthly-training/2027/13-implanted-cardiac-devices.jpg"},
  {"date": "2027-06-08", "hours": "8:00 a.m.–3:00 p.m.", "credits": 6, "title": "NJ Traffic Incident Management", "image": "/monthly-training/2027/14-nj-traffic-incident-management.jpg"},
  {"date": "2027-06-15", "hours": "7:00–9:00 p.m.", "credits": 2, "title": "Words That Matter: The EMS Patient Handoff", "image": "/monthly-training/2027/15-words-that-matter-the-ems-patient-handoff.jpg"},
  {"date": "2027-06-22", "hours": "1:00–5:00 p.m.", "credits": 4, "title": "The Airway Ladder: From Basic Maneuvers to Advanced Management", "image": "/monthly-training/2027/16-the-airway-ladder-from-basic-maneuvers-to-advanced-management.jpg"},
];

const easternDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const displayDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "short",
  month: "long",
  day: "numeric",
});

export function selectMonthlyTraining(now = new Date(), entries = MONTHLY_TRAINING) {
  const parts = Object.fromEntries(easternDate.formatToParts(now).map(({ type, value }) => [type, value]));
  const day = `${parts.year}-${parts.month}-${parts.day}`;
  const remaining = entries.filter((course) => course.date >= day).sort((a, b) => a.date.localeCompare(b.date));
  if (!remaining.length) return [];
  const nextMonth = remaining[0].date.slice(0, 7);
  return remaining.filter((course) => course.date.startsWith(nextMonth));
}

export function formatTrainingDate(day) {
  return displayDate.format(new Date(`${day}T12:00:00Z`));
}
