import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@/theme';

/** Abstract brand architecture, deliberately independent of any place or city. */
export function CityGeometry({ style }: { style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const buildings = [
    { height: 110, fill: theme.colors.accent },
    { height: 150, fill: theme.colors.surface },
    { height: 100, fill: theme.colors.border },
    { height: 130, fill: theme.colors.accent },
    { height: 90, fill: theme.colors.surface },
    { height: 160, fill: theme.colors.border },
  ];
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants"
      style={[{ overflow: 'hidden', backgroundColor: theme.colors.surfaceMuted,
        flexDirection: 'row', alignItems: 'flex-end', paddingTop: 40 }, style]}>
      {buildings.map(({ height, fill }, index) => (
        <View key={index} style={{ flex: 1, height, backgroundColor: fill, alignItems: 'center' }}>
          <View style={{ position: 'absolute', top: -25, width: 0, height: 0,
            borderLeftWidth: 34, borderRightWidth: 34, borderBottomWidth: 26,
            borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: fill }} />
          {[0, 1, 2].map((row) => <View key={row} style={{ flexDirection: 'row', gap: theme.spacing.xl, marginTop: theme.spacing.xl }}>
            {[0, 1].map((window) => <View key={window} style={{ width: 8, height: 13,
              backgroundColor: fill === theme.colors.surface ? theme.colors.border : theme.colors.background }} />)}
          </View>)}
        </View>
      ))}
    </View>
  );
}
