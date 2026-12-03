import { useCallback, useRef, useState } from 'react';

import { Text } from '@/components/Themed';
import { Button, ErrorMessage, Field, Heading, Page, Panel, Subtitle } from '@/components/ui';
import { useApartments } from '@/lib/apartments';
import { useAuth } from '@/lib/auth';
import { apartmentPath, formatYangonDate, parseYangonDate, type Collection, type Member, type Membership } from '@/lib/domain';
import { useResource } from '@/lib/use-resource';

const categories = ['electricity', 'water', 'internet', 'rent', 'other'] as const;
type Category = typeof categories[number];
type Share = { userId: string; amountMmk: number };
type Expense = { id: string; title: string; category: Category; amountMmk: number; spentAt: string; paidBy: { displayName: string }; shares: (Share & { displayName: string })[] };
type Balance = { userId: string; displayName: string; balanceMmk: number };
const money = (value: number) => new Intl.NumberFormat('en').format(value) + ' MMK';
function kyats(raw: string) {
  const value = Number(raw);
  return /^\d+$/.test(raw) && Number.isSafeInteger(value) && value > 0 ? value : 0;
}

function ExpenseForm({ membership, close }: { membership: Membership; close: (saved: boolean) => void }) {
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
      <Field label="Expense name" value={title} onChangeText={setTitle} maxLength={160} editable={!busy} />
      <Field label="Total (MMK)" value={amount} onChangeText={setAmount} keyboardType="number-pad" editable={!busy} />
      <Field label="Date paid" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" editable={!busy} />
      {!spentAt && <ErrorMessage>Enter a valid date as YYYY-MM-DD.</ErrorMessage>}
      <Text>Category · {category}</Text>
      {categories.map((value) => <Button key={value} label={value} secondary={category !== value} disabled={busy} onPress={() => setCategory(value)} />)}
      {membership.role === 'admin' && <>
        <Text>Paid by</Text>
        {people.map(({ user: person }) => <Button key={person.id} label={person.displayName} secondary={payer !== person.id} disabled={busy} onPress={() => setPayer(person.id)} />)}
      </>}
      <Button label={custom ? 'Use equal split' : 'Use custom split'} secondary disabled={busy} onPress={() => setCustom(!custom)} />
      <Text>Participants</Text>
      {people.map(({ user: person }) => <Button key={person.id} label={(excluded.includes(person.id) ? 'Include ' : 'Exclude ') + person.displayName}
        secondary disabled={busy} onPress={() => setExcluded((current) => current.includes(person.id)
          ? current.filter((id) => id !== person.id) : [...current, person.id])} />)}
      <Text>Split preview</Text>
      {shares.map((share) => custom
        ? <Field key={share.userId} label={share.displayName + ' (MMK)'} keyboardType="number-pad" editable={!busy}
          value={values[share.userId] ?? ''} onChangeText={(value) => setValues((current) => ({ ...current, [share.userId]: value }))} />
        : <Text key={share.userId}>{share.displayName} · {money(share.amountMmk)}</Text>)}
      <Subtitle>{custom ? 'Enter positive shares that add up to the total.' : 'Include the payer and allocate at least one kyat per participant.'}</Subtitle>
      {members.error && <ErrorMessage>{members.error}</ErrorMessage>}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Button label={busy ? 'Saving…' : 'Save expense'} disabled={busy || !valid} onPress={() => { void save(); }} />
      <Button label="Cancel" secondary disabled={busy} onPress={() => close(false)} />
    </Panel>
  );
}

function Ledger({ membership }: { membership: Membership }) {
  const { request } = useAuth();
  const base = apartmentPath(membership.apartment.id);
  const [form, setForm] = useState(false);
  const [pages, setPages] = useState<string[]>([]);
  const cursor = pages.at(-1);
  const loadExpenses = useCallback(() => request<Collection<Expense> & { nextCursor: string | null }>(
    `${base}/expenses${cursor ? '?cursor=' + encodeURIComponent(cursor) : ''}`), [base, cursor, request]);
  const loadBalances = useCallback(() => request<Collection<Balance>>(`${base}/expenses/balances`), [base, request]);
  const expenses = useResource(base + (cursor ?? ''), loadExpenses);
  const balances = useResource(base, loadBalances);
  const next = expenses.data?.nextCursor;

  return (
    <Page refreshing={expenses.loading || balances.loading} onRefresh={() => { void Promise.all([expenses.reload(), balances.reload()]); }}>
      <Heading>Expenses</Heading>
      <Subtitle>{membership.apartment.name}</Subtitle>
      {membership.role !== 'guest' && !form && <Button label="Add an expense" onPress={() => setForm(true)} />}
      {form && <ExpenseForm membership={membership} close={(saved) => {
        setForm(false);
        if (!saved) return;
        if (cursor) setPages([]);
        else void expenses.reload();
        void balances.reload();
      }} />}
      <Panel>
        <Text accessibilityRole="header">Balances</Text>
        {balances.error && <ErrorMessage>{balances.error}</ErrorMessage>}
        {balances.data?.items.map((balance) => <Text key={balance.userId}>{balance.displayName} · {balance.balanceMmk > 0
          ? 'owed ' + money(balance.balanceMmk) : balance.balanceMmk < 0 ? 'owes ' + money(-balance.balanceMmk) : 'settled'}</Text>)}
      </Panel>
      {expenses.error && <ErrorMessage>{expenses.error}</ErrorMessage>}
      {expenses.data?.items.length === 0 && <Subtitle>No expenses recorded.</Subtitle>}
      {expenses.data?.items.map((expense) => <Panel key={expense.id}>
        <Text style={{ fontWeight: '700' }}>{expense.title} · {money(expense.amountMmk)}</Text>
        <Subtitle>{expense.category} · {formatYangonDate(expense.spentAt)} · Paid by {expense.paidBy.displayName}</Subtitle>
        {expense.shares.map((share) => <Text key={share.userId}>{share.displayName} · {money(share.amountMmk)}</Text>)}
      </Panel>)}
      {pages.length > 0 && <Button label="Newer expenses" secondary onPress={() => setPages(pages.slice(0, -1))} />}
      {next && <Button label="Older expenses" secondary onPress={() => setPages([...pages, next])} />}
    </Page>
  );
}

export default function ExpensesScreen() {
  const { selected } = useApartments();
  return selected ? <Ledger key={selected.apartment.id} membership={selected} /> : (
    <Page><Heading>Expenses</Heading><Subtitle>Create or join an apartment from Home.</Subtitle></Page>
  );
}
