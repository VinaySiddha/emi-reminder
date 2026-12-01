import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import ReanimatedSwipeable, {
  SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';

import { Installment } from '@/src/db/types';
import { useAppTheme } from '@/src/theme/useAppTheme';
import { formatShortDate, isOverdue } from '@/src/utils/dates';
import { formatINRCompact } from '@/src/utils/format';
import { TypeChip } from './TypeChip';

interface InstallmentRowProps {
  item: Installment;
  onPress: (item: Installment) => void;
  onTogglePaid?: (item: Installment) => void;
  swipeable?: boolean;
}

export function InstallmentRow({
  item,
  onPress,
  onTogglePaid,
  swipeable = false,
}: InstallmentRowProps) {
  const theme = useAppTheme();
  const swipeRef = useRef<SwipeableMethods>(null);
  const overdue = isOverdue(item.due_date, item.paid);

  const renderLeftActions = () => {
    if (!onTogglePaid) return null;
    return (
      <View
        style={[
          styles.swipeAction,
          { backgroundColor: item.paid ? theme.warning : theme.success },
        ]}
      >
        <Ionicons
          name={item.paid ? 'arrow-undo-outline' : 'checkmark-circle'}
          size={20}
          color="#FFFFFF"
        />
        <Text style={styles.swipeText}>{item.paid ? 'Mark unpaid' : 'Mark paid'}</Text>
      </View>
    );
  };

  const rowContent = (
    <Pressable
      onPress={() => onPress(item)}
      style={[
        styles.row,
        {
          backgroundColor: theme.surface,
          borderColor: overdue ? theme.danger : theme.border,
        },
      ]}
      accessibilityRole="button"
      accessibilityLabel={`Installment ${item.instl_no}, ${formatShortDate(item.due_date)}, ${formatINRCompact(item.total_amt_due)}, ${item.paid ? 'paid' : 'unpaid'}`}
    >
      <Text style={[styles.dateText, { color: overdue ? theme.danger : theme.text }]}>
        {formatShortDate(item.due_date)}
      </Text>

      <View style={styles.chipWrap}>
        <TypeChip kind={item.kind} />
      </View>

      <Text style={[styles.amountText, { color: theme.text }]}>
        {formatINRCompact(item.total_amt_due)}
      </Text>

      <Pressable
        onPress={() => onTogglePaid?.(item)}
        hitSlop={10}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: item.paid }}
        accessibilityLabel={item.paid ? 'Paid' : 'Mark as paid'}
      >
        <Ionicons
          name={item.paid ? 'checkmark-circle' : 'ellipse-outline'}
          size={22}
          color={item.paid ? theme.success : theme.textMuted}
        />
      </Pressable>
    </Pressable>
  );

  if (!swipeable || !onTogglePaid) {
    return rowContent;
  }

  return (
    <ReanimatedSwipeable
      ref={swipeRef}
      renderLeftActions={renderLeftActions}
      onSwipeableOpen={(direction) => {
        if (direction === 'left') {
          swipeRef.current?.close();
          onTogglePaid(item);
        }
      }}
    >
      {rowContent}
    </ReanimatedSwipeable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
  },
  dateText: {
    fontSize: 14,
    fontWeight: '600',
    width: 58,
  },
  chipWrap: {
    flex: 1,
  },
  amountText: {
    fontSize: 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    marginRight: 4,
  },
  swipeAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    borderRadius: 14,
    marginRight: 8,
  },
  swipeText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
