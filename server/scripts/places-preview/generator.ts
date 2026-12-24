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
function fixedReasons(places: Candidate[], input: Input) {
  return [
    ...(!foodFits(places) ? ['FOOD_ROLE_LIMIT'] : []),
    ...(places.reduce((n, p) => n + p.estimatedCostPln, 0) > input.budgetPln
      ? ['COMBINED_BUDGET']
      : []),
    ...(places.reduce((n, p) => n + p.visitDurationMinutes, 0) > input.maxMinutes
      ? ['COMBINED_VISIT_TIME']
      : []),
  ];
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
export type GenerationTrace = {
  failureReason?: string;
  places: { placeId: string; reasons: string[] }[];
  attempts: {
    placeIds: string[];
    phase: 'pair' | 'extension';
    reasons: string[];
    openingChecks?: { placeId: string; status: string }[];
  }[];
  providerCalls: number;
  eligibleCandidates: number;
  completeCandidates: number;
};
export const newGenerationTrace = (): GenerationTrace => ({
  places: [],
  attempts: [],
  providerCalls: 0,
  eligibleCandidates: 0,
  completeCandidates: 0,
});
function exclusionReasons(p: Candidate, input: Input) {
  return [
    ...(!p.isAvailable ? ['UNAVAILABLE'] : []),
    ...(!p.categoryIds.some((c) => input.categoryIds.includes(c)) ? ['CATEGORY_MISMATCH'] : []),
    ...(input.excludePlaceIds.includes(p.id) ? ['EXPLICITLY_EXCLUDED'] : []),
    ...(p.estimatedCostPln > input.budgetPln ? ['INDIVIDUAL_BUDGET'] : []),
    ...(p.visitDurationMinutes > input.maxMinutes ? ['INDIVIDUAL_VISIT_TIME'] : []),
    ...(!p.name.trim() || !p.description.trim() || !p.address.trim() ? ['INCOMPLETE_CONTENT'] : []),
  ];
}
export async function generateWalk(
  db: PrismaClient,
  input: Input,
  provider: WalkingProvider,
  trace?: GenerationTrace,
) {
  const fail = (reason: string) => {
    if (trace) trace.failureReason = reason;
  };
  const { city, candidates } = await db.$transaction(
    async (tx) => {
      const city = await tx.city.findUnique({
        where: { id: input.cityId },
        select: { id: true, name: true },
      });
      if (!city) {
        fail('CITY_NOT_SUPPORTED');
        throw new ApiError(422, 'CITY_NOT_SUPPORTED', 'City is not supported');
      }
      if (trace) {
        const inventory = await tx.place.findMany({
          where: { cityId: input.cityId },
          orderBy: { id: 'asc' },
          take: 1001,
        });
        if (inventory.length > 1000) {
          fail('DIAGNOSTIC_CAPACITY');
          throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Diagnostic catalogue capacity exceeded');
        }
        trace.places = inventory.map((p) => ({
          placeId: p.id,
          reasons: exclusionReasons(p, input),
        }));
      }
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
  if (trace) trace.eligibleCandidates = candidates.length;
  if (candidates.length > MAX_CANDIDATES) {
    fail('CANDIDATE_CAPACITY');
    throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Preview candidate capacity exceeded');
  }
  const complete = candidates.filter(
    (p) => p.name.trim() && p.description.trim() && p.address.trim(),
  );
  if (trace) trace.completeCandidates = complete.length;
  const pairs: Candidate[][] = [];
  for (let a = 0; a < complete.length; a++)
    for (let b = a + 1; b < complete.length; b++) {
      const pair = [complete[a]!, complete[b]!];
      if (fixedFits(pair, input)) pairs.push(pair, [...pair].reverse());
      else
        trace?.attempts.push({
          placeIds: pair.map((p) => p.id),
          phase: 'pair',
          reasons: fixedReasons(pair, input),
        });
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
    if (trace) trace.providerCalls = calls;
    try {
      return await provider(places);
    } catch {
      fail('WALKING_PROVIDER_UNAVAILABLE');
      throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Walking calculation is unavailable');
    }
  }
  function fitsAttempt(places: Candidate[], attempt: Calculation, phase: 'pair' | 'extension') {
    const routed = routedFits(attempt, input);
    let stops: ReturnType<typeof timetable>;
    if (routed) {
      try {
        stops = timetable(places, input.startAt, attempt.legDurationsMinutes);
      } catch (error) {
        fail('WALKING_LEG_TIMES_UNAVAILABLE');
        throw error;
      }
    }
    const reasons = [
      ...(attempt.statistics.estimatedCostPln > input.budgetPln ? ['ROUTED_BUDGET'] : []),
      ...(attempt.statistics.totalDurationMinutes > input.maxMinutes ? ['ROUTED_TOTAL_TIME'] : []),
      ...(attempt.statistics.distanceMeters > limits[input.walkingIntensity]
        ? ['WALKING_DISTANCE']
        : []),
      ...(stops?.some((s) => s.openingStatus === 'closed') ? ['CLOSED_DURING_VISIT'] : []),
    ];
    trace?.attempts.push({
      placeIds: places.map((p) => p.id),
      phase,
      reasons,
      ...(stops
        ? { openingChecks: stops.map((s) => ({ placeId: s.placeId, status: s.openingStatus })) }
        : {}),
    });
    return routed && !stops?.some((s) => s.openingStatus === 'closed');
  }
  for (const pair of pairs) {
    if (calls >= MAX_CALLS) {
      fail('ROUTING_SEARCH_LIMIT');
      throw new ApiError(
        503,
        'SERVICE_UNAVAILABLE',
        'Preview routing search limit reached; retry with narrower preferences',
      );
    }
    const attempt = await calculate(pair);
    if (fitsAttempt(pair, attempt, 'pair')) {
      selected = pair;
      result = attempt;
      break;
    }
  }
  if (!selected || !result) {
    fail(
      complete.length < 2
        ? 'INSUFFICIENT_COMPLETE_CANDIDATES'
        : !pairs.length
          ? 'NO_COMPATIBLE_PAIR'
          : 'NO_FEASIBLE_TESTED_ROUTE',
    );
    throw noRoute();
  }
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
    if (!fixedFits(sequence, input)) {
      trace?.attempts.push({
        placeIds: sequence.map((p) => p.id),
        phase: 'extension',
        reasons: fixedReasons(sequence, input),
      });
      continue;
    }
    const attempt = await calculate(sequence);
    if (fitsAttempt(sequence, attempt, 'extension')) {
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
  if (chosen.some((p) => !byId.has(p.id) || snapshot(p) !== snapshot(byId.get(p.id)!))) {
    fail('PLACES_CHANGED');
    throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Places changed during generation; retry');
  }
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
