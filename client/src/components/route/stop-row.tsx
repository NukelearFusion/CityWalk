import { Pressable, View } from 'react-native';
import { CategoryBadges } from '@/components/category-badges';
import type { CategoryId } from '@/types/api';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';
import { StopNumber } from './stop-number';

export interface StopRowProps {
  position: number;
  categoryIds?: CategoryId[];
  name: string;
  meta: string;
  price?: string;
  last: boolean;
  onPress: () => void;
}

/** Each segment joins the next numbered stop, forming one continuous route. */
export function StopRow({ position, categoryIds, name, meta, price, last, onPress }: StopRowProps) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${position}. ${name}`}
      style={({ pressed }) => ({ flexDirection: 'row', gap: theme.spacing.md,
        minHeight: 64, opacity: pressed ? 0.65 : 1 })}>
      <View style={{ width: 26, alignItems: 'center' }}>
        {!last ? <View style={{ position: 'absolute', top: 14, bottom: 0,
          width: 2, backgroundColor: theme.colors.accent, opacity: 0.35 }} /> : null}
        <StopNumber position={position} categoryId={categoryIds?.[0]} />
      </View>
      <View style={{ flex: 1, gap: theme.spacing.xs, paddingBottom: last ? 0 : theme.spacing.lg }}>
        <Text variant="bodyStrong">{name}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: theme.spacing.xs }}>
          {categoryIds?.length ? <CategoryBadges categoryIds={categoryIds} /> : null}
          {meta ? <Text variant="caption" color="textMuted">{categoryIds?.length ? '· ' : ''}{meta}</Text> : null}
        </View>
      </View>
      {price ? <Text variant="caption" style={{ fontFamily: theme.fonts.bold, maxWidth: '25%' }}>{price}</Text> : null}
    </Pressable>
  );
}
