import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from 'react';
import { useGenerateRoute } from '@/api/queries';
import { useAddRouteHistory } from '@/api/route-library';
import { useRouteSession } from '@/hooks/use-route-session';
import { createRouteEntry, type RouteEntry } from '@/lib/route-library';
import { scopedStorageKey, type RouteScope } from '@/lib/route-session';
import {
  createRouteGenerator, DEFAULT_GENERATOR_PREFERENCES, generationFailure, INTEREST_CATEGORY_IDS,
  regenerationRequest, restoreGeneratorPreferences, validateGenerationRequest,
  type GenerationFailure, type GeneratorPreferences,
} from '@/lib/generator';
import { budgetAmount, DEFAULT_BUDGET_INPUT, restoreBudgetInput, type BudgetInput } from '@/lib/budget';
import { isViewableRoute, type ViewableRoute } from '@/lib/route-snapshot';
import { readJson, writeJson } from '@/lib/storage';
import type { CategoryId, GenerateRouteRequest, WalkingIntensity } from '@/types/api';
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
  plan: ViewableRoute | null;
  ready: boolean;
  generating: boolean;
  failure: GenerationFailure | null;
  generate: () => Promise<boolean>;
  regenerate: (excludePlaceIds?: string[]) => Promise<boolean>;
  canRegenerate: boolean;
  generationRequest: GenerateRouteRequest | null;
  historyWriteFailed: boolean;
  retryHistory: () => Promise<void>;
  showPlan: (route: ViewableRoute, request?: GenerateRouteRequest | null) => void;
}

const PlanContext = createContext<PlanState | null>(null);

export function PlanProvider({ children }: { children: ReactNode }) {
  const session = useRouteSession();
  return <ScopedPlanProvider key={session.revision} scope={session.scope}>{children}</ScopedPlanProvider>;
}

function ScopedPlanProvider({ children, scope }: { children: ReactNode; scope: RouteScope | null }) {
  const { city } = useSelectedCity();
  const [preferences, setPreferences] = useState<GeneratorPreferences & { budgetInput: BudgetInput }>({
    ...DEFAULT_GENERATOR_PREFERENCES, budgetInput: DEFAULT_BUDGET_INPUT,
  });
  const [plan, setPlan] = useState<ViewableRoute | null>(null);
  const [lastRequest, setLastRequest] = useState<GenerateRouteRequest | null>(null);
  const [ready, setReady] = useState(false);
  const [failure, setFailure] = useState<GenerationFailure | null>(null);
  const { mutateAsync, isPending } = useGenerateRoute();
  const { mutateAsync: addHistory, isPending: recording } = useAddRouteHistory();
  const [unrecorded, setUnrecorded] = useState<RouteEntry | null>(null);
  const alive = useRef(true);
  const submitting = useRef(false);
  const [submittingState, setSubmitting] = useState(false);
  const busy = isPending || recording || submittingState;
  const runGeneration = useMemo(() => createRouteGenerator(mutateAsync), [mutateAsync]);

  useEffect(() => {
    alive.current = true;
    if (!scope) return () => { alive.current = false; };
    let active = true;
    void Promise.all([
      readJson<unknown>(scopedStorageKey(PREFERENCES_KEY, scope)), readJson<{ route: unknown; request: GenerateRouteRequest | null }>(scopedStorageKey(PLAN_KEY, scope)),
    ]).then(([savedPreferences, saved]) => {
      if (!active) return;
      const restored = restoreGeneratorPreferences(savedPreferences);
      const budgetInput = restoreBudgetInput((savedPreferences as { budgetInput?: unknown } | null)?.budgetInput, restored.budgetPln);
      setPreferences({ ...restored, budgetPln: budgetAmount(budgetInput), budgetInput });
      if (saved && isViewableRoute(saved.route) &&
        (saved.request === null || (validateGenerationRequest(saved.request).length === 0 && saved.request.cityId === saved.route.city.id))) {
        setPlan(saved.route);
        setLastRequest(saved.request);
      }
      setReady(true);
    });
    return () => { active = false; alive.current = false; };
  }, [scope]);

  const update = useCallback((patch: Partial<GeneratorPreferences & { budgetInput: BudgetInput }>) => {
    if (!ready || busy || !scope) return;
    setPreferences((current) => {
      const next = { ...current, ...patch };
      void writeJson(scopedStorageKey(PREFERENCES_KEY, scope), next);
      return next;
    });
    setFailure(null);
  }, [ready, busy, scope]);

  const persistHistory = useCallback(async (entry: RouteEntry) => {
    try {
      await addHistory(entry);
      if (alive.current) setUnrecorded(null);
    } catch {
      // Keep the successful route visible; retry storage without generating again.
      if (alive.current) setUnrecorded(entry);
    }
  }, [addHistory]);

  const submit = useCallback(async (request: GenerateRouteRequest) => {
    if (!ready || !scope || submitting.current || unrecorded) return false;
    submitting.current = true;
    setSubmitting(true);
    setFailure(null);
    try {
      const result = await runGeneration(request);
      if (!result || !alive.current) return false;
      setPlan(result.route);
      setLastRequest(result.request);
      void writeJson(scopedStorageKey(PLAN_KEY, scope), result);
      await persistHistory(createRouteEntry(result.route, result.request));
      return alive.current;
    } catch (error) {
      if (alive.current) setFailure(generationFailure(error));
      return false;
    } finally {
      submitting.current = false;
      if (alive.current) setSubmitting(false);
    }
  }, [ready, scope, runGeneration, persistHistory, unrecorded]);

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
      plan, ready, generating: busy, failure, generate, regenerate, canRegenerate: !!lastRequest,
      generationRequest: lastRequest,
      historyWriteFailed: unrecorded !== null,
      retryHistory: async () => { if (unrecorded && !recording) await persistHistory(unrecorded); },
      showPlan: (route, request = null) => {
        if (!ready || busy || !scope) return;
        const snapshot = JSON.parse(JSON.stringify({ route, request })) as { route: ViewableRoute; request: GenerateRouteRequest | null };
        setPlan(snapshot.route);
        setLastRequest(snapshot.request);
        setFailure(null);
        void writeJson(scopedStorageKey(PLAN_KEY, scope), snapshot);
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
