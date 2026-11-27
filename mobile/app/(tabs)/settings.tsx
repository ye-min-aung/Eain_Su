import Constants from 'expo-constants';
import { Platform, StyleSheet, View } from 'react-native';

import { Text, useThemeColor } from '@/components/Themed';
import { apiBaseUrl } from '@/lib/api';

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
  const background = useThemeColor({}, 'background');
  const border = useThemeColor({}, 'border');
  const card = useThemeColor({}, 'card');
  const muted = useThemeColor({}, 'textMuted');

  return (
    <View style={[styles.container, { backgroundColor: background }]}>
      <Text style={styles.title}>Settings</Text>

      <View style={[styles.card, { backgroundColor: card, borderColor: border }]}>
        <InfoRow label="App version" value={Constants.expoConfig?.version ?? '0.1.0'} />
        <InfoRow label="API URL" value={apiBaseUrl} />
        <InfoRow label="Platform" value={Platform.OS} />
      </View>

      <Text style={[styles.note, { color: muted }]}>
        Profile, apartment, and notification settings arrive in later milestones.
      </Text>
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
  note: {
    fontSize: 13,
    lineHeight: 20,
  },
});
