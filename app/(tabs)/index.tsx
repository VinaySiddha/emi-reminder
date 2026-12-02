import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BatteryOptimizationCard } from '@/src/components/BatteryOptimizationCard';
import { InstallmentDetailSheet } from '@/src/components/InstallmentDetailSheet';
import { InstallmentRow } from '@/src/components/InstallmentRow';
import { NextDueCard } from '@/src/components/NextDueCard';
import { ProgressBar } from '@/src/components/ProgressBar';
import { Installment } from '@/src/db/types';
import { useAppStore } from '@/src/store/useAppStore';
import { useAppTheme } from '@/src/theme/useAppTheme';
import { formatINRCompact } from '@/src/utils/format';

const TOP_BUNTING_BLUE = require('@/assets/images/top-bunting-blue.png');

export default function HomeScreen() {
  const theme = useAppTheme();
  const router = useRouter();
  const { loan, installments, settings, toggleInstallmentPaid, updateAppSettings } = useAppStore();
  const [selected, setSelected] = useState<Installment | null>(null);

  const unpaid = useMemo(() => installments.filter((i) => !i.paid), [installments]);
  const paidCount = installments.length - unpaid.length;
  const nextDue = unpaid[0] ?? null;
  const upcomingRest = unpaid.slice(1, 6);
  const progressPct = installments.length > 0 ? Math.round((paidCount / installments.length) * 100) : 0;

  const remainingPrincipal = useMemo(() => {
    if (nextDue) return nextDue.opening_principal;
    return 0;
  }, [nextDue]);

  const handleTogglePaid = async (item: Installment) => {
    await toggleInstallmentPaid(item.id, !item.paid);
  };

  if (installments.length === 0) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
        <Image source={TOP_BUNTING_BLUE} style={styles.topBunting} resizeMode="cover" />
        <View style={styles.emptyWrap}>
          <View style={[styles.emptyIcon, { backgroundColor: theme.primarySoft, borderColor: theme.primary }]}>
            <Ionicons name="calendar-clear-outline" size={44} color={theme.primary} />
          </View>
          <Text style={[styles.emptyTitle, { color: theme.text }]}>No schedule yet</Text>
          <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
            Import your loan repayment schedule to track EMIs and get reminders
          </Text>
          <Pressable
            onPress={() => router.push('/import')}
            style={[styles.importBtn, { backgroundColor: theme.primary }]}
            accessibilityRole="button"
            accessibilityLabel="Import repayment schedule"
          >
            <Ionicons name="add-circle-outline" size={20} color={theme.primaryText} />
            <Text style={[styles.importBtnText, { color: theme.primaryText }]}>Import Schedule</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Blue Festive Top Banner */}
        <Image source={TOP_BUNTING_BLUE} style={styles.topBunting} resizeMode="cover" />

        <View style={styles.body}>
          {/* Redesigned Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Text style={[styles.greeting, { color: theme.text }]}>
                Hello, {loan?.customer_masked ?? 'Borrower'}
              </Text>
              {loan && (
                <View style={[styles.loanPill, { backgroundColor: theme.primarySoft, borderColor: 'rgba(59, 130, 246, 0.35)' }]}>
                  <Ionicons name="shield-checkmark-outline" size={12} color="#60A5FA" />
                  <Text style={styles.loanPillText}>Loan {loan.agreement_no_masked}</Text>
                </View>
              )}
            </View>
            <View style={styles.headerActions}>
              <Pressable
                onPress={() => router.push('/import')}
                style={[styles.iconBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
                accessibilityRole="button"
                accessibilityLabel="Import schedule"
              >
                <Ionicons name="add" size={20} color={theme.primary} />
              </Pressable>
              <Pressable
                onPress={() => router.push('/(tabs)/settings')}
                style={[styles.iconBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
                accessibilityRole="button"
                accessibilityLabel="Notification settings"
              >
                <Ionicons name="notifications-outline" size={19} color={theme.text} />
              </Pressable>
            </View>
          </View>

          {/* Hero Next Due Card */}
          {nextDue ? (
            <NextDueCard
              installment={nextDue}
              onMarkPaid={handleTogglePaid}
              onPress={setSelected}
            />
          ) : (
            <View style={[styles.allPaidCard, { backgroundColor: theme.successSoft, borderColor: theme.success }]}>
              <Ionicons name="checkmark-circle" size={32} color={theme.success} />
              <Text style={[styles.allPaidTitle, { color: theme.success }]}>
                All installments paid!
              </Text>
            </View>
          )}

          {/* 3-Card Bento Summary */}
          <View style={styles.bentoRow}>
            <View style={[styles.bentoCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.bentoLabel, { color: theme.textMuted }]}>Remaining</Text>
              <Text style={[styles.bentoValue, { color: theme.text }]} numberOfLines={1}>
                {formatINRCompact(remainingPrincipal)}
              </Text>
            </View>
            <View style={[styles.bentoCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.bentoLabel, { color: theme.textMuted }]}>Paid</Text>
              <Text style={[styles.bentoValue, { color: '#60A5FA' }]}>
                {paidCount}/{installments.length}
              </Text>
            </View>
            <View style={[styles.bentoCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.bentoLabel, { color: theme.textMuted }]}>Progress</Text>
              <Text style={[styles.bentoValue, { color: theme.success }]}>{progressPct}%</Text>
            </View>
          </View>

          <ProgressBar
            progress={installments.length > 0 ? paidCount / installments.length : 0}
          />

          {/* Quick Action Pills */}
          <View style={styles.quickRow}>
            <Pressable
              onPress={() => router.push('/(tabs)/calendar')}
              style={[styles.quickPill, { backgroundColor: theme.surface, borderColor: theme.border }]}
            >
              <Ionicons name="calendar-outline" size={16} color={theme.primary} />
              <Text style={[styles.quickPillText, { color: theme.text }]}>Calendar</Text>
            </Pressable>
            <Pressable
              onPress={() => router.push('/(tabs)/schedule')}
              style={[styles.quickPill, { backgroundColor: theme.surface, borderColor: theme.border }]}
            >
              <Ionicons name="list-outline" size={16} color={theme.primary} />
              <Text style={[styles.quickPillText, { color: theme.text }]}>All EMIs</Text>
            </Pressable>
            <Pressable
              onPress={() => router.push('/import')}
              style={[styles.quickPill, { backgroundColor: theme.primarySoft, borderColor: 'rgba(59, 130, 246, 0.35)' }]}
            >
              <Ionicons name="document-text-outline" size={16} color="#60A5FA" />
              <Text style={[styles.quickPillText, { color: '#60A5FA' }]}>Re-import</Text>
            </Pressable>
          </View>

          {!settings.battery_prompt_shown && (
            <BatteryOptimizationCard
              onDismiss={() => updateAppSettings({ battery_prompt_shown: true })}
            />
          )}

          {/* Upcoming List */}
          {upcomingRest.length > 0 && (
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>Upcoming EMIs</Text>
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
        </View>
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
  topBunting: {
    width: '100%',
    height: 44,
  },
  scrollContent: {
    paddingBottom: 112,
  },
  body: {
    paddingHorizontal: 18,
    paddingTop: 10,
    gap: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerLeft: {
    gap: 6,
  },
  greeting: { fontSize: 23, fontWeight: '800', letterSpacing: -0.3 },
  loanPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  loanPillText: {
    color: '#93C5FD',
    fontSize: 12,
    fontWeight: '600',
  },
  headerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bentoRow: {
    flexDirection: 'row',
    gap: 10,
  },
  bentoCard: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 12,
    gap: 4,
  },
  bentoLabel: { fontSize: 11, fontWeight: '600' },
  bentoValue: {
    fontSize: 16,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  quickRow: {
    flexDirection: 'row',
    gap: 8,
  },
  quickPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 10,
  },
  quickPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  section: { gap: 10 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: { fontSize: 17, fontWeight: '700' },
  seeAll: { fontSize: 14, fontWeight: '600' },
  listGap: { gap: 8 },
  allPaidCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  allPaidTitle: { fontSize: 18, fontWeight: '700' },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 14,
  },
  emptyIcon: {
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 22, fontWeight: '700' },
  emptySubtitle: { fontSize: 15, textAlign: 'center', lineHeight: 22 },
  importBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: 999,
    marginTop: 8,
  },
  importBtnText: { fontSize: 16, fontWeight: '600' },
});
