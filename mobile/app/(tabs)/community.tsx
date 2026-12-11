import { useLanguage } from '@/lib/language';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState, View } from 'react-native';

import { Text } from '@/components/Themed';
import { Button, ErrorMessage, Field, Heading, Page, Panel, Subtitle } from '@/components/ui';
import { useApartments } from '@/lib/apartments';
import { useAuth } from '@/lib/auth';
import { apartmentPath, type Collection, type Membership } from '@/lib/domain';
import { useResource } from '@/lib/use-resource';

const sections = ['Notices', 'Polls', 'Chat'] as const;
type Section = typeof sections[number];
type Entry = { id: string; body: string; authorName: string; createdAt: string };
type Poll = { id: string; question: string; myChoice: number | null; options: { label: string; votes: number }[] };
type PageResult<T> = Collection<T> & { nextCursor: string | null };
const time = new Intl.DateTimeFormat('en', { timeZone: 'Asia/Yangon', dateStyle: 'medium', timeStyle: 'short' });

function Community({ membership }: { membership: Membership }) {
  const { t } = useLanguage();
  const router = useRouter();
  const { request } = useAuth();
  const [section, setSection] = useState<Section>('Notices');
  const [pages, setPages] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [choices, setChoices] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const active = useRef(false);
  const base = `${apartmentPath(membership.apartment.id)}/community` as const;
  const kind = section === 'Chat' ? 'message' : 'notice';
  const cursor = pages.at(-1);
  const query = cursor ? `cursor=${encodeURIComponent(cursor)}` : '';
  const loadPosts = useCallback(() => request<PageResult<Entry>>(`${base}/posts?kind=${kind}${query ? '&' + query : ''}`), [base, kind, query, request]);
  const loadPolls = useCallback(() => request<PageResult<Poll>>(`${base}/polls${query ? '?' + query : ''}`), [base, query, request]);
  const posts = useResource(section === 'Polls' ? null : `${base}:${kind}:${query}`, loadPosts);
  const polls = useResource(section === 'Polls' ? `${base}:polls:${query}` : null, loadPolls);
  const current = section === 'Polls' ? polls : posts;
  const refreshPosts = posts.reload;

  useFocusEffect(useCallback(() => {
    if (section !== 'Chat' || cursor) return;
    const controller = new AbortController();
    let retry: ReturnType<typeof setTimeout> | undefined;
    async function listen() {
      if (controller.signal.aborted) return;
      if (AppState.currentState !== 'active') {
        retry = setTimeout(() => { void listen(); }, 5_000);
        return;
      }
      try {
        await request(`${base}/chat-changed`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (!active.current) await refreshPosts();
        void listen();
      } catch {
        if (!controller.signal.aborted) retry = setTimeout(() => { void listen(); }, 5_000);
      }
    }
    void listen();
    return () => { controller.abort(); clearTimeout(retry); };
  }, [base, section, cursor, request, refreshPosts]));

  async function perform(operation: () => Promise<unknown>, clearDraft: boolean) {
    if (active.current) return;
    active.current = true;
    setSaving(true);
    setError('');
    try {
      await operation();
      if (clearDraft) {
        setDraft('');
        setChoices('');
      }
      if (clearDraft && cursor) setPages([]);
      else await current.reload();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save the change.');
    } finally {
      active.current = false;
      setSaving(false);
    }
  }

  function switchSection(next: Section) {
    setSection(next);
    setPages([]);
    setDraft('');
    setChoices('');
    setError('');
  }

  const allowed = section === 'Notices' ? membership.role === 'admin' : membership.role !== 'guest';
  const options = choices.split('\n').map((item) => item.trim()).filter(Boolean);
  return <Page refreshing={current.loading && !current.data} onRefresh={() => { void current.reload(); }}>
    <Button label={t("Back to Home")} secondary onPress={() => router.navigate('/')} />
    <Heading>{t("Community")}</Heading>
    <Subtitle>{membership.apartment.name}</Subtitle>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {sections.map((item) => <Button key={item} label={t(item)} secondary={section !== item}
        disabled={saving || section === item} onPress={() => switchSection(item)} />)}
    </View>
    {allowed && <Panel>
      <Field label={section === 'Polls' ? t("Poll question") : section === 'Chat' ? t("Message") : t("Notice")}
        value={draft} onChangeText={setDraft} maxLength={section === 'Polls' ? 160 : 2000}
        multiline={section !== 'Polls'} editable={!saving} />
      {section === 'Polls' && <Field label={t("Choices, one per line")} value={choices} onChangeText={setChoices} multiline editable={!saving} maxLength={605} />}
      <Button label={section === 'Chat' ? t("Send message") : section === 'Polls' ? t("Create poll") : t("Post notice")}
        disabled={saving || !draft.trim() || (section === 'Polls' && (options.length < 2 || options.length > 6))}
        onPress={() => { void perform(() => section === 'Polls'
          ? request(`${base}/polls`, { method: 'POST', body: { question: draft.trim(), options } })
          : request(`${base}/posts`, { method: 'POST', body: { kind, body: draft.trim() } }), true); }} />
    </Panel>}
    {(current.error || error) && <ErrorMessage>{current.error || error}</ErrorMessage>}
    {current.data?.items.length === 0 && <Subtitle>{section === 'Chat' ? t("No messages yet.") : `No ${section.toLowerCase()} yet.`}</Subtitle>}
    {section === 'Polls' ? polls.data?.items.map((poll) => <Panel key={poll.id}>
      <Text accessibilityRole="header" style={{ fontWeight: '700' }}>{poll.question}</Text>
      {poll.options.map((option, index) => <Button key={option.label} secondary={poll.myChoice !== index} disabled={!allowed || saving}
        label={`${option.label} · ${option.votes}`} onPress={() => {
          void perform(() => request(`${base}/polls/${encodeURIComponent(poll.id)}/vote`, { method: 'PATCH', body: { choice: index } }), false);
        }} />)}
    </Panel>) : posts.data?.items.map((entry) => <Panel key={entry.id}>
      <Text>{entry.body}</Text>
      <Subtitle>{entry.authorName} · {time.format(new Date(entry.createdAt))}</Subtitle>
    </Panel>)}
    {pages.length > 0 && <Button label={t("Newer entries")} secondary disabled={saving} onPress={() => setPages(pages.slice(0, -1))} />}
    {current.data?.nextCursor && <Button label={t("Older entries")} secondary disabled={saving} onPress={() => {
      const next = current.data?.nextCursor;
      if (next) setPages([...pages, next]);
    }} />}
  </Page>;
}

export default function CommunityScreen() {
  const { t } = useLanguage();
  const { selected } = useApartments();
  return selected ? <Community key={selected.apartment.id} membership={selected} />
    : <Page><Heading>{t("Community")}</Heading><Subtitle>{t("Create or join an apartment from Home.")}</Subtitle></Page>;
}
