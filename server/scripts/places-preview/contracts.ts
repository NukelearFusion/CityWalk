import { z } from 'zod';
import type { Place } from '../../apps/api/prisma/places-preview/generated/client/index.js';
export const ids = ['sightseeing', 'food', 'entertainment', 'nature'] as const;
export const idSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/);
export const categories = z
  .array(z.enum(ids))
  .max(4)
  .refine((v) => new Set(v).size === v.length, 'Duplicate categories');
export type Issue = { path: string; message: string };
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly issues?: Issue[],
  ) {
    super(message);
  }
}
export const notFound = () => new ApiError(404, 'NOT_FOUND', 'Place not found');
export const dto = (p: Place, admin = true) => ({
  id: p.id,
  cityId: p.cityId,
  name: p.name,
  description: p.description,
  address: p.address,
  latitude: p.latitude,
  longitude: p.longitude,
  categoryIds: ids.filter((id) => p.categoryIds.includes(id)),
  visitDurationMinutes: p.visitDurationMinutes,
  estimatedCostPln: p.estimatedCostPln,
  imageUrl: p.imageUrl,
  ...(admin
    ? {
        isAvailable: p.isAvailable,
        providerIdentity:
          p.provider && p.providerPlaceId
            ? { provider: p.provider, providerPlaceId: p.providerPlaceId }
            : null,
      }
    : {}),
});
export type PlaceDto = ReturnType<typeof dto>;
