import { Pressable, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { WizardLayout } from '@/components/plan/wizard-layout';
import { Text } from '@/components/ui/text';
import { usePlan } from '@/context/plan';
import { useI18n } from '@/i18n';
import { BUDGET_TIERS, validBudget } from '@/lib/budget';
import { useTheme } from '@/theme';

export default function PlanBudgetStep() {
  const theme = useTheme();
  const { t, format } = useI18n();
  const router = useRouter();
  const { preferences, budgetInput, setBudgetInput, ready, generating } = usePlan();
  const valid = validBudget(preferences.budgetPln);
  const disabled = !ready || generating;

  return (
    <WizardLayout
      step={3}
      title={t.plan.budgetTitle}
      subtitle={t.plan.budgetSubtitle}
      note={
        valid
          ? `${t.plan.yourBudget}: ${format(t.units.currency, { value: preferences.budgetPln })} · ${t.plan.perPerson}`
          : undefined
      }
      error={!valid ? t.plan.invalidBudget : undefined}
      action={{
        label: t.plan.continue,
        onPress: () => router.push('/plan/time'),
        disabled: disabled || !valid,
      }}
    >
      <View
        accessibilityRole="tablist"
        style={{
          flexDirection: 'row',
          padding: theme.spacing.xs,
          borderRadius: theme.radius.lg,
          backgroundColor: theme.colors.surfaceMuted,
        }}
      >
        {(['preset', 'custom'] as const).map((mode) => (
          <Pressable
            key={mode}
            accessibilityRole="tab"
            accessibilityState={{ selected: budgetInput.mode === mode, disabled }}
            disabled={disabled}
            onPress={() => setBudgetInput({ ...budgetInput, mode })}
            style={{
              flex: 1,
              minHeight: 44,
              padding: theme.spacing.sm,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: theme.radius.sm,
              backgroundColor: budgetInput.mode === mode ? theme.colors.surface : 'transparent',
            }}
          >
            <Text variant="bodyStrong" color="text" align="center">
              {mode === 'preset' ? t.plan.chooseRange : t.plan.enterAmount}
            </Text>
          </Pressable>
        ))}
      </View>
      {budgetInput.mode === 'preset' ? (
        <View
          accessibilityRole="radiogroup"
          style={{ borderTopWidth: 1, borderTopColor: theme.colors.border }}
        >
          {BUDGET_TIERS.map(({ tier, amount }) => {
            const selected = budgetInput.presetAmount === amount;
            return (
              <Pressable
                key={tier}
                onPress={() => setBudgetInput({ ...budgetInput, presetAmount: amount })}
                disabled={disabled}
                accessibilityRole="radio"
                accessibilityLabel={`${t.plan.tiers[tier].title}, ${t.plan.tiers[tier].range}`}
                accessibilityState={{ checked: selected, disabled }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: theme.spacing.md,
                  minHeight: 58,
                  paddingVertical: theme.spacing.md,
                  borderBottomWidth: 1,
                  borderBottomColor: theme.colors.border,
                }}
              >
                <Text variant="bodyStrong" style={{ flex: 1 }}>
                  {t.plan.tiers[tier].title}
                </Text>
                <Text variant="caption" color="textMuted">
                  {t.plan.tiers[tier].range}
                </Text>
                <View
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: theme.radius.full,
                    borderWidth: 1.5,
                    borderColor: selected ? theme.colors.accent : theme.colors.textMuted,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {selected ? (
                    <View
                      style={{
                        width: 12,
                        height: 12,
                        borderRadius: theme.radius.full,
                        backgroundColor: theme.colors.accent,
                      }}
                    />
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <View style={{ gap: theme.spacing.sm }}>
          <Text variant="bodyStrong">{t.plan.customAmount}</Text>
          <View
            style={{
              minHeight: 56,
              justifyContent: 'center',
              paddingHorizontal: theme.spacing.md,
              borderWidth: 1.5,
              borderRadius: theme.radius.md,
              borderColor: valid ? theme.colors.text : theme.colors.danger,
            }}
          >
            <TextInput
              value={budgetInput.customText}
              onChangeText={(customText) => setBudgetInput({ ...budgetInput, customText })}
              inputMode="numeric"
              accessibilityLabel={t.plan.customAmount}
              editable={!disabled}
              style={{
                ...theme.typography.title,
                lineHeight: undefined,
                padding: 0,
                color: theme.colors.text,
              }}
            />
          </View>
          <Text variant="caption" color="textMuted">
            {t.plan.budgetHint}
          </Text>
        </View>
      )}
    </WizardLayout>
  );
}
