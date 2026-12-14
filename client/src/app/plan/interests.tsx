import { Pressable, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { WizardLayout } from '@/components/plan/wizard-layout';
import { Text } from '@/components/ui/text';
import { usePlan } from '@/context/plan';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme';
import { INTEREST_CATEGORY_IDS } from '@/lib/generator';

const ICONS = { sightseeing: 'library-outline', food: 'restaurant-outline', entertainment: 'star-outline' } as const;

export default function PlanInterestsStep() {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const { t, format } = useI18n();
  const router = useRouter();
  const { preferences, toggleCategory, setCategoryIds, ready, generating } = usePlan();
  const chosen = preferences.categoryIds.filter((id) => INTEREST_CATEGORY_IDS.some((supported) => supported === id));
  const disabled = !ready || generating;

  return (
    <WizardLayout fullWidthOptions step={2} title={t.plan.interestsTitle} subtitle={t.plan.interestsSubtitle}
      subtitleAction={<Pressable onPress={() => setCategoryIds([...INTEREST_CATEGORY_IDS])} disabled={disabled}
        accessibilityRole="button" accessibilityState={{ disabled }}
        style={{ minHeight: 44, justifyContent: 'center' }}>
        <Text variant="bodyStrong" color="accent">{t.plan.selectAll}</Text>
      </Pressable>}
      note={format(t.plan.selected, { count: chosen.length, total: INTEREST_CATEGORY_IDS.length })}
      action={{ label: t.plan.continue, onPress: () => router.push('/plan/budget'),
        disabled: disabled || chosen.length === 0 }}>
      <View style={{ borderTopWidth: 1, borderTopColor: theme.colors.border }}>
        {INTEREST_CATEGORY_IDS.map((interest) => {
          const selected = chosen.includes(interest);
          return (
            <Pressable key={interest} onPress={() => toggleCategory(interest)} disabled={disabled}
              accessibilityRole="checkbox" accessibilityLabel={t.interests[interest].title}
              accessibilityState={{ checked: selected, disabled }}
              style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.lg,
                paddingVertical: theme.spacing.xl, paddingLeft: theme.spacing.lg, paddingRight: theme.spacing.xl,
                borderBottomWidth: 1, borderBottomColor: theme.colors.border,
                borderLeftWidth: 4, borderLeftColor: selected ? theme.categoryPalette[interest].ink : 'transparent',
                backgroundColor: selected ? theme.categoryPalette[interest].surface : 'transparent' })}>
              <Ionicons name={ICONS[interest]} size={28} color={theme.categoryPalette[interest].ink} />
              <View style={{ flex: 1, gap: theme.spacing.xs }}>
                <Text variant={width < 360 ? 'sectionTitle' : 'categoryTitle'}>{t.interests[interest].title}</Text>
                <Text variant="caption" color="textMuted">{t.interests[interest].hint}</Text>
              </View>
              <View style={{ width: 24, height: 24, flexShrink: 0, borderRadius: theme.radius.sm,
                alignItems: 'center', justifyContent: 'center', borderWidth: 1.5,
                backgroundColor: selected ? theme.colors.success : 'transparent',
                borderColor: selected ? theme.colors.success : theme.colors.text }}>
                {selected ? <Ionicons name="checkmark" size={18} color={theme.colors.onAccent} /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </WizardLayout>
  );
}
