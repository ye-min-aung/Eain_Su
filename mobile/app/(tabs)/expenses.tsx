import { useLanguage } from '@/lib/language';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Image } from 'react-native';

import { DateField } from '@/components/date-field';
import { Text } from '@/components/Themed';
import { Button, ErrorMessage, Field, Heading, Page, Panel, Subtitle } from '@/components/ui';
import { useApartments } from '@/lib/apartments';
import { useAuth } from '@/lib/auth';
import { apartmentPath, formatYangonDate, parseYangonDate, type Collection, type Member, type Membership } from '@/lib/domain';
import { useResource } from '@/lib/use-resource';

const categories = ['electricity', 'water', 'internet', 'rent', 'other'] as const;
type Category = typeof categories[number];
type Share = { userId: string; amountMmk: number; settledAt?: string | null };
type Expense = { id: string; title: string; category: Category; amountMmk: number; spentAt: string; paidBy: { id: string; displayName: string }; createdBy: { id: string }; hasReceipt?: boolean; shares: (Share & { displayName: string })[] };
type Balance = { userId: string; displayName: string; balanceMmk: number };
type Outstanding = { memberId: string; memberName: string; payerId: string; payerName: string; amountMmk: number };
const money = (value: number) => new Intl.NumberFormat('en').format(value) + ' MMK';
function kyats(raw: string) {
  const value = Number(raw);
  return /^\d+$/.test(raw) && Number.isSafeInteger(value) && value > 0 ? value : 0;
}

function ExpenseForm({ membership, close }: { membership: Membership; close: (saved: boolean) => void }) {
  const { t } = useLanguage();
  const { request, user } = useAuth();
  const base = apartmentPath(membership.apartment.id);
  const load = useCallback(() => request<Collection<Member>>(`${base}/members`), [base, request]);
  const members = useResource(base, load);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<Category>('other');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(() => formatYangonDate(new Date().toISOString(), 'iso'));
  const [payer, setPayer] = useState(user?.id ?? '');
  const [custom, setCustom] = useState(false);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(false);
  const people = members.data?.items ?? [];
  const participants = people.filter(({ user: person }) => !excluded.includes(person.id));
  const total = kyats(amount);
  const count = BigInt(participants.length || 1);
  const shares = participants.map(({ user: person }) => ({
    userId: person.id, displayName: person.displayName,
    amountMmk: custom ? kyats(values[person.id] ?? '') : Number(BigInt(total) / count + (person.id === payer ? BigInt(total) % count : 0n)),
  }));
  const spentAt = parseYangonDate(date);
  const valid = Boolean(title.trim() && spentAt && total && people.some(({ user: person }) => person.id === payer)
    && participants.length <= 100 && (custom || participants.some(({ user: person }) => person.id === payer))
    && shares.every((share) => share.amountMmk > 0)
    && shares.reduce((sum, share) => sum + BigInt(share.amountMmk), 0n) === BigInt(total));

  async function save() {
    if (!valid || active.current) return;
    active.current = true;
    setBusy(true);
    setError('');
    try {
      const split = custom
        ? { mode: 'custom', shares: shares.map(({ userId, amountMmk }) => ({ userId, amountMmk })) }
        : { mode: 'equal', memberIds: shares.map(({ userId }) => userId) };
      await request(`${base}/expenses`, { method: 'POST', body: { title: title.trim(), category, amountMmk: total, spentAt, paidById: payer, split } });
      close(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save the expense.');
    } finally {
      active.current = false;
      setBusy(false);
    }
  }

  return (
    <Panel>
      <Field label={t("Expense name")} value={title} onChangeText={setTitle} maxLength={160} editable={!busy} />
      <Field label={t("Total (MMK)")} value={amount} onChangeText={setAmount} keyboardType="number-pad" editable={!busy} />
      <DateField label={t("Date paid")} value={date} onChange={setDate} disabled={busy} />
      <Text>{t('Category')} · {t(category)}</Text>
      {categories.map((value) => <Button key={value} label={t(value)} secondary={category !== value} disabled={busy} onPress={() => setCategory(value)} />)}
      {membership.role === 'admin' && <>
        <Text>{t("Paid by")}</Text>
        {people.map(({ user: person }) => <Button key={person.id} label={person.displayName} secondary={payer !== person.id} disabled={busy} onPress={() => setPayer(person.id)} />)}
      </>}
      <Button label={custom ? t("Use equal split") : t("Use custom split")} secondary disabled={busy} onPress={() => setCustom(!custom)} />
      <Text>{t("Participants")}</Text>
      {people.map(({ user: person }) => <Button key={person.id} label={t(excluded.includes(person.id) ? 'Include' : 'Exclude') + ' ' + person.displayName}
        secondary disabled={busy} onPress={() => setExcluded((current) => current.includes(person.id)
          ? current.filter((id) => id !== person.id) : [...current, person.id])} />)}
      <Text>{t("Split preview")}</Text>
      {shares.map((share) => custom
        ? <Field key={share.userId} label={share.displayName + ' (MMK)'} keyboardType="number-pad" editable={!busy}
          value={values[share.userId] ?? ''} onChangeText={(value) => setValues((current) => ({ ...current, [share.userId]: value }))} />
        : <Text key={share.userId}>{share.displayName} · {money(share.amountMmk)}</Text>)}
      <Subtitle>{custom ? 'Enter positive shares that add up to the total.' : 'Include the payer and allocate at least one kyat per participant.'}</Subtitle>
      {members.error && <ErrorMessage>{members.error}</ErrorMessage>}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Button label={busy ? t("Saving…") : t("Save expense")} disabled={busy || !valid} onPress={() => { void save(); }} />
      <Button label={t("Cancel")} secondary disabled={busy} onPress={() => close(false)} />
    </Panel>
  );
}

function Receipt({ path, present, canAttach, reload }: {
  path: `/api/v1/${string}`; present: boolean; canAttach: boolean; reload: () => Promise<void>;
}) {
  const { t } = useLanguage();
  const { request } = useAuth();
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function action() {
    setBusy(true);
    setError('');
    try {
      if (present) {
        if (url) setUrl(null);
        else setUrl((await request<{ url: string }>(path)).url);
        return;
      }
      const picked = await launchImageLibraryAsync({ mediaTypes: ['images'], base64: true, quality: 0.45 });
      if (picked.canceled) return;
      const image = picked.assets[0]?.base64;
      if (!image || image.length > 950_000) throw new Error('Choose a smaller receipt photo.');
      await request(path, { method: 'POST', body: { image } });
      await reload();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not open the receipt.');
    } finally {
      setBusy(false);
    }
  }

  return <>
    {(present || canAttach) && <Button secondary disabled={busy}
      label={busy ? t("Working…") : url ? t("Hide receipt") : present ? t("View receipt") : t("Attach receipt")}
      onPress={() => { void action(); }} />}
    {url && <Image source={{ uri: url }} accessibilityLabel="Expense receipt" resizeMode="contain"
      style={{ width: '100%', height: 260 }} onError={() => { setError('Could not load the receipt. Try again.'); setUrl(null); }} />}
    {error && <ErrorMessage>{error}</ErrorMessage>}
  </>;
}

function Ledger({ membership }: { membership: Membership }) {
  const { t } = useLanguage();
  const router = useRouter();
  const { request, user } = useAuth();
  const base = apartmentPath(membership.apartment.id);
  const [form, setForm] = useState(false);
  const [pages, setPages] = useState<string[]>([]);
  const [savingSettlement, setSavingSettlement] = useState(false);
  const [settlementError, setSettlementError] = useState('');
  const cursor = pages.at(-1);
  const loadExpenses = useCallback(() => request<Collection<Expense> & { nextCursor: string | null }>(
    `${base}/expenses${cursor ? '?cursor=' + encodeURIComponent(cursor) : ''}`), [base, cursor, request]);
  const loadBalances = useCallback(() => request<Collection<Balance> & { outstanding?: Outstanding[] }>(`${base}/expenses/balances`), [base, request]);
  const expenses = useResource(base + (cursor ?? ''), loadExpenses);
  const balances = useResource(base, loadBalances);
  const next = expenses.data?.nextCursor;

  async function settle(expenseId: string, share: Share) {
    setSavingSettlement(true);
    setSettlementError('');
    try {
      await request(`${base}/expenses/${encodeURIComponent(expenseId)}/shares/${encodeURIComponent(share.userId)}/settlement`, {
        method: 'PATCH', body: { settled: !share.settledAt },
      });
      await Promise.all([expenses.reload(), balances.reload()]);
    } catch (failure) {
      setSettlementError(failure instanceof Error ? failure.message : 'Could not save the settlement.');
    } finally {
      setSavingSettlement(false);
    }
  }

  return (
    <Page refreshing={expenses.loading || balances.loading} onRefresh={() => { void Promise.all([expenses.reload(), balances.reload()]); }}>
      <Heading>{t("Expenses")}</Heading>
      <Subtitle>{membership.apartment.name}</Subtitle>
      <Button label={t("Monthly report")} secondary onPress={() => router.navigate('/reports')} />
      {membership.role !== 'guest' && !form && <Button label={t("Add an expense")} onPress={() => setForm(true)} />}
      {form && <ExpenseForm membership={membership} close={(saved) => {
        setForm(false);
        if (!saved) return;
        if (cursor) setPages([]);
        else void expenses.reload();
        void balances.reload();
      }} />}
      <Panel>
        <Text accessibilityRole="header">{t("Balances")}</Text>
        {balances.error && <ErrorMessage>{balances.error}</ErrorMessage>}
        {balances.data?.items.map((balance) => <Text key={balance.userId}>{balance.displayName} · {balance.balanceMmk > 0
          ? 'owed ' + money(balance.balanceMmk) : balance.balanceMmk < 0 ? 'owes ' + money(-balance.balanceMmk) : 'settled'}</Text>)}
      </Panel>
      {Boolean(balances.data?.outstanding?.length) && <Panel>
        <Text accessibilityRole="header">{t('Outstanding shares')}</Text>
        {balances.data?.outstanding?.map((pair) => <Text key={`${pair.memberId}:${pair.payerId}`}>
          {pair.memberName} → {pair.payerName} · {money(pair.amountMmk)}
        </Text>)}
      </Panel>}
      {expenses.error && <ErrorMessage>{expenses.error}</ErrorMessage>}
      {settlementError !== '' && <ErrorMessage>{settlementError}</ErrorMessage>}
      {expenses.data?.items.length === 0 && <Subtitle>{t("No expenses recorded.")}</Subtitle>}
      {expenses.data?.items.map((expense) => <Panel key={expense.id}>
        <Text style={{ fontWeight: '700' }}>{expense.title} · {money(expense.amountMmk)}</Text>
        <Subtitle>{expense.category} · {formatYangonDate(expense.spentAt)} · Paid by {expense.paidBy.displayName}</Subtitle>
        {expense.shares.map((share) => {
          const isPayer = share.userId === expense.paidBy.id;
          const canSettle = share.settledAt !== undefined && !isPayer &&
            (membership.role === 'admin' || (membership.role === 'member' && expense.paidBy.id === user?.id));
          return <Panel key={share.userId}>
            <Text>{share.displayName} · {money(share.amountMmk)}</Text>
            {!isPayer && share.settledAt !== undefined && <Subtitle>{share.settledAt
              ? `Paid on ${formatYangonDate(share.settledAt)}` : `Owes ${expense.paidBy.displayName}`}</Subtitle>}
            {canSettle && <Button secondary disabled={savingSettlement} label={share.settledAt ? t("Reopen share") : t("Mark share paid")}
              onPress={() => { void settle(expense.id, share); }} />}
          </Panel>;
        })}
        <Receipt path={`${base}/expenses/${encodeURIComponent(expense.id)}/receipt`} present={expense.hasReceipt === true}
          canAttach={membership.role === 'admin' || (membership.role === 'member' &&
            (expense.paidBy.id === user?.id || expense.createdBy.id === user?.id))} reload={expenses.reload} />
      </Panel>)}
      {pages.length > 0 && <Button label={t("Newer expenses")} secondary onPress={() => setPages(pages.slice(0, -1))} />}
      {next && <Button label={t("Older expenses")} secondary onPress={() => setPages([...pages, next])} />}
    </Page>
  );
}

export default function ExpensesScreen() {
  const { t } = useLanguage();
  const { selected } = useApartments();
  return selected ? <Ledger key={selected.apartment.id} membership={selected} /> : (
    <Page><Heading>{t("Expenses")}</Heading><Subtitle>{t("Create or join an apartment from Home.")}</Subtitle></Page>
  );
}
