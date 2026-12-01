import { DarkTheme, LightTheme } from '@/src/theme/colors';

export default {
  light: {
    text: LightTheme.text,
    background: LightTheme.background,
    tint: LightTheme.primary,
    tabIconDefault: LightTheme.textMuted,
    tabIconSelected: LightTheme.primary,
  },
  dark: {
    text: DarkTheme.text,
    background: DarkTheme.background,
    tint: DarkTheme.primary,
    tabIconDefault: DarkTheme.textMuted,
    tabIconSelected: DarkTheme.primary,
  },
};
