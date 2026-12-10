import { z } from 'zod';
import { ApiError } from './contracts.js';
const interval = z
  .tuple([z.number().int().min(0).max(1439), z.number().int().min(1).max(2880)])
  .refine(([a, b]) => b > a);
export const scheduleSchema = z
  .object({
    timezone: z.literal('Europe/Warsaw'),
    weekly: z.array(z.array(interval).max(8)).length(7), // Monday first; [] means confirmed closed.
    exceptions: z
      .record(
        z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .refine(
            (v) => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v,
            'Invalid date',
          ),
        z.array(interval).max(8),
      )
      .refine((v) => Object.keys(v).length <= 366, 'Too many exceptions')
      .default({}),
    source: z
      .string()
      .url()
      .max(2048)
      .refine((v) => new URL(v).protocol === 'https:', 'HTTPS source required'),
    checkedOn: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine(
        (v) => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v,
        'Invalid date',
      ),
  })
  .strict();
type ScheduledPlace = {
  id: string;
  visitDurationMinutes: number;
  osmSource?: { details: unknown } | null;
};
const formatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Warsaw',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
function local(ms: number) {
  const p = Object.fromEntries(formatter.formatToParts(ms).map((x) => [x.type, x.value]));
  const date = `${p.year}-${p.month}-${p.day}`;
  const day = new Date(date + 'T12:00:00Z').getUTCDay();
  return { date, day: (day + 6) % 7, minute: Number(p.hour) * 60 + Number(p.minute) };
}
function previousDate(date: string) {
  return new Date(Date.parse(date + 'T12:00:00Z') - 86400000).toISOString().slice(0, 10);
}
export function checkVisit(
  details: unknown,
  arrival: number,
  minutes: number,
): 'scheduled_open' | 'closed' | 'unknown' {
  const raw =
    details && typeof details === 'object' && 'openingSchedule' in details
      ? details.openingSchedule
      : undefined;
  const parsed = scheduleSchema.safeParse(raw);
  if (!parsed.success) return 'unknown';
  const s = parsed.data;
  const end = arrival + minutes * 60000;
  for (let instant = arrival; instant <= end; instant = Math.min(instant + 60000, end)) {
    // Visit ending exactly at closing time is permitted.
    const p = local(instant === end && end > arrival ? end - 1 : instant);
    const today = s.exceptions[p.date] ?? s.weekly[p.day]!;
    const yesterday = s.exceptions[previousDate(p.date)] ?? s.weekly[(p.day + 6) % 7]!;
    if (
      !today.some(([a, b]) => p.minute >= a && p.minute < b) &&
      !yesterday.some(([a, b]) => p.minute + 1440 >= a && p.minute + 1440 < b)
    )
      return 'closed';
    if (instant === end) break;
  }
  return 'scheduled_open';
}
export function timetable(
  places: ScheduledPlace[],
  startAt: string | undefined,
  legs: number[] | undefined,
) {
  if (!startAt) return undefined;
  if (!legs || legs.length !== places.length - 1 || legs.some((n) => !Number.isFinite(n) || n < 0))
    throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Per-leg walking times unavailable');
  let time = Date.parse(startAt);
  return places.map((p, index) => {
    if (index) time += legs[index - 1]! * 60000;
    const arrivalAt = new Date(time).toISOString();
    const status = checkVisit(p.osmSource?.details, time, p.visitDurationMinutes);
    time += p.visitDurationMinutes * 60000;
    return {
      placeId: p.id,
      arrivalAt,
      departureAt: new Date(time).toISOString(),
      openingStatus: status,
    };
  });
}
