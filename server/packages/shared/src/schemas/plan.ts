import { z } from 'zod';
import { INTERESTS, PLANNER, type Interest, type StopCategory } from '../constants.js';
import { slugSchema } from './common.js';
import type { StopDto } from './stop.js';

/** Request for a planned walk (Home → Preferences → Budget → Time). */
export const planRequestSchema = z.object({
  city: slugSchema,
  interests: z.array(z.enum(INTERESTS)).min(1).max(INTERESTS.length),
  /** Per person: a group budget is divided by `people` on the client. */
  budgetPln: z.coerce.number().int().min(0).max(PLANNER.maxBudgetPln),
  maxMinutes: z.coerce.number().int().min(PLANNER.minMinutes).max(PLANNER.maxMinutes).optional(),
  people: z.coerce.number().int().min(1).max(PLANNER.maxPeople).default(1),
});

export type PlanRequest = z.infer<typeof planRequestSchema>;

export interface PlanStopDto extends StopDto {
  /** Minutes on foot from the previous stop; `null` for the first one. */
  walkMinutesFromPrevious: number | null;
  /** The requested interest this stop answers. */
  matchedInterest: StopCategory;
}

export interface PlanDto {
  city: { id: string; slug: string; name: string };
  interests: Interest[];
  budgetPln: number;
  maxMinutes: number | null;
  people: number;
  stats: {
    distanceMeters: number;
    durationMinutes: number;
    walkingDurationMinutes: number;
    visitDurationMinutes: number;
    totalDurationMinutes: number;

    stopCount: number;
    costPln: number;
  };
  stops: PlanStopDto[];
}

/** Keeping a generated route (Saved tab). Stops are referenced, not copied. */
export const savePlanSchema = z.object({
  city: slugSchema,
  title: z.string().trim().min(1).max(160),
  interests: z.array(z.enum(INTERESTS)).min(1).max(INTERESTS.length),
  budgetPln: z.coerce.number().int().min(0).max(PLANNER.maxBudgetPln),
  maxMinutes: z.coerce.number().int().min(PLANNER.minMinutes).max(PLANNER.maxMinutes).nullish(),
  people: z.coerce.number().int().min(1).max(PLANNER.maxPeople).default(1),
  stopIds: z.array(z.string().min(1).max(64)).min(PLANNER.minStops).max(PLANNER.maxStops),
});

export type SavePlanInput = z.infer<typeof savePlanSchema>;

export interface SavedPlanDto {
  id: string;
  title: string;
  createdAt: string;
  plan: PlanDto;
}
