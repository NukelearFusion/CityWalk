import { useSyncExternalStore } from 'react';
import { readJson, writeJson } from './storage';

/**
 * Which optional planner steps the traveller has opened.
 *
 * Budget and time always hold a default value, so the values alone cannot say
 * whether the traveller has chosen them. Home's "Your route so far" uses this
 * to mark a step as set. Presentation state only: requests never read it.
 */
export type SeenStep = 'budget' | 'time';

const KEY = 'trasa.steps-seen.v1';
let seen: readonly SeenStep[] = [];
const listeners = new Set<() => void>();

void readJson<SeenStep[]>(KEY).then((saved) => {
  if (!Array.isArray(saved)) return;
  seen = saved.filter((step) => step === 'budget' || step === 'time');
  listeners.forEach((listener) => listener());
});

export function markStepSeen(step: SeenStep): void {
  if (seen.includes(step)) return;
  seen = [...seen, step];
  void writeJson(KEY, seen);
  listeners.forEach((listener) => listener());
}

export function useStepsSeen(): readonly SeenStep[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => seen,
    () => seen,
  );
}
