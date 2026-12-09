import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useSavedRoutes, useSaveRoute } from '@/api/saved-routes';
import { ActionDialog } from '@/components/ui/action-dialog';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { Text } from '@/components/ui/text';
import { useI18n } from '@/i18n';
import { routeIdentity, type ViewableRoute } from '@/lib/saved-routes';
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
  const [dialog, setDialog] = useState<'closed' | 'menu' | 'regenerate'>('closed');
  const saved = useSavedRoutes();
  const save = useSaveRoute();
  const identity = useMemo(() => routeIdentity(route), [route]);
  const alreadySaved = (saved.data ?? []).some((item) => routeIdentity(item.route) === identity);
  const close = () => { if (!save.isPending) { setDialog('closed'); save.reset(); } };

  return (
    <>
      <IconButton icon="ellipsis-horizontal" accessibilityLabel={t.route.actions} disabled={busy}
        onPress={() => { save.reset(); setDialog('menu'); }} />
      <ActionDialog visible={dialog !== 'closed'}
        title={dialog === 'regenerate' ? t.plan.regenerateTitle : t.route.actions}
        body={dialog === 'regenerate' ? t.plan.regenerateBody : undefined} onClose={close}>
        {dialog === 'regenerate' ? (
          <View style={{ gap: theme.spacing.md }}>
            <Button label={t.plan.confirmRegenerate} disabled={busy} onPress={() => {
              setDialog('closed');
              // This is the only regeneration entry point, after explicit confirmation.
              void onRegenerate?.();
            }} />
            <Button label={t.common.cancel} variant="outline" onPress={close} />
          </View>
        ) : (
          <>
            <Button label={save.isPending ? t.saved.saving : alreadySaved ? t.saved.savedDone : t.saved.save}
              icon={alreadySaved ? 'checkmark' : 'bookmark-outline'} disabled={busy || save.isPending || saved.isPending || saved.isError || alreadySaved}
              onPress={() => save.mutate({ route, request })} />
            {onRegenerate ? <Button label={t.plan.regenerate} icon="refresh" variant="outline"
              disabled={busy || save.isPending} onPress={() => setDialog('regenerate')} /> : null}
            {alreadySaved ? <Text color="success" variant="caption" accessibilityRole="status">{t.saved.savedHere}</Text> : null}
            {save.error ? <Text color="danger" variant="caption" accessibilityRole="alert">{t.saved.writeError}</Text> : null}
            {saved.error ? <>
              <Text color="danger" variant="caption" accessibilityRole="alert">{t.saved.readError}</Text>
              <Button label={t.common.retry} variant="outline" onPress={() => void saved.refetch()} />
            </> : null}
            <Button label={t.common.close} variant="outline" disabled={save.isPending} onPress={close} />
          </>
        )}
      </ActionDialog>
    </>
  );
}
