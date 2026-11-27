import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Text, useThemeColor } from '@/components/Themed';
import { apiBaseUrl, getHealth, type HealthResponse } from '@/lib/api';

type HealthState =
  | { kind: 'loading' }
  | { kind: 'ok'; data: HealthResponse }
  | { kind: 'error'; message: string };

const REQUEST_TIMEOUT_MS = 8000;

function describeError(error: unknown): string {
  if (error instanceof Error && error.name === 'AbortError') {
    return 'The API did not respond in time.';
  }

  if (error instanceof Error) {
    return error.message;
  }

  return 'Could not reach the API.';
}

function ApiStatusCard({ onRetry }: { onRetry: () => void }) {
  const [state, setState] = useState<HealthState>({ kind: 'loading' });

  const border = useThemeColor({}, 'border');
  const card = useThemeColor({}, 'card');
  const muted = useThemeColor({}, 'textMuted');
  const tint = useThemeColor({}, 'tint');

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    getHealth(controller.signal)
      .then((data) => {
        if (active) {
          setState({ kind: 'ok', data });
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setState({ kind: 'error', message: describeError(error) });
        }
      })
      .finally(() => clearTimeout(timeout));

    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, []);

  return (
    <View style={[styles.card, { backgroundColor: card, borderColor: border }]}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>API status</Text>
        {state.kind === 'loading' ? (
          <ActivityIndicator color={tint} size="small" />
        ) : (
          <View
            style={[
              styles.badge,
              { backgroundColor: state.kind === 'ok' ? '#dcfce7' : '#fee2e2' },
            ]}
          >
            <Text
              style={[
                styles.badgeText,
                { color: state.kind === 'ok' ? '#166534' : '#991b1b' },
              ]}
            >
              {state.kind === 'ok' ? 'Online' : 'Offline'}
            </Text>
          </View>
        )}
      </View>

      {state.kind === 'loading' && (
        <Text style={[styles.row, { color: muted }]}>Checking the server...</Text>
      )}

      {state.kind === 'ok' && (
        <>
          <Text style={styles.row}>Service: {state.data.service}</Text>
          <Text style={styles.row}>Uptime: {state.data.uptime}s</Text>
          <Text style={styles.row}>
            Checked: {new Date(state.data.timestamp).toLocaleTimeString()}
          </Text>
        </>
      )}

      {state.kind === 'error' && (
        <>
          <Text style={[styles.row, styles.error]}>{state.message}</Text>
          <Text style={[styles.row, { color: muted }]}>
            Is the API running on your machine?
          </Text>
        </>
      )}

      <Text style={[styles.endpoint, { color: muted }]} numberOfLines={1}>
        {apiBaseUrl}/health
      </Text>

      <Pressable
        accessibilityRole="button"
        onPress={onRetry}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: tint, opacity: pressed ? 0.8 : 1 },
        ]}
      >
        <Text style={styles.buttonText}>Check again</Text>
      </Pressable>
    </View>
  );
}

export default function HomeScreen() {
  const [attempt, setAttempt] = useState(0);

  const background = useThemeColor({}, 'background');
  const muted = useThemeColor({}, 'textMuted');
  const tint = useThemeColor({}, 'tint');

  return (
    <View style={[styles.container, { backgroundColor: background }]}>
      <Text style={[styles.eyebrow, { color: tint }]}>EAIN SU</Text>
      <Text style={styles.title}>Your apartment, in sync.</Text>
      <Text style={[styles.subtitle, { color: muted }]}>
        Track bills, chores, and power status together.
      </Text>

      <ApiStatusCard
        key={attempt}
        onRetry={() => setAttempt((value) => value + 1)}
      />

      <Text style={[styles.hint, { color: muted }]}>
        Next up: sign in, then create or join your apartment.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 88,
    gap: 12,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 2,
  },
  title: {
    fontSize: 34,
    fontWeight: '700',
    lineHeight: 40,
  },
  subtitle: {
    fontSize: 16,
    lineHeight: 24,
    marginBottom: 12,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    gap: 10,
    padding: 20,
  },
  cardHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  row: {
    fontSize: 14,
    lineHeight: 20,
  },
  error: {
    color: '#b91c1c',
  },
  endpoint: {
    fontSize: 12,
    marginTop: 4,
  },
  button: {
    alignItems: 'center',
    borderRadius: 10,
    marginTop: 8,
    paddingVertical: 12,
  },
  buttonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  hint: {
    fontSize: 13,
    lineHeight: 20,
    marginTop: 8,
  },
});
