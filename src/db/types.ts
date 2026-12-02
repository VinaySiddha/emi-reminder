export type InstallmentKind = 'PRINCIPAL' | 'INTEREST' | 'MIXED';

export interface Installment {
  id: number;
  loan_id: number;
  instl_no: number;
  due_date: string; // ISO YYYY-MM-DD
  opening_principal: number;
  instl_amt: number;
  principal: number;
  interest: number;
  closing_principal: number;
  total_amt_due: number;
  rate: number | null;
  instl_type: string;
  kind: InstallmentKind;
  paid: boolean;
  paid_at: string | null;
  notif_ids: string[];
}

export interface NewInstallment {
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
  kind: InstallmentKind;
}

export interface LoanInfo {
  id: number;
  customer_masked: string;
  agreement_no_masked: string;
  tenor: number;
  imported_at: string;
}

export interface NewLoanInfo {
  customer_masked: string;
  agreement_no_masked: string;
  tenor: number;
  imported_at: string;
}

export interface AppSettings {
  remind_days_before: number[];
  remind_time: string; // HH:mm
  biometric_lock: boolean;
  battery_prompt_shown: boolean;
  smart_import_enabled: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  remind_days_before: [1, 0],
  remind_time: '09:00',
  biometric_lock: false,
  battery_prompt_shown: false,
  smart_import_enabled: false,
};

export type ColumnField =
  | 'ignore'
  | 'instl_no'
  | 'due_date'
  | 'amount'
  | 'principal'
  | 'interest'
  | 'balance'
  | 'opening_principal'
  | 'rate'
  | 'instl_type'
  | 'total_amt_due';

export type DateFormatPreference = 'DMY' | 'MDY' | 'YMD' | 'AUTO';

export interface ColumnTemplate {
  id: number;
  name: string;
  header_fingerprint: string;
  mapping: ColumnField[];
  date_format: DateFormatPreference;
  created_at: string;
}

export interface NewColumnTemplate {
  name: string;
  header_fingerprint: string;
  mapping: ColumnField[];
  date_format: DateFormatPreference;
}
