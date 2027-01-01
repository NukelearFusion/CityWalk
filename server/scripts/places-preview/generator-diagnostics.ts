import type { Express, RequestHandler } from 'express';
import type { PrismaClient } from '../../apps/api/prisma/places-preview/generated/client/index.js';
import { summarizeGeneration } from './generator-diagnostic-summary.js';
import { ApiError } from './contracts.js';
import { generateWalk, generationRequest, newGenerationTrace } from './generator.js';
import { openRouteService, type WalkingProvider } from './walking.js';

export function mountGeneratorDiagnostics(
  app: Express,
  db: PrismaClient,
  admin: RequestHandler,
  throttle: RequestHandler,
  emptyQuery: RequestHandler,
  provider: WalkingProvider = openRouteService(process.env.ORS_API_KEY),
) {
  app.post(
    '/api/v1/admin/route-generator/diagnostics',
    admin,
    throttle,
    emptyQuery,
    async (req, res, next) => {
      try {
        const input = generationRequest.parse(req.body);
        const trace = newGenerationTrace();
        try {
          const route = await generateWalk(db, input, provider, trace);
          res.json({
            data: {
              outcome: 'success',
              selectedPlaceIds: route.stops.map((s) => s.place.id),
              ...trace,
              summary: summarizeGeneration(
                trace,
                route.stops.map((s) => s.place.id),
              ),
            },
          });
        } catch (error) {
          if (!(error instanceof ApiError) || !trace.failureReason) throw error;
          res.json({
            data: {
              outcome: 'failed',
              publicErrorCode: error.code,
              ...trace,
              summary: summarizeGeneration(trace),
            },
          });
        }
      } catch (error) {
        next(error);
      }
    },
  );
}
