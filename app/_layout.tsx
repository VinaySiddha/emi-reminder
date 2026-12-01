import Ionicons from '@expo/vector-icons/Ionicons';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { useFonts } from 'expo-font';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import 'react-native-reanimated';

import { useColorScheme } from '@/components/useColorScheme';
import { requestNotificationPermissions } from '@/src/notifications/scheduler';
import { useAppStore } from '@/src/store/useAppStore';
import { useAppTheme } from '@/src/theme/useAppTheme';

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
  const biometricLock = useAppStore((s) => s.settings.biometric_lock);
  const loadFromDb = useAppStore((s) => s.loadFromDb);
  const refreshNotifications = useAppStore((s) => s.refreshNotifications);
  const appStateRef = useRef<string>(AppState.currentState ?? 'active');
  const [unlocked, setUnlocked] = useState(false);

  const authenticate = useCallback(async () => {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Unlock EMI Reminder',
    });
    if (result.success) {
      setUnlocked(true);
    }
  }, []);

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    (async () => {
      await loadFromDb();
      await requestNotificationPermissions();
      await refreshNotifications();
    })();
  }, [loadFromDb, refreshNotifications]);

  useEffect(() => {
    if (initialized && biometricLock && !unlocked) {
      authenticate();
    } else if (initialized && !biometricLock) {
      setUnlocked(true);
    }
  }, [initialized, biometricLock, unlocked, authenticate]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (appStateRef.current.match(/inactive|background/) && nextState === 'active') {
        refreshNotifications();
        if (useAppStore.getState().settings.biometric_lock) {
          setUnlocked(false);
        }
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

  if (biometricLock && !unlocked) {
    return <BiometricLockScreen onUnlock={authenticate} />;
  }

  return <RootLayoutNav />;
}

function BiometricLockScreen({ onUnlock }: { onUnlock: () => void }) {
  const theme = useAppTheme();

  return (
    <View style={[styles.lockContainer, { backgroundColor: theme.background }]}>
      <View style={[styles.lockBadge, { backgroundColor: theme.primarySoft }]}>
        <Ionicons name="lock-closed" size={36} color={theme.primary} />
      </View>
      <Text style={[styles.lockTitle, { color: theme.text }]}>EMI Reminder Locked</Text>
      <Text style={[styles.lockSubtitle, { color: theme.textSecondary }]}>
        Authenticate to view your repayment schedule
      </Text>
      <Pressable
        onPress={onUnlock}
        style={[styles.unlockBtn, { backgroundColor: theme.primary }]}
        accessibilityRole="button"
      >
        <Text style={[styles.unlockBtnText, { color: theme.primaryText }]}>Unlock</Text>
      </Pressable>
    </View>
  );
}

function RootLayoutNav() {
  const colorScheme = useColorScheme();

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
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

const styles = StyleSheet.create({
  lockContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 12,
  },
  lockBadge: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  lockTitle: { fontSize: 22, fontWeight: '700' },
  lockSubtitle: { fontSize: 15, textAlign: 'center' },
  unlockBtn: {
    paddingHorizontal: 32,
    paddingVertical: 14,
    borderRadius: 12,
    marginTop: 8,
  },
  unlockBtnText: { fontSize: 16, fontWeight: '700' },
});
