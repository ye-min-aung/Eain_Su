import { useCallback, useRef, useState } from 'react';

import { Text } from '@/components/Themed';
import { Button, ErrorMessage, Field, Heading, Page, Panel, Subtitle } from '@/components/ui';
import { useApartments } from '@/lib/apartments';
import { useAuth } from '@/lib/auth';
import { apartmentPath, type ElectricityEvent, type ElectricitySnapshot, type Membership } from '@/lib/domain';
import { useResource } from '@/lib/use-resource';

const dateTime = new Intl.DateTimeFormat('en', { timeZone: 'Asia/Yangon', dateStyle: 'medium', timeStyle: 'short' });
const label = (status: ElectricityEvent['status']) => status === 'online' ? 'Power on' : 'Power off';

function PowerHistory({ membership }: { membership: Membership }) {
  const { request } = useAuth();
  const base = apartmentPath(membership.apartment.id);
  const [note, setNote] = useState('');
  const [pages, setPages] = useState<string[]>([]);
  const cursor = pages.at(-1);
  const load = useCallback(() => request<ElectricitySnapshot>(
    `${base}/electricity${cursor ? '?cursor=' + encodeURIComponent(cursor) : ''}`), [base, cursor, request]);
  const history = useResource(base + (cursor ?? ''), load);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const current = history.data?.current;
  const next = history.data?.nextCursor;

  async function record(status: ElectricityEvent['status']) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await request(`${base}/electricity`, { method: 'POST', body: { status, note: note.trim() || null } });
      setNote('');
      if (cursor) setPages([]);
      else await history.reload();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not record the status.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <Page refreshing={history.loading} onRefresh={() => { void history.reload(); }}>
      <Heading>Electricity</Heading>
      <Subtitle>{membership.apartment.name}</Subtitle>
      <Panel>
        <Text style={{ fontSize: 22, fontWeight: '700' }}>{current ? label(current.status)
          : history.loading ? 'Checking status…' : history.error ? 'Status unavailable' : 'No status recorded'}</Text>
        {current && <Subtitle>{dateTime.format(new Date(current.changedAt))} · {current.changedBy.displayName}</Subtitle>}
        {membership.role !== 'guest' && <>
          <Field label="Note (optional)" value={note} onChangeText={setNote} maxLength={500} editable={!busy} />
          <Button label="Record power on" disabled={busy || history.loading || current?.status === 'online'}
            onPress={() => { void record('online'); }} />
          <Button label="Record power off" secondary disabled={busy || history.loading || current?.status === 'offline'}
            onPress={() => { void record('offline'); }} />
        </>}
        {history.error && <ErrorMessage>{history.error}</ErrorMessage>}
        {error && <ErrorMessage>{error}</ErrorMessage>}
      </Panel>
      {history.data?.items.map((event) => <Panel key={event.id}>
        <Text style={{ fontWeight: '700' }}>{label(event.status)}</Text>
        <Subtitle>{dateTime.format(new Date(event.changedAt))} · {event.changedBy.displayName}</Subtitle>
        {event.note && <Text>{event.note}</Text>}
      </Panel>)}
      {pages.length > 0 && <Button label="Newer records" secondary disabled={busy} onPress={() => setPages(pages.slice(0, -1))} />}
      {next && <Button label="Older records" secondary disabled={busy} onPress={() => setPages([...pages, next])} />}
    </Page>
  );
}

export default function ElectricityScreen() {
  const { selected } = useApartments();
  return selected ? <PowerHistory key={selected.apartment.id} membership={selected} /> : (
    <Page><Heading>Electricity</Heading><Subtitle>Create or join an apartment from Home.</Subtitle></Page>
  );
}
