import { generatedRouteFixtures, routeFixture } from './mock-data';
import { ApiError, isUsingMockData } from './transport';
import type { GeneratedRoute, GenerateRouteRequest } from '../types/api';

/**
 * AI mode: a conversation that ends in a walk.
 *
 * The client never talks to Gemini: it posts the conversation to the backend,
 * which holds the key. Contract: POST {EXPO_PUBLIC_API_URL}/ai/route with
 * { message, history, city, preferences? }, answered by
 * { type: "question" | "route", text, chips?, route? }, where `route` has the
 * same shape as every other generated route.
 */

export interface AiTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface AiRouteRequest {
  /** The traveller's new message. */
  message: string;
  /** Earlier turns, oldest first, without the new message. */
  history: AiTurn[];
  /** City ID, as in every other request. */
  city: string;
  /** What the step-by-step planner already knows, if anything. */
  preferences?: Partial<Omit<GenerateRouteRequest, 'cityId' | 'excludePlaceIds'>>;
}

export type AiRouteResponse =
  | { type: 'question'; text: string; chips?: string[] }
  | { type: 'route'; text: string; chips?: string[]; route: GeneratedRoute };

/**
 * Mock answers instead of the backend: on with EXPO_PUBLIC_AI_MOCK=true, and
 * whenever the whole API is mocked.
 */
export const isAiMock = process.env.EXPO_PUBLIC_AI_MOCK === 'true' || isUsingMockData;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function parseResponse(payload: unknown): AiRouteResponse {
  // Accept both a bare body and the API's usual { data } envelope.
  const body = isRecord(payload) && isRecord(payload.data) ? payload.data : payload;
  if (!isRecord(body) || typeof body.text !== 'string') {
    throw new ApiError(0, 'The AI answer has an unexpected shape.', 'INVALID_RESPONSE');
  }
  const chips = Array.isArray(body.chips)
    ? body.chips.filter((chip): chip is string => typeof chip === 'string').slice(0, 4)
    : undefined;
  if (body.type === 'route') {
    const route = body.route;
    if (!isRecord(route) || !Array.isArray(route.stops) || !isRecord(route.geometry)) {
      throw new ApiError(0, 'The AI route has an unexpected shape.', 'INVALID_RESPONSE');
    }
    return { type: 'route', text: body.text, chips, route: route as unknown as GeneratedRoute };
  }
  return { type: 'question', text: body.text, chips };
}

export async function requestAiRoute(
  request: AiRouteRequest,
  signal?: AbortSignal,
): Promise<AiRouteResponse> {
  if (isAiMock) return mockAiRoute(request, signal);

  const baseUrl = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '');
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/ai/route`, {
      method: 'POST',
      signal,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error;
    throw new ApiError(0, 'Unable to reach the API.', 'NETWORK_ERROR');
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError(response.status, 'The API returned invalid JSON.', 'INVALID_RESPONSE');
  }
  if (!response.ok) {
    const error = isRecord(payload) && isRecord(payload.error) ? payload.error : undefined;
    throw new ApiError(
      response.status,
      typeof error?.message === 'string' ? error.message : `Request failed (${response.status}).`,
      typeof error?.code === 'string' ? error.code : 'HTTP_ERROR',
    );
  }
  return parseResponse(payload);
}

// ---------------------------------------------------------------------------
// Mock: a fixed little script over the development fixtures. Not an AI.

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    });
  });

const mentionsTime = (text: string) => /\d+\s*(h|hour|hours|godz|min)|half a day|evening|wiecz/i.test(text);
const mentionsBudget = (text: string) => /\d+\s*(zł|zl|pln)|free|darmo|no limit|bez limitu/i.test(text);

function pickRoute(text: string): GeneratedRoute {
  const lower = text.toLowerCase();
  const fixtures = generatedRouteFixtures.length ? generatedRouteFixtures : [];
  if (/park|river|rzek|green|ziele|natur/.test(lower)) {
    return fixtures.find((route) => route.categoryIds.includes('nature')) ?? fixtures[0]!;
  }
  if (/food|eat|drink|coffee|jedz|kaw|drink|bar|lunch/.test(lower)) {
    return fixtures.find((route) => route.categoryIds.includes('food')) ?? fixtures[0]!;
  }
  return fixtures[0] ?? (routeFixture.data as GeneratedRoute);
}

async function mockAiRoute(request: AiRouteRequest, signal?: AbortSignal): Promise<AiRouteResponse> {
  await wait(1100, signal);
  if (/fail|błąd/i.test(request.message)) {
    throw new ApiError(503, 'Mock AI failure.', 'AI_UNAVAILABLE');
  }
  const said = [...request.history.filter((turn) => turn.role === 'user').map((turn) => turn.text), request.message]
    .join(' ');
  const answered = request.history.some((turn) => turn.role === 'assistant');

  if (!answered && !(mentionsTime(said) && mentionsBudget(said))) {
    return {
      type: 'question',
      text: 'Sounds good. How much time do you have, and what budget per person?',
      chips: ['2 hours, up to 50 zł', 'Half a day, up to 150 zł', 'No limit on either'],
    };
  }

  const route = pickRoute(said);
  return {
    type: 'route',
    text: `Here is a walk for that: ${route.stops.length} stops, mostly ${route.categoryIds.join(' and ')}.`,
    route,
  };
}
