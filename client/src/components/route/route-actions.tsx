import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useBookmarkRoute, useRemoveRouteReference, useRouteLibrary } from '@/api/route-library';
import { retryRouteSession } from '@/api/transport';
import { ActionDialog } from '@/components/ui/action-dialog';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { Text } from '@/components/ui/text';
import { useRouteSession } from '@/hooks/use-route-session';
import { useI18n } from '@/i18n';
import { routeEntries } from '@/lib/route-library';
import { routeIdentity, type ViewableRoute } from '@/lib/route-snapshot';
import { useTheme } from '@/theme';
import type { GenerateRouteRequest } from '@/types/api';

export function RouteActions({ route, request = null, onRegenerate, busy = false }: {
  route: ViewableRoute;
  request?: GenerateRouteRequest | null;
  onRegenerate?: () => Promise<boolean>;
  busy?: boolean;
}) {
  const { t } = useI18n();
  const theme = useTheme();
  const session = useRouteSession();
  const [dialog, setDialog] = useState<'closed' | 'menu' | 'regenerate'>('closed');
  const library = useRouteLibrary();
  const save = useBookmarkRoute();
  const remove = useRemoveRouteReference();
  const identity = useMemo(() => routeIdentity(route), [route]);
  const bookmark = library.data ? routeEntries(library.data, 'bookmarks').find((item) => routeIdentity(item.route) === identity) : undefined;
  const mutating = save.isPending || remove.isPending;
  const blocked = busy || mutating || !session.scope || library.isPending || library.isError;
  const close = () => { if (!mutating) { setDialog('closed'); save.reset(); remove.reset(); } };
  const toggleBookmark = () => {
    if (blocked) return;
    save.reset(); remove.reset();
    if (bookmark) remove.mutate({ collection: 'bookmarks', id: bookmark.id }, { onError: () => setDialog('menu') });
    else save.mutate({ route, request }, { onError: () => setDialog('menu') });
  };

  return (
    <>
      <View style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
        <IconButton icon={bookmark ? 'bookmark' : 'bookmark-outline'} disabled={blocked}
          accessibilityLabel={bookmark ? t.saved.remove : t.saved.save} onPress={toggleBookmark} />
        <IconButton icon="ellipsis-horizontal" accessibilityLabel={t.route.actions} disabled={busy}
          onPress={() => { save.reset(); remove.reset(); setDialog('menu'); }} />
      </View>
      <ActionDialog visible={dialog !== 'closed'}
        title={dialog === 'regenerate' ? t.plan.regenerateTitle : t.route.actions}
        body={dialog === 'regenerate' ? t.plan.regenerateBody : undefined} onClose={close}>
        {dialog === 'regenerate' ? (
          <View style={{ gap: theme.spacing.md }}>
            <Button label={t.plan.confirmRegenerate} disabled={busy} onPress={() => {
              setDialog('closed');
              void onRegenerate?.();
            }} />
            <Button label={t.common.cancel} variant="outline" onPress={close} />
          </View>
        ) : (
          <>
            <Button label={mutating ? (remove.isPending ? t.collections.removing : t.saved.saving) : bookmark ? t.saved.remove : t.saved.save}
              icon={bookmark ? 'bookmark' : 'bookmark-outline'} disabled={blocked} onPress={toggleBookmark} />
            {onRegenerate ? <Button label={t.plan.regenerate} icon="refresh" variant="outline"
              disabled={busy || mutating} onPress={() => setDialog('regenerate')} /> : null}
            {library.data ? <Text color={bookmark ? 'success' : 'textMuted'} variant="caption" accessibilityRole="status">
              {bookmark ? t.saved.savedHere : t.saved.notSaved}
            </Text> : null}
            {save.error || remove.error ? <Text color="danger" variant="caption" accessibilityRole="alert">{t.collections.writeError}</Text> : null}
            {library.error || session.status === 'error' ? <>
              <Text color="danger" variant="caption" accessibilityRole="alert">{session.status === 'error' ? t.collections.identityError : t.collections.readError}</Text>
              <Button label={t.common.retry} variant="outline" onPress={() => {
                if (session.status === 'error') void retryRouteSession(); else void library.refetch();
              }} />
            </> : null}
            <Button label={t.common.close} variant="outline" disabled={mutating} onPress={close} />
          </>
        )}
      </ActionDialog>
    </>
  );
}
