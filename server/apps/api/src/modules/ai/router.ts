import { Router, type RequestHandler } from 'express';
import {
  WALKING_INTENSITY_METERS,
  aiChatRequestSchema,
  aiRouteRequestSchema,
  type AiChatDto,
  type AiChatRequest,
  type AiRouteDto,
  type AiRouteRequest,
  type AiStatusDto,
  type Coordinates,
  type Locale,
  type StopCategory,
} from '@citywalk/shared';
import { env } from '../../config/env.js';
import { HttpError } from '../../lib/http-error.js';
import { logger } from '../../lib/logger.js';
import { prisma } from '../../lib/prisma.js';
import { aiGlobalLimiter, aiLimiter } from '../../middleware/rate-limit.js';
import { validate, validated } from '../../middleware/validate.js';
import { toStopDto } from '../routes/mappers.js';
import {
  ANSWER_JSON_SCHEMA,
  buildCatalog,
  buildRouteMessage,
  buildSystemPrompt,
  buildWalk,
  cleanReply,
  cleanSuggestions,
  parseAnswer,
  toModelTurns,
  type WalkLimits,
} from './assistant.js';
import { createGeminiModel, type AiModel, type ModelTurn } from './gemini.js';
import { toGeneratedRoute, toStopCategory } from './generated-route.js';

/** What one exchange with the model needs, whichever endpoint it came from. */
interface Exchange {
  /** City ID or slug. */
  city: string;
  locale: Locale;
  turns: ModelTurn[];
  limits?: WalkLimits;
  start?: Coordinates;
  /** Only places of these kinds are offered to the model. */
  categories?: StopCategory[];
}

/**
 * Asks the model and checks its answer against the city's own places.
 *
 * Only places on published routes are offered, as for the planner: a draft
 * may hold unchecked data.
 */
async function converse(model: AiModel, exchange: Exchange) {
  const city = await prisma.city.findFirst({
    where: { OR: [{ id: exchange.city }, { slug: exchange.city }] },
    select: { id: true, slug: true, name: true, centerLatitude: true, centerLongitude: true },
  });
  if (!city) throw HttpError.notFound('City not found');

  const places = await prisma.routeStop.findMany({
    where: { route: { cityId: city.id, status: 'PUBLISHED' } },
    orderBy: [{ routeId: 'asc' }, { position: 'asc' }],
  });
  const wanted = exchange.categories;
  const catalog = buildCatalog(
    wanted?.length ? places.filter((place) => wanted.includes(place.category)) : places,
  );

  const unavailable = () =>
    HttpError.aiUnavailable('Tryb AI could not answer right now. Try again shortly.');

  let text: string;
  try {
    text = await model.generateJson({
      system: buildSystemPrompt({ cityName: city.name, locale: exchange.locale, catalog }),
      turns: exchange.turns,
      schema: ANSWER_JSON_SCHEMA,
    });
  } catch (error) {
    // Quota, timeout, network or a blocked answer. The details stay in the
    // log: they may name the key's project, and the client cannot act on them.
    logger.warn({ err: error, city: city.slug }, 'Gemini request failed');
    throw unavailable();
  }

  let answer;
  try {
    answer = parseAnswer(text);
  } catch (error) {
    logger.warn({ err: error, city: city.slug }, 'Gemini answer was malformed');
    throw unavailable();
  }

  const walk = buildWalk(
    answer,
    catalog,
    exchange.start ?? { latitude: city.centerLatitude, longitude: city.centerLongitude },
    exchange.limits,
  );

  return {
    city,
    answer,
    walk,
    reply: cleanReply(answer.reply, catalog),
    suggestions: cleanSuggestions(answer.suggestions),
  };
}

/**
 * Tryb AI: a conversation with Gemini that ends in a walk built from the
 * city's own places. A separate module with its own endpoints, so the AI page
 * can be designed and shipped independently of the step-by-step planner.
 * Public and stateless — nothing is stored.
 *
 * @param model `null` when no Gemini key is configured: the endpoints then
 *   report 503 and the rest of the API is unaffected.
 */
export function createAiRouter(model: AiModel | null): Router {
  const router = Router();

  // Before validation: a client must learn the feature is off, not that its
  // well-formed request was somehow wrong.
  const requireModel: RequestHandler = (_req, _res, next) => {
    next(model ? undefined : HttpError.aiUnavailable('Tryb AI is not configured'));
  };

  router.get('/status', (_req, res) => {
    const body: AiStatusDto = { available: model !== null };
    res.json(body);
  });

  /**
   * The AI page. The client keeps the conversation and sends the new message
   * with the turns before it; the answer is either a question back or a walk
   * in the same shape as every other generated route.
   */
  router.post(
    '/route',
    aiLimiter,
    aiGlobalLimiter,
    requireModel,
    validate('body', aiRouteRequestSchema),
    async (req, res) => {
      const request = validated<typeof aiRouteRequestSchema>(req, 'body') as AiRouteRequest;
      const preferences = request.preferences ?? {};

      const limits: WalkLimits = {};
      if (preferences.budgetPln !== undefined) limits.budgetPln = preferences.budgetPln;
      if (preferences.maxMinutes !== undefined) limits.maxMinutes = preferences.maxMinutes;
      if (preferences.walkingIntensity) {
        limits.maxDistanceMeters = WALKING_INTENSITY_METERS[preferences.walkingIntensity];
      }

      const result = await converse(model!, {
        city: request.city,
        locale: request.locale,
        turns: [
          ...toModelTurns(request.history),
          { role: 'user', text: buildRouteMessage(request.message, request.preferences) },
        ],
        limits,
        ...(preferences.categoryIds
          ? { categories: preferences.categoryIds.map(toStopCategory) }
          : {}),
        ...(request.start ? { start: request.start } : {}),
      });

      const body: AiRouteDto = result.walk
        ? {
            type: 'route',
            text: result.reply,
            chips: result.suggestions,
            route: toGeneratedRoute(
              result.city,
              result.walk,
              result.answer.title || `${result.city.name}: spacer z Tryb AI`,
            ),
          }
        : { type: 'question', text: result.reply, chips: result.suggestions };

      res.json(body);
    },
  );

  /** Older conversation endpoint, answered in the planner's `PlanDto` shape. */
  router.post(
    '/chat',
    aiLimiter,
    aiGlobalLimiter,
    requireModel,
    validate('body', aiChatRequestSchema),
    async (req, res) => {
      const request = validated<typeof aiChatRequestSchema>(req, 'body') as AiChatRequest;

      const { city, walk, reply, suggestions } = await converse(model!, {
        city: request.city,
        locale: request.locale,
        turns: toModelTurns(request.messages),
        ...(request.start ? { start: request.start } : {}),
      });

      const body: AiChatDto = {
        reply,
        suggestions,
        plan: walk && {
          city: { id: city.id, slug: city.slug, name: city.name },
          interests: walk.interests,
          budgetPln: walk.budgetPln,
          maxMinutes: walk.maxMinutes,
          people: walk.people,
          stats: walk.plan.stats,
          stops: walk.plan.stops.map((stop, index) => ({
            ...toStopDto({ ...walk.places[index]!, position: stop.position }),
            walkMinutesFromPrevious: stop.walkMinutesFromPrevious,
            matchedInterest: stop.matchedInterest,
          })),
        },
      };

      res.json(body);
    },
  );

  return router;
}

export const aiRouter: Router = createAiRouter(
  env.GEMINI_API_KEY
    ? createGeminiModel({
        apiKey: env.GEMINI_API_KEY,
        model: env.GEMINI_MODEL,
        timeoutMs: env.GEMINI_TIMEOUT_MS,
      })
    : null,
);
