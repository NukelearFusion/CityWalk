import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AmountSlider } from '@/components/plan/amount-slider';
import { WizardLayout } from '@/components/plan/wizard-layout';
import { IconButton } from '@/components/ui/icon-button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Text } from '@/components/ui/text';
import { usePlan } from '@/context/plan';
import { useI18n } from '@/i18n';
import { isHovered } from '@/lib/interaction';
import {
  BUDGET_SLIDER_MAX,
  BUDGET_TIERS,
  generationErrorMessage,
  PLANNED_ROUTE_HREF,
  tierFor,
} from '@/lib/plan-copy';
import { markStepSeen } from '@/lib/steps-seen';
import { useTheme } from '@/theme';

type Basis = 'person' | 'group';

const SCALE = [0, 100, 200, 300] as const;
const DASHES = 40;
const MAX_PEOPLE = 10;

/**
 * Planner step 3: the budget. The request always carries a whole-PLN amount
 * per person; "Whole group" only lets the traveller think in a group total,
 * which is divided by the group size before it is stored.
 */
export default function PlanBudgetStep() {
  const theme = useTheme();
  const i18n = useI18n();
  const { t, format } = i18n;
  const router = useRouter();
  const { preferences, setBudget, generate, generating, failure, ready } = usePlan();
  const [basis, setBasis] = useState<Basis>('person');
  const [people, setPeople] = useState(2);

  useEffect(() => markStepSeen('budget'), []);

  const perPerson = preferences.budgetPln;
  const valid = Number.isInteger(perPerson) && perPerson >= 0 && perPerson <= 100000;
  const factor = basis === 'group' ? people : 1;
  const shown = valid ? perPerson * factor : 0;
  const tier = valid ? tierFor(perPerson) : undefined;

  const setShown = (amount: number) => setBudget(Math.round(amount / factor));
  const money = (value: number) => format(t.units.currency, { value });

  const onBuild = async () => {
    if (await generate()) router.push(PLANNED_ROUTE_HREF);
  };

  return (
    <WizardLayout
      step={3}
      title={t.trasa.budgetTitle}
      subtitle={t.trasa.budgetSubtitle}
      error={generationErrorMessage(failure, i18n) ?? (!valid ? t.plan.invalidBudget : undefined)}
      action={{
        label: t.trasa.buildRoute,
        onPress: () => void onBuild(),
        busy: generating,
        disabled: !ready || !valid,
      }}
    >
      <View
        style={{
          backgroundColor: theme.colors.surface,
          borderWidth: theme.borders.base,
          borderColor: theme.colors.text,
          padding: theme.spacing.xl,
          gap: theme.spacing.lg,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <Text accessibilityLiveRegion="polite">
            <Text style={{ fontFamily: theme.fonts.bold, fontSize: 48, lineHeight: 52, letterSpacing: -1 }}>
              {shown}
            </Text>
            <Text style={{ fontFamily: theme.fonts.bold, fontSize: 22 }}> zł</Text>
          </Text>
          <Text variant="body" color="textMuted" style={{ marginBottom: theme.spacing.sm }}>
            {basis === 'group' ? t.trasa.forGroup : t.trasa.perPersonShort}
          </Text>
        </View>

        <View style={{ gap: theme.spacing.xs }}>
          <AmountSlider
            value={Math.min(shown, BUDGET_SLIDER_MAX * factor)}
            max={BUDGET_SLIDER_MAX * factor}
            onChange={setShown}
            accessibilityLabel={t.plan.budgetSlider}
          />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {SCALE.map((mark, index) => (
              <Text key={mark} variant="caption" color="textMuted">
                {mark * factor}
                {index === SCALE.length - 1 ? '+' : ''}
              </Text>
            ))}
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
          {BUDGET_TIERS.map(({ tier: key, amount }) => {
            const selected = tier === key;
            return (
              <Pressable
                key={key}
                onPress={() => setBudget(amount)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`${t.trasa.tiers[key].title}, ${t.trasa.tiers[key].range}`}
                style={(state) => ({
                  flex: 1,
                  minHeight: 60,
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingVertical: theme.spacing.sm,
                  borderWidth: theme.borders.base,
                  borderColor: selected || isHovered(state) ? theme.colors.text : theme.colors.border,
                  backgroundColor: selected ? theme.colors.text : theme.colors.surface,
                })}
              >
                <Text
                  variant="captionStrong"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={{ fontSize: 14, color: selected ? theme.colors.onAccent : theme.colors.text }}
                >
                  {t.trasa.tiers[key].title}
                </Text>
                <Text
                  variant="label"
                  numberOfLines={1}
                  style={{ color: selected ? theme.colors.onAccent : theme.colors.textMuted }}
                >
                  {t.trasa.tiers[key].range}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <SegmentedControl<Basis>
        options={[
          { value: 'person', label: t.trasa.perPerson },
          { value: 'group', label: t.trasa.wholeGroup },
        ]}
        value={basis}
        onChange={setBasis}
      />

      {basis === 'group' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
          <Text variant="bodyStrong" style={{ flex: 1 }}>
            {t.trasa.groupSize}
          </Text>
          <IconButton
            icon="remove"
            accessibilityLabel={t.trasa.fewerPeople}
            onPress={() => setPeople((count) => Math.max(2, count - 1))}
          />
          <Text variant="bodyStrong" style={{ minWidth: 28, textAlign: 'center' }} accessibilityLiveRegion="polite">
            {people}
          </Text>
          <IconButton
            icon="add"
            accessibilityLabel={t.trasa.morePeople}
            onPress={() => setPeople((count) => Math.min(MAX_PEOPLE, count + 1))}
          />
        </View>
      ) : null}

      <View style={{ height: theme.borders.base, flexDirection: 'row', gap: 6, overflow: 'hidden' }}>
        {Array.from({ length: DASHES }, (_, index) => (
          <View key={index} style={{ width: 10, backgroundColor: theme.colors.text }} />
        ))}
      </View>

      {tier ? (
        <View style={{ gap: theme.spacing.md }}>
          <Text variant="heading" style={{ fontSize: 17 }}>
            {basis === 'group'
              ? format(t.trasa.expectGroup, { amount: money(shown), each: money(perPerson) })
              : format(t.trasa.expectPerson, { amount: money(perPerson) })}
          </Text>
          {t.trasa.expect[tier].map((line) => (
            <View key={line} style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
              <Ionicons name="checkmark" size={20} color={theme.colors.text} />
              <Text variant="body" style={{ fontSize: 16 }}>
                {line}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </WizardLayout>
  );
}
