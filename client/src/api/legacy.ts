/** Temporary UI compatibility. Auth and saved resources are outside Phase 1. */
import { ApiError } from './transport';
import type { components } from './generated';
import type { GeneratedRoute, CategoryId } from '../types/api';
import type { RouteSummary } from '../types/domain';

export type Account = components['schemas']['CurrentUser'] & { displayName: string };
// Local presentation shapes for existing Saved screens, not API DTOs.
export interface SavedPlan {
  id: string;
  title: string;
  createdAt: string;
  plan: GeneratedRoute;
}
export interface SavePlanRequest {
  city: string;
  title: string;
  interests: CategoryId[];
  budgetPln: number;
  people: number;
  stopIds: string[];
}

function unavailable(): never {
  throw new ApiError(0, 'This feature is not connected in Phase 1.', 'FEATURE_UNAVAILABLE');
}

export async function fetchMe(): Promise<Account | null> { return null; }
export async function signIn(_email: string, _password: string): Promise<Account> { return unavailable(); }
export async function register(_displayName: string, _email: string, _password: string): Promise<Account> { return unavailable(); }
export async function signOut(): Promise<void> { return unavailable(); }
export async function fetchSavedPlans(): Promise<SavedPlan[]> { return unavailable(); }
export async function savePlan(_request: SavePlanRequest): Promise<SavedPlan> { return unavailable(); }
export async function deleteSavedPlan(_id: string): Promise<void> { return unavailable(); }
export async function fetchFavorites(): Promise<RouteSummary[]> { return unavailable(); }
export async function fetchFavoriteIds(): Promise<string[]> { return unavailable(); }
export async function setFavorite(_routeId: string, _saved: boolean): Promise<void> { return unavailable(); }
