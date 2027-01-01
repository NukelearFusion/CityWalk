import type { Express, RequestHandler } from 'express';
import type { PrismaClient } from '../../apps/api/prisma/places-preview/generated/client/index.js';
import { z } from 'zod';
import { ApiError, idSchema } from './contracts.js';
import { inspectCatalog } from './catalog-quality.js';

const querySchema = z.object({ cityId: idSchema }).strict();
export const MAX_QUALITY_PLACES = 500;
export function mountCatalogQuality(
  app: Express,
  db: PrismaClient,
  admin: RequestHandler,
  throttle: RequestHandler,
  noBody: RequestHandler,
) {
  app.get('/api/v1/admin/catalog/quality', admin, throttle, noBody, async (req, res, next) => {
    try {
      const { cityId } = querySchema.parse(req.query);
      const data = await db.$transaction(
        async (tx) => {
          await tx.$executeRaw`SET TRANSACTION READ ONLY`;
          const city = await tx.city.findUnique({
            where: { id: cityId },
            select: { id: true, name: true },
          });
          if (!city) throw new ApiError(404, 'CITY_NOT_FOUND', 'City not found');
          const places = await tx.place.findMany({
            where: { cityId },
            include: { osmSource: { select: { details: true } } },
            orderBy: { id: 'asc' },
            take: MAX_QUALITY_PLACES + 1,
          });
          if (places.length > MAX_QUALITY_PLACES)
            throw new ApiError(
              503,
              'CATALOG_CAPACITY_EXCEEDED',
              'City catalogue exceeds the quality report limit',
            );
          return { city, generatedAt: new Date().toISOString(), ...inspectCatalog(places) };
        },
        { isolationLevel: 'RepeatableRead' },
      );
      res.json({ data });
    } catch (error) {
      next(error);
    }
  });
}
