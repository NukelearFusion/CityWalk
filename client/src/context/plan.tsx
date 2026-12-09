import {
  createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode,
} from 'react';
import { useGenerateRoute } from '@/api/queries';
import {
  createRouteGenerator, DEFAULT_GENERATOR_PREFERENCES, generationFailure, INTEREST_CATEGORY_IDS,
  regenerationRequest, restoreGeneratorPreferences, validateGenerationRequest,
  type GenerationFailure, type GenerationSnapshot, type GeneratorPreferences,
} from '@/lib/generator';
import { budgetAmount, DEFAULT_BUDGET_INPUT, restoreBudgetInput, type BudgetInput } from '@/lib/budget';
import { readJson, writeJson } from '@/lib/storage';
import type { CategoryId, GeneratedRoute, GenerateRouteRequest, WalkingIntensity } from '@/types/api';
import { useSelectedCity } from './city';

// Separate from the retired presentation model and group-budget preferences.
const PREFERENCES_KEY = 'trasa.generator.preferences.v2';
const PLAN_KEY = 'trasa.generator.current.v2';

interface PlanState {
  preferences: Omit<GenerateRouteRequest, 'excludePlaceIds'>;
  setCategoryIds: (ids: CategoryId[]) => void;
  toggleCategory: (id: CategoryId) => void;
  budgetInput: BudgetInput;
  setBudgetInput: (input: BudgetInput) => void;
  setMaxMinutes: (maxMinutes: number) => void;
  setWalkingIntensity: (intensity: WalkingIntensity) => void;
  plan: GeneratedRoute | null;
  ready: boolean;
  generating: boolean;
  failure: GenerationFailure | null;
  generate: () => Promise<boolean>;
  regenerate: (excludePlaceIds?: string[]) => Promise<boolean>;
  canRegenerate: boolean;
  showPlan: (route: GeneratedRoute) => void;
}

const PlanContext = createContext<PlanState | null>(null);

export function PlanProvider({ children }: { children: ReactNode }) {
  const { city } = useSelectedCity();
  const [preferences, setPreferences] = useState<GeneratorPreferences & { budgetInput: BudgetInput }>({
    ...DEFAULT_GENERATOR_PREFERENCES, budgetInput: DEFAULT_BUDGET_INPUT,
  });
  const [plan, setPlan] = useState<GeneratedRoute | null>(null);
  const [lastRequest, setLastRequest] = useState<GenerateRouteRequest | null>(null);
  const [ready, setReady] = useState(false);
  const [failure, setFailure] = useState<GenerationFailure | null>(null);
  const { mutateAsync, isPending } = useGenerateRoute();
  const runGeneration = useMemo(() => createRouteGenerator(mutateAsync), [mutateAsync]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      readJson<unknown>(PREFERENCES_KEY), readJson<GenerationSnapshot>(PLAN_KEY),
    ]).then(([savedPreferences, saved]) => {
      if (!active) return;
      const restored = restoreGeneratorPreferences(savedPreferences);
      const budgetInput = restoreBudgetInput((savedPreferences as { budgetInput?: unknown } | null)?.budgetInput, restored.budgetPln);
      setPreferences({ ...restored, budgetPln: budgetAmount(budgetInput), budgetInput });
      if (saved?.route?.geometry?.type === 'LineString' && Array.isArray(saved.route.stops) &&
        validateGenerationRequest(saved.request).length === 0) {
        setPlan(saved.route);
        setLastRequest(saved.request);
      }
      setReady(true);
    });
    return () => { active = false; };
  }, []);

  const update = useCallback((patch: Partial<GeneratorPreferences & { budgetInput: BudgetInput }>) => {
    if (!ready || isPending) return;
    setPreferences((current) => {
      const next = { ...current, ...patch };
      void writeJson(PREFERENCES_KEY, next);
      return next;
    });
    setFailure(null);
  }, [ready, isPending]);

  const submit = useCallback(async (request: GenerateRouteRequest) => {
    if (!ready) return false;
    setFailure(null);
    try {
      const result = await runGeneration(request);
      if (!result) return false;
      setPlan(result.route);
      setLastRequest(result.request);
      void writeJson(PLAN_KEY, result);
      return true;
    } catch (error) {
      setFailure(generationFailure(error));
      return false;
    }
  }, [ready, runGeneration]);

  const request: Omit<GenerateRouteRequest, 'excludePlaceIds'> = {
    cityId: city?.id ?? '', categoryIds: preferences.categoryIds, budgetPln: preferences.budgetPln,
    maxMinutes: preferences.maxMinutes, walkingIntensity: preferences.walkingIntensity,
  };
  const generate = () => submit(request);
  const regenerate = async (excludePlaceIds: string[] = []) => {
    if (!lastRequest || !plan) return false;
    // Use the successful route's request even if the wizard or selected city changed.
    return submit(regenerationRequest(lastRequest, excludePlaceIds));
  };

  return (
    <PlanContext.Provider value={{
      preferences: request,
      setCategoryIds: (ids) => update({ categoryIds: INTEREST_CATEGORY_IDS.filter((id) => ids.includes(id)) }),
      toggleCategory: (id) => INTEREST_CATEGORY_IDS.some((supported) => supported === id) && update({ categoryIds: preferences.categoryIds.includes(id)
        ? preferences.categoryIds.filter((item) => item !== id) : [...preferences.categoryIds, id] }),
      budgetInput: preferences.budgetInput,
      setBudgetInput: (budgetInput) => update({ budgetInput, budgetPln: budgetAmount(budgetInput) }),
      setMaxMinutes: (maxMinutes) => update({ maxMinutes }),
      setWalkingIntensity: (walkingIntensity) => update({ walkingIntensity }),
      plan, ready, generating: isPending, failure, generate, regenerate, canRegenerate: !!lastRequest,
      showPlan: (route) => {
        setPlan(route);
        setLastRequest(null);
        setFailure(null);
        void writeJson(PLAN_KEY, null);
      },
    }}>
      {children}
    </PlanContext.Provider>
  );
}

export function usePlan(): PlanState {
  const context = useContext(PlanContext);
  if (!context) throw new Error('usePlan must be used inside <PlanProvider>');
  return context;
}
