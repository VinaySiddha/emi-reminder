import React from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { RedactedTablePayload } from '@/src/pdf/redact';
import { useAppTheme } from '@/src/theme/useAppTheme';

interface SmartImportConsentModalProps {
  visible: boolean;
  payload: RedactedTablePayload | null;
  loading: boolean;
  onCancel: () => void;
  onSend: () => void;
}

export function SmartImportConsentModal({
  visible,
  payload,
  loading,
  onCancel,
  onSend,
}: SmartImportConsentModalProps) {
  const theme = useAppTheme();
  const payloadText = payload ? JSON.stringify(payload, null, 2) : '';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: theme.surface }]}>
          <Text style={[styles.title, { color: theme.text }]}>What will be sent</Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            Smart import uses the INTERNET permission only for this request. Header metadata (name,
            agreement number, branch) is dropped, and all digits in up to 5 sample rows are
            scrambled. Nothing is sent until you tap Send.
          </Text>

          <ScrollView
            style={[styles.payloadBox, { backgroundColor: theme.surfaceSecondary, borderColor: theme.border }]}
          >
            <Text style={[styles.payloadText, { color: theme.text }]}>{payloadText}</Text>
          </ScrollView>

          <View style={styles.actions}>
            <Pressable
              onPress={onCancel}
              disabled={loading}
              style={[styles.btn, styles.secondaryBtn, { borderColor: theme.border }]}
              accessibilityRole="button"
            >
              <Text style={[styles.btnText, { color: theme.text }]}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={onSend}
              disabled={loading}
              style={[styles.btn, { backgroundColor: theme.primary }]}
              accessibilityRole="button"
            >
              {loading ? (
                <ActivityIndicator color={theme.primaryText} />
              ) : (
                <Text style={[styles.btnText, { color: theme.primaryText }]}>Send</Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    borderRadius: 16,
    padding: 18,
    maxHeight: '85%',
  },
  title: { fontSize: 18, fontWeight: '700', marginBottom: 6 },
  subtitle: { fontSize: 13, lineHeight: 19, marginBottom: 12 },
  payloadBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    maxHeight: 240,
    marginBottom: 14,
  },
  payloadText: {
    fontFamily: 'monospace',
    fontSize: 11,
    lineHeight: 16,
  },
  actions: { flexDirection: 'row', gap: 10 },
  btn: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryBtn: { borderWidth: 1 },
  btnText: { fontSize: 15, fontWeight: '600' },
});
