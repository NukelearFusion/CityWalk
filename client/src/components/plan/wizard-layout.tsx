import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { BackHandler, ScrollView, View } from 'react-native';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { IconButton } from '@/components/ui/icon-button';
import { usePlan, WIZARD_PATHS } from '@/context/plan';
import { navigateToRoot } from '@/lib/navigation';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { useLayout } from '@/hooks/use-layout';
import { useI18n } from '@/i18n';
import { layout, useTheme } from '@/theme';

export interface WizardLayoutProps {
  step: 1 | 2 | 3 | 4;
  title: string;
  subtitle: string;
  subtitleAction?: ReactNode;
  children: ReactNode;
  /** Line above the button ("2 selected: Sightseeing, Food"). */
  note?: ReactNode;
  /** Interest rows bleed to the phone edges; headings retain the page gutter. */
  fullWidthOptions?: boolean;
  /** Red line above the button when the last attempt failed. */
  error?: string;
  action: { label: string; onPress: () => void; busy?: boolean; disabled?: boolean };
}

const CARD_WIDTH = 640;

/** One planner step: progress header, question, options, the button at the bottom. */
export function WizardLayout({
  step,
  title,
  subtitle,
  subtitleAction,
  children,
  note,
  error,
  action,
  fullWidthOptions = false,
}: WizardLayoutProps) {
  const theme = useTheme();
  const { t, format } = useI18n();
  const { isWide, gutter } = useLayout();
  const router = useRouter();
  const { wizardStep, visitWizardStep } = usePlan();
  const activeDraft = useRef(wizardStep !== null);
  useEffect(() => { activeDraft.current = wizardStep !== null; }, [wizardStep]);
  const back = useCallback(() => {
    if (step === 1) navigateToRoot();
    else router.dismissTo(WIZARD_PATHS[step - 2]);
  }, [router, step]);
  useFocusEffect(useCallback(() => {
    // Reloads and browser-back entries cannot revive a previous-runtime or completed draft.
    // Check on entry, not when successful generation completes the focused step.
    // Otherwise its completion update can race the transition to the route result.
    if (!activeDraft.current) { navigateToRoot(); return; }
    visitWizardStep(step);
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { back(); return true; });
    return () => subscription.remove();
  }, [step, visitWizardStep, back]));
  const backButton = <IconButton icon="chevron-back" accessibilityLabel={t.common.back} onPress={back} />;

  const header = (
    <View style={{ gap: theme.spacing.sm }}>
      {isWide ? backButton : null}
      <Text variant="label" color="textMuted">
        {format(t.plan.stepOf, { step, stage: [t.home.stepCity, t.home.stepInterests, t.home.stepBudget, t.home.stepTime][step - 1] })}
      </Text>
      <View style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
        {[1, 2, 3, 4].map((stage) => <View key={stage} style={{ flex: 1, height: 3,
          backgroundColor: stage < step ? theme.colors.success : stage === step ? theme.colors.accent : theme.colors.border }} />)}
      </View>
    </View>
  );

  const footer = (
    <View style={{ gap: theme.spacing.md }}>
      {error ? (
        <Text variant="caption" color="danger" align="center">
          {error}
        </Text>
      ) : typeof note === 'string' ? (
        <Text variant="caption" style={{ fontFamily: theme.fonts.bold }}>{note}</Text>
      ) : note ?? null}
      <Button
        label={action.busy ? t.plan.generating : action.label}
        size="lg"
        onPress={action.onPress}
        disabled={action.busy || action.disabled}
      />
    </View>
  );

  const body = (
    <View style={{ gap: theme.spacing.lg }}>
      <View style={{ gap: theme.spacing.md, paddingHorizontal: fullWidthOptions && !isWide ? gutter : 0 }}>
        {header}
        <View style={{ gap: theme.spacing.xs }}>
          <Text variant="screenTitle">{title}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
            <Text variant="body" color="textMuted" style={{ flex: 1 }}>{subtitle}</Text>
            {subtitleAction}
          </View>
        </View>
      </View>
      {children}
    </View>
  );

  if (isWide) {
    return (
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        style={{ flex: 1, backgroundColor: theme.colors.background }}
        contentContainerStyle={{
          paddingTop: layout.headerHeight + theme.spacing['3xl'],
          paddingBottom: theme.spacing['4xl'],
          paddingHorizontal: gutter,
          alignItems: 'center',
        }}
      >
        <View
          style={{
            width: '100%',
            maxWidth: CARD_WIDTH,
            padding: theme.spacing['3xl'],
            gap: theme.spacing['2xl'],
            borderRadius: theme.radius.xl,
            backgroundColor: theme.colors.surface,
            borderWidth: 1,
            borderColor: theme.colors.border,
            ...theme.elevation.card,
          }}
        >
          {body}
          {footer}
        </View>
      </ScrollView>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <Stack.Screen options={{ headerLeft: () => backButton, gestureEnabled: false }} />
      <ScrollView
        contentContainerStyle={{
          // The stack header above already clears the status bar.
          paddingTop: theme.spacing['2xl'],
          paddingHorizontal: fullWidthOptions ? 0 : gutter,
          paddingBottom: theme.spacing['2xl'],
        }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        {body}
      </ScrollView>
      <View
        style={{
          paddingHorizontal: gutter,
          paddingTop: theme.spacing.md,
          paddingBottom: theme.spacing.lg,
        }}
      >
        {footer}
      </View>
    </View>
  );
}
