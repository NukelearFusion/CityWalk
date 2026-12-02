import { Pressable, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AmountSlider } from '@/components/plan/amount-slider';
import { WizardLayout } from '@/components/plan/wizard-layout';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { usePlan } from '@/context/plan';
import { useI18n } from '@/i18n';
import { isHovered } from '@/lib/interaction';
import { BUDGET_SLIDER_MAX, BUDGET_TIERS, tierFor } from '@/lib/plan-copy';
import { useTheme } from '@/theme';

/** Planner step 3: one whole-PLN budget per person. */
export default function PlanBudgetStep() {
  const theme = useTheme();
  const { t } = useI18n();
  const router = useRouter();
  const { preferences, setBudget, ready, generating } = usePlan();
  const amount = preferences.budgetPln;
  const valid = Number.isInteger(amount) && amount >= 0 && amount <= 100000;

  return (
    <WizardLayout
      step={3} title={t.plan.budgetTitle} subtitle={t.plan.budgetSubtitle}
      error={!valid ? t.plan.invalidBudget : undefined}
      action={{ label: t.plan.continue, onPress: () => router.push('/plan/time'), disabled: !ready || !valid || generating }}
    >
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.md }}>
        {BUDGET_TIERS.map(({ tier, amount: tierAmount }) => {
          const selected = valid && tierFor(amount) === tier;
          return (
            <Pressable
              key={tier} onPress={() => setBudget(tierAmount)} accessibilityRole="button"
              accessibilityState={{ selected }}
              style={(state) => ({
                flexBasis: '46%', flexGrow: 1, padding: theme.spacing.lg,
                borderRadius: theme.radius.lg, borderWidth: 1.5,
                backgroundColor: selected ? theme.colors.accent : theme.colors.surface,
                borderColor: selected || isHovered(state) ? theme.colors.accent : theme.colors.border,
              })}
            >
              <Text variant="heading" color={selected ? 'onAccent' : 'text'}>{t.plan.tiers[tier].title}</Text>
              <Text variant="caption" color={selected ? 'onAccent' : 'textMuted'}>{t.plan.tiers[tier].range}</Text>
            </Pressable>
          );
        })}
      </View>
      <Card style={{ padding: theme.spacing.lg, gap: theme.spacing.md }}>
        <Text variant="bodyStrong">{t.plan.customAmount}</Text>
        <TextInput
          value={Number.isFinite(amount) ? String(amount) : ''}
          onChangeText={(text) => setBudget(text.trim() === '' ? NaN : Number(text))}
          inputMode="numeric" accessibilityLabel={t.plan.customAmount}
          editable={ready && !generating}
          style={{ padding: theme.spacing.md, borderWidth: 1, borderRadius: theme.radius.md,
            borderColor: valid ? theme.colors.border : theme.colors.danger,
            color: theme.colors.text, fontFamily: theme.fonts.regular, fontSize: 20 }}
        />
        <Text variant="caption" color="textMuted">{t.plan.budgetHint}</Text>
        <AmountSlider
          value={valid ? Math.min(amount, BUDGET_SLIDER_MAX) : 0}
          max={BUDGET_SLIDER_MAX} onChange={setBudget} accessibilityLabel={t.plan.budgetSlider}
        />
      </Card>
    </WizardLayout>
  );
}
