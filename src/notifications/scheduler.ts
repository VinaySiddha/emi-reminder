import { addDays, parseISO, setHours, setMinutes, setSeconds } from 'date-fns';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import {
  clearAllNotifIds,
  getAllInstallments,
  getSettings,
  updateInstallmentNotifIds,
} from '@/src/db/queries';
import { AppSettings, Installment } from '@/src/db/types';
import { formatFullDate } from '@/src/utils/dates';
import { formatINRCompact } from '@/src/utils/format';

export const ANDROID_CHANNEL_ID = 'emi-reminders';
const MAX_INSTALLMENTS_TO_SCHEDULE = 30;
const MAX_TOTAL_NOTIFICATIONS = 60; // Safe margin below iOS 64-notification limit

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function ensureNotificationChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
      name: 'EMI reminders',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#1F4FD8',
    });
  } catch (error) {
    // Expo Go on Android (SDK 53+) can reject setNotificationChannelAsync with an NPE;
    // avoid crashing app startup when running outside a development/release build.
    console.warn('Failed to configure notification channel:', error);
  }
}

export async function requestNotificationPermissions(): Promise<boolean> {
  await ensureNotificationChannel();
  const { status: existing } = await Notifications.getPermissionsAsync();
  if (existing === 'granted') return true;
  const { status } = await Notifications.requestPermissionsAsync({
    ios: {
      allowAlert: true,
      allowSound: true,
      allowBadge: false,
    },
  });
  return status === 'granted';
}

export async function getNotificationPermissionStatus(): Promise<'granted' | 'denied' | 'undetermined'> {
  const { status } = await Notifications.getPermissionsAsync();
  return status;
}

function buildNotificationContent(
  item: Installment,
  daysBefore: number
): { title: string; body: string } {
  const amount = formatINRCompact(item.total_amt_due);
  const kindLabel = item.kind === 'INTEREST' ? 'interest' : 'EMI';
  const whenLabel =
    daysBefore === 0
      ? 'due today'
      : daysBefore === 1
      ? 'due tomorrow'
      : `due in ${daysBefore} days`;

  const title = `${amount} ${kindLabel} ${whenLabel}`;

  const body =
    item.kind === 'MIXED'
      ? `Principal ${formatINRCompact(item.principal)} + Interest ${formatINRCompact(item.interest)} · Due ${formatFullDate(item.due_date)}`
      : `Installment #${item.instl_no} · Due ${formatFullDate(item.due_date)}`;

  return { title, body };
}

function computeFireDate(dueDateIso: string, daysBefore: number, remindTime: string): Date {
  const [hhStr, mmStr] = remindTime.split(':');
  const hh = Number.parseInt(hhStr ?? '9', 10) || 9;
  const mm = Number.parseInt(mmStr ?? '0', 10) || 0;

  const due = parseISO(dueDateIso);
  const targetDay = addDays(due, -daysBefore);
  return setSeconds(setMinutes(setHours(targetDay, hh), mm), 0);
}

export async function cancelInstallmentNotifications(notifIds: string[]): Promise<void> {
  for (const id of notifIds) {
    try {
      await Notifications.cancelScheduledNotificationAsync(id);
    } catch {
      // Ignore already-fired or missing notification IDs
    }
  }
}

/**
 * Cancels all scheduled EMI notifications and reschedules up to the next 30 unpaid dues
 * (respecting iOS's 64-notification ceiling). Returns total number of scheduled notifications.
 */
export async function rescheduleUpcomingNotifications(
  overrideInstallments?: Installment[],
  overrideSettings?: AppSettings
): Promise<number> {
  const granted = await requestNotificationPermissions();
  await Notifications.cancelAllScheduledNotificationsAsync();
  await clearAllNotifIds();

  if (!granted) {
    return 0;
  }

  const [installments, settings] = await Promise.all([
    overrideInstallments ? Promise.resolve(overrideInstallments) : getAllInstallments(),
    overrideSettings ? Promise.resolve(overrideSettings) : getSettings(),
  ]);

  const now = new Date();
  const upcomingUnpaid = installments
    .filter((item) => !item.paid)
    .slice(0, MAX_INSTALLMENTS_TO_SCHEDULE);

  const sortedOffsets = [...settings.remind_days_before].sort((a, b) => b - a);
  let totalScheduled = 0;

  for (const item of upcomingUnpaid) {
    if (totalScheduled >= MAX_TOTAL_NOTIFICATIONS) break;

    const scheduledForRow: string[] = [];
    for (const daysBefore of sortedOffsets) {
      if (totalScheduled >= MAX_TOTAL_NOTIFICATIONS) break;

      const fireDate = computeFireDate(item.due_date, daysBefore, settings.remind_time);
      if (fireDate.getTime() <= now.getTime()) {
        continue;
      }

      const { title, body } = buildNotificationContent(item, daysBefore);
      const id = await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          sound: true,
          data: { installmentId: item.id, dueDate: item.due_date },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: fireDate,
          channelId: Platform.OS === 'android' ? ANDROID_CHANNEL_ID : undefined,
        },
      });
      scheduledForRow.push(id);
      totalScheduled += 1;
    }

    if (scheduledForRow.length > 0) {
      await updateInstallmentNotifIds(item.id, scheduledForRow);
    }
  }

  return totalScheduled;
}
