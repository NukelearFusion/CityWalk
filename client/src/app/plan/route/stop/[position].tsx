import { useLocalSearchParams } from 'expo-router';
import { StopScreen } from '@/components/itinerary/stop-screen';
import { PlannedRouteGate } from '@/components/plan/planned-route';
import { usePlan } from '@/context/plan';
import { useI18n } from '@/i18n';

/** One stop of the planned route, with the note on why it was picked. */
export default function PlannedRouteStopScreen() {
  const { position } = useLocalSearchParams<{ position: string }>();
  const { t, format } = useI18n();
  const { preferences } = usePlan();

  return (
    <PlannedRouteGate>
      {(plan, itinerary) => (
        <StopScreen
          itinerary={itinerary}
          position={Number(position)}
          why={format(t.trasa.whyText, {
            list: plan.categoryIds.map((id) => t.interests[id].short).join(', '),
            budget: format(t.units.currency, { value: preferences.budgetPln }),
          })}
        />
      )}
    </PlannedRouteGate>
  );
}
