import { Router } from 'express';
import { z } from 'zod';
import {
  PAGINATION,
  routeQuerySchema,
  idSchema,
  slugSchema,
  type RouteListResponse,
} from '@citywalk/shared';
import { HttpError } from '../../lib/http-error.js';
import { prisma } from '../../lib/prisma.js';
import { validate, validated } from '../../middleware/validate.js';
import { routeStatsInclude, toRouteDetailDto, toRouteSummaryDto } from './mappers.js';

/**
 * Public route browsing (spec 4.1.2 – 4.1.7, 4.1.11 – 4.1.13, 4.1.16 – 4.1.20).
 * Only published routes are ever visible here; drafts exist solely in the admin API.
 */
export const publicRoutesRouter: Router = Router();

const withCity = routeStatsInclude;

/** Complete public listing in fixed name/ID order, with only a cityId filter. */
publicRoutesRouter.get('/', validate('query', routeQuerySchema), async (req, res) => {
  const query = validated<typeof routeQuerySchema>(req, 'query');
  const routes = await prisma.route.findMany({
    where: { status: 'PUBLISHED', ...(query.cityId ? { cityId: query.cityId } : {}) },
    include: withCity,
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  });
  const body: RouteListResponse = { data: routes.map(toRouteSummaryDto) };
  res.json(body);
});

/** Routes highlighted on the home page (spec 4.1.1). */
publicRoutesRouter.get(
  '/featured',
  validate('query', z.object({ limit: z.coerce.number().int().min(1).max(20).default(6) })),
  async (req, res) => {
    const { limit } = validated<z.ZodObject<{ limit: z.ZodDefault<z.ZodNumber> }>>(req, 'query');

    const routes = await prisma.route.findMany({
      where: { status: 'PUBLISHED' },
      include: withCity,
      orderBy: [{ favoriteCount: 'desc' }, { publishedAt: 'desc' }],
      take: limit,
    });

    res.json({ items: routes.map(toRouteSummaryDto) });
  },
);

/** ID is canonical; a missing ID may resolve a legacy slug bookmark. */
publicRoutesRouter.get(
  '/:identifier',
  validate('params', z.object({ identifier: idSchema.or(slugSchema) })),
  async (req, res) => {
    const { identifier } = req.valid.params as { identifier: string };
    const include = {
      ...withCity,
      stops: { orderBy: { position: 'asc' as const } },
      images: { orderBy: { position: 'asc' as const } },
    };
    const byId = await prisma.route.findFirst({ where: { id: identifier }, include });
    // A hidden ID must not fall through to another route whose slug happens to match.
    if (byId && byId.status !== 'PUBLISHED') throw HttpError.notFound('Route not found');
    const route =
      byId ??
      (await prisma.route.findFirst({
        where: { slug: identifier, status: 'PUBLISHED' },
        include,
      }));
    if (!route) throw HttpError.notFound('Route not found');
    res.json({ data: toRouteDetailDto(route) });
  },
);

export { PAGINATION };
