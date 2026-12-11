import { useLanguage } from '@/lib/language';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { Text, useThemeColor } from '@/components/Themed';
import { Button, Panel } from '@/components/ui';
import { formatYangonDate } from '@/lib/domain';

const monthName = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayName = new Intl.DateTimeFormat('en', { dateStyle: 'full', timeZone: 'UTC' });

export function DateField({ label, value, onChange, optional = false, disabled = false }: {
  label: string; value: string; onChange: (day: string) => void; optional?: boolean; disabled?: boolean;
}) {
  const { t } = useLanguage();
  const today = formatYangonDate(new Date().toISOString(), 'iso');
  const [month, setMonth] = useState<string | null>(null);
  const tint = useThemeColor({}, 'tint');
  const first = new Date((month ?? today.slice(0, 7)) + '-01T00:00:00Z');

  function shift(amount: number) {
    const next = new Date(first);
    next.setUTCMonth(first.getUTCMonth() + amount);
    if (next.getUTCFullYear() >= 1000 && next.getUTCFullYear() <= 9999) setMonth(next.toISOString().slice(0, 7));
  }

  return <View style={{ gap: 5 }}>
    <Text style={{ fontWeight: '600' }}>{label}</Text>
    <Button secondary label={value ? formatYangonDate(value + 'T00:00:00Z') : t("Choose a date")}
      disabled={disabled} onPress={() => setMonth((value || today).slice(0, 7))} />
    <Modal transparent animationType="fade" visible={month !== null} onRequestClose={() => setMonth(null)}>
      <View style={styles.backdrop}>
        <View style={styles.dialog} accessibilityViewIsModal>
          <Panel>
            <Text accessibilityRole="header">{label}</Text>
            <View style={styles.navigation}>
              <Button secondary label={t("Previous")} onPress={() => shift(-1)} />
              <Text style={{ fontWeight: '700' }}>{monthName.format(first)}</Text>
              <Button secondary label={t("Next")} onPress={() => shift(1)} />
            </View>
            <View style={styles.grid}>
              {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((day) => <Text key={day} style={styles.weekday}>{day}</Text>)}
              {Array.from({ length: 42 }, (_, index) => {
                const date = new Date(first);
                date.setUTCDate(index - first.getUTCDay() + 1);
                if (date.getUTCMonth() !== first.getUTCMonth()) return <View key={index} style={styles.cell} />;
                const day = date.toISOString().slice(0, 10);
                return <Pressable key={index} style={[styles.cell, { borderColor: day === value ? tint : 'transparent' }]}
                  accessibilityRole="button" accessibilityLabel={dayName.format(date)} accessibilityState={{ selected: day === value }}
                  onPress={() => { onChange(day); setMonth(null); }}>
                  <Text style={{ fontWeight: day === today ? '700' : '400' }}>{date.getUTCDate()}</Text>
                </Pressable>;
              })}
            </View>
            <Button secondary label={t("Today")} onPress={() => { onChange(today); setMonth(null); }} />
            {optional && value !== '' && <Button secondary label={t("Clear date")} onPress={() => { onChange(''); setMonth(null); }} />}
            <Button label={t("Cancel")} onPress={() => setMonth(null)} />
          </Panel>
        </View>
      </View>
    </Modal>
  </View>;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 12, backgroundColor: '#15252d88' },
  dialog: { width: '100%', maxWidth: 440 },
  navigation: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: { width: '14.285%', textAlign: 'center', marginBottom: 4 },
  cell: { width: '14.285%', minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 14 },
});
