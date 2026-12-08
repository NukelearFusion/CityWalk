import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { NavIcon as NavIconName } from './nav-items';

export interface NavIconProps {
  name: NavIconName;
  color: string;
  size?: number;
}

/** Line icons: house, compass, sparkles, winding path, bookmark. */
export function NavIcon({ name, color, size = 26 }: NavIconProps) {
  switch (name) {
    case 'home':
      return <Ionicons name="home-outline" size={size} color={color} />;
    case 'explore':
      return <Ionicons name="compass-outline" size={size} color={color} />;
    case 'ai':
      return <Ionicons name="sparkles-outline" size={size} color={color} />;
    case 'route':
      return <MaterialCommunityIcons name="map-marker-path" size={size} color={color} />;
    case 'saved':
      return <Ionicons name="bookmark-outline" size={size} color={color} />;
  }
}
