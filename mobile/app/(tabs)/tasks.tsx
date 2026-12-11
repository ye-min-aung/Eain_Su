import { useLanguage } from '@/lib/language';
import { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';

import { DateField } from '@/components/date-field';
import { Text, useThemeColor } from '@/components/Themed';
import { Button, ErrorMessage, Field, Heading, Page, Panel, Subtitle } from '@/components/ui';
import { useApartments } from '@/lib/apartments';
import { useAuth } from '@/lib/auth';
import { apartmentPath, formatYangonDate, parseYangonDate, type Collection, type Member, type Membership, type Task } from '@/lib/domain';
import { useResource } from '@/lib/use-resource';

const filters = [
  { label: 'My chores', query: 'status=pending&assignedToMe=true', empty: 'No open chores assigned to you.' },
  { label: 'All', query: 'status=pending', empty: 'No open chores in this apartment.' },
  { label: 'Done', query: 'status=completed', empty: 'No completed chores yet.' },
] as const;

function ApartmentTasks({ membership }: { membership: Membership }) {
  const { t } = useLanguage();
  const base = apartmentPath(membership.apartment.id);
  const { request, user } = useAuth();
  const canEdit = membership.role !== 'guest';
  const [filterIndex, setFilterIndex] = useState(0);
  const filter = filters[filterIndex];
  const tint = useThemeColor({}, 'tint');
  const card = useThemeColor({}, 'card');
  const background = useThemeColor({}, 'background');
  const [editing, setEditing] = useState<Task | 'new' | null>(null);
  const [title, setTitle] = useState('');
  const [weeklyRotation, setWeeklyRotation] = useState(false);
  const [description, setDescription] = useState('');
  const [due, setDue] = useState('');
  const [assignee, setAssignee] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const actionActive = useRef(false);
  const loadTasks = useCallback(() => request<Collection<Task>>(`${base}/tasks?${filter.query}`), [base, filter, request]);
  const loadMembers = useCallback(() => request<Collection<Member>>(`${base}/members`), [base, request]);
  const tasks = useResource(`${base}:${filter.query}`, loadTasks);
  const members = useResource(editing ? base : null, loadMembers);

  function open(task: Task | 'new') {
    setEditing(task);
    setError(null);
    setTitle(task === 'new' ? '' : task.title);
    setWeeklyRotation(task !== 'new' && task.weeklyRotation === true);
    setDescription(task === 'new' ? '' : task.description ?? '');
    setDue(task === 'new' || !task.dueAt ? '' : formatYangonDate(task.dueAt, 'iso'));
    setAssignee(task === 'new' ? null : task.assignedTo?.id ?? null);
  }

  async function act(operation: () => Promise<unknown>, close = false, nextFilter = filterIndex) {
    if (actionActive.current) return;
    actionActive.current = true;
    setBusy(true);
    setError(null);
    try {
      await operation();
      if (close) setEditing(null);
      if (nextFilter === filterIndex) await tasks.reload();
      else setFilterIndex(nextFilter);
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
    const rotationChanged = weeklyRotation !== (previous?.weeklyRotation ?? false);
    const body = {
      title: title.trim(), description: description.trim() || null, assignedToId: assignee, dueAt,
      ...(rotationChanged ? { weeklyRotation } : {}),
    };
    const path = previous ? `${base}/tasks/${encodeURIComponent(previous.id)}` as const : `${base}/tasks` as const;
    const nextFilter = previous?.status === 'completed' ? 2 : filterIndex === 0 && assignee === user?.id ? 0 : 1;
    void act(() => request<Task>(path, { method: previous ? 'PATCH' : 'POST', body }), true, nextFilter);
  }

  return (
    <Page refreshing={tasks.loading} onRefresh={() => { void tasks.reload(); }}>
      <Heading>{t("Chores")}</Heading>
      <Subtitle>{membership.apartment.name}</Subtitle>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', padding: 4, borderRadius: 24, backgroundColor: card }}>
        {filters.map(({ label }, index) => <Pressable key={label} accessibilityRole="tab"
          disabled={busy} accessibilityState={{ selected: index === filterIndex, disabled: busy }} onPress={() => setFilterIndex(index)}
          style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: index === filterIndex ? tint : card }}>
          <Text style={{ fontWeight: '600', color: index === filterIndex ? background : tint }}>{t(label)}</Text>
        </Pressable>)}
      </View>
      {canEdit && !editing && <Button label={t("Add a chore")} disabled={busy} onPress={() => open('new')} />}
      {tasks.error && <ErrorMessage>{tasks.error}</ErrorMessage>}
      {editing && (
        <Panel>
          <Field label={t("Chore")} value={title} onChangeText={setTitle} maxLength={160} editable={!busy} />
          <Field label={t("Details (optional)")} value={description} onChangeText={setDescription} maxLength={2000} multiline editable={!busy} />
          <DateField label={t("Due date (optional)")} value={due} onChange={setDue} optional disabled={busy} />
          {membership.role === 'admin' && (editing === 'new' || !editing.rotationSourceId) && <>
            <Button label={weeklyRotation ? t("Weekly rotation on") : t("Weekly rotation off")}
              secondary={!weeklyRotation} disabled={busy} onPress={() => setWeeklyRotation(!weeklyRotation)} />
            {weeklyRotation && <Subtitle>{t("Creates one assignment per week, due Sunday in Yangon.")}</Subtitle>}
          </>}
          <Text>{t("Assigned to")}</Text>
          <Button label={t("Unassigned")} secondary={assignee !== null} onPress={() => setAssignee(null)} disabled={busy} />
          {members.data?.items.map(({ user }) => (
            <Button key={user.id} label={user.displayName} secondary={assignee !== user.id} disabled={busy} onPress={() => setAssignee(user.id)} />
          ))}
          {members.error && <ErrorMessage>{members.error}</ErrorMessage>}
          {error && <ErrorMessage>{error}</ErrorMessage>}
          <Button label={busy ? t("Saving…") : t("Save chore")} onPress={save} disabled={busy || !title.trim()} />
          <Button label={t("Cancel")} secondary onPress={() => { setEditing(null); setError(null); }} disabled={busy} />
        </Panel>
      )}
      {!editing && error && <ErrorMessage>{error}</ErrorMessage>}
      {tasks.data?.items.length === 0 && <Subtitle>{t(filter.empty)}</Subtitle>}
      {tasks.data?.items.map((task) => {
        const path = `${base}/tasks/${encodeURIComponent(task.id)}` as const;
        const complete = task.status === 'completed';
        const canDelete = canEdit && !task.rotationSourceId && (membership.role === 'admin' || task.createdBy.id === user?.id);
        return (
          <Panel key={task.id}>
            <Text style={{ fontSize: 18, fontWeight: '700' }}>{task.title}</Text>
            <Subtitle>{complete ? t("Complete") : t("Pending")} · {task.assignedTo?.displayName ?? t("Unassigned")}</Subtitle>
            {task.description && <Text>{task.description}</Text>}
            {task.dueAt && <Subtitle>{t('Due')} {formatYangonDate(task.dueAt)}</Subtitle>}
            {canEdit && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Button label={complete ? t("Reopen") : t("Mark complete")} disabled={busy || Boolean(editing)} onPress={() => {
                void act(() => request<Task>(path, { method: 'PATCH', body: { status: complete ? 'pending' : 'completed' } }));
              }} />
              <Button label={t("Edit")} secondary disabled={busy || Boolean(editing)} onPress={() => open(task)} />
            {canDelete && <Button label={t("Delete")} secondary disabled={busy || Boolean(editing)} onPress={() => {
              Alert.alert('Delete chore?', task.title, [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Delete', style: 'destructive', onPress: () => { void act(() => request<void>(path, { method: 'DELETE' })); } },
              ]);
            }} />}
            </View>}
          </Panel>
        );
      })}
    </Page>
  );
}

export default function TasksScreen() {
  const { t } = useLanguage();
  const { selected } = useApartments();
  return selected ? <ApartmentTasks key={selected.apartment.id} membership={selected} /> : (
    <Page><Heading>{t("Chores")}</Heading><Subtitle>{t("Create or join an apartment from Home.")}</Subtitle></Page>
  );
}
