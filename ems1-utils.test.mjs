import test from "node:test";
import assert from "node:assert/strict";

import {
  filterActiveEms1Assignments,
  isEms1HomepageExcluded,
  matchEms1CourseAsset,
  mergeEms1Assignments,
  parseEms1AcademyEmail,
} from "./ems1-utils.mjs";

const assignmentBody = `Hello Pat,

You have been assigned online training on EMS1 Academy.

Assignment Title: Back to the Basics: OB Kit Awareness
Access: https://www.ems1academy.com/assignment/ob-kit?source=email
Reminder: This assignment starts September 1, 2026 and is due September 30, 2026.
`;

test("parses an EMS1 assignment and maps its local course asset", () => {
  const parsed = parseEms1AcademyEmail({
    subject: "New EMS1 Academy assignment",
    bodyText: assignmentBody,
    receivedAt: "2026-09-01T13:00:00.000Z",
  });

  assert.equal(parsed.title, "Back to the Basics: OB Kit Awareness");
  assert.equal(parsed.assignmentLink, "https://www.ems1academy.com/assignment/ob-kit?source=email");
  assert.equal(parsed.assetSlug, "ob-kit-awareness");
  assert.match(parsed.description, /obstetrics kit/i);
  assert.equal(parsed.startAt, "2026-09-01T04:00:00.000Z");
  assert.equal(parsed.dueAt, "2026-10-01T03:59:59.999Z");
});

test("a reminder updates rather than duplicates an assignment", () => {
  const original = parseEms1AcademyEmail({
    subject: "New EMS1 Academy assignment",
    bodyText: assignmentBody.replace("Reminder:", "Schedule:"),
    receivedAt: "2026-09-01T13:00:00.000Z",
  });
  const reminder = parseEms1AcademyEmail({
    subject: "EMS1 Academy - Reminder: Back to the Basics: OB Kit Awareness",
    bodyText: `EMS1 Academy\nAssignment Title: Back to the Basics: OB Kit Awareness\nReminder: Complete this course by September 30, 2026.`,
    receivedAt: "2026-09-20T13:00:00.000Z",
  });
  const merged = mergeEms1Assignments([original], reminder);

  assert.equal(merged.length, 1);
  assert.equal(merged[0].assignmentLink, original.assignmentLink);
  assert.equal(merged[0].reminderCount, 1);
  assert.match(merged[0].lastReminder, /Complete this course/);
});

test("excluded limited-audience assignments stay off the homepage and cannot return from reminders", () => {
  const excluded = parseEms1AcademyEmail({
    subject: "EMS1 Academy - New Online Training Assignment: 2026 EMT Refresher Updates",
    bodyText: "EMS1 Academy assigned new online training.",
    receivedAt: "2026-09-28T17:49:33.281Z",
  });
  const reminder = parseEms1AcademyEmail({
    subject: "EMS1 Academy - Assignment Reminder: 2026 EMT Refresher Updates",
    bodyText: "EMS1 Academy sent an assignment reminder.",
    receivedAt: "2026-10-15T14:00:00.000Z",
  });

  assert.equal(isEms1HomepageExcluded(excluded.title), true);
  assert.deepEqual(mergeEms1Assignments([excluded], reminder), []);
  assert.deepEqual(filterActiveEms1Assignments([excluded], new Date("2026-09-28T18:00:00.000Z")), []);
});

test("assignments disappear after the due date but remain through that date", () => {
  const parsed = parseEms1AcademyEmail({
    subject: "New EMS1 Academy assignment",
    bodyText: assignmentBody,
    receivedAt: "2026-09-01T13:00:00.000Z",
  });

  assert.equal(filterActiveEms1Assignments([parsed], new Date("2026-09-30T20:00:00.000Z")).length, 1);
  assert.equal(filterActiveEms1Assignments([parsed], new Date("2026-10-01T04:00:00.000Z")).length, 0);
});

test("unrelated operational email is ignored", () => {
  assert.equal(parseEms1AcademyEmail({ subject: "Vehicle status", bodyText: "Station 82-2" }), null);
});

test("asset matching tolerates the Back to the Basics prefix", () => {
  assert.equal(matchEms1CourseAsset("Back to the Basics: Soft Restraints")?.slug, "soft-restraints");
});

test("separates a collapsed Access label and replaces a generic login link", () => {
  const parsed = parseEms1AcademyEmail({
    subject: "FW: NEW Online Training Assignment: Back to the Basics: OB Kit Awareness",
    bodyText: `EMS1 Academy
Assignment Title: Back to the Basics: OB Kit Awareness 💻 Access: https://olt.ems1academy.com/login/?utm_source=email#login
Reminder: starting September 08, 2026 12:00 AM due September 30, 2026 11:59 PM.`,
    receivedAt: "2026-09-09T14:12:59.247Z",
  });

  assert.equal(parsed.title, "Back to the Basics: OB Kit Awareness");
  assert.equal(
    parsed.assignmentLink,
    "https://olt.ems1academy.com/assigned-learning/dashboard/assignments/incomplete/",
  );
});

test("preserves a course-specific EMS1 link", () => {
  const parsed = parseEms1AcademyEmail({
    subject: "EMS1 Academy assignment",
    bodyText: `Assignment Title: Airway Review
Access: https://olt.ems1academy.com/assigned-learning/course/abc123/`,
  });

  assert.equal(parsed.assignmentLink, "https://olt.ems1academy.com/assigned-learning/course/abc123/");
});

test("excludes EMS1 welcome and password-setup messages", () => {
  const parsed = parseEms1AcademyEmail({
    subject: "Welcome to EMS1 Academy",
    bodyText: `Dear Test User,
An administrator invites you to join an agency at EMS1 Academy. Your account has already been created.
Click here to set your password: https://olt.ems1academy.com/login/#reset-password/example-token
You can log in with your email address.`,
  });

  assert.equal(parsed, null);
});

test("requires EMS1 branding plus assignment-specific structure", () => {
  assert.equal(
    parseEms1AcademyEmail({
      subject: "Monthly training newsletter",
      bodyText: "EMS1 Academy product news and customer resources.",
    }),
    null,
  );
  assert.equal(
    parseEms1AcademyEmail({
      subject: "Course Title: Airway Review",
      bodyText: "Course Title: Airway Review",
    }),
    null,
  );
});

test("accepts an EMS1 assignment subject when the title field is absent", () => {
  const parsed = parseEms1AcademyEmail({
    subject: "EMS1 Academy - New Online Training Assignment: Airway Review",
    bodyText: "EMS1 Academy assigned new online training.",
  });

  assert.equal(parsed.title, "Airway Review");
});

test("accepts assignment access instructions that mention password reset", () => {
  const parsed = parseEms1AcademyEmail({
    subject: "NEW Online Training Assignment: Stryker Xpedition Powered Stair Chair - GCEMS In Service",
    bodyText: `You have been assigned online training on EMS1 Academy.
Assignment Title: Stryker Xpedition Powered Stair Chair - GCEMS In Service
Access: https://olt.ems1academy.com/assigned-learning/dashboard/?id=assignment-example
Access Instructions: Log in using your existing credentials. If you have trouble accessing your account, please reset your password using the Reset Password function.
Reminder: starting August 10, 2026 12:00 AM due December 31, 2026 11:59 PM.`,
    receivedAt: "2026-09-09T15:02:35.658Z",
  });

  assert.equal(parsed.title, "Stryker Xpedition Powered Stair Chair - GCEMS In Service");
  assert.equal(
    parsed.assignmentLink,
    "https://olt.ems1academy.com/assigned-learning/dashboard/?id=assignment-example",
  );
  assert.equal(parsed.dueAt, "2027-01-01T04:59:00.000Z");
});
