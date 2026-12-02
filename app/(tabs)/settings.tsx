import Ionicons from '@expo/vector-icons/Ionicons';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import { BackupPayload, exportBackupData } from '@/src/db/queries';
import {
  getNotificationPermissionStatus,
  requestNotificationPermissions,
} from '@/src/notifications/scheduler';
import { getPersonalApiKey, setPersonalApiKey } from '@/src/pdf/smartImport';
import { useAppStore } from '@/src/store/useAppStore';
import { useAppTheme } from '@/src/theme/useAppTheme';

const TIMING_OPTIONS = [
  { label: '3 days', days: 3 },
  { label: '2 days', days: 2 },
  { label: '1 day', days: 1 },
  { label: 'Same day', days: 0 },
];

export default function SettingsScreen() {
  const theme = useAppTheme();
  const router = useRouter();
  const {
    settings,
    installments,
    scheduledCount,
    updateAppSettings,
    restoreFromBackup,
    wipeAllData,
    refreshNotifications,
  } = useAppStore();

  const [permStatus, setPermStatus] = useState<'granted' | 'denied' | 'undetermined'>('undetermined');
  const [timeModalOpen, setTimeModalOpen] = useState(false);
  const [hourInput, setHourInput] = useState(9);
  const [minuteInput, setMinuteInput] = useState(0);
  const [apiKeyModalOpen, setApiKeyModalOpen] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [hasPersonalKey, setHasPersonalKey] = useState(false);

  const checkHealth = useCallback(async () => {
    const [status, key] = await Promise.all([
      getNotificationPermissionStatus(),
      getPersonalApiKey(),
    ]);
    setPermStatus(status);
    setHasPersonalKey(Boolean(key));
  }, []);

  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  const toggleDayOffset = async (days: number) => {
    const current = settings.remind_days_before;
    const exists = current.includes(days);
    const next = exists ? current.filter((d) => d !== days) : [...current, days];
    await updateAppSettings({ remind_days_before: next });
  };

  const openTimePicker = () => {
    const [hh, mm] = settings.remind_time.split(':').map((n) => Number.parseInt(n, 10));
    setHourInput(Number.isFinite(hh) ? hh : 9);
    setMinuteInput(Number.isFinite(mm) ? mm : 0);
    setTimeModalOpen(true);
  };

  const saveReminderTime = async () => {
    const hh = String(hourInput).padStart(2, '0');
    const mm = String(minuteInput).padStart(2, '0');
    setTimeModalOpen(false);
    await updateAppSettings({ remind_time: `${hh}:${mm}` });
  };

  const handleExportBackup = async () => {
    try {
      const payload = await exportBackupData();
      const file = new File(Paths.cache, 'emi-reminder-backup.json');
      file.write(JSON.stringify(payload, null, 2));
      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        Alert.alert('Sharing unavailable', 'Unable to open the share sheet on this device.');
        return;
      }
      await Sharing.shareAsync(file.uri, {
        mimeType: 'application/json',
        dialogTitle: 'Export EMI Reminder Backup',
      });
    } catch (err) {
      Alert.alert('Export failed', err instanceof Error ? err.message : 'Unable to export backup.');
    }
  };

  const handleImportBackup = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/json', 'text/plain', '*/*'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (res.canceled || !res.assets || res.assets.length === 0) return;
      const text = await new File(res.assets[0].uri).text();
      const parsed = JSON.parse(text) as BackupPayload;
      if (parsed.version !== 1 || !Array.isArray(parsed.installments)) {
        Alert.alert('Invalid backup', 'This file is not a valid EMI Reminder backup.');
        return;
      }
      const count = await restoreFromBackup(parsed);
      Alert.alert(
        'Backup restored',
        `Restored ${parsed.installments.length} installments and scheduled ${count} reminders.`
      );
    } catch (err) {
      Alert.alert('Restore failed', err instanceof Error ? err.message : 'Unable to restore backup.');
    }
  };

  const handleDeleteAll = () => {
    Alert.alert(
      'Delete all data?',
      'This will remove your imported loan schedule and cancel all scheduled reminders. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await wipeAllData();
          },
        },
      ]
    );
  };

  const handleNotificationHealthPress = async () => {
    if (permStatus !== 'granted') {
      const granted = await requestNotificationPermissions();
      await checkHealth();
      if (granted) {
        await refreshNotifications();
      } else {
        Linking.openSettings();
      }
    } else if (Platform.OS === 'android') {
      Alert.alert(
        'Notification health',
        `Permission: Granted\nScheduled reminders: ${scheduledCount}\n\nIf reminders are delayed on Xiaomi, Oppo, Vivo, or Samsung, open App Settings and set battery to Unrestricted.`,
        [
          { text: 'OK', style: 'cancel' },
          { text: 'App Settings', onPress: () => Linking.openSettings() },
        ]
      );
    } else {
      Alert.alert(
        'Notification health',
        `Permission: Granted\nScheduled reminders: ${scheduledCount} (rolling 30-due window)`
      );
    }
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: theme.background }]}
      contentContainerStyle={styles.content}
    >
      {/* Reminders Section */}
      <Text style={[styles.sectionHeader, { color: theme.textMuted }]}>REMINDERS</Text>
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Text style={[styles.rowTitle, { color: theme.text }]}>Remind me before due date</Text>
        <View style={styles.chipGrid}>
          {TIMING_OPTIONS.map((opt) => {
            const active = settings.remind_days_before.includes(opt.days);
            return (
              <Pressable
                key={opt.days}
                onPress={() => toggleDayOffset(opt.days)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? theme.primary : theme.surfaceSecondary,
                  },
                ]}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: active }}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: active ? theme.primaryText : theme.textSecondary },
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={[styles.divider, { backgroundColor: theme.border }]} />

        <Pressable onPress={openTimePicker} style={styles.settingRow} accessibilityRole="button">
          <View>
            <Text style={[styles.rowTitle, { color: theme.text }]}>Reminder time</Text>
            <Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>
              Daily time for scheduled alerts
            </Text>
          </View>
          <View style={[styles.timeBadge, { backgroundColor: theme.primarySoft }]}>
            <Text style={[styles.timeBadgeText, { color: theme.primary }]}>
              {settings.remind_time}
            </Text>
          </View>
        </Pressable>

        <View style={[styles.divider, { backgroundColor: theme.border }]} />

        <Pressable
          onPress={handleNotificationHealthPress}
          style={styles.settingRow}
          accessibilityRole="button"
        >
          <View style={styles.rowTextWrap}>
            <Text style={[styles.rowTitle, { color: theme.text }]}>Notification health check</Text>
            <Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>
              {permStatus === 'granted'
                ? `Active · ${scheduledCount} alerts queued`
                : 'Permission required — tap to enable'}
            </Text>
          </View>
          <Ionicons
            name={permStatus === 'granted' ? 'checkmark-circle' : 'alert-circle'}
            size={22}
            color={permStatus === 'granted' ? theme.success : theme.warning}
          />
        </Pressable>
      </View>

      {/* Security Section */}
      <Text style={[styles.sectionHeader, { color: theme.textMuted }]}>PRIVACY & SECURITY</Text>
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={styles.settingRow}>
          <View style={styles.rowTextWrap}>
            <Text style={[styles.rowTitle, { color: theme.text }]}>Smart import (optional)</Text>
            <Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>
              Off by default. Uses INTERNET permission only when you tap Send on the Smart import
              preview to classify column headers using up to 5 scrambled sample rows.
            </Text>
          </View>
          <Switch
            value={settings.smart_import_enabled}
            onValueChange={(val) => updateAppSettings({ smart_import_enabled: val })}
            trackColor={{ false: theme.border, true: theme.primary }}
          />
        </View>

        {settings.smart_import_enabled && (
          <>
            <View style={[styles.divider, { backgroundColor: theme.border }]} />
            <Pressable
              onPress={async () => {
                const existing = await getPersonalApiKey();
                setApiKeyInput(existing ?? '');
                setApiKeyModalOpen(true);
              }}
              style={styles.settingRow}
              accessibilityRole="button"
            >
              <View style={styles.rowTextWrap}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>
                  Personal API key (optional)
                </Text>
                <Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>
                  {hasPersonalKey
                    ? 'Stored securely on device via SecureStore'
                    : 'Use your own Gemini API key instead of the proxy'}
                </Text>
              </View>
              <Ionicons name="key-outline" size={20} color={theme.textMuted} />
            </Pressable>
          </>
        )}
      </View>

      {/* Data & Backup Section */}
      <Text style={[styles.sectionHeader, { color: theme.textMuted }]}>SCHEDULE & BACKUP</Text>
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Pressable
          onPress={() => router.push('/import')}
          style={styles.settingRow}
          accessibilityRole="button"
        >
          <View style={styles.rowTextWrap}>
            <Text style={[styles.rowTitle, { color: theme.text }]}>
              {installments.length > 0 ? 'Re-import PDF schedule' : 'Import PDF schedule'}
            </Text>
            <Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>
              Read on-device without uploading
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={theme.textMuted} />
        </Pressable>

        <View style={[styles.divider, { backgroundColor: theme.border }]} />

        <Pressable
          onPress={handleExportBackup}
          style={styles.settingRow}
          accessibilityRole="button"
        >
          <View style={styles.rowTextWrap}>
            <Text style={[styles.rowTitle, { color: theme.text }]}>Export backup (JSON)</Text>
            <Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>
              Save your schedule and paid status
            </Text>
          </View>
          <Ionicons name="share-outline" size={20} color={theme.primary} />
        </Pressable>

        <View style={[styles.divider, { backgroundColor: theme.border }]} />

        <Pressable
          onPress={handleImportBackup}
          style={styles.settingRow}
          accessibilityRole="button"
        >
          <View style={styles.rowTextWrap}>
            <Text style={[styles.rowTitle, { color: theme.text }]}>Import backup</Text>
            <Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>
              Restore from a JSON backup file
            </Text>
          </View>
          <Ionicons name="download-outline" size={20} color={theme.primary} />
        </Pressable>

        <View style={[styles.divider, { backgroundColor: theme.border }]} />

        <Pressable
          onPress={handleDeleteAll}
          style={styles.settingRow}
          accessibilityRole="button"
        >
          <View style={styles.rowTextWrap}>
            <Text style={[styles.rowTitle, { color: theme.danger }]}>Delete all data</Text>
            <Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>
              Clear schedule and cancel all reminders
            </Text>
          </View>
          <Ionicons name="trash-outline" size={20} color={theme.danger} />
        </Pressable>
      </View>

      {/* Time Picker Modal */}
      <Modal
        visible={timeModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setTimeModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.surface }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>Reminder Time</Text>
            <View style={styles.timePickerRow}>
              <View style={styles.stepperCol}>
                <Pressable
                  onPress={() => setHourInput((h) => (h + 1) % 24)}
                  style={[styles.stepBtn, { backgroundColor: theme.surfaceSecondary }]}
                >
                  <Ionicons name="chevron-up" size={22} color={theme.text} />
                </Pressable>
                <Text style={[styles.timeDigit, { color: theme.text }]}>
                  {String(hourInput).padStart(2, '0')}
                </Text>
                <Pressable
                  onPress={() => setHourInput((h) => (h + 23) % 24)}
                  style={[styles.stepBtn, { backgroundColor: theme.surfaceSecondary }]}
                >
                  <Ionicons name="chevron-down" size={22} color={theme.text} />
                </Pressable>
              </View>

              <Text style={[styles.timeColon, { color: theme.text }]}>:</Text>

              <View style={styles.stepperCol}>
                <Pressable
                  onPress={() => setMinuteInput((m) => (m + 15) % 60)}
                  style={[styles.stepBtn, { backgroundColor: theme.surfaceSecondary }]}
                >
                  <Ionicons name="chevron-up" size={22} color={theme.text} />
                </Pressable>
                <Text style={[styles.timeDigit, { color: theme.text }]}>
                  {String(minuteInput).padStart(2, '0')}
                </Text>
                <Pressable
                  onPress={() => setMinuteInput((m) => (m + 45) % 60)}
                  style={[styles.stepBtn, { backgroundColor: theme.surfaceSecondary }]}
                >
                  <Ionicons name="chevron-down" size={22} color={theme.text} />
                </Pressable>
              </View>
            </View>

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setTimeModalOpen(false)}
                style={[styles.modalBtn, { borderColor: theme.border, borderWidth: 1 }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.text }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={saveReminderTime}
                style={[styles.modalBtn, { backgroundColor: theme.primary }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.primaryText }]}>Save</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Personal API Key Modal */}
      <Modal
        visible={apiKeyModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setApiKeyModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.surface }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>Personal API Key</Text>
            <Text style={[styles.rowSubtitle, { color: theme.textSecondary }]}>
              Stored encrypted in device SecureStore. Leave blank to clear and use the default
              proxy.
            </Text>
            <TextInput
              value={apiKeyInput}
              onChangeText={setApiKeyInput}
              placeholder="Paste Gemini API key"
              placeholderTextColor={theme.textMuted}
              secureTextEntry
              autoCapitalize="none"
              style={{
                borderWidth: 1,
                borderColor: theme.border,
                borderRadius: 10,
                paddingHorizontal: 12,
                paddingVertical: 10,
                color: theme.text,
              }}
            />
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setApiKeyModalOpen(false)}
                style={[styles.modalBtn, { borderColor: theme.border, borderWidth: 1 }]}
              >
                <Text style={{ color: theme.text, fontWeight: '600' }}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  await setPersonalApiKey(apiKeyInput);
                  setHasPersonalKey(apiKeyInput.trim().length > 0);
                  setApiKeyModalOpen(false);
                }}
                style={[styles.modalBtn, { backgroundColor: theme.primary }]}
              >
                <Text style={{ color: theme.primaryText, fontWeight: '600' }}>Save</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 10, paddingBottom: 104 },
  sectionHeader: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginTop: 8,
    marginLeft: 4,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 14,
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  chipText: { fontSize: 13, fontWeight: '600' },
  divider: { height: 1 },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  rowTextWrap: { flex: 1 },
  rowTitle: { fontSize: 15, fontWeight: '600' },
  rowSubtitle: { fontSize: 13, marginTop: 2 },
  timeBadge: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 10,
  },
  timeBadgeText: {
    fontSize: 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 28,
  },
  modalCard: {
    borderRadius: 16,
    padding: 20,
    gap: 18,
  },
  modalTitle: { fontSize: 18, fontWeight: '700', textAlign: 'center' },
  timePickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  stepperCol: { alignItems: 'center', gap: 8 },
  stepBtn: {
    width: 48,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeDigit: {
    fontSize: 32,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  timeColon: { fontSize: 32, fontWeight: '800' },
  modalActions: { flexDirection: 'row', gap: 12 },
  modalBtn: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  modalBtnText: { fontSize: 15, fontWeight: '600' },
});
