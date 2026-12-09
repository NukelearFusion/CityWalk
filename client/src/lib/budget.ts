/** UI drafts are kept separate; only the active whole-PLN value enters the API. */
export interface BudgetInput {
  mode: 'preset' | 'custom';
  presetAmount: number;
  customText: string;
}
export const BUDGET_TIERS = [
  { tier: 'FREEISH', amount: 0 },
  { tier: 'BUDGET', amount: 100 },
  { tier: 'MODERATE', amount: 150 },
  { tier: 'PREMIUM', amount: 300 },
] as const;
export const DEFAULT_BUDGET_INPUT: BudgetInput = { mode: 'preset', presetAmount: 150, customText: '150' };
export function validBudget(amount: number): boolean {
  return Number.isInteger(amount) && amount >= 0 && amount <= 100000;
}
export function budgetAmount(input: BudgetInput): number {
  if (input.mode === 'preset') return input.presetAmount;
  // Do not accept exponent notation, fractions, negatives or an empty draft.
  return /^\d+$/.test(input.customText.trim()) ? Number(input.customText) : NaN;
}
export function restoreBudgetInput(value: unknown, amount: number): BudgetInput {
  const saved = value as Partial<BudgetInput> | null;
  if (saved && (saved.mode === 'preset' || saved.mode === 'custom') &&
      BUDGET_TIERS.some((tier) => tier.amount === saved.presetAmount) && typeof saved.customText === 'string') {
    return { mode: saved.mode, presetAmount: saved.presetAmount as number, customText: saved.customText };
  }
  const preset = BUDGET_TIERS.some((tier) => tier.amount === amount);
  return { mode: preset ? 'preset' : 'custom', presetAmount: preset ? amount : 150, customText: String(amount) };
}
