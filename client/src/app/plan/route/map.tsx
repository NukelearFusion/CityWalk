import { useLocalSearchParams } from 'expo-router';
import { MapScreen } from '@/components/itinerary/map-screen';
import { PlannedRouteGate } from '@/components/plan/planned-route';

/** Walking the planned route on the map, optionally from a given stop. */
export default function PlannedRouteMapScreen() {
  const { stop } = useLocalSearchParams<{ stop?: string }>();
  const initialIndex = Math.max(0, (Number(stop) || 1) - 1);

  return (
    <PlannedRouteGate>
      {(_plan, itinerary) => <MapScreen itinerary={itinerary} initialIndex={initialIndex} />}
    </PlannedRouteGate>
  );
}
