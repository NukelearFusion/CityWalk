import { Router } from 'express';
import {
  aiChatRequestSchema,
  type AiChatDto,
  type AiChatRequest,
  type AiStatusDto,
} from '@citywalk/shared';
import { env } from '../../config/env.js';
import { HttpError } from '../../lib/http-error.js';
import { logger } from '../../lib/logger.js';
import { prisma } from '../../lib/prisma.js';
import { aiLimiter } from '../../middleware/rate-limit.js';
import { validate, validated } from '../../middleware/validate.js';
import { toStopDto } from '../routes/mappers.js';
import {
  ANSWER_JSON_SCHEMA,
  buildCatalog,
  buildSystemPrompt,
  buildWalk,
  cleanReply,
  cleanSuggestions,
  parseAnswer,
  toModelTurns,
} from './assistant.js';
import { createGeminiModel, type AiModel } from './gemini.js';

/**
 * Tryb AI: a conversation with Gemini that ends in a walk built from the
 * city's own places. A separate module with its own endpoints, so the AI page
 * can be designed and shipped independently of the step-by-step planner.
 * Public and stateless — nothing is stored; a proposed walk is saved through
 * `/saved-plans` like any planned one.
 *
 * @param model `null` when no Gemini key is configured: the endpoints then
 *   report 503 and the rest of the API is unaffected.
 */
export function createAiRouter(model: AiModel | null): Router {
  const router = Router();

  router.get('/status', (_req, res) => {
    const body: AiStatusDto = { available: model !== null };
    res.json(body);
  });

  router.post(
    '/chat',
    aiLimiter,
    (_req, _res, next) => {
      // Before validation: a client must learn the feature is off, not that
      // its well-formed request was somehow wrong.
      next(model ? undefined : HttpError.aiUnavailable('Tryb AI is not configured'));
    },
    validate('body', aiChatRequestSchema),
    async (req, res) => {
      const request = validated<typeof aiChatRequestSchema>(req, 'body') as AiChatRequest;

      const city = await prisma.city.findUnique({
        where: { slug: request.city },
        select: { id: true, slug: true, name: true, centerLatitude: true, centerLongitude: true },
      });
      if (!city) throw HttpError.notFound('City not found');

      // Only places on published routes, as for the planner: a draft may hold
      // unchecked data.
      const places = await prisma.routeStop.findMany({
        where: { route: { cityId: city.id, status: 'PUBLISHED' } },
        orderBy: [{ routeId: 'asc' }, { position: 'asc' }],
      });
      const catalog = buildCatalog(places);

      let text: string;
      try {
        text = await model!.generateJson({
          system: buildSystemPrompt({ cityName: city.name, locale: request.locale, catalog }),
          turns: toModelTurns(request.messages),
          schema: ANSWER_JSON_SCHEMA,
        });
      } catch (error) {
        // Quota, timeout, network or a blocked answer. The details stay in the
        // log: they may name the key's project, and the client cannot act on them.
        logger.warn({ err: error, city: city.slug }, 'Gemini request failed');
        throw HttpError.aiUnavailable('Tryb AI could not answer right now. Try again shortly.');
      }

      let answer;
      try {
        answer = parseAnswer(text);
      } catch (error) {
        logger.warn({ err: error, city: city.slug }, 'Gemini answer was malformed');
        throw HttpError.aiUnavailable('Tryb AI could not answer right now. Try again shortly.');
      }

      const walk = buildWalk(answer, catalog, {
        latitude: city.centerLatitude,
        longitude: city.centerLongitude,
      });

      const body: AiChatDto = {
        reply: cleanReply(answer.reply, catalog),
        suggestions: cleanSuggestions(answer.suggestions),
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
