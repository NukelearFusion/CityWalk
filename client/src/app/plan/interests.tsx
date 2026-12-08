import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { WizardLayout } from '@/components/plan/wizard-layout';
import { CategoryTile } from '@/components/ui/category-tile';
import { usePlan } from '@/context/plan';
import { useI18n } from '@/i18n';
import { CATEGORY_IDS } from '@/lib/generator';
import { useTheme } from '@/theme';

/** Planner step 2: interests, as many as the traveller likes (mockup "Preferences"). */
export default function PlanInterestsStep() {
  const theme = useTheme();
  const { t, format } = useI18n();
  const router = useRouter();
  const { preferences, toggleCategory, setCategoryIds, ready, generating } = usePlan();
  const chosen = preferences.categoryIds;

  // "A bit of everything" is every kind at once; picking it clears single picks.
  const mix = chosen.length === CATEGORY_IDS.length;

  const note =
    chosen.length === 0
      ? t.plan.noneSelected
      : mix
        ? format(t.trasa.picked, { count: 1, list: t.trasa.everything })
        : format(t.trasa.picked, {
            count: chosen.length,
            list: chosen.map((interest) => t.interests[interest].short).join(', '),
          });

  const pick = (interest: (typeof CATEGORY_IDS)[number]) =>
    mix ? setCategoryIds([interest]) : toggleCategory(interest);

  const rows = [CATEGORY_IDS.slice(0, 2), CATEGORY_IDS.slice(2, 4)];

  return (
    <WizardLayout
      step={2}
      title={t.plan.interestsTitle}
      subtitle={t.trasa.interestsSubtitle}
      note={note}
      action={{
        label: t.plan.continue,
        onPress: () => router.push('/plan/budget'),
        disabled: !ready || chosen.length === 0 || generating,
      }}
    >
      <View style={{ gap: theme.spacing.ms }}>
        {rows.map((row, index) => (
          <View key={index} style={{ flexDirection: 'row', gap: theme.spacing.ms }}>
            {row.map((interest) => (
              <CategoryTile
                key={interest}
                category={interest}
                title={t.interests[interest].title}
                description={t.interests[interest].hint}
                selected={!mix && chosen.includes(interest)}
                onPress={() => pick(interest)}
              />
            ))}
          </View>
        ))}
        <CategoryTile
          wide
          category="mix"
          title={t.trasa.mixTitle}
          description={t.trasa.mixHint}
          selected={mix}
          onPress={() => setCategoryIds(mix ? [] : [...CATEGORY_IDS])}
        />
      </View>
    </WizardLayout>
  );
}
