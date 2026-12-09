import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useDeleteRoute, useSavedRoutes } from '@/api/saved-routes';
import { Page } from '@/components/layout/page';
import { ActionDialog } from '@/components/ui/action-dialog';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/state-view';
import { Text } from '@/components/ui/text';
import { usePlan } from '@/context/plan';
import { useI18n } from '@/i18n';
import { formatDistance, formatDuration } from '@/lib/format';
import { PLANNED_ROUTE_HREF } from '@/lib/plan-copy';
import type { SavedRoute } from '@/lib/saved-routes';
import { useTheme } from '@/theme';

/** Complete, device-local route snapshots; independent of the current generated route. */
export default function MyRoutesScreen() {
  const theme = useTheme();
  const i18n = useI18n();
  const { t, format, plural, locale } = i18n;
  const router = useRouter();
  const routes = useSavedRoutes();
  const remove = useDeleteRoute();
  const { showPlan, ready, generating } = usePlan();
  const [deleting, setDeleting] = useState<SavedRoute | null>(null);
  const close = () => { if (!remove.isPending) { setDeleting(null); remove.reset(); } };

  return (
    <Page edgeTop>
      <View style={{ gap: theme.spacing.xl }}>
        <Text variant="display" accessibilityRole="header">{t.saved.title}</Text>
        <Text variant="caption" color="textMuted">{t.saved.localNotice}</Text>
        {routes.isPending ? <LoadingState /> : routes.isError ? (
          <ErrorState title={t.common.errorTitle} body={t.saved.readError} retryLabel={t.common.retry} onRetry={() => void routes.refetch()} />
        ) : routes.data.length === 0 ? (
          <EmptyState icon="bookmark-outline" title={t.saved.emptyTitle} body={t.saved.emptyBody}
            action={{ label: t.myRoute.cta, onPress: () => router.push('/plan/city') }} />
        ) : (
          <View style={{ borderTopWidth: 1, borderTopColor: theme.colors.border }}>
            {routes.data.map((saved) => {
              const { route } = saved;
              const stats = route.statistics;
              const meta = [formatDuration(stats.totalDurationMinutes, i18n), formatDistance(stats.distanceMeters, i18n),
                plural(t.units.stops, stats.stopCount), stats.estimatedCostPln === 0 ? t.route.free
                  : format(t.units.approxCurrency, { value: stats.estimatedCostPln })].join(' · ');
              return (
                <View key={saved.id} style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md,
                  borderBottomWidth: 1, borderBottomColor: theme.colors.border, paddingVertical: theme.spacing.lg }}>
                  <Pressable accessibilityRole="button" accessibilityLabel={`${route.title}, ${route.city.name}`}
                    disabled={!ready || generating} onPress={() => {
                      showPlan(route, saved.request);
                      router.push(PLANNED_ROUTE_HREF);
                    }} style={{ flex: 1, minHeight: 44, gap: theme.spacing.xs }}>
                    <Text variant="sectionTitle">{route.title}</Text>
                    <Text variant="bodyStrong">{route.city.name}</Text>
                    <Text variant="caption" color="textMuted">{meta}</Text>
                    <Text variant="caption" color="textMuted">{format(t.saved.savedOn, {
                      date: new Date(saved.savedAt).toLocaleDateString(locale === 'pl' ? 'pl-PL' : 'en-GB'),
                    })}</Text>
                  </Pressable>
                  <IconButton icon="trash-outline" accessibilityLabel={`${t.saved.remove}: ${route.title}`}
                    onPress={() => { remove.reset(); setDeleting(saved); }} disabled={remove.isPending} />
                </View>
              );
            })}
          </View>
        )}
      </View>
      <ActionDialog visible={deleting !== null} title={t.saved.deleteTitle}
        body={format(t.saved.deleteBody, { title: deleting?.route.title ?? '' })} onClose={close}>
        {remove.error ? <Text color="danger" accessibilityRole="alert">{t.saved.writeError}</Text> : null}
        <Button label={remove.isPending ? t.saved.deleting : t.saved.remove} disabled={remove.isPending}
          onPress={() => { if (deleting) remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) }); }} />
        <Button label={t.common.cancel} variant="outline" disabled={remove.isPending} onPress={close} />
      </ActionDialog>
    </Page>
  );
}
