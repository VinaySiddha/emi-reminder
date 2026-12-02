import { requireOptionalNativeModule } from 'expo-modules-core';

import { ColumnField, DateFormatPreference } from '@/src/db/types';
import { RedactedTablePayload } from './redact';

type SecureStoreModule = typeof import('expo-secure-store');

function getSecureStore(): SecureStoreModule | null {
  try {
    if (!requireOptionalNativeModule('ExpoSecureStore')) {
      return null;
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-secure-store') as SecureStoreModule;
  } catch {
    return null;
  }
}

const PERSONAL_API_KEY_STORE = 'emi_reminder_smart_import_api_key';
const INSTALL_ID_STORE = 'emi_reminder_install_id';
const SMART_IMPORT_TIMEOUT_MS = 10_000;

// Replace with your deployed Cloudflare Worker URL if using the shared proxy
const DEFAULT_PROXY_URL = process.env.EXPO_PUBLIC_SMART_IMPORT_PROXY_URL || '';

export interface SmartImportColumnResult {
  index: number;
  field: ColumnField;
  confidence: number;
}

export interface SmartImportResponse {
  columns: SmartImportColumnResult[];
  date_format: DateFormatPreference;
}

const VALID_FIELDS = new Set<ColumnField>([
  'ignore',
  'instl_no',
  'due_date',
  'amount',
  'principal',
  'interest',
  'balance',
  'opening_principal',
  'rate',
  'instl_type',
  'total_amt_due',
]);

const VALID_DATE_FORMATS = new Set<DateFormatPreference>(['DMY', 'MDY', 'YMD', 'AUTO']);

export async function getPersonalApiKey(): Promise<string | null> {
  try {
    const store = getSecureStore();
    if (!store) return null;
    return await store.getItemAsync(PERSONAL_API_KEY_STORE);
  } catch {
    return null;
  }
}

export async function setPersonalApiKey(apiKey: string): Promise<void> {
  const store = getSecureStore();
  if (!store) return;
  const trimmed = apiKey.trim();
  if (!trimmed) {
    await store.deleteItemAsync(PERSONAL_API_KEY_STORE);
  } else {
    await store.setItemAsync(PERSONAL_API_KEY_STORE, trimmed);
  }
}

async function getOrCreateInstallId(): Promise<string> {
  try {
    const store = getSecureStore();
    if (!store) return 'anonymous';
    const existing = await store.getItemAsync(INSTALL_ID_STORE);
    if (existing) return existing;
    const generated = `inst_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    await store.setItemAsync(INSTALL_ID_STORE, generated);
    return generated;
  } catch {
    return 'anonymous';
  }
}

function validateSmartImportResponse(raw: unknown): SmartImportResponse | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.columns)) return null;

  const columns: SmartImportColumnResult[] = [];
  for (const item of obj.columns) {
    if (!item || typeof item !== 'object') return null;
    const col = item as Record<string, unknown>;
    if (typeof col.index !== 'number' || !Number.isInteger(col.index) || col.index < 0) {
      return null;
    }
    if (typeof col.field !== 'string' || !VALID_FIELDS.has(col.field as ColumnField)) {
      return null;
    }
    const confidence = typeof col.confidence === 'number' ? col.confidence : 0.5;
    columns.push({
      index: col.index,
      field: col.field as ColumnField,
      confidence,
    });
  }

  const dateFormat =
    typeof obj.date_format === 'string' && VALID_DATE_FORMATS.has(obj.date_format as DateFormatPreference)
      ? (obj.date_format as DateFormatPreference)
      : 'DMY';

  return { columns, date_format: dateFormat };
}

/**
 * Calls either the user's personal Gemini API key (if configured in Settings)
 * or the HTTPS serverless proxy with a 10s timeout.
 * Returns null on offline, timeout, or invalid response so the caller falls back to Map Columns.
 */
export async function requestSmartColumnMapping(
  payload: RedactedTablePayload
): Promise<SmartImportResponse | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SMART_IMPORT_TIMEOUT_MS);

  try {
    const personalKey = await getPersonalApiKey();

    if (personalKey) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
        personalKey
      )}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text: 'Map each loan repayment table column index to one of: ignore, instl_no, due_date, amount, principal, interest, balance, opening_principal, rate, instl_type, total_amt_due. Return JSON only.',
              },
            ],
          },
          contents: [{ role: 'user', parts: [{ text: JSON.stringify(payload) }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: {
                columns: {
                  type: 'ARRAY',
                  items: {
                    type: 'OBJECT',
                    properties: {
                      index: { type: 'INTEGER' },
                      field: { type: 'STRING' },
                      confidence: { type: 'NUMBER' },
                    },
                    required: ['index', 'field', 'confidence'],
                  },
                },
                date_format: { type: 'STRING' },
              },
              required: ['columns', 'date_format'],
            },
          },
        }),
      });

      if (!res.ok) return null;
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (typeof text !== 'string') return null;
      return validateSmartImportResponse(JSON.parse(text));
    }

    if (!DEFAULT_PROXY_URL) {
      return null;
    }

    const installId = await getOrCreateInstallId();
    const res = await fetch(DEFAULT_PROXY_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Install-Id': installId,
      },
      signal: controller.signal,
      body: JSON.stringify(payload),
    });

    if (!res.ok) return null;
    const json = await res.json();
    return validateSmartImportResponse(json);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function smartResponseToMapping(
  colCount: number,
  res: SmartImportResponse
): ColumnField[] {
  const mapping: ColumnField[] = Array.from({ length: colCount }, () => 'ignore');
  for (const col of res.columns) {
    if (col.index >= 0 && col.index < colCount) {
      mapping[col.index] = col.field;
    }
  }
  return mapping;
}
