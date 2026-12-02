import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs, useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/src/theme/useAppTheme';

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];

const TAB_ICONS: Record<string, { active: keyof typeof Ionicons.glyphMap; inactive: keyof typeof Ionicons.glyphMap }> = {
  index: { active: 'home', inactive: 'home-outline' },
  schedule: { active: 'list', inactive: 'list-outline' },
  calendar: { active: 'calendar', inactive: 'calendar-outline' },
  settings: { active: 'settings', inactive: 'settings-outline' },
};

function DockPillTabBar({ state, descriptors }: TabBarProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  return (
    <View
      pointerEvents="box-none"
      style={[styles.dockWrapper, { bottom: Math.max(insets.bottom, 12) }]}
    >
      <View style={[styles.dockPill, { backgroundColor: theme.tabBarBg }]}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const label =
            typeof options.tabBarLabel === 'string'
              ? options.tabBarLabel
              : options.title ?? route.name;
          const isFocused = state.index === index;
          const iconPair = TAB_ICONS[route.name] ?? { active: 'ellipse', inactive: 'ellipse-outline' };

          const onPress = () => {
            if (!isFocused) {
              const path = route.name === 'index' ? '/(tabs)' : `/(tabs)/${route.name}`;
              router.navigate(path as never);
            }
          };

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
              style={[
                styles.dockItem,
                isFocused && styles.dockItemActive,
              ]}
            >
              <Ionicons
                name={isFocused ? iconPair.active : iconPair.inactive}
                size={19}
                color={isFocused ? '#FFFFFF' : theme.textMuted}
              />
              <Text
                numberOfLines={1}
                style={[
                  styles.dockLabel,
                  { color: isFocused ? '#FFFFFF' : theme.textMuted },
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabLayout() {
  const theme = useAppTheme();

  return (
    <Tabs
      tabBar={(props) => <DockPillTabBar {...props} />}
      screenOptions={{
        sceneStyle: {
          backgroundColor: theme.background,
        },
        headerStyle: {
          backgroundColor: theme.background,
        },
        headerTintColor: theme.text,
        headerShadowVisible: false,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', headerShown: false }} />
      <Tabs.Screen name="schedule" options={{ title: 'Schedule' }} />
      <Tabs.Screen name="calendar" options={{ title: 'Calendar' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  dockWrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  dockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    padding: 5,
    width: '100%',
    maxWidth: 420,
    shadowColor: '#000000',
    shadowOpacity: 0.45,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  dockItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 999,
    gap: 2,
  },
  dockItemActive: {
    backgroundColor: 'rgba(37, 99, 235, 0.28)',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.55)',
  },
  dockLabel: {
    fontSize: 10,
    fontWeight: '600',
  },
});
