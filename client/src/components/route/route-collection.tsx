import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useRemoveRouteReference, useRouteLibrary } from '@/api/route-library';
import { retryRouteSession } from '@/api/transport';
import { CategoryBadges } from '@/components/category-badges';
import { Page } from '@/components/layout/page';
import { ActionDialog } from '@/components/ui/action-dialog';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/state-view';
import { Text } from '@/components/ui/text';
import { usePlan } from '@/context/plan';
import { useRouteSession } from '@/hooks/use-route-session';
import { useI18n } from '@/i18n';
import { formatDistance, formatDuration } from '@/lib/format';
import { PLANNED_ROUTE_HREF } from '@/lib/plan-copy';
import { routeEntries, type RouteCollection, type RouteEntry } from '@/lib/route-library';
import { useTheme } from '@/theme';

/** Shared presentation; collection references and removal remain independent. */
export function RouteCollectionScreen({ collection }: { collection: RouteCollection }) {
  const theme = useTheme();
  const i18n = useI18n();
  const { t, format, plural, locale } = i18n;
  const copy = collection === 'history' ? t.history : t.saved;
  const session = useRouteSession();
  const router = useRouter();
  const library = useRouteLibrary();
  const remove = useRemoveRouteReference();
  const { showPlan, ready, generating, startWizard } = usePlan();
  const [deleting, setDeleting] = useState<RouteEntry | null>(null);
  const close = () => { if (!remove.isPending) { setDeleting(null); remove.reset(); } };
  const entries = library.data ? routeEntries(library.data, collection) : [];
  const failed = session.status === 'error' || library.isError;

  return (
    <Page edgeTop>
      <View style={{ gap: theme.spacing.xl }}>
        <Text variant="display" accessibilityRole="header">{copy.title}</Text>
        <Text variant="caption" color="textMuted">{session.scope === 'guest' ? t.collections.guestNotice : t.collections.accountNotice}</Text>
        {collection === 'bookmarks' && session.scope === 'guest' ? (
          <Button label={t.auth.signIn} variant="outline" onPress={() => router.push('/auth/sign-in')} />
        ) : null}
        {failed ? (
          <ErrorState title={t.common.errorTitle} body={session.status === 'error' ? t.collections.identityError : t.collections.readError}
            retryLabel={t.common.retry} onRetry={() => { if (session.status === 'error') void retryRouteSession(); else void library.refetch(); }} />
        ) : session.status === 'pending' || library.isPending ? <LoadingState /> : entries.length === 0 ? (
          <EmptyState icon={collection === 'history' ? 'trail-sign-outline' : 'bookmark-outline'} title={copy.emptyTitle} body={copy.emptyBody}
            action={{ label: collection === 'history' ? t.myRoute.cta : t.tabs.explore,
              onPress: () => router.push(collection === 'history' ? startWizard() : '/explore') }} />
        ) : (
          <View style={{ borderTopWidth: 1, borderTopColor: theme.colors.border }}>
            {entries.map((entry) => {
              const { route } = entry;
              const stats = route.statistics;
              const meta = [formatDuration(stats.totalDurationMinutes, i18n), formatDistance(stats.distanceMeters, i18n),
                plural(t.units.stops, stats.stopCount), stats.estimatedCostPln === 0 ? t.route.free
                  : format(t.units.approxCurrency, { value: stats.estimatedCostPln })].join(' · ');
              return (
                <View key={entry.id} style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md,
                  borderBottomWidth: 1, borderBottomColor: theme.colors.border, paddingVertical: theme.spacing.lg }}>
                  <Pressable accessibilityRole="button" accessibilityLabel={`${route.title}, ${route.city.name}`}
                    disabled={!ready || generating} onPress={() => {
                      showPlan(route, entry.request);
                      router.push(PLANNED_ROUTE_HREF);
                    }} style={{ flex: 1, minHeight: 44, gap: theme.spacing.xs }}>
                    <Text variant="sectionTitle">{route.title}</Text>
                    <Text variant="caption" color="textMuted">{route.city.name}</Text>
                    <CategoryBadges categoryIds={route.categoryIds} />
                    <Text variant="caption" color="textMuted">{meta}</Text>
                    <Text variant="caption" color="textMuted">{format(copy.addedOn, {
                      date: new Date(entry.addedAt).toLocaleString(locale === 'pl' ? 'pl-PL' : 'en-GB', {
                        year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
                      }),
                    })}</Text>
                  </Pressable>
                  <IconButton variant="outline" icon={collection === 'history' ? 'trash-outline' : 'bookmark'} accessibilityLabel={`${copy.remove}: ${route.title}`}
                    onPress={() => { remove.reset(); setDeleting(entry); }} disabled={remove.isPending} />
                </View>
              );
            })}
          </View>
        )}
      </View>
      <ActionDialog visible={deleting !== null} title={copy.deleteTitle}
        body={format(copy.deleteBody, { title: deleting?.route.title ?? '' })} onClose={close}>
        {remove.error ? <Text color="danger" accessibilityRole="alert">{t.collections.writeError}</Text> : null}
        <Button label={remove.isPending ? t.collections.removing : copy.remove} disabled={remove.isPending}
          onPress={() => { if (deleting) remove.mutate({ collection, id: deleting.id }, { onSuccess: () => setDeleting(null) }); }} />
        <Button label={t.common.cancel} variant="outline" disabled={remove.isPending} onPress={close} />
      </ActionDialog>
    </Page>
  );
}
