import { z } from 'zod';
import { scheduleSchema } from './opening-hours.js';
export const planningPatch = z
  .object({
    estimatedCostPln: z.number().int().min(0).max(2000).optional(),
    visitDurationMinutes: z.number().int().min(1).max(480).optional(),
    foodRole: z.enum(['meal', 'coffee']).optional(),
    openingSchedule: scheduleSchema.nullable().optional(),
    reviewNote: z.string().trim().min(1).max(1000),
  })
  .strict()
  .refine(
    (v) =>
      ['estimatedCostPln', 'visitDurationMinutes', 'foodRole', 'openingSchedule'].some(
        (k) => k in v,
      ),
    'Provide at least one planning field',
  );
export function planningDto(
  place: { id: string; estimatedCostPln: number; visitDurationMinutes: number },
  details: unknown,
) {
  const d = details as Record<string, unknown>;
  return {
    placeId: place.id,
    estimatedCostPln: place.estimatedCostPln,
    visitDurationMinutes: place.visitDurationMinutes,
    foodRole: d.planningFoodRole === 'coffee' ? 'coffee' : 'meal',
    openingSchedule: d.openingSchedule ?? null,
    lastReview: d.planningReview ?? null,
  };
}
