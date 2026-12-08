import { z } from 'zod';
import { LOCALES } from '../constants.js';
import { slugSchema } from './common.js';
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
});

export type AiChatRequest = z.infer<typeof aiChatRequestSchema>;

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
