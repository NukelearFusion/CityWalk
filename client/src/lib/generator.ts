import type { FieldIssue, GenerateRouteRequest, GeneratedRoute, WalkingIntensity } from '../types/api';
import type { ApiError } from '../api/transport';

export const CATEGORY_IDS = ['sightseeing', 'food', 'entertainment', 'nature'] as const satisfies readonly GenerateRouteRequest['categoryIds'][number][];
/** Approved wizard choices; the transport contract still supports nature for existing data. */
export const INTEREST_CATEGORY_IDS = ['sightseeing', 'food', 'entertainment'] as const satisfies readonly GenerateRouteRequest['categoryIds'][number][];
export const WALKING_INTENSITIES = ['low', 'medium', 'high'] as const satisfies readonly WalkingIntensity[];
export const WALKING_LIMITS: Record<WalkingIntensity, number> = { low: 3000, medium: 6000, high: 10000 };

export type GeneratorPreferences = Omit<GenerateRouteRequest, 'cityId' | 'excludePlaceIds'>;
export const DEFAULT_GENERATOR_PREFERENCES: GeneratorPreferences = {
  categoryIds: [], budgetPln: 150, maxMinutes: 180, walkingIntensity: 'medium',
};
export type GenerationSnapshot = { route: GeneratedRoute; request: GenerateRouteRequest };
export type GenerationFailure =
  | { kind: 'validation'; issues: FieldIssue[] }
  | { kind: 'no-feasible-route' | 'network' | 'provider' | 'city-not-supported' | 'unavailable' };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);
const isInteger = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;

/** Small form checks matching GenerateRouteRequest; the backend remains authoritative. */
export function validateGenerationRequest(value: unknown): FieldIssue[] {
  if (!isRecord(value)) return [{ path: '$', message: 'Expected generation preferences.' }];
  const issues: FieldIssue[] = [];
  const issue = (path: string, message: string) => issues.push({ path, message });
  const allowed = ['cityId', 'categoryIds', 'budgetPln', 'maxMinutes', 'walkingIntensity', 'excludePlaceIds'];
  for (const key of Object.keys(value)) if (!allowed.includes(key)) issue(key, 'Unknown preference.');
  if (!isId(value.cityId)) issue('cityId', 'Choose a supported city.');
  if (!Array.isArray(value.categoryIds) || value.categoryIds.length < 1 || value.categoryIds.length > 4 ||
    new Set(value.categoryIds).size !== value.categoryIds.length ||
    value.categoryIds.some((id) => !CATEGORY_IDS.includes(id))) {
    issue('categoryIds', 'Choose 1–4 distinct interest categories.');
  }
  if (!isInteger(value.budgetPln, 0, 100000)) issue('budgetPln', 'Budget must be a whole PLN amount from 0 to 100000.');
  if (!isInteger(value.maxMinutes, 30, 720)) issue('maxMinutes', 'Duration must be a whole number of minutes from 30 to 720.');
  if (!WALKING_INTENSITIES.includes(value.walkingIntensity as WalkingIntensity)) {
    issue('walkingIntensity', 'Choose low, medium or high walking intensity.');
  }
  if (value.excludePlaceIds !== undefined && (!Array.isArray(value.excludePlaceIds) ||
    value.excludePlaceIds.length > 50 || new Set(value.excludePlaceIds).size !== value.excludePlaceIds.length ||
    value.excludePlaceIds.some((id) => !isId(id)))) {
    issue('excludePlaceIds', 'Exclude at most 50 distinct Place IDs.');
  }
  return issues;
}

export class GenerationValidationError extends Error {
  constructor(readonly issues: FieldIssue[]) {
    super('Invalid generation preferences.');
    this.name = 'GenerationValidationError';
  }
}

export function buildGenerationRequest(value: unknown): GenerateRouteRequest {
  const issues = validateGenerationRequest(value);
  if (issues.length) throw new GenerationValidationError(issues);
  const input = value as GenerateRouteRequest;
  return {
    cityId: input.cityId, categoryIds: [...input.categoryIds], budgetPln: input.budgetPln,
    maxMinutes: input.maxMinutes, walkingIntensity: input.walkingIntensity,
    ...(input.excludePlaceIds?.length ? { excludePlaceIds: [...input.excludePlaceIds] } : {}),
  };
}

export function regenerationRequest(original: GenerateRouteRequest, excludePlaceIds: string[] = []): GenerateRouteRequest {
  return {
    cityId: original.cityId, categoryIds: [...original.categoryIds], budgetPln: original.budgetPln,
    maxMinutes: original.maxMinutes, walkingIntensity: original.walkingIntensity,
    ...(excludePlaceIds.length ? { excludePlaceIds: [...excludePlaceIds] } : {}),
  };
}

/** Capture the exact request, and reject double taps before React can rerender. */
export function createRouteGenerator(mutate: (request: GenerateRouteRequest) => Promise<GeneratedRoute>) {
  let pending = false;
  return async (input: GenerateRouteRequest): Promise<GenerationSnapshot | null> => {
    if (pending) return null;
    const request = buildGenerationRequest(input);
    pending = true;
    try {
      return { route: await mutate(request), request };
    } finally {
      pending = false;
    }
  };
}

export function generationFailure(error: unknown): GenerationFailure {
  if (error instanceof GenerationValidationError) return { kind: 'validation', issues: error.issues };
  const apiError = error as Partial<ApiError> | null;
  switch (apiError?.code) {
    case 'VALIDATION_ERROR': return { kind: 'validation', issues: apiError.issues ?? [] };
    case 'NO_FEASIBLE_ROUTE': return { kind: 'no-feasible-route' };
    case 'CITY_NOT_SUPPORTED': return { kind: 'city-not-supported' };
    case 'NETWORK_ERROR': return { kind: 'network' };
    case 'PROVIDER_ERROR':
    case 'SERVICE_UNAVAILABLE': return { kind: 'provider' };
    default: return { kind: apiError?.status === 502 || apiError?.status === 503 ? 'provider' : 'unavailable' };
  }
}

/** Restore only current fields. Old group budgets and MIXED values never enter requests. */
export function restoreGeneratorPreferences(value: unknown): GeneratorPreferences {
  const saved = isRecord(value) ? value : {};
  const savedCategories = Array.isArray(saved.categoryIds) ? saved.categoryIds : [];
  const categories = INTEREST_CATEGORY_IDS.filter((id) => savedCategories.includes(id));
  return {
    categoryIds: categories,
    budgetPln: isInteger(saved.budgetPln, 0, 100000) ? saved.budgetPln : DEFAULT_GENERATOR_PREFERENCES.budgetPln,
    maxMinutes: isInteger(saved.maxMinutes, 30, 720) ? saved.maxMinutes : DEFAULT_GENERATOR_PREFERENCES.maxMinutes,
    walkingIntensity: WALKING_INTENSITIES.includes(saved.walkingIntensity as WalkingIntensity)
      ? saved.walkingIntensity as WalkingIntensity : DEFAULT_GENERATOR_PREFERENCES.walkingIntensity,
  };
}
