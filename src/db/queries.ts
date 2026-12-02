import { getDatabase } from './schema';
import {
  AppSettings,
  ColumnField,
  ColumnTemplate,
  DateFormatPreference,
  DEFAULT_SETTINGS,
  Installment,
  InstallmentKind,
  LoanInfo,
  NewColumnTemplate,
  NewInstallment,
  NewLoanInfo,
} from './types';

interface RawInstallmentRow {
  id: number;
  loan_id: number;
  instl_no: number;
  due_date: string;
  opening_principal: number;
  instl_amt: number;
  principal: number;
  interest: number;
  closing_principal: number;
  total_amt_due: number;
  rate: number | null;
  instl_type: string;
  kind: string;
  paid: number;
  paid_at: string | null;
  notif_ids: string;
}

interface RawSettingsRow {
  id: number;
  remind_days_before: string;
  remind_time: string;
  biometric_lock: number;
  battery_prompt_shown: number;
  smart_import_enabled?: number;
}

function mapInstallment(row: RawInstallmentRow): Installment {
  let notifIds: string[] = [];
  try {
    const parsed = JSON.parse(row.notif_ids);
    if (Array.isArray(parsed)) {
      notifIds = parsed.filter((x): x is string => typeof x === 'string');
    }
  } catch {
    notifIds = [];
  }
  return {
    ...row,
    kind: row.kind as InstallmentKind,
    paid: row.paid === 1,
    notif_ids: notifIds,
  };
}

export async function getAllInstallments(): Promise<Installment[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<RawInstallmentRow>(
    'SELECT * FROM installments ORDER BY due_date ASC, instl_no ASC'
  );
  return rows.map(mapInstallment);
}

export async function getLoanInfo(): Promise<LoanInfo | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<LoanInfo>('SELECT * FROM loan WHERE id = 1');
  return row ?? null;
}

export async function getSettings(): Promise<AppSettings> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<RawSettingsRow>('SELECT * FROM settings WHERE id = 1');
  if (!row) return { ...DEFAULT_SETTINGS };

  let remindDays: number[] = DEFAULT_SETTINGS.remind_days_before;
  try {
    const parsed = JSON.parse(row.remind_days_before);
    if (Array.isArray(parsed)) {
      remindDays = parsed.filter((n): n is number => typeof n === 'number');
    }
  } catch {
    remindDays = DEFAULT_SETTINGS.remind_days_before;
  }

  return {
    remind_days_before: remindDays,
    remind_time: row.remind_time || DEFAULT_SETTINGS.remind_time,
    biometric_lock: row.biometric_lock === 1,
    battery_prompt_shown: row.battery_prompt_shown === 1,
    smart_import_enabled: row.smart_import_enabled === 1,
  };
}

export async function updateSettings(partial: Partial<AppSettings>): Promise<AppSettings> {
  const db = await getDatabase();
  const current = await getSettings();
  const next: AppSettings = { ...current, ...partial };

  await db.runAsync(
    `INSERT INTO settings (id, remind_days_before, remind_time, biometric_lock, battery_prompt_shown, smart_import_enabled)
     VALUES (1, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       remind_days_before = excluded.remind_days_before,
       remind_time = excluded.remind_time,
       biometric_lock = excluded.biometric_lock,
       battery_prompt_shown = excluded.battery_prompt_shown,
       smart_import_enabled = excluded.smart_import_enabled`,
    [
      JSON.stringify(next.remind_days_before),
      next.remind_time,
      next.biometric_lock ? 1 : 0,
      next.battery_prompt_shown ? 1 : 0,
      next.smart_import_enabled ? 1 : 0,
    ]
  );

  return next;
}

/**
 * Replaces the loan and installments atomically.
 * On replace, carries over paid status (and paid_at) for rows with matching due_date.
 */
export async function replaceSchedule(
  loan: NewLoanInfo,
  rows: NewInstallment[]
): Promise<void> {
  const db = await getDatabase();

  await db.withTransactionAsync(async () => {
    // Capture existing paid status keyed by due_date
    const existingPaid = await db.getAllAsync<{ due_date: string; paid_at: string | null }>(
      'SELECT due_date, paid_at FROM installments WHERE paid = 1'
    );
    const paidByDate = new Map<string, string | null>();
    for (const item of existingPaid) {
      paidByDate.set(item.due_date, item.paid_at);
    }

    await db.runAsync('DELETE FROM installments');
    await db.runAsync('DELETE FROM loan');

    await db.runAsync(
      `INSERT INTO loan (id, customer_masked, agreement_no_masked, tenor, imported_at)
       VALUES (1, ?, ?, ?, ?)`,
      [loan.customer_masked, loan.agreement_no_masked, loan.tenor, loan.imported_at]
    );

    const stmt = await db.prepareAsync(
      `INSERT INTO installments (
        loan_id, instl_no, due_date, opening_principal, instl_amt,
        principal, interest, closing_principal, total_amt_due,
        rate, instl_type, kind, paid, paid_at, notif_ids
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]')`
    );

    try {
      for (const r of rows) {
        const wasPaid = paidByDate.has(r.due_date);
        const paidAt = wasPaid ? (paidByDate.get(r.due_date) ?? null) : null;
        await stmt.executeAsync([
          r.instl_no,
          r.due_date,
          r.opening_principal,
          r.instl_amt,
          r.principal,
          r.interest,
          r.closing_principal,
          r.total_amt_due,
          r.rate,
          r.instl_type,
          r.kind,
          wasPaid ? 1 : 0,
          paidAt,
        ]);
      }
    } finally {
      await stmt.finalizeAsync();
    }
  });
}

export async function setInstallmentPaid(
  id: number,
  paid: boolean,
  paidAt: string | null = paid ? new Date().toISOString() : null
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    'UPDATE installments SET paid = ?, paid_at = ? WHERE id = ?',
    [paid ? 1 : 0, paidAt, id]
  );
}

export async function updateInstallmentNotifIds(id: number, notifIds: string[]): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('UPDATE installments SET notif_ids = ? WHERE id = ?', [
    JSON.stringify(notifIds),
    id,
  ]);
}

export async function clearAllNotifIds(): Promise<void> {
  const db = await getDatabase();
  await db.runAsync("UPDATE installments SET notif_ids = '[]'");
}

export async function deleteAllData(): Promise<void> {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM installments');
    await db.runAsync('DELETE FROM loan');
  });
}

export interface BackupPayload {
  version: 1;
  exported_at: string;
  loan: LoanInfo | null;
  installments: Omit<Installment, 'id' | 'notif_ids'>[];
  settings: AppSettings;
}

export async function exportBackupData(): Promise<BackupPayload> {
  const [loan, installments, settings] = await Promise.all([
    getLoanInfo(),
    getAllInstallments(),
    getSettings(),
  ]);

  return {
    version: 1,
    exported_at: new Date().toISOString(),
    loan,
    installments: installments.map(({ id: _id, notif_ids: _n, ...rest }) => rest),
    settings,
  };
}

export async function restoreBackupData(payload: BackupPayload): Promise<void> {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM installments');
    await db.runAsync('DELETE FROM loan');

    if (payload.loan) {
      await db.runAsync(
        `INSERT INTO loan (id, customer_masked, agreement_no_masked, tenor, imported_at)
         VALUES (1, ?, ?, ?, ?)`,
        [
          payload.loan.customer_masked,
          payload.loan.agreement_no_masked,
          payload.loan.tenor,
          payload.loan.imported_at,
        ]
      );
    }

    const stmt = await db.prepareAsync(
      `INSERT INTO installments (
        loan_id, instl_no, due_date, opening_principal, instl_amt,
        principal, interest, closing_principal, total_amt_due,
        rate, instl_type, kind, paid, paid_at, notif_ids
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]')`
    );

    try {
      for (const item of payload.installments) {
        await stmt.executeAsync([
          item.loan_id ?? 1,
          item.instl_no,
          item.due_date,
          item.opening_principal,
          item.instl_amt,
          item.principal,
          item.interest,
          item.closing_principal,
          item.total_amt_due,
          item.rate,
          item.instl_type,
          item.kind,
          item.paid ? 1 : 0,
          item.paid_at ?? null,
        ]);
      }
    } finally {
      await stmt.finalizeAsync();
    }

    await db.runAsync(
      `INSERT INTO settings (id, remind_days_before, remind_time, biometric_lock, battery_prompt_shown, smart_import_enabled)
       VALUES (1, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         remind_days_before = excluded.remind_days_before,
         remind_time = excluded.remind_time,
         biometric_lock = excluded.biometric_lock,
         battery_prompt_shown = excluded.battery_prompt_shown,
         smart_import_enabled = excluded.smart_import_enabled`,
      [
        JSON.stringify(payload.settings.remind_days_before),
        payload.settings.remind_time,
        payload.settings.biometric_lock ? 1 : 0,
        payload.settings.battery_prompt_shown ? 1 : 0,
        payload.settings.smart_import_enabled ? 1 : 0,
      ]
    );
  });
}

interface RawTemplateRow {
  id: number;
  name: string;
  header_fingerprint: string;
  mapping: string;
  date_format: string;
  created_at: string;
}

function mapTemplate(row: RawTemplateRow): ColumnTemplate {
  let mapping: ColumnField[] = [];
  try {
    const parsed = JSON.parse(row.mapping);
    if (Array.isArray(parsed)) {
      mapping = parsed.filter((x): x is ColumnField => typeof x === 'string');
    }
  } catch {
    mapping = [];
  }
  return {
    id: row.id,
    name: row.name,
    header_fingerprint: row.header_fingerprint,
    mapping,
    date_format: (row.date_format || 'DMY') as DateFormatPreference,
    created_at: row.created_at,
  };
}

export async function getTemplateByFingerprint(fingerprint: string): Promise<ColumnTemplate | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<RawTemplateRow>(
    'SELECT * FROM column_templates WHERE header_fingerprint = ?',
    [fingerprint]
  );
  return row ? mapTemplate(row) : null;
}

export async function getAllColumnTemplates(): Promise<ColumnTemplate[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<RawTemplateRow>(
    'SELECT * FROM column_templates ORDER BY id DESC'
  );
  return rows.map(mapTemplate);
}

export async function saveColumnTemplate(template: NewColumnTemplate): Promise<ColumnTemplate> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO column_templates (name, header_fingerprint, mapping, date_format, created_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(header_fingerprint) DO UPDATE SET
       name = excluded.name,
       mapping = excluded.mapping,
       date_format = excluded.date_format`,
    [
      template.name,
      template.header_fingerprint,
      JSON.stringify(template.mapping),
      template.date_format,
      now,
    ]
  );
  const saved = await getTemplateByFingerprint(template.header_fingerprint);
  if (!saved) {
    throw new Error('Failed to retrieve saved column template.');
  }
  return saved;
}
