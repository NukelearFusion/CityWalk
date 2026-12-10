import { Pressable, View } from 'react-native';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';
import { StopNumber } from './stop-number';

export interface StopRowProps {
  position: number;
  name: string;
  meta: string;
  price?: string;
  last: boolean;
  onPress: () => void;
}

/** Each segment joins the next numbered stop, forming one continuous route. */
export function StopRow({ position, name, meta, price, last, onPress }: StopRowProps) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${position}. ${name}`}
      style={({ pressed }) => ({ flexDirection: 'row', gap: theme.spacing.md,
        minHeight: 72, opacity: pressed ? 0.65 : 1 })}>
      <View style={{ width: 28, alignItems: 'center' }}>
        {!last ? <View style={{ position: 'absolute', top: 14, bottom: -14,
          width: 2, backgroundColor: theme.colors.accent, opacity: 0.35 }} /> : null}
        <StopNumber position={position} />
      </View>
      <View style={{ flex: 1, gap: theme.spacing.xs, paddingBottom: theme.spacing.xl }}>
        <Text variant="bodyStrong">{name}</Text>
        {meta ? <Text variant="caption" color="textMuted">{meta}</Text> : null}
      </View>
      {price ? <Text variant="caption" style={{ fontFamily: theme.fonts.bold, maxWidth: '25%' }}>{price}</Text> : null}
    </Pressable>
  );
}
