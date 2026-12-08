import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { SegmentedProgress } from '@/components/ui/segmented-progress';
import { Text } from '@/components/ui/text';
import { TopBar } from '@/components/ui/top-bar';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme';

export interface WizardLayoutProps {
  step: 1 | 2 | 3 | 4;
  title: string;
  subtitle: string;
  children: ReactNode;
  /** Line above the button ("2 picked: sightseeing, food & drinks"). */
  note?: string;
  /** Red line above the button when the last attempt failed. */
  error?: string;
  action: { label: string; onPress: () => void; busy?: boolean; disabled?: boolean };
}

/** One planner step: back + progress, question, options, the button at the bottom. */
export function WizardLayout({
  step,
  title,
  subtitle,
  children,
  note,
  error,
  action,
}: WizardLayoutProps) {
  const theme = useTheme();
  const { t, format } = useI18n();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + theme.spacing.lg,
          paddingHorizontal: theme.spacing.xl,
          paddingBottom: theme.spacing['2xl'],
          gap: theme.spacing.xl,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <TopBar
          left={<IconButton icon="chevron-back" accessibilityLabel={t.trasa.back} onPress={back} />}
          title={<SegmentedProgress total={4} done={step} />}
          right={
            <Text variant="bodyStrong" color="textMuted">
              {format(t.trasa.stepCount, { step })}
            </Text>
          }
        />

        <View style={{ gap: theme.spacing.ms, marginTop: theme.spacing.sm }}>
          <Text variant="display" accessibilityRole="header">
            {title}
          </Text>
          <Text variant="body" color="textMuted" style={{ fontSize: 16, lineHeight: 23 }}>
            {subtitle}
          </Text>
        </View>

        {children}
      </ScrollView>

      <View
        style={{
          paddingHorizontal: theme.spacing.xl,
          paddingTop: theme.spacing.md,
          paddingBottom: Math.max(insets.bottom, theme.spacing.xl),
          gap: theme.spacing.md,
        }}
      >
        {error ? (
          <Text variant="body" color="danger" align="center" accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : note ? (
          <Text variant="body" color="textMuted" align="center">
            {note}
          </Text>
        ) : null}
        <Button
          label={action.busy ? t.plan.generating : action.label}
          onPress={action.onPress}
          disabled={action.busy || action.disabled}
        />
      </View>
    </View>
  );
}
