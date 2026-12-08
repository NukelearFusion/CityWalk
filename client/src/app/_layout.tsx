import { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useFonts } from 'expo-font';
import {
  Onest_400Regular,
  Onest_500Medium,
  Onest_600SemiBold,
  Onest_700Bold,
} from '@expo-google-fonts/onest';
import { GlobalStyles } from '@/components/layout/global-styles';
import { HeaderScrollProvider } from '@/components/layout/header-scroll';
import { CityProvider } from '@/context/city';
import { PlanProvider } from '@/context/plan';
import { I18nProvider } from '@/i18n';
import { layout, useTheme } from '@/theme';

// Text set before the fonts arrive would flash in the system face and then jump.
void SplashScreen.preventAutoHideAsync();

/** Screens whose design draws its own top bar instead of the stack header. */
const OWN_TOP_BAR = { headerShown: false } as const;

/**
 * Screens rendered by the navigator, styled from the design tokens.
 *
 * The app is a phone-width column; on wide web screens it stays 480px wide and
 * centred on the paper background.
 */
function RootNavigator() {
  const theme = useTheme();

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background, alignItems: 'center' }}>
      <StatusBar style="dark" />
      <GlobalStyles />
      <View style={{ flex: 1, width: '100%', maxWidth: layout.maxWidth }}>
      <Stack
        screenOptions={{
          headerShown: true,
          headerStyle: { backgroundColor: theme.colors.background },
          headerTintColor: theme.colors.accent,
          headerTitleStyle: {
            fontFamily: theme.fonts.semibold,
            fontSize: 17,
            color: theme.colors.text,
          },
          headerShadowVisible: false,
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: theme.colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="city/[slug]" options={{ title: '' }} />
        <Stack.Screen name="route/[routeId]/index" options={OWN_TOP_BAR} />
        <Stack.Screen name="route/[routeId]/map" options={{ headerShown: false }} />
        <Stack.Screen name="route/[routeId]/stop/[position]" options={{ headerShown: false }} />
        <Stack.Screen name="place/[placeId]" options={{ headerShown: false }} />
        <Stack.Screen name="plan/city" options={OWN_TOP_BAR} />
        <Stack.Screen name="plan/interests" options={OWN_TOP_BAR} />
        <Stack.Screen name="plan/budget" options={OWN_TOP_BAR} />
        <Stack.Screen name="plan/time" options={OWN_TOP_BAR} />
        <Stack.Screen name="plan/route/index" options={OWN_TOP_BAR} />
        <Stack.Screen name="plan/route/map" options={{ headerShown: false }} />
        <Stack.Screen name="plan/route/stop/[position]" options={{ headerShown: false }} />
        <Stack.Screen name="auth/sign-in" options={{ title: '' }} />
        <Stack.Screen name="auth/sign-up" options={{ title: '' }} />
        <Stack.Screen
          name="ai"
          options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
        />
      </Stack>
      </View>
    </View>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Onest_400Regular,
    Onest_500Medium,
    Onest_600SemiBold,
    Onest_700Bold,
  });

  // A font that fails to load must not keep the app behind the splash screen:
  // the system face is an acceptable fallback.
  const ready = fontsLoaded || fontError !== null;

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  const queryClient = useMemo(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Route content changes rarely; a minute of freshness avoids
            // refetching every time the user navigates back to a list.
            staleTime: 60_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      }),
    [],
  );

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <QueryClientProvider client={queryClient}>
        <I18nProvider>
          <CityProvider>
            <PlanProvider>
              <HeaderScrollProvider>
                <SafeAreaProvider>
                  <RootNavigator />
                </SafeAreaProvider>
              </HeaderScrollProvider>
            </PlanProvider>
          </CityProvider>
        </I18nProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
