import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ColumnField, DateFormatPreference } from '@/src/db/types';
import { ExtractedTable } from '@/src/pdf/rowFinder';
import { useAppTheme } from '@/src/theme/useAppTheme';

const FIELD_OPTIONS: { value: ColumnField; label: string }[] = [
  { value: 'ignore', label: 'Ignore' },
  { value: 'instl_no', label: 'Instalment no' },
  { value: 'due_date', label: 'Due date' },
  { value: 'amount', label: 'Amount' },
  { value: 'principal', label: 'Principal' },
  { value: 'interest', label: 'Interest' },
  { value: 'balance', label: 'Balance' },
];

const DATE_FORMATS: { value: DateFormatPreference; label: string }[] = [
  { value: 'DMY', label: 'DD/MM/YYYY' },
  { value: 'MDY', label: 'MM/DD/YYYY' },
  { value: 'YMD', label: 'YYYY-MM-DD' },
];

interface MapColumnsViewProps {
  table: ExtractedTable;
  mapping: ColumnField[];
  dateFormat: DateFormatPreference;
  smartImportEnabled: boolean;
  onChangeMapping: (next: ColumnField[]) => void;
  onChangeDateFormat: (next: DateFormatPreference) => void;
  onTrySmartImport: () => void;
  onBack: () => void;
  onConfirm: () => void;
}

export function MapColumnsView({
  table,
  mapping,
  dateFormat,
  smartImportEnabled,
  onChangeMapping,
  onChangeDateFormat,
  onTrySmartImport,
  onBack,
  onConfirm,
}: MapColumnsViewProps) {
  const theme = useAppTheme();
  const [pickerCol, setPickerCol] = useState<number | null>(null);

  const sampleRows = table.rows.slice(0, 3);
  const hasRequired =
    mapping.includes('due_date') &&
    (mapping.includes('amount') || mapping.includes('total_amt_due'));

  const fieldLabel = (field: ColumnField) =>
    FIELD_OPTIONS.find((o) => o.value === field)?.label ?? field;

  return (
    <View style={styles.container}>
      <View style={[styles.infoCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Text style={[styles.title, { color: theme.text }]}>Map Columns</Text>
        <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
          Confirm which column is Due date and Amount. Your mapping will be saved as a template for
          future imports.
        </Text>

        <View style={styles.dateFormatRow}>
          <Text style={[styles.dateLabel, { color: theme.textMuted }]}>Date format:</Text>
          {DATE_FORMATS.map((fmt) => {
            const active = dateFormat === fmt.value;
            return (
              <Pressable
                key={fmt.value}
                onPress={() => onChangeDateFormat(fmt.value)}
                style={[
                  styles.fmtChip,
                  {
                    backgroundColor: active ? theme.primarySoft : theme.surfaceSecondary,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: active ? '600' : '400',
                    color: active ? theme.primary : theme.textSecondary,
                  }}
                >
                  {fmt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {smartImportEnabled && (
          <Pressable
            onPress={onTrySmartImport}
            style={[styles.smartBtn, { borderColor: theme.primary, backgroundColor: theme.primarySoft }]}
            accessibilityRole="button"
          >
            <Ionicons name="sparkles-outline" size={16} color={theme.primary} />
            <Text style={[styles.smartBtnText, { color: theme.primary }]}>Try Smart import</Text>
          </Pressable>
        )}
      </View>

      <ScrollView horizontal style={styles.tableScroll} contentContainerStyle={styles.tableContent}>
        <View>
          {/* Dropdowns + Detected Headers */}
          <View style={styles.row}>
            {table.headers.map((header, idx) => (
              <View
                key={`hdr-${idx}`}
                style={[styles.cell, styles.headerCell, { backgroundColor: theme.surfaceSecondary, borderColor: theme.border }]}
              >
                <Pressable
                  onPress={() => setPickerCol(idx)}
                  style={[styles.dropdown, { backgroundColor: theme.surface, borderColor: theme.primary }]}
                >
                  <Text style={[styles.dropdownText, { color: theme.primary }]} numberOfLines={1}>
                    {fieldLabel(mapping[idx] ?? 'ignore')}
                  </Text>
                  <Ionicons name="chevron-down" size={14} color={theme.primary} />
                </Pressable>
                <Text style={[styles.detectedHeader, { color: theme.textMuted }]} numberOfLines={2}>
                  {header || `Col ${idx + 1}`}
                </Text>
              </View>
            ))}
          </View>

          {/* 3 Sample Rows */}
          {sampleRows.map((row, rIdx) => (
            <View key={`sample-${rIdx}`} style={styles.row}>
              {table.headers.map((_, cIdx) => (
                <View
                  key={`cell-${rIdx}-${cIdx}`}
                  style={[styles.cell, { backgroundColor: theme.surface, borderColor: theme.border }]}
                >
                  <Text style={[styles.cellText, { color: theme.text }]} numberOfLines={2}>
                    {row[cIdx] ?? ''}
                  </Text>
                </View>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          onPress={onBack}
          style={[styles.footerBtn, styles.secondaryBtn, { borderColor: theme.border, backgroundColor: theme.surface }]}
        >
          <Text style={[styles.footerBtnText, { color: theme.text }]}>Back</Text>
        </Pressable>
        <Pressable
          onPress={onConfirm}
          disabled={!hasRequired}
          style={[
            styles.footerBtn,
            { backgroundColor: hasRequired ? theme.primary : theme.surfaceSecondary },
          ]}
        >
          <Text
            style={[
              styles.footerBtnText,
              { color: hasRequired ? theme.primaryText : theme.textMuted },
            ]}
          >
            Preview schedule
          </Text>
        </Pressable>
      </View>

      <Modal visible={pickerCol !== null} transparent animationType="fade" onRequestClose={() => setPickerCol(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setPickerCol(null)}>
          <View style={[styles.pickerCard, { backgroundColor: theme.surface }]}>
            <Text style={[styles.pickerTitle, { color: theme.text }]}>
              Map column: {pickerCol !== null ? table.headers[pickerCol] || `Col ${pickerCol + 1}` : ''}
            </Text>
            {FIELD_OPTIONS.map((opt) => {
              const selected = pickerCol !== null && mapping[pickerCol] === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => {
                    if (pickerCol !== null) {
                      const next = [...mapping];
                      next[pickerCol] = opt.value;
                      onChangeMapping(next);
                    }
                    setPickerCol(null);
                  }}
                  style={[
                    styles.pickerOption,
                    { backgroundColor: selected ? theme.primarySoft : 'transparent' },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 15,
                      fontWeight: selected ? '600' : '400',
                      color: selected ? theme.primary : theme.text,
                    }}
                  >
                    {opt.label}
                  </Text>
                  {selected && <Ionicons name="checkmark" size={18} color={theme.primary} />}
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  infoCard: { borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 12 },
  title: { fontSize: 17, fontWeight: '700', marginBottom: 4 },
  subtitle: { fontSize: 13, lineHeight: 18, marginBottom: 10 },
  dateFormatRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  dateLabel: { fontSize: 12, marginRight: 4 },
  fmtChip: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  smartBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 9,
  },
  smartBtnText: { fontSize: 14, fontWeight: '600' },
  tableScroll: { flex: 1 },
  tableContent: { paddingBottom: 12 },
  row: { flexDirection: 'row' },
  cell: {
    width: 126,
    borderWidth: 1,
    padding: 8,
    justifyContent: 'center',
  },
  headerCell: { justifyContent: 'flex-start', gap: 6 },
  dropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  dropdownText: { fontSize: 12, fontWeight: '600', flex: 1 },
  detectedHeader: { fontSize: 11 },
  cellText: { fontSize: 12 },
  footer: { flexDirection: 'row', gap: 10, paddingTop: 12 },
  footerBtn: { flex: 1, borderRadius: 10, paddingVertical: 13, alignItems: 'center' },
  secondaryBtn: { borderWidth: 1 },
  footerBtnText: { fontSize: 15, fontWeight: '600' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 24,
  },
  pickerCard: { borderRadius: 14, padding: 14 },
  pickerTitle: { fontSize: 15, fontWeight: '700', marginBottom: 8 },
  pickerOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
});
