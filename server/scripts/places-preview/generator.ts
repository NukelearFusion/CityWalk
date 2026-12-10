import { timetable } from './opening-hours.js';
import type { Express, RequestHandler } from 'express';
import { z } from 'zod';
import type {
  PrismaClient,
  Place,
} from '../../apps/api/prisma/places-preview/generated/client/index.js';
import { distanceBetween } from '@citywalk/shared';
import { ApiError, dto, idSchema, ids } from './contracts.js';
import { openRouteService, type WalkingProvider } from './walking.js';

const uniqueIds = z
  .array(idSchema)
  .max(50)
  .refine((a) => new Set(a).size === a.length, 'Duplicate ID');
export const generationRequest = z
  .object({
    cityId: idSchema,
    startAt: z.string().datetime({ offset: true }).optional(),
    categoryIds: z
      .array(z.enum(ids))
      .min(1)
      .max(4)
      .refine((a) => new Set(a).size === a.length, 'Duplicate category'),
    budgetPln: z.number().int().min(0).max(100000),
    maxMinutes: z.number().int().min(30).max(720),
    walkingIntensity: z.enum(['low', 'medium', 'high']),
    excludePlaceIds: uniqueIds.default([]),
  })
  .strict();
type Input = z.infer<typeof generationRequest>;
type Calculation = Awaited<ReturnType<WalkingProvider>>;
const limits = { low: 3000, medium: 6000, high: 10000 };
export const MAX_CANDIDATES = 40;
const MAX_CALLS = 6;
const MAX_STOPS = 8;
const noRoute = () =>
  new ApiError(422, 'NO_FEASIBLE_ROUTE', 'No feasible route for these preferences');
function coverage(places: Place[], requested: Input['categoryIds']) {
  return requested.filter((c) => places.some((p) => p.categoryIds.includes(c))).length;
}
type Candidate = Place & { osmSource?: { details: unknown } | null };
function foodRole(place: Candidate): 'meal' | 'coffee' | undefined {
  if (!place.categoryIds.includes('food')) return undefined;
  const details = place.osmSource?.details;
  // Only an explicit curated role permits a coffee break; unknown food counts as a meal.
  return details &&
    typeof details === 'object' &&
    'planningFoodRole' in details &&
    details.planningFoodRole === 'coffee'
    ? 'coffee'
    : 'meal';
}
function foodFits(places: Candidate[]) {
  const roles = places.map(foodRole);
  return (
    roles.filter((r) => r === 'meal').length <= 1 && roles.filter((r) => r === 'coffee').length <= 1
  );
}
function fixedFits(places: Candidate[], input: Input) {
  return (
    foodFits(places) &&
    places.reduce((n, p) => n + p.estimatedCostPln, 0) <= input.budgetPln &&
    places.reduce((n, p) => n + p.visitDurationMinutes, 0) <= input.maxMinutes
  );
}
function routedFits(result: Calculation, input: Input) {
  const s = result.statistics;
  return (
    s.estimatedCostPln <= input.budgetPln &&
    s.totalDurationMinutes <= input.maxMinutes &&
    s.distanceMeters <= limits[input.walkingIntensity]
  );
}
const snapshot = (p: Candidate) =>
  JSON.stringify([dto(p, false), p.isAvailable, foodRole(p), p.osmSource?.details]);
export async function generateWalk(db: PrismaClient, input: Input, provider: WalkingProvider) {
  const { city, candidates } = await db.$transaction(
    async (tx) => {
      const city = await tx.city.findUnique({
        where: { id: input.cityId },
        select: { id: true, name: true },
      });
      if (!city) throw new ApiError(422, 'CITY_NOT_SUPPORTED', 'City is not supported');
      const candidates = await tx.place.findMany({
        where: {
          cityId: input.cityId,
          isAvailable: true,
          categoryIds: { hasSome: input.categoryIds },
          id: { notIn: input.excludePlaceIds },
          estimatedCostPln: { lte: input.budgetPln },
          visitDurationMinutes: { lte: input.maxMinutes },
        },
        include: { osmSource: { select: { details: true } } },
        orderBy: { id: 'asc' },
        take: MAX_CANDIDATES + 1,
      });
      return { city, candidates };
    },
    { isolationLevel: 'RepeatableRead' },
  );
  if (candidates.length > MAX_CANDIDATES)
    throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Preview candidate capacity exceeded');
  const complete = candidates.filter(
    (p) => p.name.trim() && p.description.trim() && p.address.trim(),
  );
  const pairs: Candidate[][] = [];
  for (let a = 0; a < complete.length; a++)
    for (let b = a + 1; b < complete.length; b++) {
      const pair = [complete[a]!, complete[b]!];
      if (fixedFits(pair, input)) pairs.push(pair, [...pair].reverse());
    }
  pairs.sort(
    (a, b) =>
      coverage(b, input.categoryIds) - coverage(a, input.categoryIds) ||
      distanceBetween(a[0]!, a[1]!) - distanceBetween(b[0]!, b[1]!),
  );
  let calls = 0;
  let selected: Candidate[] | undefined;
  let result: Calculation | undefined;
  async function calculate(places: Place[]) {
    calls++;
    try {
      return await provider(places);
    } catch {
      throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Walking calculation is unavailable');
    }
  }
  for (const pair of pairs) {
    if (calls >= MAX_CALLS)
      throw new ApiError(
        503,
        'SERVICE_UNAVAILABLE',
        'Preview routing search limit reached; retry with narrower preferences',
      );
    const attempt = await calculate(pair);
    if (
      routedFits(attempt, input) &&
      !timetable(pair, input.startAt, attempt.legDurationsMinutes)?.some(
        (s) => s.openingStatus === 'closed',
      )
    ) {
      selected = pair;
      result = attempt;
      break;
    }
  }
  if (!selected || !result) throw noRoute();
  let chosen: Candidate[] = selected;
  let calculation: Calculation = result;
  // Greedy extension is optional. Every returned sequence has been provider-verified.
  const remaining = complete.filter((p) => !chosen!.some((s) => s.id === p.id));
  while (remaining.length && calls < MAX_CALLS && chosen.length < MAX_STOPS) {
    remaining.sort(
      (a, b) =>
        coverage([...chosen!, b], input.categoryIds) -
          coverage([...chosen!, a], input.categoryIds) ||
        distanceBetween(chosen!.at(-1)!, a) - distanceBetween(chosen!.at(-1)!, b),
    );
    const candidate = remaining.shift()!;
    const sequence: Candidate[] = [...chosen, candidate];
    if (!fixedFits(sequence, input)) continue;
    const attempt = await calculate(sequence);
    if (
      routedFits(attempt, input) &&
      !timetable(sequence, input.startAt, attempt.legDurationsMinutes)?.some(
        (s) => s.openingStatus === 'closed',
      )
    ) {
      chosen = sequence;
      calculation = attempt;
    }
  }
  // Never send a route computed from Places that changed while the provider ran.
  const current = await db.place.findMany({
    where: { id: { in: chosen.map((p) => p.id) } },
    include: { osmSource: { select: { details: true } } },
  });
  const byId = new Map(current.map((p) => [p.id, p]));
  if (chosen.some((p) => !byId.has(p.id) || snapshot(p) !== snapshot(byId.get(p.id)!)))
    throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Places changed during generation; retry');
  return {
    city,
    title: `Spacer — ${city.name}`,
    ...(input.startAt
      ? {
          schedule: {
            startAt: new Date(input.startAt).toISOString(),
            timezone: 'Europe/Warsaw',
            assumptions: [
              'Weekly published hours; holidays and temporary closures may differ',
              'Start at first stop; no waiting before opening',
            ],
            stops: timetable(chosen, input.startAt, calculation.legDurationsMinutes),
          },
        }
      : {}),
    categoryIds: ids.filter((c) => chosen.some((p) => p.categoryIds.includes(c))),
    statistics: calculation.statistics,
    geometry: calculation.geometry,
    stops: chosen.map((place, index) => ({ position: index + 1, place: dto(place, false) })),
  };
}
export function mountGenerator(
  app: Express,
  db: PrismaClient,
  emptyQuery: RequestHandler,
  provider: WalkingProvider = openRouteService(process.env.ORS_API_KEY),
) {
  app.post('/api/v1/route-generator', emptyQuery, async (req, res, next) => {
    try {
      res.json({ data: await generateWalk(db, generationRequest.parse(req.body), provider) });
    } catch (error) {
      next(error);
    }
  });
}
