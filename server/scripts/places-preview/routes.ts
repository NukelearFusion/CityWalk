import { publishRoute } from './publication.js';
import type { WalkingProvider } from './walking.js';
import type { Express, RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type {
  Prisma,
  PrismaClient,
} from '../../apps/api/prisma/places-preview/generated/client/index.js';
import { openRouteService } from './walking.js';
import { placeList } from './route-model.js';
import { isPublicRoute, publicSummary } from './public-routes.js';
import { dto } from './contracts.js';
import { ApiError, idSchema } from './contracts.js';
import { readRoute, routeDto, routeInclude, estimates, replaceMembership } from './route-model.js';

type Controls = {
  admin: RequestHandler;
  emptyQuery: RequestHandler;
  noBody: RequestHandler;
  resourceId: RequestHandler;
  transact: <T>(fn: (tx: Prisma.TransactionClient) => Promise<T>) => Promise<T>;
};
const image = z
  .string()
  .url()
  .max(2048)
  .refine((value) => new URL(value).protocol === 'https:', 'HTTPS image URL required')
  .nullable()
  .optional()
  .transform((value) => value ?? null);
const metadata = z
  .object({
    cityId: idSchema,
    title: z.string().trim().min(1).max(160),
    shortDescription: z.string().trim().max(280),
    description: z.string().trim().max(5000),
    imageUrl: image,
  })
  .strict();
const membership = z
  .object({
    placeIds: z
      .array(idSchema)
      .max(50)
      .superRefine((values, ctx) => {
        const seen = new Set<string>();
        for (const [index, value] of values.entries()) {
          if (seen.has(value))
            ctx.addIssue({ code: 'custom', path: [index], message: 'Duplicate Place ID' });
          seen.add(value);
        }
      }),
  })
  .strict();
export function mountRoutes(
  app: Express,
  db: PrismaClient,
  controls: Controls,
  provider: WalkingProvider = openRouteService(process.env.ORS_API_KEY),
) {
  const { admin, emptyQuery, noBody, resourceId, transact } = controls;
  app.get('/api/v1/categories', emptyQuery, noBody, (_req, res) => {
    res.json({ data: [
      { id: 'sightseeing', name: 'Zwiedzanie' }, { id: 'food', name: 'Jedzenie' },
      { id: 'entertainment', name: 'Rozrywka' }, { id: 'nature', name: 'Przyroda' },
    ] });
  });
  app.get('/api/v1/cities', emptyQuery, noBody, async (_req, res, next) => {
    try {
      const data = await db.$transaction(
        async (tx) => {
          const cities = await tx.city.findMany({ orderBy: [{ name: 'asc' }, { id: 'asc' }] });
          const routes = await tx.route.findMany({
            where: { status: 'PUBLISHED' },
            include: routeInclude,
          });
          const counts = new Map<string, number>();
          for (const route of routes.filter(isPublicRoute))
            counts.set(route.cityId, (counts.get(route.cityId) ?? 0) + 1);
          return cities.map((city) => ({
            id: city.id,
            slug: city.slug,
            name: city.name,
            country: city.country,
            description: city.description,
            coverImageUrl: city.coverImageUrl,
            centerLatitude: city.centerLatitude,
            centerLongitude: city.centerLongitude,
            defaultZoom: city.defaultZoom,
            routeCount: counts.get(city.id) ?? 0,
          }));
        },
        { isolationLevel: 'RepeatableRead' },
      );
      res.json({ data });
    } catch (e) {
      next(e);
    }
  });
  app.get('/api/v1/routes', noBody, async (req, res, next) => {
    try {
      const query = z.object({ cityId: idSchema.optional() }).strict().parse(req.query);
      const data = await db.$transaction(
        async (tx) => {
          const routes = await tx.route.findMany({
            where: { status: 'PUBLISHED', ...(query.cityId ? { cityId: query.cityId } : {}) },
            include: routeInclude,
            orderBy: [{ name: 'asc' }, { id: 'asc' }],
          });
          return routes.filter(isPublicRoute).map(publicSummary);
        },
        { isolationLevel: 'RepeatableRead' },
      );
      res.json({ data });
    } catch (e) {
      next(e);
    }
  });
  app.get('/api/v1/routes/:id', emptyQuery, noBody, resourceId, async (req, res, next) => {
    try {
      const data = await db.$transaction(
        async (tx) => {
          const route = await readRoute(tx, String(req.params.id));
          if (!isPublicRoute(route)) throw new ApiError(404, 'NOT_FOUND', 'Route not found');
          const publicData = routeDto(route);
          const { status, ...fields } = publicData;
          void status;
          return {
            ...fields,
            stops: route.stops.map((s) => ({ position: s.position, place: dto(s.place!, false) })),
          };
        },
        { isolationLevel: 'RepeatableRead' },
      );
      res.json({ data });
    } catch (e) {
      next(e);
    }
  });
  app.use('/api/v1/admin/routes', admin);
  app.get('/api/v1/admin/routes', emptyQuery, noBody, async (_req, res, next) => {
    try {
      const data = await db.$transaction(
        async (tx) =>
          (
            await tx.route.findMany({
              include: routeInclude,
              orderBy: [{ name: 'asc' }, { id: 'asc' }],
            })
          ).map(routeDto),
        { isolationLevel: 'RepeatableRead' },
      );
      res.json({ data });
    } catch (e) {
      next(e);
    }
  });
  app.get('/api/v1/admin/routes/:id', emptyQuery, noBody, resourceId, async (req, res, next) => {
    try {
      const data = await db.$transaction(
        async (tx) => routeDto(await readRoute(tx, String(req.params.id))),
        { isolationLevel: 'RepeatableRead' },
      );
      res.json({ data });
    } catch (e) {
      next(e);
    }
  });
  // This diagnostic endpoint is deliberately separate from routed contract statistics.
  app.get(
    '/api/v1/admin/routes/:id/estimates',
    emptyQuery,
    noBody,
    resourceId,
    async (req, res, next) => {
      try {
        const data = await db.$transaction(
          async (tx) => estimates(await readRoute(tx, String(req.params.id))),
          { isolationLevel: 'RepeatableRead' },
        );
        res.json({ data });
      } catch (e) {
        next(e);
      }
    },
  );
  // Diagnostic only: no publication or persisted geometry until routing cutover.
  app.post(
    '/api/v1/admin/routes/:id/walking-preview',
    emptyQuery,
    noBody,
    resourceId,
    async (req, res, next) => {
      try {
        const places = await db.$transaction(
          async (tx) => placeList(await readRoute(tx, String(req.params.id))),
          { isolationLevel: 'RepeatableRead' },
        );
        const data = await openRouteService(process.env.ORS_API_KEY)(places);
        res.json({ data });
      } catch (e) {
        next(e);
      }
    },
  );
  app.post('/api/v1/admin/routes', emptyQuery, async (req, res, next) => {
    try {
      const body = metadata.parse(req.body);
      const route = await transact(async (tx) => {
        if (!(await tx.city.findUnique({ where: { id: body.cityId } })))
          throw new ApiError(422, 'CITY_NOT_SUPPORTED', 'City is not supported', [
            { path: 'cityId', message: 'City is not supported' },
          ]);
        return tx.route.create({
          data: {
            cityId: body.cityId,
            name: body.title,
            summary: body.shortDescription,
            description: body.description,
            coverImageUrl: body.imageUrl,
            slug: 'preview-' + randomUUID(),
            category: 'HISTORICAL',
            status: 'DRAFT',
          },
          include: routeInclude,
        });
      });
      res.status(201).json({ data: routeDto(route) });
    } catch (e) {
      next(e);
    }
  });
  app.put('/api/v1/admin/routes/:id', emptyQuery, resourceId, async (req, res, next) => {
    try {
      const body = metadata.parse(req.body);
      const id = String(req.params.id);
      const route = await transact(async (tx) => {
        await tx.$queryRaw`SELECT id FROM routes WHERE id=${id} FOR UPDATE`;
        const current = await readRoute(tx, id);
        if (current.status === 'PUBLISHED')
          throw new ApiError(409, 'ROUTE_PUBLISHED', 'Unpublish the route first');
        if (body.cityId !== current.cityId && current.stops.length)
          throw new ApiError(409, 'ROUTE_CITY_CONFLICT', 'Remove stops before changing city');
        if (!(await tx.city.findUnique({ where: { id: body.cityId } })))
          throw new ApiError(422, 'CITY_NOT_SUPPORTED', 'City is not supported');
        return tx.route.update({
          where: { id },
          data: {
            cityId: body.cityId,
            name: body.title,
            summary: body.shortDescription,
            description: body.description,
            coverImageUrl: body.imageUrl,
          },
          include: routeInclude,
        });
      });
      res.json({ data: routeDto(route) });
    } catch (e) {
      next(e);
    }
  });
  app.put('/api/v1/admin/routes/:id/stops', emptyQuery, resourceId, async (req, res, next) => {
    try {
      const body = membership.parse(req.body);
      const route = await transact((tx) =>
        replaceMembership(tx, String(req.params.id), body.placeIds),
      );
      res.json({ data: routeDto(route) });
    } catch (e) {
      next(e);
    }
  });
  app.post(
    '/api/v1/admin/routes/:id/publish',
    emptyQuery,
    noBody,
    resourceId,
    async (req, res, next) => {
      try {
        const route = await publishRoute(String(req.params.id), transact, provider);
        res.json({ data: routeDto(route) });
      } catch (e) {
        next(e);
      }
    },
  );
  app.post(
    '/api/v1/admin/routes/:id/unpublish',
    emptyQuery,
    noBody,
    resourceId,
    async (req, res, next) => {
      try {
        const id = String(req.params.id);
        const route = await transact(async (tx) => {
          await tx.$queryRaw`SELECT id FROM routes WHERE id=${id} FOR UPDATE`;
          const current = await readRoute(tx, id);
          if (current.status === 'PUBLISHED') {
            await tx.route.update({ where: { id }, data: { status: 'DRAFT', publishedAt: null } });
          }
          return readRoute(tx, id);
        });
        res.json({ data: routeDto(route) });
      } catch (e) {
        next(e);
      }
    },
  );
  app.delete('/api/v1/admin/routes/:id', emptyQuery, noBody, resourceId, async (req, res, next) => {
    try {
      const id = String(req.params.id);
      await transact(async (tx) => {
        await tx.$queryRaw`SELECT id FROM routes WHERE id=${id} FOR UPDATE`;
        if ((await readRoute(tx, id)).status === 'PUBLISHED')
          throw new ApiError(409, 'ROUTE_PUBLISHED', 'Unpublish the route first');
        await tx.route.delete({ where: { id } });
      });
      res.status(204).end();
    } catch (e) {
      next(e);
    }
  });
}
