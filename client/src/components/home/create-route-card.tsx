import { Image } from 'expo-image';
import { View } from 'react-native';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme';

/** Resume the runtime draft, or start a fresh city selection after completion. */
export function CreateRouteCard({ onGenerate, resume = false, disabled = false }: { onGenerate: () => void; resume?: boolean; disabled?: boolean }) {
  const theme = useTheme();
  const { t } = useI18n();
  const routeLine = `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 342 50"><path d="M43 25C70 2 98 48 128 25S184 2 214 25S270 48 299 25" fill="none" stroke="${theme.colors.success}" stroke-width="2.5" stroke-linecap="round"/>${[43,128,214,299].map((x) => `<circle cx="${x}" cy="25" r="5" fill="${theme.colors.success}"/>`).join('')}</svg>`)}`;
  const stages = [t.home.stepCity, t.home.stepInterests, t.home.stepBudget, t.home.stepTime];
  return (
    <View style={{ gap: theme.spacing.lg }}>
      <View>
        <Text variant="label" color="textMuted">{t.home.howItWorks}</Text>
        <Image source={{ uri: routeLine }} accessible={false} contentFit="fill" style={{ height: 50, width: '100%' }} />
        <View style={{ flexDirection: 'row' }}>
          {stages.map((label, index) => (
            <View key={label} style={{ flex: 1, alignItems: 'center', gap: theme.spacing.xs }}>
              <Text variant="label" color="textMuted">{String(index + 1).padStart(2, '0')}</Text>
              <Text variant="bodyStrong" align="center" style={{ fontSize: 14 }}>{label}</Text>
            </View>
          ))}
        </View>
      </View>
      <Button label={resume ? t.home.resume : t.home.generate} size="lg" disabled={disabled} onPress={onGenerate} />
    </View>
  );
}
