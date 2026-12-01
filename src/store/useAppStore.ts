import * as Notifications from 'expo-notifications';
import { create } from 'zustand';

import {
  BackupPayload,
  deleteAllData,
  getAllInstallments,
  getLoanInfo,
  getSettings,
  replaceSchedule,
  restoreBackupData,
  setInstallmentPaid,
  updateInstallmentNotifIds,
  updateSettings,
} from '@/src/db/queries';
import {
  AppSettings,
  DEFAULT_SETTINGS,
  Installment,
  LoanInfo,
  NewInstallment,
  NewLoanInfo,
} from '@/src/db/types';
import {
  cancelInstallmentNotifications,
  rescheduleUpcomingNotifications,
} from '@/src/notifications/scheduler';

interface AppState {
  initialized: boolean;
  loading: boolean;
  loan: LoanInfo | null;
  installments: Installment[];
  settings: AppSettings;
  scheduledCount: number;

  loadFromDb: () => Promise<void>;
  importSchedule: (loan: NewLoanInfo, rows: NewInstallment[]) => Promise<number>;
  toggleInstallmentPaid: (id: number, paid: boolean) => Promise<void>;
  updateAppSettings: (partial: Partial<AppSettings>) => Promise<void>;
  refreshNotifications: () => Promise<number>;
  restoreFromBackup: (payload: BackupPayload) => Promise<number>;
  wipeAllData: () => Promise<void>;
}

export const useAppStore = create<AppState>((set, get) => ({
  initialized: false,
  loading: false,
  loan: null,
  installments: [],
  settings: { ...DEFAULT_SETTINGS },
  scheduledCount: 0,

  loadFromDb: async () => {
    set({ loading: true });
    try {
      const [loan, installments, settings] = await Promise.all([
        getLoanInfo(),
        getAllInstallments(),
        getSettings(),
      ]);
      set({ loan, installments, settings, initialized: true, loading: false });
    } catch (err) {
      set({ initialized: true, loading: false });
      throw err;
    }
  },

  importSchedule: async (loan, rows) => {
    await replaceSchedule(loan, rows);
    await get().loadFromDb();
    const count = await rescheduleUpcomingNotifications(get().installments, get().settings);
    await get().loadFromDb();
    set({ scheduledCount: count });
    return count;
  },

  toggleInstallmentPaid: async (id, paid) => {
    const target = get().installments.find((item) => item.id === id);
    await setInstallmentPaid(id, paid);

    if (paid && target && target.notif_ids.length > 0) {
      await cancelInstallmentNotifications(target.notif_ids);
      await updateInstallmentNotifIds(id, []);
    }

    await get().loadFromDb();

    if (!paid) {
      const count = await rescheduleUpcomingNotifications(get().installments, get().settings);
      await get().loadFromDb();
      set({ scheduledCount: count });
    }
  },

  updateAppSettings: async (partial) => {
    const updated = await updateSettings(partial);
    set({ settings: updated });

    if (partial.remind_days_before !== undefined || partial.remind_time !== undefined) {
      const count = await rescheduleUpcomingNotifications(get().installments, updated);
      await get().loadFromDb();
      set({ scheduledCount: count });
    }
  },

  refreshNotifications: async () => {
    const { installments, settings } = get();
    if (installments.length === 0) return 0;
    const count = await rescheduleUpcomingNotifications(installments, settings);
    await get().loadFromDb();
    set({ scheduledCount: count });
    return count;
  },

  restoreFromBackup: async (payload) => {
    await restoreBackupData(payload);
    await get().loadFromDb();
    const count = await rescheduleUpcomingNotifications(get().installments, get().settings);
    await get().loadFromDb();
    set({ scheduledCount: count });
    return count;
  },

  wipeAllData: async () => {
    await Notifications.cancelAllScheduledNotificationsAsync();
    await deleteAllData();
    set({ loan: null, installments: [], scheduledCount: 0 });
  },
}));
