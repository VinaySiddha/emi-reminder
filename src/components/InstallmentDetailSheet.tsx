import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { Installment } from '@/src/db/types';
import { useAppTheme } from '@/src/theme/useAppTheme';
import { formatFullDate } from '@/src/utils/dates';
import { formatINR } from '@/src/utils/format';
import { TypeChip } from './TypeChip';

interface InstallmentDetailSheetProps {
  item: Installment | null;
  onClose: () => void;
  onTogglePaid: (item: Installment) => void;
}

export function InstallmentDetailSheet({
  item,
  onClose,
  onTogglePaid,
}: InstallmentDetailSheetProps) {
  const theme = useAppTheme();

  if (!item) return null;

  const details = [
    { label: 'Installment No.', value: `#${item.instl_no}` },
    { label: 'Due Date', value: formatFullDate(item.due_date) },
    { label: 'Opening Principal', value: formatINR(item.opening_principal) },
    { label: 'Principal Component', value: formatINR(item.principal) },
    { label: 'Interest Component', value: formatINR(item.interest) },
    { label: 'Closing Principal', value: formatINR(item.closing_principal) },
    {
      label: 'Interest Rate',
      value: item.rate !== null ? `${item.rate.toFixed(2)}% p.a.` : '—',
    },
    { label: 'Installment Type', value: item.instl_type },
  ];

  return (
    <Modal visible={Boolean(item)} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[styles.sheet, { backgroundColor: theme.surface }]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={[styles.handle, { backgroundColor: theme.border }]} />

          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Text style={[styles.amount, { color: theme.text }]}>
                {formatINR(item.total_amt_due)}
              </Text>
              <TypeChip kind={item.kind} />
            </View>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close details"
            >
              <Ionicons name="close" size={24} color={theme.textMuted} />
            </Pressable>
          </View>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          <View style={styles.grid}>
            {details.map((row) => (
              <View key={row.label} style={styles.detailRow}>
                <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>
                  {row.label}
                </Text>
                <Text style={[styles.detailValue, { color: theme.text }]}>{row.value}</Text>
              </View>
            ))}
          </View>

          <Pressable
            onPress={() => {
              onTogglePaid(item);
              onClose();
            }}
            style={[
              styles.toggleBtn,
              {
                backgroundColor: item.paid ? theme.surfaceSecondary : theme.primary,
              },
            ]}
            accessibilityRole="button"
          >
            <Ionicons
              name={item.paid ? 'close-circle-outline' : 'checkmark-circle-outline'}
              size={20}
              color={item.paid ? theme.text : theme.primaryText}
            />
            <Text
              style={[
                styles.toggleBtnText,
                { color: item.paid ? theme.text : theme.primaryText },
              ]}
            >
              {item.paid ? 'Mark as unpaid' : 'Mark as paid'}
            </Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 32,
    gap: 14,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 4,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  headerLeft: { gap: 8 },
  amount: {
    fontSize: 28,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  divider: { height: 1 },
  grid: { gap: 10 },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  detailLabel: { fontSize: 14 },
  detailValue: {
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  toggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
    borderRadius: 12,
    marginTop: 6,
  },
  toggleBtnText: { fontSize: 15, fontWeight: '700' },
});
