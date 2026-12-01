import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { BatteryOptimizationCard } from '@/src/components/BatteryOptimizationCard';
import { InstallmentDetailSheet } from '@/src/components/InstallmentDetailSheet';
import { InstallmentRow } from '@/src/components/InstallmentRow';
import { NextDueCard } from '@/src/components/NextDueCard';
import { ProgressBar } from '@/src/components/ProgressBar';
import { Installment } from '@/src/db/types';
import { useAppStore } from '@/src/store/useAppStore';
import { useAppTheme } from '@/src/theme/useAppTheme';
import { formatINRCompact } from '@/src/utils/format';

export default function HomeScreen() {
  const theme = useAppTheme();
  const router = useRouter();
  const { loan, installments, settings, toggleInstallmentPaid, updateAppSettings } = useAppStore();
  const [selected, setSelected] = useState<Installment | null>(null);

  const unpaid = useMemo(() => installments.filter((i) => !i.paid), [installments]);
  const paidCount = installments.length - unpaid.length;
  const nextDue = unpaid[0] ?? null;
  const upcomingRest = unpaid.slice(1, 6);

  const remainingPrincipal = useMemo(() => {
    if (nextDue) return nextDue.opening_principal;
    if (installments.length > 0) return 0;
    return 0;
  }, [nextDue, installments]);

  const handleTogglePaid = async (item: Installment) => {
    await toggleInstallmentPaid(item.id, !item.paid);
  };

  if (installments.length === 0) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
        <View style={styles.emptyWrap}>
          <View style={[styles.emptyIcon, { backgroundColor: theme.primarySoft }]}>
            <Ionicons name="calendar-clear-outline" size={48} color={theme.primary} />
          </View>
          <Text style={[styles.emptyTitle, { color: theme.text }]}>No schedule yet</Text>
          <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
            Import your repayment schedule to get reminders
          </Text>
          <Pressable
            onPress={() => router.push('/import')}
            style={[styles.importBtn, { backgroundColor: theme.primary }]}
            accessibilityRole="button"
            accessibilityLabel="Import repayment schedule"
          >
            <Ionicons name="add-circle-outline" size={20} color={theme.primaryText} />
            <Text style={[styles.importBtnText, { color: theme.primaryText }]}>Import</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Top Greeting */}
        <View style={styles.header}>
          <View>
            <Text style={[styles.greeting, { color: theme.text }]}>
              Hello, {loan?.customer_masked ?? 'Borrower'}
            </Text>
            {loan && (
              <Text style={[styles.subGreeting, { color: theme.textMuted }]}>
                Loan {loan.agreement_no_masked}
              </Text>
            )}
          </View>
          <Pressable
            onPress={() => router.push('/(tabs)/settings')}
            style={[styles.bellBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
            accessibilityRole="button"
            accessibilityLabel="Notification settings"
          >
            <Ionicons name="notifications-outline" size={22} color={theme.text} />
          </Pressable>
        </View>

        {/* Hero Next Due Card */}
        {nextDue ? (
          <NextDueCard
            installment={nextDue}
            onMarkPaid={handleTogglePaid}
            onPress={setSelected}
          />
        ) : (
          <View style={[styles.allPaidCard, { backgroundColor: theme.successSoft }]}>
            <Ionicons name="checkmark-circle" size={32} color={theme.success} />
            <Text style={[styles.allPaidTitle, { color: theme.success }]}>
              All installments paid!
            </Text>
          </View>
        )}

        {/* Stats Row + Progress */}
        <View style={styles.statsRow}>
          <View style={[styles.statCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.statLabel, { color: theme.textMuted }]}>
              Remaining principal
            </Text>
            <Text style={[styles.statValue, { color: theme.text }]}>
              {formatINRCompact(remainingPrincipal)}
            </Text>
          </View>

          <View style={[styles.statCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.statLabel, { color: theme.textMuted }]}>Progress</Text>
            <Text style={[styles.statValue, { color: theme.text }]}>
              Paid {paidCount} of {installments.length}
            </Text>
          </View>
        </View>

        <ProgressBar
          progress={installments.length > 0 ? paidCount / installments.length : 0}
        />

        {!settings.battery_prompt_shown && (
          <BatteryOptimizationCard
            onDismiss={() => updateAppSettings({ battery_prompt_shown: true })}
          />
        )}

        {/* Upcoming List */}
        {upcomingRest.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>Upcoming</Text>
              <Pressable onPress={() => router.push('/(tabs)/schedule')}>
                <Text style={[styles.seeAll, { color: theme.primary }]}>See all</Text>
              </Pressable>
            </View>
            <View style={styles.listGap}>
              {upcomingRest.map((item) => (
                <InstallmentRow
                  key={item.id}
                  item={item}
                  onPress={setSelected}
                  onTogglePaid={handleTogglePaid}
                />
              ))}
            </View>
          </View>
        )}
      </ScrollView>

      <InstallmentDetailSheet
        item={selected}
        onClose={() => setSelected(null)}
        onTogglePaid={handleTogglePaid}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: {
    padding: 20,
    gap: 16,
    paddingBottom: 32,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  greeting: { fontSize: 22, fontWeight: '700' },
  subGreeting: { fontSize: 13, marginTop: 2 },
  bellBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  allPaidCard: {
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  allPaidTitle: { fontSize: 18, fontWeight: '700' },
  statsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  statCard: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 4,
  },
  statLabel: { fontSize: 12 },
  statValue: {
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  section: { gap: 10, marginTop: 4 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: { fontSize: 17, fontWeight: '700' },
  seeAll: { fontSize: 14, fontWeight: '600' },
  listGap: { gap: 10 },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 14,
  },
  emptyIcon: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 22, fontWeight: '700' },
  emptySubtitle: {
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
  },
  importBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: 12,
    marginTop: 8,
  },
  importBtnText: { fontSize: 16, fontWeight: '700' },
});
