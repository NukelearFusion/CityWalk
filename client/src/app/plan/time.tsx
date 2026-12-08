import { useEffect } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { WizardLayout } from '@/components/plan/wizard-layout';
import { Text } from '@/components/ui/text';
import { usePlan } from '@/context/plan';
import { useI18n } from '@/i18n';
import { formatDuration } from '@/lib/format';
import { WALKING_INTENSITIES } from '@/lib/generator';
import { isHovered } from '@/lib/interaction';
import { generationErrorMessage, PLANNED_ROUTE_HREF } from '@/lib/plan-copy';
import { markStepSeen } from '@/lib/steps-seen';
import { useTheme } from '@/theme';

const DURATIONS = [30, 60, 120, 180, 240, 360, 720];

/** Final step: required total duration and selectable walking-distance ceiling. */
export default function PlanTimeStep() {
  const theme = useTheme();
  const i18n = useI18n();
  const { t } = i18n;
  const router = useRouter();
  const { preferences, setMaxMinutes, setWalkingIntensity, generate, generating, failure, ready } = usePlan();
  useEffect(() => markStepSeen('time'), []);
  const validDuration = Number.isInteger(preferences.maxMinutes) && preferences.maxMinutes >= 30 && preferences.maxMinutes <= 720;
  const onGenerate = async () => {
    if (await generate()) router.push(PLANNED_ROUTE_HREF);
  };

  return (
    <WizardLayout
      step={4} title={t.plan.timeTitle} subtitle={t.plan.timeSubtitle}
      error={generationErrorMessage(failure, i18n) ?? (!validDuration ? t.plan.invalidDuration : undefined)}
      action={{ label: t.plan.generate, onPress: () => void onGenerate(), busy: generating, disabled: !ready || !validDuration }}
    >
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
        {DURATIONS.map((minutes) => {
          const selected = preferences.maxMinutes === minutes;
          return (
            <Pressable
              key={minutes} onPress={() => setMaxMinutes(minutes)} accessibilityRole="button"
              accessibilityState={{ selected }} disabled={generating}
              style={(state) => ({
                flexBasis: '30%', flexGrow: 1, padding: theme.spacing.md,
                borderWidth: theme.borders.base,
                backgroundColor: selected ? theme.colors.accent : theme.colors.surface,
                borderColor: selected || isHovered(state) ? theme.colors.accent : theme.colors.border,
              })}
            >
              <Text variant="bodyStrong" color={selected ? 'onAccent' : 'text'}>{formatDuration(minutes, i18n)}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={{ gap: theme.spacing.sm }}>
        <Text variant="bodyStrong">{t.plan.customDuration}</Text>
        <TextInput
          value={Number.isFinite(preferences.maxMinutes) ? String(preferences.maxMinutes) : ''}
          onChangeText={(text) => setMaxMinutes(text.trim() === '' ? NaN : Number(text))}
          inputMode="numeric" accessibilityLabel={t.plan.customDuration} editable={ready && !generating}
          style={{ padding: theme.spacing.md, borderWidth: theme.borders.base,
            borderColor: validDuration ? theme.colors.border : theme.colors.danger,
            color: theme.colors.text, fontFamily: theme.fonts.regular, fontSize: 18 }}
        />
        <Text variant="caption" color="textMuted">{t.plan.durationHint}</Text>
      </View>
      <View style={{ gap: theme.spacing.md }}>
        <Text variant="heading">{t.plan.intensityTitle}</Text>
        <Text variant="caption" color="textMuted">{t.plan.intensityHint}</Text>
        {WALKING_INTENSITIES.map((intensity) => {
          const selected = preferences.walkingIntensity === intensity;
          return (
            <Pressable
              key={intensity} onPress={() => setWalkingIntensity(intensity)} accessibilityRole="button"
              accessibilityState={{ selected }} disabled={generating}
              style={(state) => ({
                padding: theme.spacing.lg, borderWidth: theme.borders.base,
                backgroundColor: selected ? theme.colors.accent : theme.colors.surface,
                borderColor: selected || isHovered(state) ? theme.colors.accent : theme.colors.border,
              })}
            >
              <Text variant="bodyStrong" color={selected ? 'onAccent' : 'text'}>{t.plan.intensities[intensity]}</Text>
            </Pressable>
          );
        })}
      </View>
    </WizardLayout>
  );
}
