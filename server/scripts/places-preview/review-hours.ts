import { connectPreviewDatabase } from './database.js';
import { scheduleSchema } from './opening-hours.js';
const range = (start: number, end: number): [number, number][] => [[start, end]];
// Minute offsets from local midnight, Monday first. Brovaria uses kitchen service hours.
const rows = [
  {
    id: 'node/430266133',
    source: 'https://werandafamily.com/pl/restaurant/weranda-caffe',
    weekly: [
      range(600, 1200),
      range(540, 1320),
      range(540, 1320),
      range(540, 1320),
      range(540, 1380),
      range(540, 1380),
      range(540, 1200),
    ],
  },
  {
    id: 'node/1084218513',
    source: 'https://werandafamily.com/pl/restaurant/weranda-zielona',
    weekly: [
      range(720, 1320),
      range(720, 1320),
      range(720, 1320),
      range(720, 1320),
      range(720, 1380),
      range(600, 1380),
      range(600, 1260),
    ],
  },
  {
    id: 'node/430552685',
    source: 'https://www.pierogarnie.com/restauracje/stary-mlyn-poznan/',
    reason:
      'Official page states daily opening from 11:03, but no closing time. Full visit availability unknown.',
  },
  {
    id: 'node/430552833',
    source: 'https://wedelpijalnie.pl/menu-w-dostawie',
    weekly: [
      range(600, 1320),
      range(600, 1320),
      range(600, 1320),
      range(600, 1320),
      range(600, 1380),
      range(600, 1380),
      range(600, 1260),
    ],
  },
  {
    id: 'node/431337371',
    source: 'https://cacaorepublika.pl/kontakt/',
    weekly: [
      [],
      range(720, 1260),
      range(720, 1260),
      range(720, 1260),
      range(720, 1260),
      range(720, 1260),
      range(720, 1260),
    ],
  },
  {
    id: 'node/6525542573',
    source: 'https://brovaria.pl/restauracja/menu/',
    weekly: [
      range(840, 1320),
      range(840, 1320),
      range(840, 1320),
      range(840, 1320),
      range(780, 1380),
      range(720, 1380),
      range(720, 1140),
    ],
    note: 'Kitchen hours, not bar/hotel opening hours',
  },
  {
    id: 'node/430552658',
    source: 'https://ratuszova.pl/kontakt/',
    weekly: [
      range(720, 1320),
      range(720, 1320),
      range(720, 1320),
      range(720, 1320),
      range(720, 1320),
      range(720, 1320),
      range(720, 1200),
    ],
  },
  {
    id: 'node/3778562773',
    source: 'https://bazar1838.pl/kontakt/',
    weekly: [
      [],
      range(720, 1320),
      range(720, 1320),
      range(720, 1320),
      range(720, 1320),
      range(720, 1320),
      range(720, 1140),
    ],
  },
  {
    id: 'node/2500594131',
    source: 'https://www.frontiera.pl/',
    reason:
      'Official venue website reviewed; confirmed dine-in hours not found. Ordering availability is not assumed to be dine-in hours.',
  },
  {
    id: 'node/431337276',
    source: 'https://lavendapoznan.pl/lavenda-ul-wodna/',
    weekly: [
      range(480, 1320),
      range(480, 1320),
      range(480, 1320),
      range(480, 1320),
      range(480, 1320),
      range(480, 1320),
      range(480, 1200),
    ],
  },
];
const { prisma: db, database } = connectPreviewDatabase();
try {
  await db.$transaction(async (tx) => {
    for (const row of rows) {
      const p = await tx.place.findUniqueOrThrow({
        where: { provider_providerPlaceId: { provider: 'openstreetmap', providerPlaceId: row.id } },
        include: { osmSource: true, city: true },
      });
      if (!p.osmSource || p.city.name !== 'Poznań') throw new Error('Review identity mismatch');
      const old = p.osmSource.details as Record<string, unknown>;
      if (old.planningReview)
        throw new Error(
          'Admin planning edits exist; reconcile them before applying the review manifest',
        );
      const openingSchedule = row.weekly
        ? scheduleSchema.parse({
            timezone: 'Europe/Warsaw',
            weekly: row.weekly,
            exceptions: {},
            source: row.source,
            checkedOn: '2026-12-10',
          })
        : null;
      await tx.osmPlaceSource.update({
        where: { placeId: p.id },
        data: {
          details: {
            ...old,
            openingSchedule,
            openingScheduleReview: {
              source: row.source,
              checkedOn: '2026-12-10',
              status: openingSchedule ? 'weekly_confirmed' : 'unknown',
              note:
                row.reason ??
                row.note ??
                'Published regular weekly hours; holidays and temporary closures not confirmed',
            },
          },
        },
      });
    }
  });
  console.warn(
    JSON.stringify({
      database,
      reviewed: rows.length,
      weeklyConfirmed: rows.filter((r) => r.weekly).length,
      unknown: rows.filter((r) => !r.weekly).map((r) => r.id),
    }),
  );
} catch (e) {
  console.error(e instanceof Error ? e.message : 'Hours review failed');
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
