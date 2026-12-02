import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Installment } from '@/src/db/types';
import { useAppTheme } from '@/src/theme/useAppTheme';
import { daysUntilDue, formatDueCountdown, formatFullDate } from '@/src/utils/dates';
import { formatINR } from '@/src/utils/format';

interface NextDueCardProps {
  installment: Installment;
  onMarkPaid: (installment: Installment) => void;
  onPress?: (installment: Installment) => void;
}

const KIND_LABEL = {
  PRINCIPAL: 'Principal',
  INTEREST: 'Interest',
  MIXED: 'Mixed',
} as const;

export function NextDueCard({ installment, onMarkPaid, onPress }: NextDueCardProps) {
  const theme = useAppTheme();
  const days = daysUntilDue(installment.due_date);

  const accent =
    days < 0 ? theme.danger : days <= 3 ? theme.warning : theme.primary;
  const accentSoft =
    days < 0 ? theme.dangerSoft : days <= 3 ? theme.warningSoft : theme.primarySoft;

  return (
    <Pressable
      onPress={() => onPress?.(installment)}
      style={[
        styles.card,
        {
          backgroundColor: theme.surface,
          borderColor: accent,
        },
      ]}
      accessibilityRole="button"
      accessibilityLabel={`Next due ${formatINR(installment.total_amt_due)} on ${formatFullDate(installment.due_date)}`}
    >
      <View style={styles.topRow}>
        <View style={[styles.eyebrowPill, { backgroundColor: accentSoft }]}>
          <View style={[styles.eyebrowDot, { backgroundColor: accent }]} />
          <Text style={[styles.eyebrow, { color: accent }]}>
            {days < 0 ? 'OVERDUE' : 'NEXT DUE'}
          </Text>
        </View>
        <View style={[styles.badge, { backgroundColor: theme.surfaceSecondary }]}>
          <Text style={[styles.badgeText, { color: theme.text }]}>{formatDueCountdown(days)}</Text>
        </View>
      </View>

      <Text style={[styles.amount, { color: theme.text }]}>
        {formatINR(installment.total_amt_due)}
      </Text>

      <Text style={[styles.meta, { color: theme.textSecondary }]}>
        {formatFullDate(installment.due_date)} · {KIND_LABEL[installment.kind]}
      </Text>

      <Pressable
        onPress={() => onMarkPaid(installment)}
        style={[styles.payButton, { backgroundColor: accent }]}
        accessibilityRole="button"
        accessibilityLabel="Mark as paid"
      >
        <Ionicons name="checkmark-circle-outline" size={18} color="#FFFFFF" />
        <Text style={styles.payButtonText}>Mark as paid</Text>
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 20,
    gap: 10,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  eyebrowPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  eyebrowDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  amount: {
    fontSize: 34,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    marginTop: 4,
  },
  meta: {
    fontSize: 14,
    fontWeight: '500',
  },
  payButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 999,
    paddingVertical: 11,
    paddingHorizontal: 18,
    marginTop: 6,
    alignSelf: 'flex-start',
  },
  payButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
