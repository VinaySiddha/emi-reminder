import Ionicons from '@expo/vector-icons/Ionicons';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { readAsStringAsync } from 'expo-file-system/legacy';
import { useRouter } from 'expo-router';
import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MapColumnsView } from '@/src/components/MapColumnsView';
import { PdfReaderRequest, PdfReaderWebView } from '@/src/components/PdfReaderWebView';
import { SmartImportConsentModal } from '@/src/components/SmartImportConsentModal';
import { TypeChip } from '@/src/components/TypeChip';
import { getTemplateByFingerprint, saveColumnTemplate } from '@/src/db/queries';
import { ColumnField, DateFormatPreference, NewInstallment } from '@/src/db/types';
import { parseBajajSchedule, ParsedScheduleResult, PdfPages } from '@/src/pdf/parser';
import { RedactedTablePayload, redactTableForSmartImport } from '@/src/pdf/redact';
import {
  applyColumnMapping,
  ExtractedTable,
  extractTableFromPdfPages,
  parseFlexibleDate,
  parseTextTable,
} from '@/src/pdf/rowFinder';
import { requestSmartColumnMapping, smartResponseToMapping } from '@/src/pdf/smartImport';
import { validateInstallments } from '@/src/pdf/validator';
import { useAppStore } from '@/src/store/useAppStore';
import { useAppTheme } from '@/src/theme/useAppTheme';
import { formatFullDate } from '@/src/utils/dates';
import { formatINR } from '@/src/utils/format';

type Step = 1 | 2 | 3;

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

async function readPdfAsBase64(uri: string): Promise<string> {
  try {
    return await new File(uri).base64();
  } catch {
    // Fall through
  }
  try {
    return await readAsStringAsync(uri, { encoding: 'base64' });
  } catch {
    // Fall through (e.g. Expo Go scoped filePermission check on cache/DocumentPicker)
  }
  const response = await fetch(uri);
  const buffer = await response.arrayBuffer();
  return bytesToBase64(new Uint8Array(buffer));
}

function addMonthsISO(isoDate: string, monthsToAdd: number): string {
  const [y, m, d] = isoDate.split('-').map((n) => Number.parseInt(n, 10));
  const target = new Date(Date.UTC(y, m - 1 + monthsToAdd, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  const clampedDay = Math.min(d, lastDay);
  return `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export default function ImportScreen() {
  const theme = useAppTheme();
  const router = useRouter();
  const existingLoan = useAppStore((s) => s.loan);
  const settings = useAppStore((s) => s.settings);
  const importSchedule = useAppStore((s) => s.importSchedule);

  const [step, setStep] = useState<Step>(1);
  const [parsing, setParsing] = useState(false);
  const [pageProgress, setPageProgress] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Kept in memory only during import; cleared after parse
  const pdfBase64Ref = useRef<string | null>(null);
  const requestSeq = useRef(0);
  const [readerRequest, setReaderRequest] = useState<PdfReaderRequest | null>(null);

  const [passwordModalVisible, setPasswordModalVisible] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordIncorrect, setPasswordIncorrect] = useState(false);

  // Stage 4: Map Columns state
  const [mappingTable, setMappingTable] = useState<ExtractedTable | null>(null);
  const [columnMapping, setColumnMapping] = useState<ColumnField[]>([]);
  const [dateFormat, setDateFormat] = useState<DateFormatPreference>('DMY');

  // Stage 5: Smart Import consent state
  const [consentVisible, setConsentVisible] = useState(false);
  const [redactedPayload, setRedactedPayload] = useState<RedactedTablePayload | null>(null);
  const [smartLoading, setSmartLoading] = useState(false);

  // Fallbacks: Paste table text & Enter manually
  const [pasteModalVisible, setPasteModalVisible] = useState(false);
  const [pastedText, setPastedText] = useState('');
  const [manualModalVisible, setManualModalVisible] = useState(false);
  const [manualStartDate, setManualStartDate] = useState('');
  const [manualEmiAmount, setManualEmiAmount] = useState('');
  const [manualMonths, setManualMonths] = useState('');

  const [parsed, setParsed] = useState<ParsedScheduleResult | null>(null);
  const [scheduledCount, setScheduledCount] = useState(0);

  const warningByRow = useMemo(() => {
    const map = new Map<number, string[]>();
    if (!parsed) return map;
    for (const w of parsed.warnings) {
      map.set(w.rowIndex, w.messages);
    }
    return map;
  }, [parsed]);

  const totalPayable = useMemo(() => {
    if (!parsed) return 0;
    return parsed.rows.reduce((sum, r) => sum + r.total_amt_due, 0);
  }, [parsed]);

  const dateRange = useMemo(() => {
    if (!parsed || parsed.rows.length === 0) return '—';
    const first = formatFullDate(parsed.rows[0].due_date);
    const last = formatFullDate(parsed.rows[parsed.rows.length - 1].due_date);
    return `${first} – ${last}`;
  }, [parsed]);

  const openMapColumns = (table: ExtractedTable, mapping: ColumnField[], fmt: DateFormatPreference) => {
    setMappingTable(table);
    setColumnMapping(mapping);
    setDateFormat(fmt);
  };

  const runTablePipeline = async (table: ExtractedTable) => {
    // Stage 2: Check saved template by header fingerprint (no taps, no network)
    if (table.headerFingerprint) {
      const savedTemplate = await getTemplateByFingerprint(table.headerFingerprint);
      if (savedTemplate && savedTemplate.mapping.length === table.headers.length) {
        const applied = applyColumnMapping(
          table.rows,
          savedTemplate.mapping,
          savedTemplate.date_format,
          table.metadata
        );
        if (!applied.missingRequired && applied.result.rows.length > 0) {
          setParsed(applied.result);
          setMappingTable(null);
          setStep(2);
          return;
        }
      }
    }

    // Stage 3: Content-based row finder + guessed mapping
    const guessed = applyColumnMapping(
      table.rows,
      table.guessedMapping,
      table.detectedDateFormat,
      table.metadata
    );
    if (!guessed.missingRequired && guessed.result.warnings.length === 0 && guessed.result.rows.length > 0) {
      setParsed(guessed.result);
      setMappingTable(null);
      setStep(2);
      return;
    }

    // Stage 4: Show Map Columns screen with guesses pre-filled
    openMapColumns(table, table.guessedMapping, table.detectedDateFormat);
  };

  const handlePickPdf = async () => {
    setErrorMsg(null);
    setPageProgress(null);
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (res.canceled || !res.assets || res.assets.length === 0) {
        return;
      }

      const asset = res.assets[0];
      setParsing(true);
      const base64 = await readPdfAsBase64(asset.uri);
      pdfBase64Ref.current = base64;

      requestSeq.current += 1;
      setReaderRequest({ id: requestSeq.current, base64 });
    } catch (err) {
      setParsing(false);
      setPageProgress(null);
      setErrorMsg(err instanceof Error ? err.message : 'Could not read the selected PDF.');
    }
  };

  const handlePdfSuccess = async (pages: PdfPages) => {
    setParsing(false);
    setPageProgress(null);
    setPasswordModalVisible(false);
    setPasswordInput('');
    pdfBase64Ref.current = null;

    // Preserve identical Bajaj Flexi behavior when Bajaj parser matches
    const bajajResult = parseBajajSchedule(pages);
    if (bajajResult.rows.length > 0 && bajajResult.warnings.length === 0) {
      setParsed(bajajResult);
      setMappingTable(null);
      setStep(2);
      return;
    }

    const extracted = extractTableFromPdfPages(pages);
    if (!extracted) {
      if (bajajResult.rows.length > 0) {
        setParsed(bajajResult);
        setMappingTable(null);
        setStep(2);
        return;
      }
      setErrorMsg(
        'No installment rows were found. Try "Paste table text" or "Enter manually" below.'
      );
      return;
    }

    await runTablePipeline(extracted);
  };

  const handlePasswordRequired = (incorrect: boolean) => {
    setParsing(false);
    setPageProgress(null);
    setPasswordIncorrect(incorrect);
    setPasswordModalVisible(true);
  };

  const handleRetryPassword = () => {
    const base64 = pdfBase64Ref.current;
    if (!base64) return;
    setPasswordModalVisible(false);
    setParsing(true);
    requestSeq.current += 1;
    setReaderRequest({
      id: requestSeq.current,
      base64,
      password: passwordInput,
    });
    setPasswordInput('');
  };

  const handleReaderError = (message: string) => {
    setParsing(false);
    setPageProgress(null);
    setPasswordModalVisible(false);
    setPasswordInput('');
    pdfBase64Ref.current = null;
    setErrorMsg(message);
  };

  const handleConfirmMapping = async () => {
    if (!mappingTable) return;
    const applied = applyColumnMapping(
      mappingTable.rows,
      columnMapping,
      dateFormat,
      mappingTable.metadata
    );
    if (applied.missingRequired || applied.result.rows.length === 0) {
      Alert.alert('Mapping incomplete', 'Please map at least Due date and Amount.');
      return;
    }

    // Save template for zero-tap future imports
    if (mappingTable.headerFingerprint) {
      try {
        await saveColumnTemplate({
          name: `Custom (${mappingTable.headers.slice(0, 3).join(', ')})`,
          header_fingerprint: mappingTable.headerFingerprint,
          mapping: columnMapping,
          date_format: dateFormat,
        });
      } catch {
        // Non-fatal if template save fails
      }
    }

    setParsed(applied.result);
    setMappingTable(null);
    setStep(2);
  };

  const handleOpenSmartImport = () => {
    if (!mappingTable) return;
    const payload = redactTableForSmartImport(mappingTable.headers, mappingTable.rows);
    setRedactedPayload(payload);
    setConsentVisible(true);
  };

  const handleSendSmartImport = async () => {
    if (!mappingTable || !redactedPayload) return;
    setSmartLoading(true);
    const response = await requestSmartColumnMapping(redactedPayload);
    setSmartLoading(false);
    setConsentVisible(false);

    if (!response) {
      Alert.alert(
        'Smart import unavailable',
        'Could not reach Smart import (offline, timed out, or invalid response). Please map columns manually.'
      );
      return;
    }

    const nextMapping = smartResponseToMapping(mappingTable.headers.length, response);
    const nextFormat = response.date_format === 'AUTO' ? mappingTable.detectedDateFormat : response.date_format;
    setColumnMapping(nextMapping);
    setDateFormat(nextFormat);

    const applied = applyColumnMapping(mappingTable.rows, nextMapping, nextFormat, mappingTable.metadata);
    if (!applied.missingRequired && applied.result.rows.length > 0) {
      if (mappingTable.headerFingerprint) {
        try {
          await saveColumnTemplate({
            name: `Smart (${mappingTable.headers.slice(0, 3).join(', ')})`,
            header_fingerprint: mappingTable.headerFingerprint,
            mapping: nextMapping,
            date_format: nextFormat,
          });
        } catch {
          // Non-fatal
        }
      }
      setParsed(applied.result);
      setMappingTable(null);
      setStep(2);
    }
  };

  const handlePasteSubmit = async () => {
    const extracted = parseTextTable(pastedText);
    if (!extracted) {
      Alert.alert('No table found', 'Could not find rows with dates and amounts in the pasted text.');
      return;
    }
    setPasteModalVisible(false);
    setPastedText('');
    setErrorMsg(null);
    await runTablePipeline(extracted);
  };

  const handleManualSubmit = () => {
    const isoStart = parseFlexibleDate(manualStartDate.trim(), 'DMY');
    const emi = Number.parseFloat(manualEmiAmount.replace(/,/g, '').trim());
    const months = Number.parseInt(manualMonths.trim(), 10);

    if (!isoStart) {
      Alert.alert('Invalid date', 'Enter the first due date as DD/MM/YYYY or YYYY-MM-DD.');
      return;
    }
    if (!Number.isFinite(emi) || emi <= 0) {
      Alert.alert('Invalid amount', 'Enter a positive EMI amount.');
      return;
    }
    if (!Number.isInteger(months) || months < 1 || months > 360) {
      Alert.alert('Invalid months', 'Enter a number of months between 1 and 360.');
      return;
    }

    const rows: NewInstallment[] = [];
    for (let i = 0; i < months; i++) {
      rows.push({
        instl_no: i + 1,
        due_date: addMonthsISO(isoStart, i),
        opening_principal: 0,
        instl_amt: emi,
        principal: 0,
        interest: 0,
        closing_principal: 0,
        total_amt_due: emi,
        rate: null,
        instl_type: 'EMI',
        kind: 'MIXED',
      });
    }

    const warnings = validateInstallments(rows);
    setManualModalVisible(false);
    setManualStartDate('');
    setManualEmiAmount('');
    setManualMonths('');
    setErrorMsg(null);
    setParsed({
      metadata: {
        customerMasked: '••••',
        agreementNoMasked: 'Manual',
        tenor: months,
      },
      rows,
      warnings,
    });
    setStep(2);
  };

  const commitImport = async () => {
    if (!parsed) return;
    setSaving(true);
    try {
      const count = await importSchedule(
        {
          customer_masked: parsed.metadata.customerMasked,
          agreement_no_masked: parsed.metadata.agreementNoMasked,
          tenor: parsed.metadata.tenor,
          imported_at: new Date().toISOString(),
        },
        parsed.rows
      );
      setScheduledCount(count);
      setStep(3);
    } catch (err) {
      Alert.alert(
        'Import failed',
        err instanceof Error ? err.message : 'Unable to save schedule.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirm = () => {
    if (!parsed) return;
    if (existingLoan) {
      Alert.alert(
        'Replace existing schedule?',
        'You already have an imported schedule. Replacing it will carry over your paid status for matching due dates.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Replace', style: 'destructive', onPress: commitImport },
        ]
      );
    } else {
      commitImport();
    }
  };

  const renderPreviewRow = ({ item, index }: { item: NewInstallment; index: number }) => {
    const rowWarnings = warningByRow.get(index);
    return (
      <View
        style={[
          styles.previewRow,
          {
            backgroundColor: rowWarnings ? theme.warningSoft : theme.surface,
            borderColor: rowWarnings ? theme.warning : theme.border,
          },
        ]}
      >
        <View style={styles.previewRowTop}>
          <Text style={[styles.previewNo, { color: theme.textMuted }]}>#{item.instl_no}</Text>
          <Text style={[styles.previewDate, { color: theme.text }]}>
            {formatFullDate(item.due_date)}
          </Text>
          <TypeChip kind={item.kind} />
          <Text style={[styles.previewAmt, { color: theme.text }]}>
            {formatINR(item.total_amt_due)}
          </Text>
        </View>
        {rowWarnings && (
          <Text style={[styles.warningText, { color: theme.warning }]}>
            ⚠ {rowWarnings.join(' · ')}
          </Text>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <PdfReaderWebView
        request={readerRequest}
        onSuccess={handlePdfSuccess}
        onProgress={(pageNum, numPages) => setPageProgress(`Reading page ${pageNum} of ${numPages}...`)}
        onPasswordRequired={handlePasswordRequired}
        onError={handleReaderError}
      />

      {/* Header */}
      <View style={styles.header}>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Import Schedule</Text>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Close import"
          style={styles.closeBtn}
        >
          <Ionicons name="close" size={24} color={theme.text} />
        </Pressable>
      </View>

      {/* Stepper */}
      <View style={styles.stepper}>
        {(['Choose file', 'Preview', 'Done'] as const).map((label, idx) => {
          const num = (idx + 1) as Step;
          const active = step === num;
          const completed = step > num;
          return (
            <View key={label} style={styles.stepItem}>
              <View
                style={[
                  styles.stepCircle,
                  {
                    backgroundColor: active || completed ? theme.primary : theme.surfaceSecondary,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.stepNum,
                    { color: active || completed ? theme.primaryText : theme.textMuted },
                  ]}
                >
                  {completed ? '✓' : num}
                </Text>
              </View>
              <Text
                style={[
                  styles.stepLabel,
                  { color: active ? theme.text : theme.textMuted, fontWeight: active ? '600' : '400' },
                ]}
              >
                {label}
              </Text>
            </View>
          );
        })}
      </View>

      {/* Step 1: Choose File or Map Columns */}
      {step === 1 && mappingTable && (
        <View style={styles.stepContent}>
          <MapColumnsView
            table={mappingTable}
            mapping={columnMapping}
            dateFormat={dateFormat}
            smartImportEnabled={settings.smart_import_enabled}
            onChangeMapping={setColumnMapping}
            onChangeDateFormat={setDateFormat}
            onTrySmartImport={handleOpenSmartImport}
            onBack={() => setMappingTable(null)}
            onConfirm={handleConfirmMapping}
          />
        </View>
      )}

      {step === 1 && !mappingTable && (
        <ScrollView style={styles.stepContent} contentContainerStyle={{ paddingBottom: 24 }}>
          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={[styles.iconBadge, { backgroundColor: theme.primarySoft }]}>
              <Ionicons name="document-text-outline" size={36} color={theme.primary} />
            </View>
            <Text style={[styles.cardTitle, { color: theme.text }]}>
              Loan Repayment Schedule
            </Text>
            <Text style={[styles.cardSubtitle, { color: theme.textSecondary }]}>
              Select your repayment schedule PDF from any lender. We’ll extract every due date and
              amount locally.
            </Text>

            <Pressable
              onPress={handlePickPdf}
              disabled={parsing}
              style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
              accessibilityRole="button"
              accessibilityLabel="Select repayment schedule PDF"
            >
              {parsing ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <ActivityIndicator color={theme.primaryText} />
                  {pageProgress && (
                    <Text style={[styles.primaryBtnText, { color: theme.primaryText }]}>
                      {pageProgress}
                    </Text>
                  )}
                </View>
              ) : (
                <>
                  <Ionicons name="folder-open-outline" size={20} color={theme.primaryText} />
                  <Text style={[styles.primaryBtnText, { color: theme.primaryText }]}>
                    Select repayment schedule PDF
                  </Text>
                </>
              )}
            </Pressable>

            <View style={styles.fallbackRow}>
              <Pressable
                onPress={() => setPasteModalVisible(true)}
                style={[styles.fallbackBtn, { borderColor: theme.border, backgroundColor: theme.surfaceSecondary }]}
                accessibilityRole="button"
              >
                <Ionicons name="clipboard-outline" size={16} color={theme.text} />
                <Text style={[styles.fallbackBtnText, { color: theme.text }]}>Paste table text</Text>
              </Pressable>
              <Pressable
                onPress={() => setManualModalVisible(true)}
                style={[styles.fallbackBtn, { borderColor: theme.border, backgroundColor: theme.surfaceSecondary }]}
                accessibilityRole="button"
              >
                <Ionicons name="create-outline" size={16} color={theme.text} />
                <Text style={[styles.fallbackBtnText, { color: theme.text }]}>Enter manually</Text>
              </Pressable>
            </View>

            <View style={[styles.privacyBox, { backgroundColor: theme.surfaceSecondary }]}>
              <Ionicons name="shield-checkmark-outline" size={18} color={theme.success} />
              <Text style={[styles.privacyText, { color: theme.textSecondary }]}>
                Read on your phone only. Nothing is uploaded.
              </Text>
            </View>

            {errorMsg && (
              <View style={[styles.errorBox, { backgroundColor: theme.dangerSoft }]}>
                <Text style={[styles.errorText, { color: theme.danger }]}>{errorMsg}</Text>
              </View>
            )}
          </View>
        </ScrollView>
      )}

      {/* Step 2: Preview */}
      {step === 2 && parsed && (
        <View style={styles.stepContent}>
          <View style={[styles.summaryCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.summaryRow}>
              <View>
                <Text style={[styles.summaryLabel, { color: theme.textMuted }]}>Rows found</Text>
                <Text style={[styles.summaryValue, { color: theme.text }]}>{parsed.rows.length}</Text>
              </View>
              <View style={styles.summaryRight}>
                <Text style={[styles.summaryLabel, { color: theme.textMuted }]}>Total payable</Text>
                <Text style={[styles.summaryValue, { color: theme.text }]}>
                  {formatINR(totalPayable)}
                </Text>
              </View>
            </View>
            <Text style={[styles.dateRangeText, { color: theme.textSecondary }]}>
              {dateRange} · Agreement {parsed.metadata.agreementNoMasked}
            </Text>
            {parsed.warnings.length > 0 && (
              <View style={[styles.warningBanner, { backgroundColor: theme.warningSoft }]}>
                <Text style={[styles.warningBannerText, { color: theme.warning }]}>
                  {parsed.warnings.length} row(s) have validation warnings highlighted below.
                </Text>
              </View>
            )}
          </View>

          <FlatList
            data={parsed.rows}
            keyExtractor={(item, idx) => `${item.instl_no}-${idx}`}
            renderItem={renderPreviewRow}
            contentContainerStyle={styles.previewList}
          />

          <View style={styles.footerActions}>
            <Pressable
              onPress={() => {
                setParsed(null);
                setStep(1);
              }}
              style={[styles.secondaryBtn, { borderColor: theme.border, backgroundColor: theme.surface }]}
              accessibilityRole="button"
            >
              <Text style={[styles.secondaryBtnText, { color: theme.text }]}>Re-pick file</Text>
            </Pressable>
            <Pressable
              onPress={handleConfirm}
              disabled={saving}
              style={[styles.confirmBtn, { backgroundColor: theme.primary }]}
              accessibilityRole="button"
            >
              {saving ? (
                <ActivityIndicator color={theme.primaryText} />
              ) : (
                <Text style={[styles.primaryBtnText, { color: theme.primaryText }]}>Confirm</Text>
              )}
            </Pressable>
          </View>
        </View>
      )}

      {/* Step 3: Done */}
      {step === 3 && (
        <View style={styles.stepContent}>
          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={[styles.iconBadge, { backgroundColor: theme.successSoft }]}>
              <Ionicons name="checkmark-circle" size={44} color={theme.success} />
            </View>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Schedule Imported</Text>
            <Text style={[styles.cardSubtitle, { color: theme.textSecondary }]}>
              {scheduledCount > 0
                ? `${scheduledCount} upcoming reminder${scheduledCount === 1 ? '' : 's'} scheduled on your device.`
                : 'Your schedule is saved. Enable notifications in Settings to receive reminders.'}
            </Text>
            <Pressable
              onPress={() => router.replace('/(tabs)')}
              style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
              accessibilityRole="button"
            >
              <Text style={[styles.primaryBtnText, { color: theme.primaryText }]}>Go to Home</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* Password Prompt Modal */}
      <Modal
        visible={passwordModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPasswordModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.surface }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>PDF Password Required</Text>
            <Text style={[styles.modalSubtitle, { color: theme.textSecondary }]}>
              {passwordIncorrect
                ? 'Incorrect password. Please try again. Your password is never saved.'
                : 'Enter the password to unlock this PDF. It is used once in memory and never stored.'}
            </Text>
            <TextInput
              value={passwordInput}
              onChangeText={setPasswordInput}
              placeholder="Enter PDF password"
              placeholderTextColor={theme.textMuted}
              secureTextEntry
              autoFocus
              style={[
                styles.input,
                { color: theme.text, borderColor: passwordIncorrect ? theme.danger : theme.border },
              ]}
            />
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => {
                  setPasswordModalVisible(false);
                  setPasswordInput('');
                  pdfBase64Ref.current = null;
                }}
                style={[styles.secondaryBtn, { borderColor: theme.border }]}
              >
                <Text style={[styles.secondaryBtnText, { color: theme.text }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleRetryPassword}
                style={[styles.confirmBtn, { backgroundColor: theme.primary }]}
              >
                <Text style={[styles.primaryBtnText, { color: theme.primaryText }]}>Unlock</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Paste Table Text Modal */}
      <Modal
        visible={pasteModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPasteModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.surface }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>Paste table text</Text>
            <Text style={[styles.modalSubtitle, { color: theme.textSecondary }]}>
              Paste copied rows from your bank statement or PDF. Works with or without a header row.
            </Text>
            <TextInput
              value={pastedText}
              onChangeText={setPastedText}
              placeholder="e.g. 1  05-Jun-2026  12,500"
              placeholderTextColor={theme.textMuted}
              multiline
              numberOfLines={6}
              textAlignVertical="top"
              style={[
                styles.input,
                { color: theme.text, borderColor: theme.border, minHeight: 130 },
              ]}
            />
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setPasteModalVisible(false)}
                style={[styles.secondaryBtn, { borderColor: theme.border }]}
              >
                <Text style={[styles.secondaryBtnText, { color: theme.text }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handlePasteSubmit}
                style={[styles.confirmBtn, { backgroundColor: theme.primary }]}
              >
                <Text style={[styles.primaryBtnText, { color: theme.primaryText }]}>Parse</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Enter Manually Modal */}
      <Modal
        visible={manualModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setManualModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.surface }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>Enter schedule manually</Text>
            <Text style={[styles.modalSubtitle, { color: theme.textSecondary }]}>
              Generates a fixed monthly EMI schedule on your device.
            </Text>
            <TextInput
              value={manualStartDate}
              onChangeText={setManualStartDate}
              placeholder="First due date (DD/MM/YYYY)"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text, borderColor: theme.border }]}
            />
            <TextInput
              value={manualEmiAmount}
              onChangeText={setManualEmiAmount}
              placeholder="EMI amount (e.g. 12500)"
              placeholderTextColor={theme.textMuted}
              keyboardType="numeric"
              style={[styles.input, { color: theme.text, borderColor: theme.border }]}
            />
            <TextInput
              value={manualMonths}
              onChangeText={setManualMonths}
              placeholder="Number of months (e.g. 24)"
              placeholderTextColor={theme.textMuted}
              keyboardType="number-pad"
              style={[styles.input, { color: theme.text, borderColor: theme.border }]}
            />
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setManualModalVisible(false)}
                style={[styles.secondaryBtn, { borderColor: theme.border }]}
              >
                <Text style={[styles.secondaryBtnText, { color: theme.text }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleManualSubmit}
                style={[styles.confirmBtn, { backgroundColor: theme.primary }]}
              >
                <Text style={[styles.primaryBtnText, { color: theme.primaryText }]}>Generate</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <SmartImportConsentModal
        visible={consentVisible}
        payload={redactedPayload}
        loading={smartLoading}
        onCancel={() => setConsentVisible(false)}
        onSend={handleSendSmartImport}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  headerTitle: { fontSize: 20, fontWeight: '700' },
  closeBtn: { padding: 4 },
  stepper: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  stepItem: { alignItems: 'center', gap: 6 },
  stepCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNum: { fontSize: 13, fontWeight: '700' },
  stepLabel: { fontSize: 12 },
  stepContent: { flex: 1, paddingHorizontal: 20 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    marginTop: 16,
    gap: 14,
  },
  iconBadge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { fontSize: 19, fontWeight: '700', textAlign: 'center' },
  cardSubtitle: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 12,
    width: '100%',
    marginTop: 4,
  },
  primaryBtnText: { fontSize: 15, fontWeight: '600' },
  fallbackRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  fallbackBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 11,
    paddingHorizontal: 10,
  },
  fallbackBtnText: { fontSize: 13, fontWeight: '600' },
  privacyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    width: '100%',
  },
  privacyText: { fontSize: 13, flex: 1 },
  errorBox: { padding: 12, borderRadius: 10, width: '100%' },
  errorText: { fontSize: 13, textAlign: 'center' },
  summaryCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 8,
    marginBottom: 12,
  },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between' },
  summaryRight: { alignItems: 'flex-end' },
  summaryLabel: { fontSize: 12 },
  summaryValue: {
    fontSize: 18,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  dateRangeText: { fontSize: 13 },
  warningBanner: { padding: 10, borderRadius: 10, marginTop: 4 },
  warningBannerText: { fontSize: 13, fontWeight: '500' },
  previewList: { gap: 8, paddingBottom: 16 },
  previewRow: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 6,
  },
  previewRowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  previewNo: { fontSize: 13, width: 34, fontVariant: ['tabular-nums'] },
  previewDate: { fontSize: 13, flex: 1 },
  previewAmt: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  warningText: { fontSize: 12 },
  footerActions: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 14,
  },
  secondaryBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: { fontSize: 15, fontWeight: '600' },
  confirmBtn: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    borderRadius: 16,
    padding: 20,
    gap: 12,
  },
  modalTitle: { fontSize: 18, fontWeight: '700' },
  modalSubtitle: { fontSize: 14, lineHeight: 20 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 4,
  },
});
