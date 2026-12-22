import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { MONTHLY_TRAINING, selectMonthlyTraining } from './monthly-training.mjs';
import { renderLandingPage } from './landing-page.js';

const at = (date) => selectMonthlyTraining(new Date(date));
const datesAt = (date) => at(date).map(c => c.date);

test('January is ready ahead of the first class; both posters appear', () => {
  assert.deepEqual(datesAt('2026-12-22T16:00:00Z'), ['2027-01-19','2027-01-26']);
});

test('each class stays through its full Eastern date, including EST and EDT', () => {
  assert.deepEqual(datesAt('2027-01-20T04:59:59Z'), ['2027-01-19','2027-01-26']);
  assert.deepEqual(datesAt('2027-01-20T05:00:00Z'), ['2027-01-26']);
  assert.deepEqual(datesAt('2027-04-07T03:59:59Z'), ['2027-04-06','2027-04-13','2027-04-27']);
  assert.deepEqual(datesAt('2027-04-07T04:00:00Z'), ['2027-04-13','2027-04-27']);
});

test('when a month ends, the next month loads all upcoming cards', () => {
  assert.deepEqual(datesAt('2027-01-27T05:00:00Z'), ['2027-02-09','2027-02-16','2027-02-24']);
  assert.deepEqual(datesAt('2027-03-31T04:00:00Z'), ['2027-04-06','2027-04-13','2027-04-27']);
  assert.deepEqual(datesAt('2027-06-23T03:59:59Z'), ['2027-06-22']);
  assert.deepEqual(datesAt('2027-06-23T04:00:00Z'), []);
});

test('the 16 course images exist, have distinct JPEG content, and match the asset directory', () => {
  assert.equal(MONTHLY_TRAINING.length,16);
  const seen = new Set();
  for (const course of MONTHLY_TRAINING) {
    const bytes = readFileSync(new URL('./training-assets'+course.image, import.meta.url));
    assert.equal(bytes.subarray(0,3).toString('hex'),'ffd8ff');
    seen.add(createHash('sha256').update(bytes).digest('hex'));
  }
  assert.equal(seen.size,16);
  assert.equal(readdirSync(new URL('./training-assets/monthly-training/2027/', import.meta.url)).length,16);
});

test('landing page renders all visible cards safely and has an empty-schedule fallback', () => {
  const render = (date) => renderLandingPage({
    origin:'https://example.test', nowIso:date, monthlyCourses:at(date),
  });
  const january = render('2027-01-19T12:00:00Z');
  assert.match(january,/Family Communications in Cardiac Arrest/);
  assert.match(january,/Rhythm Recognition &amp; BLS Management/);
  assert.doesNotMatch(january,/ET · [0-9]+ CEUs/);
  assert.match(january,/href="https:\/\/register.gcemstrainingacademy.org"/);
  assert.doesNotMatch(january,/03-crew-resource-management\.jpg/);
  const february=render('2027-02-01T12:00:00Z');
  assert.equal((february.match(/class="monthly-training-course"/g)||[]).length,3);
  const after = render('2027-06-24T12:00:00Z');
  assert.doesNotMatch(after,/class="monthly-training-course"/);
  assert.match(after,/Check the registration portal for the next elective offerings/);
});
