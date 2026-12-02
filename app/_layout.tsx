import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import 'react-native-reanimated';

import { requestNotificationPermissions } from '@/src/notifications/scheduler';
import { useAppStore } from '@/src/store/useAppStore';

export {
  ErrorBoundary,
} from 'expo-router';

export const unstable_settings = {
  anchor: '(tabs)',
};

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
  });
  const initialized = useAppStore((s) => s.initialized);
  const loadFromDb = useAppStore((s) => s.loadFromDb);
  const refreshNotifications = useAppStore((s) => s.refreshNotifications);
  const appStateRef = useRef<string>(AppState.currentState ?? 'active');

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    (async () => {
      try {
        await loadFromDb();
      } catch (err) {
        console.error('Failed to load database:', err);
      }
      try {
        await requestNotificationPermissions();
        await refreshNotifications();
      } catch (err) {
        console.warn('Notification setup failed:', err);
      }
    })();
  }, [loadFromDb, refreshNotifications]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (appStateRef.current.match(/inactive|background/) && nextState === 'active') {
        refreshNotifications();
      }
      appStateRef.current = nextState;
    });
    return () => sub.remove();
  }, [refreshNotifications]);

  useEffect(() => {
    if (fontsLoaded && initialized) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, initialized]);

  if (!fontsLoaded || !initialized) {
    return null;
  }

  return <RootLayoutNav />;
}

const BlackTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: '#000000',
    card: '#0F0F12',
    border: '#26262C',
  },
};

function RootLayoutNav() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#000000' }}>
      <ThemeProvider value={BlackTheme}>
        <StatusBar style="light" />
        <Stack>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen
            name="import"
            options={{
              presentation: 'modal',
              title: 'Import Schedule',
              headerShown: false,
            }}
          />
        </Stack>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
