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

  const cardColor =
    days < 0 ? theme.danger : days <= 3 ? theme.warning : theme.primary;

  return (
    <Pressable
      onPress={() => onPress?.(installment)}
      style={[styles.card, { backgroundColor: cardColor }]}
      accessibilityRole="button"
      accessibilityLabel={`Next due ${formatINR(installment.total_amt_due)} on ${formatFullDate(installment.due_date)}`}
    >
      <View style={styles.topRow}>
        <Text style={styles.eyebrow}>{days < 0 ? 'OVERDUE' : 'NEXT DUE'}</Text>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{formatDueCountdown(days)}</Text>
        </View>
      </View>

      <Text style={styles.amount}>{formatINR(installment.total_amt_due)}</Text>

      <Text style={styles.meta}>
        {formatFullDate(installment.due_date)} · {KIND_LABEL[installment.kind]}
      </Text>

      <Pressable
        onPress={() => onMarkPaid(installment)}
        style={styles.payButton}
        accessibilityRole="button"
        accessibilityLabel="Mark as paid"
      >
        <Ionicons name="checkmark-circle-outline" size={18} color={cardColor} />
        <Text style={[styles.payButtonText, { color: cardColor }]}>Mark as paid</Text>
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    padding: 20,
    gap: 10,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  eyebrow: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
  },
  badge: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  amount: {
    color: '#FFFFFF',
    fontSize: 32,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  meta: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 14,
    fontWeight: '500',
  },
  payButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    paddingVertical: 11,
    paddingHorizontal: 16,
    marginTop: 6,
    alignSelf: 'flex-start',
  },
  payButtonText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
