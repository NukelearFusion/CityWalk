import type { paths } from './generated';
import type { ErrorResponse } from '../types/api';
import { mockRequest } from './mock-data';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
type Path<M extends Method> = {
  [P in keyof paths]: M extends keyof paths[P]
    ? paths[P][M] extends { responses: unknown } ? P : never
    : never;
}[keyof paths];
type Operation<M extends Method, P extends Path<M>> = M extends keyof paths[P] ? paths[P][M] : never;
type Json<T> = T extends { content: { 'application/json': infer Body } } ? Body : void;
type Result<O> = O extends { responses: infer R } ? Json<R[Extract<keyof R, 200 | 201 | 202 | 204>]> : never;
type Options<O> = {
  signal?: AbortSignal;
  /** Override the in-memory token for this request; never stored on disk. */
  accessToken?: string;
} & (O extends { requestBody: infer B } ? { body: Json<B> } : { body?: never })
  & (O extends { parameters: infer P }
    ? P extends { path: unknown } ? { parameters: P } : { parameters?: P }
    : { parameters?: never });

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly issues?: ErrorResponse['error']['issues'],
  ) {
    super(message);
    this.name = status === 404 ? 'NotFoundError' : 'ApiError';
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** A single JSON transport, shared by real and mock requests. No automatic retries. */
export function createApiClient(config: {
  baseUrl: string;
  /** Optional isolated read-only city/route/place browser API. */
  browseBaseUrl?: string;
  /** Optional isolated anonymous generator, independent of browsing and mock mode. */
  generatorBaseUrl?: string;
  mock?: boolean;
  getAccessToken?: () => string | null;
  fetch?: typeof fetch;
}) {
  return async function request<M extends Method, P extends Path<M>>(
    method: M,
    path: P,
    options: Options<Operation<M, P>>,
  ): Promise<Result<Operation<M, P>>> {
    const parameters = options.parameters as {
      path?: Record<string, string>;
      query?: Record<string, unknown>;
    } | undefined;
    let resource: string = path;
    for (const [key, value] of Object.entries(parameters?.path ?? {})) {
      resource = resource.replace(`{${key}}`, encodeURIComponent(value));
    }
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(parameters?.query ?? {})) {
      if (value !== undefined) query.set(key, String(value));
    }
    const search = query.toString();
    if (search) resource += `?${search}`;

    const browse = Boolean(config.browseBaseUrl) && method === 'get' &&
      (path === '/cities' || path === '/categories' || path === '/routes' || path === '/routes/{routeId}' || path === '/places/{placeId}');
    const generator = Boolean(config.generatorBaseUrl) && method === 'post' && path === '/route-generator';
    const isolated = browse || generator;
    const baseUrl = generator ? config.generatorBaseUrl! : browse ? config.browseBaseUrl! : config.baseUrl;
    const mock = config.mock && !isolated;
    if (!mock && !/^https?:\/\//.test(baseUrl)) {
      throw new ApiError(0, 'Set an absolute EXPO_PUBLIC_API_URL or enable EXPO_PUBLIC_API_MOCK.', 'CONFIGURATION_ERROR');
    }

    const token = isolated ? undefined : options.accessToken ?? config.getAccessToken?.();
    let response: Response;
    try {
      response = mock
        ? await mockRequest(method, resource, options.body)
        : await (config.fetch ?? fetch)(`${baseUrl.replace(/\/+$/, '')}${resource}`, {
          method: method.toUpperCase(),
          signal: options.signal,
          headers: {
            Accept: 'application/json',
            ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: options.body === undefined ? undefined : JSON.stringify(options.body),
        });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') throw error;
      throw new ApiError(0, 'Unable to reach the API.', 'NETWORK_ERROR');
    }

    if (response.ok && response.status === 204) return undefined as Result<Operation<M, P>>;
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new ApiError(response.status, 'The API returned invalid JSON.', 'INVALID_RESPONSE');
    }
    if (!response.ok) {
      const error = isObject(payload) && isObject(payload.error) ? payload.error : undefined;
      const issues = Array.isArray(error?.issues)
        ? error.issues.filter((issue): issue is NonNullable<ErrorResponse['error']['issues']>[number] =>
          isObject(issue) && typeof issue.path === 'string' && typeof issue.message === 'string')
        : undefined;
      throw new ApiError(
        response.status,
        typeof error?.message === 'string' ? error.message : `Request failed (${response.status}).`,
        typeof error?.code === 'string' ? error.code : 'HTTP_ERROR',
        issues,
      );
    }
    // Transport envelope guard; generated types provide compile-time schema checking.
    if (!isObject(payload) || !isObject(payload.data)) {
      throw new ApiError(response.status, 'The API returned an invalid data envelope.', 'INVALID_RESPONSE');
    }
    return payload as Result<Operation<M, P>>;
  };
}

export const isUsingMockData = process.env.EXPO_PUBLIC_API_MOCK === 'true';
let accessToken: string | null = null;
export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export const apiRequest = createApiClient({
  baseUrl: process.env.EXPO_PUBLIC_API_URL ?? '',
  browseBaseUrl: process.env.EXPO_PUBLIC_BROWSE_API_URL || undefined,
  generatorBaseUrl: process.env.EXPO_PUBLIC_GENERATOR_API_URL || undefined,
  mock: isUsingMockData,
  getAccessToken: () => accessToken,
});
