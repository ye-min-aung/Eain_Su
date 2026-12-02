import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { useColorScheme } from '@/components/useColorScheme';
import { Button, ErrorMessage, Page, Subtitle } from '@/components/ui';
import { AuthProvider, useAuth } from '@/lib/auth';

export { ErrorBoundary } from 'expo-router';

export const unstable_settings = {
  anchor: '(tabs)',
};

function AppNavigator() {
  const { user, restoring, restoreError, restore } = useAuth();
  if (restoring || restoreError) {
    return (
      <Page>
        {restoring ? <Subtitle>Restoring your session…</Subtitle> : <>
          <ErrorMessage>{restoreError}</ErrorMessage>
          <Button label="Try again" onPress={() => { void restore(); }} />
        </>}
      </Page>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={Boolean(user)}>
        <Stack.Screen name="(tabs)" />
      </Stack.Protected>
      <Stack.Protected guard={!user}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const colorScheme = useColorScheme();

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <AuthProvider><AppNavigator /></AuthProvider>
      <StatusBar style="auto" />
    </ThemeProvider>
  );
}
