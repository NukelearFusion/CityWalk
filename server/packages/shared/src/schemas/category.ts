import { z } from 'zod';

/** Revised MVP IDs; legacy route/stop enums remain until their consumers migrate. */
export const CATEGORY_IDS = ['sightseeing', 'food', 'entertainment', 'nature'] as const;
export const categoryIdSchema = z.enum(CATEGORY_IDS);
export const categorySchema = z
  .object({
    id: categoryIdSchema,
    name: z.string().min(1).max(80),
  })
  .strict();
export const categoriesResponseSchema = z
  .object({
    data: z.array(categorySchema),
  })
  .strict();
export type Category = z.infer<typeof categorySchema>;
export type CategoriesResponse = z.infer<typeof categoriesResponseSchema>;

export const INTEREST_CATEGORIES: readonly Readonly<Category>[] = Object.freeze([
  Object.freeze({ id: 'sightseeing', name: 'Zwiedzanie' }),
  Object.freeze({ id: 'food', name: 'Jedzenie' }),
  Object.freeze({ id: 'entertainment', name: 'Rozrywka' }),
  Object.freeze({ id: 'nature', name: 'Przyroda' }),
]);
