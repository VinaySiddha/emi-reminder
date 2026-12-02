import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { InstallmentDetailSheet } from '@/src/components/InstallmentDetailSheet';
import { InstallmentRow } from '@/src/components/InstallmentRow';
import { Installment } from '@/src/db/types';
import { useAppStore } from '@/src/store/useAppStore';
import { useAppTheme } from '@/src/theme/useAppTheme';
import { formatFullDate, isOverdue } from '@/src/utils/dates';
import { formatINR } from '@/src/utils/format';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function toIsoDate(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export default function CalendarScreen() {
  const theme = useAppTheme();
  const { installments, toggleInstallmentPaid } = useAppStore();

  const now = new Date();
  const todayIso = toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());

  const initialAnchor = useMemo(() => {
    const nextUnpaid = installments.find((i) => !i.paid);
    const seed = nextUnpaid?.due_date ?? todayIso;
    const [y, m] = seed.split('-').map((n) => Number.parseInt(n, 10));
    return {
      year: Number.isFinite(y) ? y : now.getFullYear(),
      month: Number.isFinite(m) ? m - 1 : now.getMonth(),
      selected: seed,
    };
  }, [installments, todayIso]);

  const [viewYear, setViewYear] = useState(initialAnchor.year);
  const [viewMonth, setViewMonth] = useState(initialAnchor.month);
  const [selectedDate, setSelectedDate] = useState(initialAnchor.selected);
  const [detailItem, setDetailItem] = useState<Installment | null>(null);

  const byDate = useMemo(() => {
    const map = new Map<string, Installment[]>();
    for (const item of installments) {
      const list = map.get(item.due_date) ?? [];
      list.push(item);
      map.set(item.due_date, list);
    }
    return map;
  }, [installments]);

  const monthSummary = useMemo(() => {
    const prefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
    let total = 0;
    let paid = 0;
    let count = 0;
    for (const item of installments) {
      if (item.due_date.startsWith(prefix)) {
        count += 1;
        total += item.total_amt_due;
        if (item.paid) paid += item.total_amt_due;
      }
    }
    return { count, total, paid };
  }, [installments, viewYear, viewMonth]);

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ day: number | null; iso: string | null }> = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ day: null, iso: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ day: d, iso: toIsoDate(viewYear, viewMonth, d) });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ day: null, iso: null });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const selectedItems = useMemo(
    () => byDate.get(selectedDate) ?? [],
    [byDate, selectedDate]
  );

  const shiftMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const handleTogglePaid = async (item: Installment) => {
    await toggleInstallmentPaid(item.id, !item.paid);
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Month Header */}
        <View style={[styles.calendarCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.monthHeader}>
            <Pressable
              onPress={() => shiftMonth(-1)}
              style={[styles.navBtn, { backgroundColor: theme.surfaceSecondary }]}
              accessibilityLabel="Previous month"
            >
              <Ionicons name="chevron-back" size={18} color={theme.text} />
            </Pressable>

            <View style={styles.monthTitleWrap}>
              <Text style={[styles.monthTitle, { color: theme.text }]}>
                {MONTH_NAMES[viewMonth]} {viewYear}
              </Text>
              <Pressable
                onPress={() => {
                  setViewYear(now.getFullYear());
                  setViewMonth(now.getMonth());
                  setSelectedDate(todayIso);
                }}
              >
                <Text style={[styles.todayLink, { color: theme.primary }]}>Today</Text>
              </Pressable>
            </View>

            <Pressable
              onPress={() => shiftMonth(1)}
              style={[styles.navBtn, { backgroundColor: theme.surfaceSecondary }]}
              accessibilityLabel="Next month"
            >
              <Ionicons name="chevron-forward" size={18} color={theme.text} />
            </Pressable>
          </View>

          {/* Month Summary Pill */}
          <View style={[styles.summaryStrip, { backgroundColor: theme.surfaceSecondary }]}>
            <Text style={[styles.summaryText, { color: theme.textSecondary }]}>
              {monthSummary.count} due this month · {formatINR(monthSummary.total)}
            </Text>
            {monthSummary.total > 0 && (
              <Text style={[styles.summaryPaid, { color: theme.success }]}>
                Paid {formatINR(monthSummary.paid)}
              </Text>
            )}
          </View>

          {/* Weekday Headers */}
          <View style={styles.weekRow}>
            {WEEKDAYS.map((wd) => (
              <Text key={wd} style={[styles.weekday, { color: theme.textMuted }]}>
                {wd}
              </Text>
            ))}
          </View>

          {/* Days Grid */}
          <View style={styles.grid}>
            {calendarCells.map((cell, idx) => {
              if (!cell.day || !cell.iso) {
                return <View key={`empty-${idx}`} style={styles.dayCell} />;
              }
              const items = byDate.get(cell.iso) ?? [];
              const isSelected = cell.iso === selectedDate;
              const isToday = cell.iso === todayIso;
              const hasOverdue = items.some((i) => isOverdue(i.due_date, i.paid));
              const allPaid = items.length > 0 && items.every((i) => i.paid);
              const dotColor =
                items.length === 0
                  ? 'transparent'
                  : hasOverdue
                    ? theme.danger
                    : allPaid
                      ? theme.success
                      : theme.primary;

              return (
                <Pressable
                  key={cell.iso}
                  onPress={() => setSelectedDate(cell.iso!)}
                  style={[
                    styles.dayCell,
                    isSelected && {
                      backgroundColor: theme.primarySoft,
                      borderColor: theme.primary,
                      borderWidth: 1,
                    },
                    !isSelected && isToday && {
                      borderColor: theme.border,
                      borderWidth: 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.dayText,
                      {
                        color: isSelected ? theme.primary : items.length > 0 ? theme.text : theme.textMuted,
                        fontWeight: isSelected || items.length > 0 ? '700' : '400',
                      },
                    ]}
                  >
                    {cell.day}
                  </Text>
                  <View style={[styles.dot, { backgroundColor: dotColor }]} />
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Selected Day Installments */}
        <View style={styles.selectedSection}>
          <Text style={[styles.selectedTitle, { color: theme.text }]}>
            {formatFullDate(selectedDate)}
          </Text>
          {selectedItems.length > 0 ? (
            <View style={styles.selectedList}>
              {selectedItems.map((item) => (
                <InstallmentRow
                  key={item.id}
                  item={item}
                  onPress={setDetailItem}
                  onTogglePaid={handleTogglePaid}
                  swipeable
                />
              ))}
            </View>
          ) : (
            <View style={[styles.emptyCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Ionicons name="calendar-clear-outline" size={22} color={theme.textMuted} />
              <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                No EMI due on this date.
              </Text>
            </View>
          )}
        </View>
      </ScrollView>

      <InstallmentDetailSheet
        item={detailItem}
        onClose={() => setDetailItem(null)}
        onTogglePaid={handleTogglePaid}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { padding: 16, gap: 16, paddingBottom: 108 },
  calendarCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  navBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthTitleWrap: { alignItems: 'center', gap: 2 },
  monthTitle: { fontSize: 17, fontWeight: '700' },
  todayLink: { fontSize: 12, fontWeight: '600' },
  summaryStrip: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryText: { fontSize: 12, fontWeight: '500' },
  summaryPaid: { fontSize: 12, fontWeight: '700' },
  weekRow: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontSize: 11, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: {
    width: '14.285%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    gap: 3,
  },
  dayText: { fontSize: 14, fontVariant: ['tabular-nums'] },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
  selectedSection: { gap: 10 },
  selectedTitle: { fontSize: 15, fontWeight: '700', paddingHorizontal: 4 },
  selectedList: { gap: 8 },
  emptyCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  emptyText: { fontSize: 14 },
});
