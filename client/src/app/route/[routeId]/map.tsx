import { useLocalSearchParams } from 'expo-router';
import { MapScreen } from '@/components/itinerary/map-screen';
import { ReadyRouteGate } from '@/components/itinerary/route-gate';

/** Walking a ready-made route on the map, optionally from a given stop. */
export default function RouteMapScreen() {
  const { stop } = useLocalSearchParams<{ stop?: string }>();
  const initialIndex = Math.max(0, (Number(stop) || 1) - 1);

  return (
    <ReadyRouteGate>
      {(_route, itinerary) => <MapScreen itinerary={itinerary} initialIndex={initialIndex} />}
    </ReadyRouteGate>
  );
}
