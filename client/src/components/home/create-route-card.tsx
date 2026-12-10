import { Image } from 'expo-image';
import { View } from 'react-native';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme';

/** Informational stages; the single action always starts at city selection. */
export function CreateRouteCard({ onGenerate }: { onGenerate: () => void }) {
  const theme = useTheme();
  const { t } = useI18n();
  const routeLine = `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 50"><path d="M0 25 C32 -2 68 52 100 25 S168 -2 200 25 S268 52 300 25" fill="none" stroke="${theme.colors.success}" stroke-width="2.5"/></svg>`)}`;
  const stages = [t.home.stepCity, t.home.stepInterests, t.home.stepBudget, t.home.stepTime];
  return (
    <View style={{ gap: theme.spacing.lg }}>
      <Text variant="label" color="textMuted">{t.home.howItWorks}</Text>
      <View style={{ flexDirection: 'row', paddingVertical: theme.spacing.sm }}>
        <Image source={{ uri: routeLine }} accessible={false} contentFit="fill"
          style={{ position: 'absolute', top: -10, left: '12.5%', right: '12.5%', height: 50 }} />
        {stages.map((label, index) => (
          <View key={label} style={{ flex: 1, alignItems: 'center', gap: theme.spacing.sm }}>
            <View style={{ width: 14, height: 14, borderRadius: theme.radius.full,
              backgroundColor: theme.colors.success, borderWidth: 3, borderColor: theme.colors.background }} />
            <Text variant="label" color="textMuted">{String(index + 1).padStart(2, '0')}</Text>
            <Text variant="bodyStrong" align="center" style={{ fontSize: 13 }}>{label}</Text>
          </View>
        ))}
      </View>
      <Button label={t.home.generate} size="lg" onPress={onGenerate} />
    </View>
  );
}
