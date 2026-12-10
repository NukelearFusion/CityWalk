import type { I18n } from '@/i18n';
import type { GenerationFailure } from './generator';

export const PLANNED_ROUTE_HREF = '/plan/route' as const;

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
