import { useLanguage } from '@/lib/language';
import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable, View } from 'react-native';
import { useCallback, useRef, useState } from 'react';

import { Text, useThemeColor } from '@/components/Themed';
import { Button, ErrorMessage, Field, Heading, Page, Panel, Subtitle } from '@/components/ui';
import { useApartments } from '@/lib/apartments';
import { useAuth } from '@/lib/auth';
import { apartmentPath, type Apartment, type Collection, type ElectricitySnapshot, type Member, type Membership } from '@/lib/domain';
import { useResource } from '@/lib/use-resource';

type Balance = { userId: string; balanceMmk: number };
const money = new Intl.NumberFormat('en');

export default function HomeScreen() {
  const { t } = useLanguage();
  const { request, user } = useAuth();
  const router = useRouter();
  const accent = useThemeColor({ light: '#cfe5eb', dark: '#264553' }, 'card');
  const ink = useThemeColor({}, 'text');
  const { memberships, selected, select, loading, error, reload } = useApartments();
  const [form, setForm] = useState<'create' | 'join' | null>(null);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [code, setCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const busy = useRef(false);
  const id = selected?.apartment.id;

  const loadSummary = useCallback(async () => {
    if (!id) return null;
    const base = apartmentPath(id);
    const [members, electricity] = await Promise.all([
      request<Collection<Member>>(`${base}/members`),
      request<ElectricitySnapshot>(`${base}/electricity?limit=1`),
    ]);
    return { members: members.items, current: electricity.current };
  }, [id, request]);
  const summary = useResource(id ?? null, loadSummary);

  const loadBalances = useCallback(() => request<Collection<Balance>>(`${apartmentPath(id ?? '')}/expenses/balances`), [id, request]);
  const balances = useResource(id ?? null, loadBalances);
  const ownBalance = balances.data?.items.find((row) => row.userId === user?.id)?.balanceMmk ?? 0;
  const outstanding = balances.data?.items.reduce((total, row) => total + BigInt(Math.max(0, -row.balanceMmk)), 0n);
  const power = summary.data?.current?.status;

  async function submit() {
    if (!form || busy.current) return;
    busy.current = true;
    setSaving(true);
    setSubmitError(null);
    try {
      const apartment = form === 'create'
        ? await request<Apartment>('/api/v1/apartments', { method: 'POST', body: { name: name.trim(), address: address.trim() || null } })
        : (await request<Membership>('/api/v1/apartments/join', { method: 'POST', body: { inviteCode: code.trim() } })).apartment;
      select(apartment.id);
      setForm(null);
      setName('');
      setAddress('');
      setCode('');
      await reload();
    } catch (failure) {
      setSubmitError(failure instanceof Error ? failure.message : 'Try again.');
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  function changeForm(next: typeof form) {
    setSubmitError(null);
    setForm(next);
  }

  return (
    <Page refreshing={loading || summary.loading || balances.loading} onRefresh={() => { void Promise.all([reload(), summary.reload(), balances.reload()]); }}>
      <Heading>{selected?.apartment.name ?? t("Your apartments")}</Heading>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {selected && <>
        <Pressable accessibilityRole="button" accessibilityHint="Opens electricity history"
          onPress={() => router.navigate('/electricity')}
          style={{ backgroundColor: accent, borderRadius: 28, padding: 24, gap: 10, alignItems: 'flex-start' }}>
          <SymbolView name={{ ios: 'bolt.fill', android: 'bolt', web: 'bolt' }} size={54} tintColor={ink} />
          <Subtitle>{t("Electricity")}</Subtitle>
          <Text style={{ fontSize: 30, fontWeight: '700' }}>
            {summary.loading && !summary.data ? t("Checking status…") : summary.error ? t("Status unavailable") : power === 'online' ? t("Power is on") : power === 'offline' ? t("Power is off") : t("No status recorded")}
          </Text>
          <Subtitle>{t("View power history")}</Subtitle>
        </Pressable>
        <Panel>
          <Text accessibilityRole="header" style={{ fontSize: 20, fontWeight: '700' }}>{t("Shared expenses")}</Text>
          {balances.error && <ErrorMessage>{balances.error}</ErrorMessage>}
          {outstanding !== undefined && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
            <View style={{ flexGrow: 1, gap: 4 }}>
              <Subtitle>{t("Household outstanding")}</Subtitle>
              <Text style={{ fontSize: 23, fontWeight: '700' }}>{money.format(outstanding)} MMK</Text>
            </View>
            <View style={{ flexGrow: 1, gap: 4 }}>
              <Subtitle>{t("You owe")}</Subtitle>
              <Text style={{ fontSize: 23, fontWeight: '700' }}>{money.format(Math.max(0, -ownBalance))} MMK</Text>
              {ownBalance > 0 && <Subtitle>{t('Owed to you')} {money.format(ownBalance)} MMK</Subtitle>}
            </View>
          </View>}
          {balances.loading && outstanding === undefined && <Subtitle>{t("Loading balances…")}</Subtitle>}
          <Subtitle>{t("Net balances between current members.")}</Subtitle>
          <Button label={t("View expenses")} secondary onPress={() => router.navigate('/expenses')} />
        </Panel>
        <Button label={t("Household community")} secondary onPress={() => router.navigate('/community')} />
      </>}
      {selected && (
        <Panel>
          {selected.apartment.address && <Subtitle>{selected.apartment.address}</Subtitle>}
          <Text>{t('Your role')} · {t(selected.role)}</Text>
          <Text selectable>{t('Invite code')} · {selected.apartment.inviteCode}</Text>
          {summary.data && <>
            <Text>{t('Members')} · {summary.data.members.length}</Text>
          </>}
          {summary.error && <ErrorMessage>{summary.error}</ErrorMessage>}
        </Panel>
      )}
      {memberships.length > 1 && (
        <Panel>
          <Text>{t("Switch apartment")}</Text>
          {memberships.map(({ apartment }) => (
            <Button key={apartment.id} secondary={apartment.id !== id} label={apartment.name}
              disabled={apartment.id === id} onPress={() => select(apartment.id)} />
          ))}
        </Panel>
      )}
      {form ? (
        <Panel>
          {form === 'create' ? <>
            <Field label={t("Apartment name")} value={name} onChangeText={setName} maxLength={120} editable={!saving} />
            <Field label={t("Address (optional)")} value={address} onChangeText={setAddress} maxLength={255} editable={!saving} />
          </> : (
            <Field label={t("Invite code")} value={code} onChangeText={setCode} maxLength={8} autoCapitalize="characters" autoCorrect={false} editable={!saving} />
          )}
          {submitError && <ErrorMessage>{submitError}</ErrorMessage>}
          <Button label={saving ? t("Saving…") : form === 'create' ? t("Create apartment") : t("Join apartment")}
            disabled={saving || (form === 'create' ? !name.trim() : code.trim().length !== 8)} onPress={() => { void submit(); }} />
          <Button label={t("Cancel")} secondary disabled={saving} onPress={() => changeForm(null)} />
        </Panel>
      ) : (
        <Panel>
          <Button label={t("Create an apartment")} onPress={() => changeForm('create')} disabled={saving} />
          <Button label={t("Join with an invite code")} secondary onPress={() => changeForm('join')} disabled={saving} />
        </Panel>
      )}
    </Page>
  );
}
