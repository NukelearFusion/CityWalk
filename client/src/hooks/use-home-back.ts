import { useCallback } from 'react';
import { BackHandler } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { navigateToRoot } from '@/lib/navigation';

/** Generated results never send Android Back through a completed wizard. */
export function useHomeBack() {
  useFocusEffect(useCallback(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      navigateToRoot();
      return true;
    });
    return () => subscription.remove();
  }, []));
}
