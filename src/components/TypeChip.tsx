import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { InstallmentKind } from '@/src/db/types';
import { useAppTheme } from '@/src/theme/useAppTheme';

interface TypeChipProps {
  kind: InstallmentKind;
}

const LABELS: Record<InstallmentKind, string> = {
  PRINCIPAL: 'Principal',
  INTEREST: 'Interest',
  MIXED: 'Mixed',
};

export function TypeChip({ kind }: TypeChipProps) {
  const theme = useAppTheme();

  const bg =
    kind === 'PRINCIPAL'
      ? theme.principalChipBg
      : kind === 'INTEREST'
      ? theme.interestChipBg
      : theme.mixedChipBg;

  const fg =
    kind === 'PRINCIPAL'
      ? theme.principalChipText
      : kind === 'INTEREST'
      ? theme.interestChipText
      : theme.mixedChipText;

  return (
    <View style={[styles.chip, { backgroundColor: bg }]} accessibilityLabel={`Type ${LABELS[kind]}`}>
      <Text style={[styles.text, { color: fg }]}>{LABELS[kind]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    alignSelf: 'flex-start',
  },
  text: {
    fontSize: 12,
    fontWeight: '600',
  },
});
