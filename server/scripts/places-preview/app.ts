import { randomUUID } from 'node:crypto';
import { mountCatalogQuality } from './catalog-quality-router.js';
import { planningPatch, planningDto } from './planning.js';
import { mountGenerator } from './generator.js';
import { mountGeneratorDiagnostics } from './generator-diagnostics.js';
import cors from 'cors';
import type { WalkingProvider } from './walking.js';
import { ApiError, categories, dto, idSchema, notFound } from './contracts.js';
export type { PlaceDto } from './contracts.js';
import { mountRoutes } from './routes.js';
import { invalidateRouteStats } from './route-model.js';
import express, { type RequestHandler, type ErrorRequestHandler } from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { SignJWT, jwtVerify } from 'jose';
import { z } from 'zod';
import {
  Prisma,
  type PrismaClient,
} from '../../apps/api/prisma/places-preview/generated/client/index.js';

const writeSchema = z
  .object({
    cityId: idSchema,
    name: z.string().trim().min(1).max(160),
    description: z.string().trim().max(5000),
    address: z.string().trim().max(300),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    categoryIds: categories,
    visitDurationMinutes: z.number().int().min(0).max(480),
    estimatedCostPln: z.number().int().min(0).max(2000),
    imageUrl: z
      .string()
      .url()
      .max(2048)
      .refine((v) => new URL(v).protocol === 'https:', 'HTTPS image URL required')
      .nullable()
      .optional()
      .transform((v) => v ?? null),
    isAvailable: z.boolean(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (!v.isAvailable) return;
    for (const field of ['description', 'address', 'categoryIds'] as const) {
      if (!v[field].length)
        ctx.addIssue({ code: 'custom', path: [field], message: 'Required for available Places' });
    }
  });

const issuer = 'citywalk-places-preview';
export async function issuePreviewToken(userId: string, secret: Uint8Array, lifetime = '15m') {
  return new SignJWT({ preview: true })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuer(issuer)
    .setAudience(issuer)
    .setIssuedAt()
    .setExpirationTime(lifetime)
    .sign(secret);
}

export function createPlacesApp(
  db: PrismaClient,
  secret: Uint8Array,
  test = false,
  walkingProvider?: WalkingProvider,
  corsOrigins: string[] = [
    'http://localhost:8081',
    'http://127.0.0.1:8081',
    'http://localhost:8082',
    'http://127.0.0.1:8082',
  ],
  /** Issuer and audience of accepted admin tokens; the main API passes its own. */
  tokenIssuer = issuer,
) {
  if (secret.length < 32) throw new Error('Preview signing key must contain at least 32 bytes');
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: corsOrigins,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Accept', 'Content-Type', 'Authorization'],
    }),
  );
  app.use(
    rateLimit({
      windowMs: 60000,
      limit: 120,
      skip: () => test,
      handler: (_req, res) => {
        res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many requests' } });
      },
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(express.raw({ type: () => true, limit: '100kb' }));
  const emptyQuery: RequestHandler = (req, _res, next) => {
    try {
      z.object({}).strict().parse(req.query);
      next();
    } catch (e) {
      next(e);
    }
  };
  const noBody: RequestHandler = (req, _res, next) => {
    if (req.body !== undefined && !(Buffer.isBuffer(req.body) && req.body.length === 0)) {
      next(
        new ApiError(400, 'VALIDATION_ERROR', 'Request body must be empty', [
          { path: '$', message: 'Unexpected body' },
        ]),
      );
    } else next();
  };
  const placeId: RequestHandler = (req, _res, next) => {
    try {
      idSchema.parse(req.params.id);
      next();
    } catch (e) {
      next(e);
    }
  };
  const admin: RequestHandler = async (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const authorization = req.headers.authorization;
      // Match the main API's case-insensitive scheme; accept exactly one token.
      const token = authorization?.match(/^Bearer +([^\s]+)$/i)?.[1];
      if (!token) throw new ApiError(401, 'UNAUTHORIZED', 'Authentication required');
      let sub: string | undefined;
      let issuedAt = 0;
      try {
        const { payload } = await jwtVerify(token, secret, {
          algorithms: ['HS256'],
          issuer: tokenIssuer,
          audience: tokenIssuer,
        });
        sub = payload.sub;
        issuedAt = payload.iat ?? 0;
      } catch {
        throw new ApiError(401, 'UNAUTHORIZED', 'Authentication required');
      }
      const user = sub ? await db.user.findUnique({ where: { id: sub } }) : null;
      // Main authentication requires a verified address; the isolated preview uses
      // synthetic local administrators and its own short-lived token issuer.
      if (
        !user?.isActive ||
        (tokenIssuer !== issuer && !user.emailVerifiedAt) ||
        issuedAt < Math.floor(user.tokensValidFrom.getTime() / 1000)
      )
        throw new ApiError(401, 'UNAUTHORIZED', 'Authentication required');
      if (!['ADMIN', 'SUPER_ADMIN'].includes(user.role) || user.mustChangePassword)
        throw new ApiError(403, 'FORBIDDEN', 'Administrator access required');
      res.locals.adminUserId = user.id;
      next();
    } catch (e) {
      next(e);
    }
  };
  async function transact<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await db.$transaction(fn, { isolationLevel: 'Serializable' });
      } catch (e) {
        if (
          e instanceof Prisma.PrismaClientKnownRequestError &&
          (e.code === 'P2034' ||
            (e.code === 'P2010' && ['40001', '40P01'].includes(String(e.meta?.code))))
        ) {
          if (attempt < 2) continue;
          throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Concurrent change; retry request');
        }
        throw e;
      }
    }
    throw new Error('Unreachable');
  }
  app.get('/health', async (_req, res, next) => {
    try {
      await db.$queryRaw`SELECT 1`;
      res.json({ status: 'ok', mode: 'places-preview' });
    } catch (e) {
      next(e);
    }
  });
  app.get('/api/v1/places/:id', emptyQuery, noBody, placeId, async (req, res, next) => {
    try {
      const place = await db.place.findUnique({ where: { id: String(req.params.id) } });
      if (!place?.isAvailable) throw notFound();
      res.json({ data: dto(place, false) });
    } catch (e) {
      next(e);
    }
  });
  app.use('/api/v1/admin/places', admin);
  app.get('/api/v1/admin/places', emptyQuery, noBody, async (_req, res, next) => {
    try {
      res.json({
        data: (await db.place.findMany({ orderBy: [{ name: 'asc' }, { id: 'asc' }] })).map((p) =>
          dto(p),
        ),
      });
    } catch (e) {
      next(e);
    }
  });
  app.get('/api/v1/admin/places/:id', emptyQuery, noBody, placeId, async (req, res, next) => {
    try {
      const place = await db.place.findUnique({ where: { id: String(req.params.id) } });
      if (!place) throw notFound();
      res.json({ data: dto(place) });
    } catch (e) {
      next(e);
    }
  });
  app.post('/api/v1/admin/places', emptyQuery, async (req, res, next) => {
    try {
      const data = writeSchema.parse(req.body);
      const place = await transact(async (tx) => {
        if (!(await tx.city.findUnique({ where: { id: data.cityId } })))
          throw new ApiError(422, 'CITY_NOT_SUPPORTED', 'City is not supported', [
            { path: 'cityId', message: 'City is not supported' },
          ]);
        return tx.place.create({ data });
      });
      res.status(201).json({ data: dto(place) });
    } catch (e) {
      next(e);
    }
  });
  app.put('/api/v1/admin/places/:id', emptyQuery, placeId, async (req, res, next) => {
    try {
      const data = writeSchema.parse(req.body);
      const id = String(req.params.id);
      const place = await transact(async (tx) => {
        await tx.$queryRaw`SELECT id FROM places WHERE id=${id} FOR UPDATE`;
        const current = await tx.place.findUnique({ where: { id }, include: { osmSource: true } });
        if (!current) throw notFound();
        if (
          current.osmSource &&
          current.categoryIds.includes('food') &&
          (current.estimatedCostPln !== data.estimatedCostPln ||
            current.visitDurationMinutes !== data.visitDurationMinutes)
        )
          throw new ApiError(
            409,
            'USE_PLANNING_API',
            'Use the versioned planning endpoint to change food cost or visit duration',
          );
        if (current.cityId !== data.cityId)
          throw new ApiError(409, 'PLACE_CITY_CONFLICT', 'A Place cannot be moved to another city');
        await tx.$queryRaw`SELECT r.id FROM routes r WHERE EXISTS (SELECT 1 FROM route_stops s WHERE s."routeId"=r.id AND s."placeId"=${id}) ORDER BY r.id FOR UPDATE`;
        const routingChanged = (
          [
            'latitude',
            'longitude',
            'isAvailable',
            'visitDurationMinutes',
            'estimatedCostPln',
          ] as const
        ).some((key) => current[key] !== data[key]);
        const linked = await tx.routeStop.findMany({
          where: { placeId: id },
          select: { routeId: true },
        });
        if (
          routingChanged &&
          (await tx.route.findFirst({
            where: { status: 'PUBLISHED', stops: { some: { placeId: id } } },
          }))
        ) {
          throw new ApiError(
            409,
            'PLACE_IN_PUBLISHED_ROUTE',
            'Unpublish dependent routes before changing routing fields',
          );
        }
        const updated = await tx.place.update({ where: { id }, data });
        // Preview compatibility only: canonical categories remain multi-valued in Place.
        // Legacy RouteStop cannot represent a category union and is not the new transport.
        await tx.routeStop.updateMany({
          where: { placeId: id },
          data: {
            name: data.name,
            description: data.description,
            address: data.address,
            imageUrl: data.imageUrl,
            latitude: data.latitude,
            longitude: data.longitude,
            costPln: data.estimatedCostPln,
            visitMinutes: data.visitDurationMinutes,
          },
        });
        if (routingChanged)
          await invalidateRouteStats(tx, [...new Set(linked.map((stop) => stop.routeId))]);
        return updated;
      });
      res.json({ data: dto(place) });
    } catch (e) {
      next(e);
    }
  });
  app.get(
    '/api/v1/admin/places/:id/planning',
    emptyQuery,
    noBody,
    placeId,
    async (req, res, next) => {
      try {
        const p = await db.place.findUnique({
          where: { id: String(req.params.id) },
          include: { osmSource: true },
        });
        if (!p) throw notFound();
        if (!p.osmSource || !p.categoryIds.includes('food'))
          throw new ApiError(
            409,
            'PLANNING_NOT_SUPPORTED',
            'Planning metadata requires an imported OSM food Place',
          );
        res.json({ data: planningDto(p, p.osmSource.details) });
      } catch (e) {
        next(e);
      }
    },
  );
  app.get('/api/v1/admin/places/:id/planning/history', noBody, placeId, async (req, res, next) => {
    try {
      const q = z
        .object({
          limit: z.coerce.number().int().min(1).max(100).default(20),
          cursor: idSchema.optional(),
        })
        .strict()
        .parse(req.query);
      const id = String(req.params.id);
      if (
        !(await db.place.findUnique({ where: { id } })) &&
        !(await db.placePlanningChange.findFirst({ where: { placeId: id } }))
      )
        throw notFound();
      if (
        q.cursor &&
        !(await db.placePlanningChange.findFirst({ where: { id: q.cursor, placeId: id } }))
      )
        throw new ApiError(400, 'INVALID_CURSOR', 'History cursor does not belong to this Place');
      const rows = await db.placePlanningChange.findMany({
        where: { placeId: id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: q.limit + 1,
        ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
      });
      const data = rows.slice(0, q.limit);
      res.json({ data, nextCursor: rows.length > q.limit ? data.at(-1)!.id : null });
    } catch (e) {
      next(e);
    }
  });
  app.patch('/api/v1/admin/places/:id/planning', emptyQuery, placeId, async (req, res, next) => {
    try {
      const patch = planningPatch.parse(req.body);
      const id = String(req.params.id);
      const result = await transact(async (tx) => {
        await tx.$queryRaw`SELECT id FROM places WHERE id=${id} FOR UPDATE`;
        const p = await tx.place.findUnique({ where: { id }, include: { osmSource: true } });
        if (!p) throw notFound();
        if (!p.osmSource || !p.categoryIds.includes('food'))
          throw new ApiError(
            409,
            'PLANNING_NOT_SUPPORTED',
            'Planning metadata requires an imported OSM food Place',
          );
        await tx.$queryRaw`SELECT r.id FROM routes r WHERE EXISTS (SELECT 1 FROM route_stops s WHERE s."routeId"=r.id AND s."placeId"=${id}) ORDER BY r.id FOR UPDATE`;
        if (
          await tx.route.findFirst({
            where: { status: 'PUBLISHED', stops: { some: { placeId: id } } },
          })
        )
          throw new ApiError(
            409,
            'PLACE_IN_PUBLISHED_ROUTE',
            'Unpublish dependent routes before editing planning settings',
          );
        const before = planningDto(p, p.osmSource.details);
        if (patch.expectedRevision !== before.revision)
          throw new ApiError(
            409,
            'PLANNING_VERSION_CONFLICT',
            'Planning settings changed; reload before saving',
          );
        const old = p.osmSource.details as Prisma.JsonObject;
        const details = {
          ...old,
          ...(patch.foodRole !== undefined ? { planningFoodRole: patch.foodRole } : {}),
          ...(patch.openingSchedule !== undefined
            ? {
                openingSchedule: patch.openingSchedule,
                openingScheduleReview: {
                  status: patch.openingSchedule ? 'admin_reviewed' : 'unknown',
                },
              }
            : {}),
          ...(patch.estimatedCostPln !== undefined
            ? { budgetStatus: 'editorial_estimate_admin_reviewed' }
            : {}),
          ...(patch.visitDurationMinutes !== undefined
            ? { visitDurationStatus: 'editorial_estimate_admin_reviewed' }
            : {}),
          planningReview: {
            reviewId: randomUUID(),
            reviewedAt: new Date().toISOString(),
            reviewedBy: String(res.locals.adminUserId),
            note: patch.reviewNote,
          },
        };
        const updated = await tx.place.update({
          where: { id },
          data: {
            estimatedCostPln: patch.estimatedCostPln,
            visitDurationMinutes: patch.visitDurationMinutes,
          },
        });
        await tx.osmPlaceSource.update({ where: { placeId: id }, data: { details } });
        if (patch.estimatedCostPln !== undefined || patch.visitDurationMinutes !== undefined) {
          await tx.routeStop.updateMany({
            where: { placeId: id },
            data: { costPln: patch.estimatedCostPln, visitMinutes: patch.visitDurationMinutes },
          });
          const linked = await tx.routeStop.findMany({
            where: { placeId: id },
            select: { routeId: true },
          });
          await invalidateRouteStats(tx, [...new Set(linked.map((x) => x.routeId))]);
        }
        const after = planningDto(updated, details);
        await tx.placePlanningChange.create({
          data: {
            placeId: id,
            revision: after.revision,
            actorId: String(res.locals.adminUserId),
            note: patch.reviewNote,
            before: before as Prisma.InputJsonValue,
            after: after as Prisma.InputJsonValue,
          },
        });
        return after;
      });
      res.json({ data: result });
    } catch (e) {
      next(e);
    }
  });
  app.get(
    '/api/v1/admin/places/:id/source',
    emptyQuery,
    noBody,
    placeId,
    async (req, res, next) => {
      try {
        const record = await db.osmPlaceSource.findUnique({
          where: { placeId: String(req.params.id) },
        });
        if (!record) throw notFound();
        res.json({ data: record });
      } catch (error) {
        next(error);
      }
    },
  );
  app.delete('/api/v1/admin/places/:id', emptyQuery, noBody, placeId, async (req, res, next) => {
    try {
      const id = String(req.params.id);
      await transact(async (tx) => {
        await tx.$queryRaw`SELECT id FROM places WHERE id=${id} FOR UPDATE`;
        if (!(await tx.place.findUnique({ where: { id } }))) throw notFound();
        if (await tx.routeStop.findFirst({ where: { placeId: id } }))
          throw new ApiError(409, 'PLACE_IN_USE', 'Place is referenced by a curated route');
        await tx.place.delete({ where: { id } });
      });
      res.status(204).end();
    } catch (e) {
      next(e);
    }
  });
  mountRoutes(
    app,
    db,
    { admin, emptyQuery, noBody, resourceId: placeId, transact },
    walkingProvider,
  );
  mountCatalogQuality(
    app,
    db,
    admin,
    rateLimit({
      windowMs: 60000,
      limit: 10,
      skip: () => test,
      handler: (_req, res) => {
        res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many requests' } });
      },
    }),
    noBody,
  );
  mountGeneratorDiagnostics(
    app,
    db,
    admin,
    rateLimit({
      windowMs: 60000,
      limit: 10,
      skip: () => test,
      handler: (_req, res) => {
        res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many requests' } });
      },
    }),
    emptyQuery,
    walkingProvider,
  );
  mountGenerator(app, db, emptyQuery, walkingProvider);
  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Endpoint not found' } });
  });
  const errors: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof ApiError) {
      res.status(error.status).json({
        error: {
          code: error.code,
          message: error.message,
          ...(error.issues ? { issues: error.issues } : {}),
        },
      });
      return;
    }
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid request',
          issues: error.issues.map((i) => ({
            path: i.path.join('.') || '$',
            message: i.message,
          })),
        },
      });
      return;
    }
    if (error instanceof SyntaxError && 'body' in error) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid JSON' } });
      return;
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
      res.status(409).json({ error: { code: 'PLACE_IN_USE', message: 'Place is referenced' } });
      return;
    }
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
  };
  app.use(errors);
  return app;
}
