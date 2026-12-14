import { Image } from 'expo-image';
import { View, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@/theme';

/** Scalable abstract architecture; never presented as a photo of an API Place. */
export function CityGeometry({ style }: { style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const buildings = [
    { x: 10, y: 170, width: 70, fill: theme.colors.accent },
    { x: 80, y: 140, width: 60, fill: theme.colors.surface },
    { x: 140, y: 180, width: 80, fill: theme.colors.border },
    { x: 220, y: 148, width: 64, fill: theme.colors.surface },
    { x: 284, y: 192, width: 50, fill: theme.colors.accent },
    { x: 334, y: 162, width: 66, fill: theme.colors.border },
  ];
  const drawing = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 390 290"><rect width="390" height="290" fill="${theme.colors.background}"/><rect y="90" width="390" height="200" fill="${theme.colors.surfaceMuted}"/>${buildings.map(({x,y,width,fill}) => `<path d="M${x} 286V${y}l${width/2} -26 ${width/2} 26V286Z" fill="${fill}"/>${[0,1,2].flatMap((row) => [0,1].map((col) => `<rect x="${x+width*.2+col*width*.48}" y="${y+14+row*34}" width="9" height="13" fill="${fill === theme.colors.surface ? theme.colors.surfaceMuted : theme.colors.background}"/>`)).join('')}`).join('')}<path d="M0 288H390" stroke="${theme.colors.text}" stroke-width="4"/></svg>`;
  return <View accessible={false} importantForAccessibility="no-hide-descendants"
    style={[{ overflow: 'hidden', backgroundColor: theme.colors.surfaceMuted }, style]}>
    <Image source={{ uri: `data:image/svg+xml;utf8,${encodeURIComponent(drawing)}` }} accessible={false}
      contentFit="cover" style={StyleSheet.absoluteFill} />
  </View>;
}
