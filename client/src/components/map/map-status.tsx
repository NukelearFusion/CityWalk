import { ActivityIndicator, View } from 'react-native';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme';
import type { MapStatus as Status } from '@/lib/map';

/** Compact enough for both the route preview and full-screen map. */
export function MapStatus({ status, onRetry }: { status: Status; onRetry?: () => void }) {
  const { t } = useI18n();
  const theme = useTheme();
  return (
    <View accessibilityLiveRegion="polite" style={{ flex: 1, justifyContent: 'center', alignItems: 'center',
      padding: theme.spacing.md, gap: theme.spacing.sm, backgroundColor: theme.colors.surfaceMuted }}>
      {status === 'loading' ? <ActivityIndicator color={theme.colors.accent} /> : null}
      <Text variant="bodyStrong" align="center">{t.map[status]}</Text>
      {onRetry ? <Button label={t.common.retry} onPress={onRetry} variant="outline" /> : null}
    </View>
  );
}
