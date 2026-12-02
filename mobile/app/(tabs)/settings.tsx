import Constants from 'expo-constants';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Text, useThemeColor } from '@/components/Themed';
import { Button, ErrorMessage } from '@/components/ui';
import { apiBaseUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth';

function InfoRow({ label, value }: { label: string; value: string }) {
  const muted = useThemeColor({}, 'textMuted');

  return (
    <View style={styles.row}>
      <Text style={[styles.label, { color: muted }]}>{label}</Text>
      <Text style={styles.value} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

export default function SettingsScreen() {
  const { user, signOut } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState(false);
  const background = useThemeColor({}, 'background');
  const border = useThemeColor({}, 'border');
  const card = useThemeColor({}, 'card');

  return (
    <View style={[styles.container, { backgroundColor: background }]}>
      <Text style={styles.title}>Settings</Text>

      <View style={[styles.card, { backgroundColor: card, borderColor: border }]}>
        {user && <InfoRow label="Signed in as" value={user.email} />}
        <InfoRow label="App version" value={Constants.expoConfig?.version ?? '0.1.0'} />
        <InfoRow label="API URL" value={apiBaseUrl} />
        <InfoRow label="Platform" value={Platform.OS} />
      </View>

      {error && <ErrorMessage>Could not clear the saved session. Try again.</ErrorMessage>}
      <Button label={signingOut ? 'Signing out…' : 'Sign out'} disabled={signingOut} secondary onPress={() => {
        setSigningOut(true);
        setError(false);
        void signOut().catch(() => { setError(true); setSigningOut(false); });
      }} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 88,
    gap: 16,
  },
  title: {
    fontSize: 34,
    fontWeight: '700',
    lineHeight: 40,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    gap: 14,
    padding: 20,
  },
  row: {
    gap: 4,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  value: {
    fontSize: 15,
  },
});
