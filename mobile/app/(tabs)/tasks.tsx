import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';

import { Text } from '@/components/Themed';
import { Button, ErrorMessage, Field, Heading, Page, Panel, Subtitle } from '@/components/ui';
import { useApartments } from '@/lib/apartments';
import { useAuth } from '@/lib/auth';
import { apartmentPath, formatYangonDate, parseYangonDate, type Collection, type Member, type Membership, type Task } from '@/lib/domain';
import { useResource } from '@/lib/use-resource';

function ApartmentTasks({ membership }: { membership: Membership }) {
  const base = apartmentPath(membership.apartment.id);
  const { request, user } = useAuth();
  const canEdit = membership.role !== 'guest';
  const [mine, setMine] = useState(false);
  const [editing, setEditing] = useState<Task | 'new' | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [due, setDue] = useState('');
  const [assignee, setAssignee] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const actionActive = useRef(false);
  const loadTasks = useCallback(() => request<Collection<Task>>(`${base}/tasks${mine ? '?assignedToMe=true' : ''}`), [base, mine, request]);
  const loadMembers = useCallback(() => request<Collection<Member>>(`${base}/members`), [base, request]);
  const tasks = useResource(`${base}:${mine}`, loadTasks);
  const members = useResource(editing ? base : null, loadMembers);

  function open(task: Task | 'new') {
    setEditing(task);
    setError(null);
    setTitle(task === 'new' ? '' : task.title);
    setDescription(task === 'new' ? '' : task.description ?? '');
    setDue(task === 'new' || !task.dueAt ? '' : formatYangonDate(task.dueAt, 'iso'));
    setAssignee(task === 'new' ? null : task.assignedTo?.id ?? null);
  }

  async function act(operation: () => Promise<unknown>, close = false) {
    if (actionActive.current) return;
    actionActive.current = true;
    setBusy(true);
    setError(null);
    try {
      await operation();
      if (close) setEditing(null);
      await tasks.reload();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Try again.');
    } finally {
      actionActive.current = false;
      setBusy(false);
    }
  }

  function save() {
    if (!editing) return;
    const previous = editing === 'new' ? null : editing;
    const date = due.trim();
    let dueAt: string | null = null;
    if (date) {
      const parsed = parseYangonDate(date, true);
      if (!parsed) {
        setError('Enter the due date as YYYY-MM-DD.');
        return;
      }
      dueAt = previous?.dueAt && formatYangonDate(previous.dueAt, 'iso') === date
        ? previous.dueAt : parsed;
    }
    const body = { title: title.trim(), description: description.trim() || null, assignedToId: assignee, dueAt };
    const path = previous ? `${base}/tasks/${encodeURIComponent(previous.id)}` as const : `${base}/tasks` as const;
    void act(() => request<Task>(path, { method: previous ? 'PATCH' : 'POST', body }), true);
  }

  return (
    <Page refreshing={tasks.loading} onRefresh={() => { void tasks.reload(); }}>
      <Heading>Chores</Heading>
      <Subtitle>{membership.apartment.name}</Subtitle>
      <Button label={mine ? 'Show all chores' : 'Show my chores'} secondary onPress={() => setMine(!mine)} />
      {canEdit && !editing && <Button label="Add a chore" disabled={busy} onPress={() => open('new')} />}
      {tasks.error && <ErrorMessage>{tasks.error}</ErrorMessage>}
      {editing && (
        <Panel>
          <Field label="Chore" value={title} onChangeText={setTitle} maxLength={160} editable={!busy} />
          <Field label="Details (optional)" value={description} onChangeText={setDescription} maxLength={2000} multiline editable={!busy} />
          <Field label="Due date (optional)" value={due} onChangeText={setDue} placeholder="YYYY-MM-DD" editable={!busy} />
          <Text>Assigned to</Text>
          <Button label="Unassigned" secondary={assignee !== null} onPress={() => setAssignee(null)} disabled={busy} />
          {members.data?.items.map(({ user }) => (
            <Button key={user.id} label={user.displayName} secondary={assignee !== user.id} disabled={busy} onPress={() => setAssignee(user.id)} />
          ))}
          {members.error && <ErrorMessage>{members.error}</ErrorMessage>}
          {error && <ErrorMessage>{error}</ErrorMessage>}
          <Button label={busy ? 'Saving…' : 'Save chore'} onPress={save} disabled={busy || !title.trim()} />
          <Button label="Cancel" secondary onPress={() => { setEditing(null); setError(null); }} disabled={busy} />
        </Panel>
      )}
      {!editing && error && <ErrorMessage>{error}</ErrorMessage>}
      {tasks.data?.items.length === 0 && <Subtitle>{mine ? 'No chores are assigned to you.' : 'No chores yet.'}</Subtitle>}
      {tasks.data?.items.map((task) => {
        const path = `${base}/tasks/${encodeURIComponent(task.id)}` as const;
        const complete = task.status === 'completed';
        const canDelete = canEdit && (membership.role === 'admin' || task.createdBy.id === user?.id);
        return (
          <Panel key={task.id}>
            <Text style={{ fontSize: 18, fontWeight: '700' }}>{task.title}</Text>
            <Subtitle>{complete ? 'Complete' : 'Pending'} · {task.assignedTo?.displayName ?? 'Unassigned'}</Subtitle>
            {task.description && <Text>{task.description}</Text>}
            {task.dueAt && <Subtitle>Due {formatYangonDate(task.dueAt)}</Subtitle>}
            {canEdit && <>
              <Button label={complete ? 'Reopen' : 'Mark complete'} disabled={busy || Boolean(editing)} onPress={() => {
                void act(() => request<Task>(path, { method: 'PATCH', body: { status: complete ? 'pending' : 'completed' } }));
              }} />
              <Button label="Edit" secondary disabled={busy || Boolean(editing)} onPress={() => open(task)} />
            </>}
            {canDelete && <Button label="Delete" secondary disabled={busy || Boolean(editing)} onPress={() => {
              Alert.alert('Delete chore?', task.title, [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Delete', style: 'destructive', onPress: () => { void act(() => request<void>(path, { method: 'DELETE' })); } },
              ]);
            }} />}
          </Panel>
        );
      })}
    </Page>
  );
}

export default function TasksScreen() {
  const { selected } = useApartments();
  return selected ? <ApartmentTasks key={selected.apartment.id} membership={selected} /> : (
    <Page><Heading>Chores</Heading><Subtitle>Create or join an apartment from Home.</Subtitle></Page>
  );
}
