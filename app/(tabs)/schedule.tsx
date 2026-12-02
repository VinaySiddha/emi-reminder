import React, { useMemo, useState } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';

import { InstallmentDetailSheet } from '@/src/components/InstallmentDetailSheet';
import { InstallmentRow } from '@/src/components/InstallmentRow';
import { Installment } from '@/src/db/types';
import { useAppStore } from '@/src/store/useAppStore';
import { useAppTheme } from '@/src/theme/useAppTheme';
import { formatMonthYear, isOverdue } from '@/src/utils/dates';

type FilterTab = 'All' | 'Upcoming' | 'Paid' | 'Overdue';
const FILTERS: FilterTab[] = ['All', 'Upcoming', 'Paid', 'Overdue'];

export default function ScheduleScreen() {
  const theme = useAppTheme();
  const { installments, toggleInstallmentPaid } = useAppStore();
  const [filter, setFilter] = useState<FilterTab>('All');
  const [selected, setSelected] = useState<Installment | null>(null);

  const filtered = useMemo(() => {
    return installments.filter((item) => {
      if (filter === 'Paid') return item.paid;
      if (filter === 'Overdue') return isOverdue(item.due_date, item.paid);
      if (filter === 'Upcoming') return !item.paid && !isOverdue(item.due_date, item.paid);
      return true;
    });
  }, [installments, filter]);

  const sections = useMemo(() => {
    const groups = new Map<string, Installment[]>();
    for (const item of filtered) {
      const monthKey = formatMonthYear(item.due_date);
      const list = groups.get(monthKey) ?? [];
      list.push(item);
      groups.set(monthKey, list);
    }
    return Array.from(groups.entries()).map(([title, data]) => ({ title, data }));
  }, [filtered]);

  const handleTogglePaid = async (item: Installment) => {
    await toggleInstallmentPaid(item.id, !item.paid);
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {/* Segmented Filter */}
      <View style={[styles.filterBar, { backgroundColor: theme.surfaceSecondary }]}>
        {FILTERS.map((tab) => {
          const active = filter === tab;
          return (
            <Pressable
              key={tab}
              onPress={() => setFilter(tab)}
              style={[
                styles.filterTab,
                active && { backgroundColor: theme.surface },
              ]}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Text
                style={[
                  styles.filterText,
                  { color: active ? theme.primary : theme.textMuted, fontWeight: active ? '700' : '500' },
                ]}
              >
                {tab}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(item) => String(item.id)}
        stickySectionHeadersEnabled
        contentContainerStyle={styles.listContent}
        renderSectionHeader={({ section: { title } }) => (
          <View style={[styles.sectionHeader, { backgroundColor: theme.background }]}>
            <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>{title}</Text>
          </View>
        )}
        renderItem={({ item }) => (
          <View style={styles.rowWrap}>
            <InstallmentRow
              item={item}
              onPress={setSelected}
              onTogglePaid={handleTogglePaid}
              swipeable
            />
          </View>
        )}
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              No installments match "{filter}".
            </Text>
          </View>
        }
      />

      <InstallmentDetailSheet
        item={selected}
        onClose={() => setSelected(null)}
        onTogglePaid={handleTogglePaid}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  filterBar: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 4,
    padding: 4,
    borderRadius: 12,
    gap: 4,
  },
  filterTab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
  },
  filterText: { fontSize: 13 },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 104,
  },
  sectionHeader: {
    paddingVertical: 10,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  rowWrap: {
    marginBottom: 8,
  },
  emptyWrap: {
    paddingVertical: 48,
    alignItems: 'center',
  },
  emptyText: { fontSize: 15 },
});
