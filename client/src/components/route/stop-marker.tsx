import { View } from 'react-native';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';

export interface StopMarkerProps {
  position: number;
  /** Category colour; ink when the kind of place is unknown. */
  color?: string;
  size?: number;
}

/** Numbered disc in the stop's category colour with a 3px ink ring. */
export function StopMarker({ position, color, size = 36 }: StopMarkerProps) {
  const theme = useTheme();

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color ?? theme.colors.text,
        borderWidth: theme.borders.marker,
        borderColor: theme.colors.text,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: '#FFFFFF', fontFamily: theme.fonts.bold, fontSize: 14, lineHeight: 18 }}>
        {position}
      </Text>
    </View>
  );
}
