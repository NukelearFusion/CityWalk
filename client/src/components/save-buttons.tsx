import { View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useAccount, useFavoriteIds, useToggleFavorite } from '@/api/account';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';

const SIGN_IN = '/auth/sign-in' as Href;

/** Bookmark toggle under a ready-made route's title. */
export function FavoriteButton({ routeId }: { routeId: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const account = useAccount();
  const ids = useFavoriteIds(Boolean(account.data));
  const toggle = useToggleFavorite();

  if (!account.data) {
    return (
      <View style={{ flexDirection: 'row' }}>
        <Button
          label={t.saved.signInToSave}
          variant="outline"
          icon="bookmark-outline"
          onPress={() => router.push(SIGN_IN)}
        />
      </View>
    );
  }

  const saved = (ids.data ?? []).includes(routeId);

  return (
    <View style={{ flexDirection: 'row' }}>
      <Button
        label={saved ? t.saved.unfavorite : t.saved.favorite}
        variant="outline"
        icon={saved ? 'bookmark' : 'bookmark-outline'}
        onPress={() => toggle.mutate({ routeId, saved: !saved })}
      />
    </View>
  );
}
