import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@/src/theme/useAppTheme';

interface BatteryOptimizationCardProps {
  onDismiss: () => void;
}

export function BatteryOptimizationCard({ onDismiss }: BatteryOptimizationCardProps) {
  const theme = useAppTheme();

  if (Platform.OS !== 'android') return null;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.warningSoft, borderColor: theme.warning },
      ]}
    >
      <View style={styles.header}>
        <Ionicons name="battery-charging-outline" size={20} color={theme.warning} />
        <Text style={[styles.title, { color: theme.text }]}>
          Keep EMI reminders reliable
        </Text>
      </View>
      <Text style={[styles.body, { color: theme.textSecondary }]}>
        On Xiaomi, Oppo, Vivo, and Samsung devices, battery saver can delay scheduled alarms.
        Set EMI Reminder to "No restrictions" in app battery settings.
      </Text>
      <View style={styles.actions}>
        <Pressable
          onPress={() => Linking.openSettings()}
          style={[styles.settingsBtn, { backgroundColor: theme.warning }]}
          accessibilityRole="button"
        >
          <Text style={styles.settingsBtnText}>Open App Settings</Text>
        </Pressable>
        <Pressable onPress={onDismiss} style={styles.dismissBtn} accessibilityRole="button">
          <Text style={[styles.dismissText, { color: theme.textSecondary }]}>Got it</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
  },
  body: {
    fontSize: 13,
    lineHeight: 19,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 4,
  },
  settingsBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  settingsBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  dismissBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  dismissText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
