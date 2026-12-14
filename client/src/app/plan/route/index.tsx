import { PlannedRouteOverview } from '@/components/plan/planned-route';
import { useHomeBack } from '@/hooks/use-home-back';

/** The route the planner just built. */
export default function PlannedRouteScreen() {
  useHomeBack();
  return <PlannedRouteOverview />;
}
