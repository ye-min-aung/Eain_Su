import { useLanguage } from '@/lib/language';
import Constants from 'expo-constants';
import { useCallback, useRef, useState } from 'react';

import { Text } from '@/components/Themed';
import { Button, ErrorMessage, Heading, Page, Panel, Subtitle } from '@/components/ui';
import { apiBaseUrl } from '@/lib/api';
import { useApartments } from '@/lib/apartments';
import { useAuth } from '@/lib/auth';
import { apartmentPath, type Collection, type Member, type Membership, type Role } from '@/lib/domain';
import { useResource } from '@/lib/use-resource';

function useAction() {
  const active = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(operation: () => Promise<void>) {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError('');
    try { await operation(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Try again.'); }
    finally { active.current = false; setBusy(false); }
  }
  return { run, busy, error };
}

const roles: Role[] = ['admin', 'member', 'guest'];
type Change = { kind: 'remove'; member: Member } | { kind: 'rotate' };

function Members({ membership }: { membership: Membership }) {
  const { t } = useLanguage();
  const { request, user } = useAuth();
  const { reload } = useApartments();
  const base = apartmentPath(membership.apartment.id);
  const load = useCallback(() => request<Collection<Member>>(`${base}/members`), [base, request]);
  const members = useResource(base, load);
  const { run, busy, error } = useAction();
  const [confirmation, setConfirmation] = useState<Change | null>(null);
  const admin = membership.role === 'admin';

  async function updateRole(member: Member, role: Role) {
    await request(`${base}/members/${encodeURIComponent(member.user.id)}`, { method: 'PATCH', body: { role } });
    await Promise.all([members.reload(), reload()]);
  }

  async function confirm(change: Change) {
    if (change.kind === 'rotate') await request(`${base}/invite-code/rotate`, { method: 'POST' });
    else await request(`${base}/members/${encodeURIComponent(change.member.user.id)}`, { method: 'DELETE' });
    setConfirmation(null);
    if (change.kind === 'remove' && change.member.user.id === user?.id) await reload();
    else await Promise.all([members.reload(), reload()]);
  }

  return <>
    <Panel>
      <Text accessibilityRole="header">Members · {membership.apartment.name}</Text>
      <Text selectable>Invite code · {membership.apartment.inviteCode}</Text>
      {admin && <Button label={t("Rotate invite code")} secondary disabled={busy || Boolean(confirmation)} onPress={() => setConfirmation({ kind: 'rotate' })} />}
      {members.loading && <Subtitle>{t("Loading members…")}</Subtitle>}
      {members.error && <ErrorMessage>{members.error}</ErrorMessage>}
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </Panel>
    {members.data?.items.map((member) => {
      const self = member.user.id === user?.id;
      return <Panel key={member.id}>
        <Text style={{ fontWeight: '700' }}>{member.user.displayName}{self ? ' (you)' : ''}</Text>
        <Subtitle>{member.role}</Subtitle>
        {admin && roles.filter((role) => role !== member.role).map((role) => <Button key={role} label={'Make ' + role} secondary
          disabled={busy || Boolean(confirmation)} onPress={() => { void run(() => updateRole(member, role)); }} />)}
        {(admin || self) && <Button label={self ? t("Leave apartment") : t("Remove member")} secondary disabled={busy || Boolean(confirmation)}
          onPress={() => setConfirmation({ kind: 'remove', member })} />}
        {confirmation?.kind === 'remove' && confirmation.member.id === member.id && <Panel>
          <Text>{self ? 'Leave this apartment?' : 'Remove ' + member.user.displayName + '?'}</Text>
          {error && <ErrorMessage>{error}</ErrorMessage>}
          <Button label={t("Confirm")} disabled={busy} onPress={() => { void run(() => confirm(confirmation)); }} />
          <Button label={t("Cancel")} secondary disabled={busy} onPress={() => setConfirmation(null)} />
        </Panel>}
      </Panel>;
    })}
    {confirmation?.kind === 'rotate' && <Panel>
      <Text>{t("Replace the current invite code?")}</Text>
      <Button label={t("Replace code")} disabled={busy} onPress={() => { void run(() => confirm(confirmation)); }} />
      <Button label={t("Cancel")} secondary disabled={busy} onPress={() => setConfirmation(null)} />
    </Panel>}
  </>;
}

export default function SettingsScreen() {
  const { t, locale, toggle } = useLanguage();
  const { user, signOut } = useAuth();
  const { selected } = useApartments();
  const { run, busy, error } = useAction();
  return <Page>
    <Heading>{t("Profile")}</Heading>
    <Button label={locale === 'en' ? 'မြန်မာ' : 'English'} secondary onPress={toggle} />
    {user && <Panel>
      <Text style={{ fontWeight: '700' }}>{user.displayName}</Text>
      <Text>{user.email}</Text>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Button label={busy ? t("Signing out…") : t("Sign out")} secondary disabled={busy} onPress={() => { void run(signOut); }} />
    </Panel>}
    {selected && <Members key={selected.apartment.id} membership={selected} />}
    <Panel>
      <Subtitle>App version · {Constants.expoConfig?.version ?? '0.1.0'}</Subtitle>
      <Subtitle>API · {apiBaseUrl}</Subtitle>
    </Panel>
  </Page>;
}
