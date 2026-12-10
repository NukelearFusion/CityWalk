import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkVisit, timetable } from './opening-hours.js';
const hours = (weekly: number[][][], exceptions = {}) => ({
  openingSchedule: {
    timezone: 'Europe/Warsaw',
    weekly,
    exceptions,
    source: 'https://example.com',
    checkedOn: '2026-12-10',
  },
});
const daily = Array.from({ length: 7 }, () => [[720, 1320]]);
test('visit must fit entirely; closing boundary allowed; no waiting before opening', () => {
  const h = hours(daily);
  assert.equal(checkVisit(h, Date.parse('2026-12-10T12:00:00+01:00'), 60), 'scheduled_open');
  assert.equal(checkVisit(h, Date.parse('2026-12-10T21:00:00+01:00'), 60), 'scheduled_open');
  assert.equal(checkVisit(h, Date.parse('2026-12-10T21:01:00+01:00'), 60), 'closed');
  assert.equal(checkVisit(h, Date.parse('2026-12-10T11:59:00+01:00'), 60), 'closed');
});
test('Monday closure, split shifts and explicit exceptions override weekly hours', () => {
  const weekly = daily.map((x) => x);
  weekly[0] = [];
  weekly[3] = [
    [720, 840],
    [900, 1320],
  ];
  const h = hours(weekly, { '2026-12-25': [] });
  assert.equal(checkVisit(h, Date.parse('2026-12-14T13:00:00+01:00'), 60), 'closed');
  assert.equal(checkVisit(h, Date.parse('2026-12-10T13:30:00+01:00'), 60), 'closed');
  assert.equal(checkVisit(h, Date.parse('2026-12-25T13:00:00+01:00'), 60), 'closed');
});
test('overnight intervals carry into next day including Sunday to Monday', () => {
  const weekly = Array.from({ length: 7 }, () => [] as number[][]);
  weekly[6] = [[1200, 1560]];
  const h = hours(weekly);
  assert.equal(checkVisit(h, Date.parse('2026-12-14T00:30:00+01:00'), 60), 'scheduled_open');
  assert.equal(checkVisit(h, Date.parse('2026-12-14T01:30:00+01:00'), 60), 'closed');
});
test('Warsaw timezone works in summer and winter independent of request offset', () => {
  const h = hours(daily);
  assert.equal(checkVisit(h, Date.parse('2026-07-10T10:00:00Z'), 60), 'scheduled_open');
  assert.equal(checkVisit(h, Date.parse('2026-12-10T10:00:00Z'), 60), 'closed');
});
test('DST spring jump and autumn repeat use elapsed visit time', () => {
  const h = hours(Array.from({ length: 7 }, () => [[0, 240]]));
  assert.equal(checkVisit(h, Date.parse('2026-03-29T00:30:00Z'), 120), 'closed');
  assert.equal(checkVisit(h, Date.parse('2026-10-25T00:30:00Z'), 90), 'scheduled_open');
});
test('missing or malformed schedules remain unknown', () => {
  assert.equal(checkVisit({}, Date.now(), 60), 'unknown');
  assert.equal(checkVisit({ openingSchedule: { weekly: '24/7' } }, Date.now(), 60), 'unknown');
});
test('timeline includes visits and real leg durations; missing legs fail', () => {
  const ps = [
    { id: 'a', visitDurationMinutes: 60, osmSource: { details: hours(daily) } },
    { id: 'b', visitDurationMinutes: 35 },
  ];
  const r = timetable(ps, '2026-12-10T12:00:00+01:00', [10])!;
  assert.equal(r[1]!.arrivalAt, '2026-12-10T12:10:00.000Z');
  assert.equal(r[1]!.openingStatus, 'unknown');
  assert.throws(() => timetable(ps, '2026-12-10T12:00:00+01:00', undefined), /Per-leg/);
  assert.equal(timetable(ps, undefined, undefined), undefined);
});
