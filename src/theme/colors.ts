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
  background: '#000000',
  surface: '#0F0F12',
  surfaceSecondary: '#18181D',
  text: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  border: '#26262C',
  primary: '#2563EB',
  primarySoft: '#102247',
  primaryText: '#FFFFFF',
  success: '#22C55E',
  successSoft: '#10291B',
  warning: '#F59E0B',
  warningSoft: '#2E1F0A',
  danger: '#EF4444',
  dangerSoft: '#2E1114',
  principalChipBg: '#102247',
  principalChipText: '#60A5FA',
  interestChipBg: '#2E1F0A',
  interestChipText: '#FCD34D',
  mixedChipBg: '#241438',
  mixedChipText: '#D8B4FE',
  tabBarBg: 'rgba(18, 18, 22, 0.65)',
};
