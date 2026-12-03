import express, { Router } from 'express';
import { z } from 'zod';
import { INTEREST_CATEGORIES, type CategoriesResponse } from '@citywalk/shared';
import { validate } from '../../middleware/validate.js';

export const publicCategoriesRouter: Router = Router();

// express.json has already parsed JSON; raw also catches bodies with other media types.
const emptyBody = z.union([
  z.undefined(),
  z.instanceof(Buffer).refine((body) => body.length === 0, 'Request body must be empty'),
]);

publicCategoriesRouter.get(
  '/',
  express.raw({ type: () => true, limit: '100kb' }),
  validate('query', z.object({}).strict()),
  validate('body', emptyBody),
  (_req, res) => {
    const body: CategoriesResponse = {
      data: INTEREST_CATEGORIES.map((category) => ({ ...category })),
    };
    res.json(body);
  },
);
