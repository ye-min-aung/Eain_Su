import type { ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, type TextInputProps, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text, useThemeColor } from './Themed';
import { useLanguage } from '@/lib/language';

export function Page({ children, refreshing = false, onRefresh }: { children: ReactNode; refreshing?: boolean; onRefresh?: () => void }) {
  const background = useThemeColor({}, 'background');
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: background }]}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> : undefined}>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function Heading({ children }: { children: ReactNode }) { return <Text accessibilityRole="header" style={styles.heading}>{children}</Text>; }
export function Subtitle({ children }: { children: ReactNode }) {
  const muted = useThemeColor({}, 'textMuted');
  return <Text style={[styles.subtitle, { color: muted }]}>{children}</Text>;
}
export function Panel({ children }: { children: ReactNode }) {
  const border = useThemeColor({}, 'border');
  const card = useThemeColor({}, 'card');
  return <View style={[styles.panel, { borderColor: border, backgroundColor: card }]}>{children}</View>;
}

export function Field({ label, ...props }: { label: string } & TextInputProps) {
  const border = useThemeColor({}, 'border');
  const text = useThemeColor({}, 'text');
  const muted = useThemeColor({}, 'textMuted');
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput {...props} accessibilityLabel={label} placeholderTextColor={muted} style={[styles.input, { borderColor: border, color: text }, props.style]} />
    </View>
  );
}

export function Button({ label, onPress, disabled = false, secondary = false }: {
  label: string; onPress: () => void; disabled?: boolean; secondary?: boolean;
}) {
  const tint = useThemeColor({}, 'tint');
  const foreground = useThemeColor({ light: '#ffffff', dark: '#042f2e' }, 'text');
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.button, { borderColor: tint, backgroundColor: secondary ? 'transparent' : tint, opacity: disabled ? 0.55 : pressed ? 0.8 : 1 }]}>
      <Text style={[styles.buttonLabel, { color: secondary ? tint : foreground }]}>{label}</Text>
    </Pressable>
  );
}

export function ErrorMessage({ children }: { children: ReactNode }) {
  const color = useThemeColor({ light: '#b91c1c', dark: '#fca5a5' }, 'text');
  const { t } = useLanguage();
  return <Text accessibilityRole="alert" style={{ color }}>{typeof children === 'string' ? t(children) : children}</Text>;
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  page: { width: '100%', maxWidth: 730, alignSelf: 'center', paddingHorizontal: 22, paddingTop: 26, paddingBottom: 40, gap: 14 },
  heading: { fontSize: 32, lineHeight: 40, fontWeight: '700' },
  subtitle: { fontSize: 15, lineHeight: 22 },
  panel: { padding: 16, borderRadius: 24, borderWidth: 1, gap: 12 },
  field: { gap: 5 },
  fieldLabel: { fontWeight: '600' },
  input: { minHeight: 46, borderWidth: 1, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 9, fontSize: 16 },
  button: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 9, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 18 },
  buttonLabel: { fontWeight: '700', textAlign: 'center' },
});
