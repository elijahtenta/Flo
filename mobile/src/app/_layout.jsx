import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import { Stack } from 'expo-router/stack';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme } from 'react-native';

import { Opening } from '@/components/opening';
import { palettes } from '@/theme';

export default function RootLayout() {
  const dark = useColorScheme() === 'dark';
  const c = dark ? palettes.dark : palettes.light;
  const base = dark ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: { ...base.colors, background: c.page, card: c.page, text: c.text, border: c.page, primary: c.sell },
  };

  // No header bar: the screen draws its own title, so the glass and the backdrop run to the top.
  return (
    <ThemeProvider value={theme}>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.page } }} />
      <Opening name="BTC order flow" logo={require('@/assets/images/icon.png')} background={c.page} color={c.text} />
    </ThemeProvider>
  );
}
