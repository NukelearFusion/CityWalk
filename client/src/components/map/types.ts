import type { StyleProp, ViewStyle } from 'react-native';
import type { CuratedRoute } from '../../types/api';

export interface MapPoint {
  id: string;
  position: number;
  name: string;
  latitude: number;
  longitude: number;
  /** Marker fill: the stop's category colour; ink when unknown. */
  color?: string;
}

export interface RouteMapProps {
  geometry?: CuratedRoute['geometry'];
  points: MapPoint[];
  style?: StyleProp<ViewStyle>;
  /** Disables gestures for previews embedded in a scrolling screen. */
  interactive?: boolean;
  /** The map flies to this point; `null` shows the whole route. */
  focusedId?: string | null;
  onSelect?: (point: MapPoint) => void;
  /**
   * Space covered by overlays (bottom sheet, side panel), so fitting the route
   * keeps every marker in the visible part of the map.
   */
  inset?: { top?: number; right?: number; bottom?: number; left?: number };
  /** Changing this value re-fits the whole route (the "recenter" button). */
  fitKey?: number;
  /**
   * Walking mode: the stop the traveller is heading to. The path up to it is
   * drawn solid, the rest dashed, and its marker is larger with a halo.
   */
  currentId?: string | null;
}
