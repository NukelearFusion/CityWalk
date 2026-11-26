import type { components } from '../api/generated';

// Transport aliases only. Regenerate generated.ts from docs/api/openapi.yaml.
export type City = components['schemas']['City'];
export type Category = components['schemas']['Category'];
export type CategoryId = components['schemas']['CategoryId'];
export type Place = components['schemas']['Place'];
export type CuratedRouteSummary = components['schemas']['CuratedRouteSummary'];
export type CuratedRoute = components['schemas']['CuratedRoute'];
export type GeneratedRoute = components['schemas']['GeneratedRoute'];
export type GenerateRouteRequest = components['schemas']['GenerateRouteRequest'];
export type ErrorResponse = components['schemas']['ErrorResponse'];
