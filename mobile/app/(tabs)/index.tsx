import { useCallback, useRef, useState } from 'react';

import { Text } from '@/components/Themed';
import { Button, ErrorMessage, Field, Heading, Page, Panel, Subtitle } from '@/components/ui';
import { useApartments } from '@/lib/apartments';
import { useAuth } from '@/lib/auth';
import { apartmentPath, type Apartment, type Collection, type ElectricitySnapshot, type Member, type Membership } from '@/lib/domain';
import { useResource } from '@/lib/use-resource';

export default function HomeScreen() {
  const { request } = useAuth();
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
    <Page refreshing={loading || summary.loading} onRefresh={() => { void Promise.all([reload(), summary.reload()]); }}>
      <Heading>{selected?.apartment.name ?? 'Your apartments'}</Heading>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {selected && (
        <Panel>
          {selected.apartment.address && <Subtitle>{selected.apartment.address}</Subtitle>}
          <Text>Your role · {selected.role}</Text>
          <Text selectable>Invite code · {selected.apartment.inviteCode}</Text>
          {summary.data && <>
            <Text>Members · {summary.data.members.length}</Text>
            <Text>Power · {summary.data.current?.status ?? 'No status recorded'}</Text>
          </>}
          {summary.error && <ErrorMessage>{summary.error}</ErrorMessage>}
        </Panel>
      )}
      {memberships.length > 1 && (
        <Panel>
          <Text>Switch apartment</Text>
          {memberships.map(({ apartment }) => (
            <Button key={apartment.id} secondary={apartment.id !== id} label={apartment.name}
              disabled={apartment.id === id} onPress={() => select(apartment.id)} />
          ))}
        </Panel>
      )}
      {form ? (
        <Panel>
          {form === 'create' ? <>
            <Field label="Apartment name" value={name} onChangeText={setName} maxLength={120} editable={!saving} />
            <Field label="Address (optional)" value={address} onChangeText={setAddress} maxLength={255} editable={!saving} />
          </> : (
            <Field label="Invite code" value={code} onChangeText={setCode} maxLength={8} autoCapitalize="characters" autoCorrect={false} editable={!saving} />
          )}
          {submitError && <ErrorMessage>{submitError}</ErrorMessage>}
          <Button label={saving ? 'Saving…' : form === 'create' ? 'Create apartment' : 'Join apartment'}
            disabled={saving || (form === 'create' ? !name.trim() : code.trim().length !== 8)} onPress={() => { void submit(); }} />
          <Button label="Cancel" secondary disabled={saving} onPress={() => changeForm(null)} />
        </Panel>
      ) : (
        <Panel>
          <Button label="Create an apartment" onPress={() => changeForm('create')} disabled={saving} />
          <Button label="Join with an invite code" secondary onPress={() => changeForm('join')} disabled={saving} />
        </Panel>
      )}
    </Page>
  );
}
