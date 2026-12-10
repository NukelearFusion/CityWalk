/** Temporary UI compatibility. Authentication is not connected to the current API. */
import { ApiError } from './transport';
import type { components } from './generated';

export type Account = components['schemas']['CurrentUser'] & { displayName: string };
function unavailable(): never {
  throw new ApiError(0, 'This feature is not connected in Phase 1.', 'FEATURE_UNAVAILABLE');
}

export async function fetchMe(): Promise<Account | null> { return null; }
export async function signIn(_email: string, _password: string): Promise<Account> { return unavailable(); }
export async function register(_displayName: string, _email: string, _password: string): Promise<Account> { return unavailable(); }
