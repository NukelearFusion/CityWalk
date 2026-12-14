import { MapScreen } from '@/components/itinerary/map-screen';
import { PlannedRouteGate } from '@/components/plan/planned-route';
import { navigateToRoot } from '@/lib/navigation';
import { useHomeBack } from '@/hooks/use-home-back';

/** Walking the planned route on the map. */
export default function PlannedRouteMapScreen() {
  useHomeBack();
  return (
    <PlannedRouteGate>{(_plan, itinerary) => <MapScreen itinerary={itinerary} onBackHome={() => navigateToRoot()} />}</PlannedRouteGate>
  );
}
