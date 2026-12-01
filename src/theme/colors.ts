export interface AppTheme {
  background: string;
  surface: string;
  surfaceSecondary: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  primary: string;
  primarySoft: string;
  primaryText: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  principalChipBg: string;
  principalChipText: string;
  interestChipBg: string;
  interestChipText: string;
  mixedChipBg: string;
  mixedChipText: string;
  tabBarBg: string;
}

export const LightTheme: AppTheme = {
  background: '#F5F7FB',
  surface: '#FFFFFF',
  surfaceSecondary: '#EEF2F8',
  text: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  border: '#E2E8F0',
  primary: '#1F4FD8',
  primarySoft: '#EBF0FF',
  primaryText: '#FFFFFF',
  success: '#16A34A',
  successSoft: '#DCFCE7',
  warning: '#D97706',
  warningSoft: '#FEF3C7',
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  principalChipBg: '#EBF0FF',
  principalChipText: '#1F4FD8',
  interestChipBg: '#FEF3C7',
  interestChipText: '#B45309',
  mixedChipBg: '#F3E8FF',
  mixedChipText: '#7E22CE',
  tabBarBg: '#FFFFFF',
};

export const DarkTheme: AppTheme = {
  background: '#0B1120',
  surface: '#151E32',
  surfaceSecondary: '#1E293B',
  text: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  border: '#263349',
  primary: '#4B7BFF',
  primarySoft: '#1B2A4A',
  primaryText: '#FFFFFF',
  success: '#22C55E',
  successSoft: '#143322',
  warning: '#F59E0B',
  warningSoft: '#3B280D',
  danger: '#EF4444',
  dangerSoft: '#3B1619',
  principalChipBg: '#1B2A4A',
  principalChipText: '#93B4FF',
  interestChipBg: '#3B280D',
  interestChipText: '#FCD34D',
  mixedChipBg: '#2E1A47',
  mixedChipText: '#D8B4FE',
  tabBarBg: '#111827',
};
