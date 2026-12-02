import type { I18n } from '@/i18n';
import type { CategoryId } from '@/types/api';
import type { GenerationFailure } from './generator';

/** UI presets; custom whole-PLN budgets can use the full contract range. */
export const BUDGET_TIERS = [
  { tier: 'FREEISH', min: 0, amount: 0 },
  { tier: 'BUDGET', min: 31, amount: 100 },
  { tier: 'MODERATE', min: 101, amount: 150 },
  { tier: 'PREMIUM', min: 251, amount: 300 },
] as const;
export const BUDGET_SLIDER_MAX = 400;
export const PLANNED_ROUTE_HREF = '/plan/route' as const;

export function tierFor(amount: number) {
  return [...BUDGET_TIERS].reverse().find((tier) => amount >= tier.min)?.tier;
}

export function interestList(categoryIds: readonly CategoryId[], { t }: I18n): string {
  return categoryIds.map((id) => t.interests[id].short).join(', ');
}

export function generationErrorMessage(failure: GenerationFailure | null, { t }: I18n): string | undefined {
  if (!failure) return undefined;
  switch (failure.kind) {
    case 'validation': {
      const messages = failure.issues.map(({ path }) => {
        if (path === 'cityId') return t.plan.invalidCity;
        if (path.startsWith('categoryIds')) return t.plan.invalidCategories;
        if (path === 'budgetPln') return t.plan.invalidBudget;
        if (path === 'maxMinutes') return t.plan.invalidDuration;
        if (path === 'walkingIntensity') return t.plan.invalidIntensity;
        return t.plan.invalidPreferences;
      });
      return [...new Set(messages)].join(' ') || t.plan.invalidPreferences;
    }
    case 'no-feasible-route': return t.plan.notEnough;
    case 'network': return t.plan.networkError;
    case 'provider': return t.plan.providerError;
    case 'city-not-supported': return t.plan.invalidCity;
    default: return t.plan.unavailable;
  }
}
