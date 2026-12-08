import { useRouter, type Href } from 'expo-router';
import { useAccount, useFavoriteIds, useToggleFavorite } from '@/api/account';
import { IconButton } from '@/components/ui/icon-button';
import { useI18n } from '@/i18n';

const SIGN_IN = '/auth/sign-in' as Href;

/**
 * Bookmark square in a route's top bar. Saving needs an account, so without
 * one it leads to sign-in; with one it toggles a ready-made route's favourite.
 */
export function SaveIconButton({ routeId }: { routeId?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const account = useAccount();
  const ids = useFavoriteIds(Boolean(account.data) && !!routeId);
  const toggle = useToggleFavorite();

  if (!account.data || !routeId) {
    return (
      <IconButton
        icon="bookmark-outline"
        accessibilityLabel={account.data ? t.trasa.save : t.saved.signInToSave}
        onPress={() => router.push(SIGN_IN)}
      />
    );
  }

  const saved = (ids.data ?? []).includes(routeId);

  return (
    <IconButton
      icon={saved ? 'bookmark' : 'bookmark-outline'}
      accessibilityLabel={saved ? t.saved.unfavorite : t.saved.favorite}
      onPress={() => toggle.mutate({ routeId, saved: !saved })}
    />
  );
}
