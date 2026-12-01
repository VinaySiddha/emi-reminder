import { useColorScheme } from '@/components/useColorScheme';
import { AppTheme, DarkTheme, LightTheme } from './colors';

export function useAppTheme(): AppTheme {
  const scheme = useColorScheme();
  return scheme === 'dark' ? DarkTheme : LightTheme;
}
