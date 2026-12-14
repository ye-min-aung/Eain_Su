import { useLanguage } from '@/lib/language';
import { useRouter } from 'expo-router';
import { printAsync, printToFileAsync } from 'expo-print';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import { useCallback, useState } from 'react';
import { Platform, View } from 'react-native';

import { Text } from '@/components/Themed';
import { Button, ErrorMessage, Heading, Page, Panel, Subtitle } from '@/components/ui';
import { useApartments } from '@/lib/apartments';
import { useAuth } from '@/lib/auth';
import { apartmentPath, formatYangonDate, type Membership } from '@/lib/domain';
import { useResource } from '@/lib/use-resource';

type Report = {
  month: string; totalMmk: string; outstandingMmk: string;
  categories: { category: string; totalMmk: string; count: number }[];
};
const formatMonth = new Intl.DateTimeFormat('en', { timeZone: 'UTC', year: 'numeric', month: 'long' });
const money = new Intl.NumberFormat('en');
const mmk = (amount: string) => `${money.format(Number(amount))} MMK`;
const htmlEscape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function MonthlyReport({ membership }: { membership: Membership }) {
  const { t } = useLanguage();
  const router = useRouter();
  const { request } = useAuth();
  const [month, setMonth] = useState(() => formatYangonDate(new Date().toISOString(), 'iso').slice(0, 7));
  const [printing, setPrinting] = useState(false);
  const [error, setError] = useState('');
  const base = apartmentPath(membership.apartment.id);
  const load = useCallback(() => request<Report>(`${base}/expenses/monthly-report?month=${month}`), [base, month, request]);
  const report = useResource(`${base}:${month}`, load);
  const label = formatMonth.format(new Date(month + '-01T00:00:00Z'));

  function shift(amount: number) {
    const next = new Date(month + '-01T00:00:00Z');
    next.setUTCMonth(next.getUTCMonth() + amount);
    if (next.getUTCFullYear() >= 2000 && next.getUTCFullYear() < 2100) setMonth(next.toISOString().slice(0, 7));
  }

  async function exportPdf(data: Report) {
    setPrinting(true);
    setError('');
    try {
      const rows = data.categories.map((item) => `<tr><td>${htmlEscape(item.category)}</td><td>${item.count}</td><td>${mmk(item.totalMmk)}</td></tr>`).join('');
      const html = `<!doctype html><html><head><meta charset="utf-8"><style>
        body{font:16px sans-serif;color:#172b32;margin:24px}table{width:100%;border-collapse:collapse}
        td,th{text-align:left;padding:10px;border-bottom:1px solid #cfdbdf}</style></head>
        <body><h1>Eain Su monthly report</h1><p>${htmlEscape(membership.apartment.name)} · ${htmlEscape(label)}</p>
        <p>Total expenses: ${mmk(data.totalMmk)}</p><p>Currently unpaid shares: ${mmk(data.outstandingMmk)}</p>
        <table><thead><tr><th>Category</th><th>Entries</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
      if (Platform.OS === 'web' || !await isAvailableAsync()) await printAsync({ html });
      else await shareAsync((await printToFileAsync({ html })).uri, { mimeType: 'application/pdf' });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not export the report.');
    } finally {
      setPrinting(false);
    }
  }

  return <Page refreshing={report.loading} onRefresh={() => { void report.reload(); }}>
    <Button label={t("Back to Expenses")} secondary onPress={() => router.navigate('/expenses')} />
    <Heading>{t("Monthly report")}</Heading>
    <Subtitle>{membership.apartment.name}</Subtitle>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
      <Button label={t("Previous")} secondary onPress={() => shift(-1)} disabled={printing} />
      <Text style={{ fontWeight: '700' }}>{label}</Text>
      <Button label={t("Next")} secondary onPress={() => shift(1)} disabled={printing} />
    </View>
    {(report.error || error) && <ErrorMessage>{report.error || error}</ErrorMessage>}
    {report.data && <Panel>
      <Text>{t('Total expenses')} · {mmk(report.data.totalMmk)}</Text>
      <Text>{t('Currently unpaid shares')} · {mmk(report.data.outstandingMmk)}</Text>
      {report.data.categories.map((item) => <Subtitle key={item.category}>{t(item.category)} · {mmk(item.totalMmk)} · {item.count}</Subtitle>)}
      <Button label={printing ? t("Preparing PDF…") : t("Export PDF")} disabled={printing} onPress={() => { if (report.data) void exportPdf(report.data); }} />
    </Panel>}
  </Page>;
}

export default function ReportsScreen() {
  const { t } = useLanguage();
  const { selected } = useApartments();
  return selected ? <MonthlyReport key={selected.apartment.id} membership={selected} />
    : <Page><Heading>{t("Monthly report")}</Heading><Subtitle>{t("Create or join an apartment from Home.")}</Subtitle></Page>;
}
