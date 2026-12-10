import { z } from 'zod';
import { LIMITS, LOCALES, PLANNER } from '../constants.js';
import { latitudeSchema, longitudeSchema, slugSchema } from './common.js';
import type { PlanDto } from './plan.js';

/** Bounds of a Tryb AI conversation. */
export const AI_CHAT = {
  /** The client resends the whole conversation; older turns are cut off by it. */
  maxMessages: 20,
  maxMessageLength: 1000,
  maxSuggestions: 3,
} as const;

/** Who wrote a turn: the traveller or the assistant. */
export const AI_ROLES = ['user', 'assistant'] as const;

export type AiRole = (typeof AI_ROLES)[number];

export const aiMessageSchema = z.object({
  role: z.enum(AI_ROLES),
  text: z.string().trim().min(1).max(AI_CHAT.maxMessageLength),
});

export type AiMessage = z.infer<typeof aiMessageSchema>;

/**
 * Where the traveller is, when the app knows it. The walk then begins at the
 * nearest chosen place instead of the city centre.
 */
export const aiStartSchema = z.object({
  latitude: latitudeSchema,
  longitude: longitudeSchema,
});

/**
 * One turn of Tryb AI. Stateless like the planner: the client keeps the
 * conversation and sends all of it, ending with the traveller's new message.
 */
export const aiChatRequestSchema = z.object({
  city: slugSchema,
  locale: z.enum(LOCALES).default('pl'),
  messages: z
    .array(aiMessageSchema)
    .min(1)
    .max(AI_CHAT.maxMessages)
    .refine((messages) => messages.at(-1)?.role === 'user', {
      message: 'The last message must come from the user',
    }),
  start: aiStartSchema.optional(),
});

export type AiChatRequest = z.infer<typeof aiChatRequestSchema>;

/** Category IDs as the client knows them, in `/categories` order. */
export const AI_CATEGORY_IDS = ['sightseeing', 'food', 'entertainment', 'nature'] as const;

export type AiCategoryId = (typeof AI_CATEGORY_IDS)[number];

/** Longest walk on foot for each intensity, in metres. */
export const WALKING_INTENSITY_METERS = { low: 3000, medium: 6000, high: 10000 } as const;

export type WalkingIntensity = keyof typeof WALKING_INTENSITY_METERS;

/**
 * The AI page: the traveller's new message, the conversation so far and what
 * the step-by-step planner already knows. Preferences given here are hard
 * limits; the model cannot raise them.
 */
export const aiRouteRequestSchema = z.object({
  message: z.string().trim().min(1).max(AI_CHAT.maxMessageLength),
  history: z
    .array(aiMessageSchema)
    .max(AI_CHAT.maxMessages - 1)
    .default([]),
  /** City ID; a slug is accepted too. */
  city: z.string().trim().min(1).max(LIMITS.slugMax),
  locale: z.enum(LOCALES).default('pl'),
  preferences: z
    .object({
      categoryIds: z.array(z.enum(AI_CATEGORY_IDS)).min(1).max(AI_CATEGORY_IDS.length).optional(),
      budgetPln: z.number().int().min(0).max(PLANNER.maxBudgetPln).optional(),
      maxMinutes: z.number().int().min(PLANNER.minMinutes).max(PLANNER.maxMinutes).optional(),
      walkingIntensity: z.enum(['low', 'medium', 'high']).optional(),
    })
    .optional(),
  start: aiStartSchema.optional(),
});

export type AiRouteRequest = z.infer<typeof aiRouteRequestSchema>;

export type AiRoutePreferences = NonNullable<AiRouteRequest['preferences']>;

/** A place on a generated route, as the client's `Place` schema describes it. */
export interface GeneratedPlaceDto {
  id: string;
  cityId: string;
  name: string;
  description: string;
  address: string;
  latitude: number;
  longitude: number;
  categoryIds: AiCategoryId[];
  visitDurationMinutes: number;
  estimatedCostPln: number;
  imageUrl: string | null;
}

/** Same shape as every other generated route in the client. */
export interface GeneratedRouteDto {
  city: { id: string; name: string };
  title: string;
  categoryIds: AiCategoryId[];
  statistics: {
    distanceMeters: number;
    walkingDurationMinutes: number;
    visitDurationMinutes: number;
    totalDurationMinutes: number;
    estimatedCostPln: number;
    stopCount: number;
  };
  stops: { position: number; place: GeneratedPlaceDto }[];
  /** GeoJSON, [longitude, latitude]. */
  geometry: { type: 'LineString'; coordinates: [number, number][] };
}

/** Answer of `POST /ai/route`: a question back, or a walk. */
export type AiRouteDto =
  | { type: 'question'; text: string; chips: string[] }
  | { type: 'route'; text: string; chips: string[]; route: GeneratedRouteDto };

/** Answer of `POST /ai/chat`. */
export interface AiChatDto {
  /** The assistant's answer, plain text. */
  reply: string;
  /** Short follow-up prompts the UI can offer as chips. */
  suggestions: string[];
  /**
   * A walk built from the city's own places when the assistant proposed one,
   * in the same shape the planner returns, so it can be shown and saved alike.
   */
  plan: PlanDto | null;
}

export interface AiStatusDto {
  /** False when the server has no Gemini key: the client hides or disables Tryb AI. */
  available: boolean;
}
