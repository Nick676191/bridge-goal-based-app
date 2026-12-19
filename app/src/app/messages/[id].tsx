// One conversation: a one-on-one chat or a group. Your messages sit on the
// right in Carolina blue; everyone else's on the left in grey, and in a group
// each person's name shows above their messages. A shared goal shows as a
// small card you can tap to open the goal.
//
// Press and hold any message to react to it with an emoji. Reactions show
// under the message; tap one to add or take back that reaction.

import React, { useEffect, useRef, useState } from 'react';
import { withRetryHint } from '@/data/api';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { showError, useStore } from '@/data/store';
import { MESSAGE_MAX, type Message } from '@/data/types';
import { Avatar, GroupAvatar } from '@/components/Avatar';
import { ReactionPicker } from '@/components/ReactionPicker';
import { useReport } from '@/components/ReportSheet';
import { TextBox } from '@/components/ui';
import { useKeyboardLift } from '@/lib/keyboard';
import { colors, fonts, space } from '@/theme';

// "Today 3:42 PM", "Yesterday 9:10 AM", "Mon, Nov 2 9:10 AM": shown above a
// message when more than an hour passed since the one before it.
function stamp(ms: number) {
  const d = new Date(ms);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return `Today ${time}`;
  if (d.toDateString() === yesterday.toDateString()) return `Yesterday ${time}`;
  return `${d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} ${time}`;
}

// "Maya", "Maya and Dre", "Maya, Dre and Tess".
function joinNames(names: string[]) {
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : (names[0] ?? '');
}

export default function Conversation() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const me = store.state.me;
  const conversation = store.conversation(id);
  const messages = store.messagesIn(id);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [reactingTo, setReactingTo] = useState<Message | null>(null);
  const { openReport, reportSheet } = useReport();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const keyboardLift = useKeyboardLift();

  // Mark it read when you open it, and again when a new message arrives
  // while you're looking.
  const newest = messages.length ? messages[messages.length - 1].createdAt : 0;
  const { readConversation, refresh } = store;
  useEffect(() => {
    if (newest) readConversation(id);
  }, [newest, id, readConversation]);

  // While the conversation is open, check for new messages and reactions
  // every 10 seconds. (Instant delivery and push notifications: stage 3.)
  useEffect(() => {
    const timer = setInterval(() => refresh().catch(() => {}), 10_000);
    return () => clearInterval(timer);
  }, [refresh]);

  if (!conversation) {
    return <Text style={styles.gone}>This conversation isn’t available. You may have left the group.</Text>;
  }

  const others = conversation.members.filter((u) => u !== me);
  const otherPeople = others.map((u) => store.user(u)).filter((u): u is NonNullable<typeof u> => !!u);
  const title = store.conversationTitle(conversation);
  const isGroup = conversation.isGroup;
  const blocked = !isGroup && store.state.blocked.includes(others[0]);
  const firstName = (u: string) => store.user(u)?.name.split(' ')[0] ?? u;

  // Your text stays in the box if sending fails, so you can try again.
  const send = async () => {
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    try {
      await store.sendMessage(id, t);
      setText('');
    } catch (e) {
      showError('Not sent', withRetryHint(e));
    } finally {
      setSending(false);
    }
  };

  const openReactions = (m: Message) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setReactingTo(m);
  };

  // "Seen" under your last message: who has opened the chat since you sent it.
  const last = messages[messages.length - 1];
  let seen = '';
  if (last && last.from === me) {
    const seenBy = others.filter((u) => (conversation.lastRead[u] ?? 0) >= last.createdAt);
    if (!isGroup && seenBy.length) seen = 'Seen';
    else if (isGroup && seenBy.length === others.length && others.length) seen = 'Seen by everyone';
    else if (isGroup && seenBy.length) seen = `Seen by ${joinNames(seenBy.map(firstName))}`;
  }

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      {/* The header: tap it for their profile, or the group's details. */}
      <Stack.Screen
        options={{
          headerTitle: () => (
            <Pressable
              onPress={() =>
                isGroup
                  ? router.push({ pathname: '/messages/details/[id]', params: { id } })
                  : router.push({ pathname: '/user/[username]', params: { username: others[0] } })
              }
              style={styles.headerWho}
              accessibilityRole="link"
              accessibilityLabel={isGroup ? `${title}, group details` : `${title}'s profile`}
            >
              {isGroup ? (
                <GroupAvatar people={otherPeople.map((u) => ({ name: u.name, uri: u.avatarUri }))} size={30} />
              ) : (
                <Avatar name={title} uri={otherPeople[0]?.avatarUri} size={28} />
              )}
              <View style={{ flexShrink: 1 }}>
                <Text style={styles.headerName} numberOfLines={1}>
                  {title}
                </Text>
                {isGroup && <Text style={styles.headerSub}>{conversation.members.length} people</Text>}
              </View>
            </Pressable>
          ),
          headerRight: isGroup
            ? () => (
                <Pressable
                  onPress={() => router.push({ pathname: '/messages/details/[id]', params: { id } })}
                  hitSlop={10}
                  accessibilityLabel="Group details"
                >
                  <Ionicons name="information-circle-outline" size={26} color={colors.navy} />
                </Pressable>
              )
            : undefined,
        }}
      />
      <View style={{ flex: 1, paddingBottom: keyboardLift }}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.thread}
          keyboardShouldPersistTaps="handled"
          // Start at the newest message and stay there as new ones come in.
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
        >
          {messages.length === 0 && (
            <Text style={styles.empty}>
              {isGroup
                ? `This is the start of ${title}. Only the ${conversation.members.length} people in it can see it.`
                : `This is the start of your conversation with ${firstName(others[0])}. Messages here are only between the two of you.`}
            </Text>
          )}
          {messages.map((m, i) => {
            const prev = messages[i - 1];
            const showStamp = !prev || m.createdAt - prev.createdAt > 60 * 60 * 1000;
            // In a group, name the sender above the first of their messages in a row.
            const showName = isGroup && m.from !== me && (showStamp || prev.from !== m.from);
            return (
              <View key={m.id}>
                {showStamp && <Text style={styles.stamp}>{stamp(m.createdAt)}</Text>}
                {showName && <Text style={styles.sender}>{firstName(m.from)}</Text>}
                <Bubble message={m} mine={m.from === me} onLongPress={() => openReactions(m)} />
              </View>
            );
          })}
          {seen ? <Text style={styles.seen}>{seen}</Text> : null}
          {messages.length > 0 && messages.length < 4 && (
            <Text style={styles.tip}>Press and hold a message to react to it.</Text>
          )}
        </ScrollView>

        <View style={styles.composer}>
          {blocked ? (
            <Text style={styles.blocked}>
              You blocked {firstName(others[0])}. Unblock them from their profile to message again.
            </Text>
          ) : (
            <View style={styles.inputRow}>
              <TextBox
                value={text}
                onChangeText={setText}
                placeholder={isGroup ? `Message ${title}` : `Message ${firstName(others[0])}`}
                style={styles.input}
                multiline
                maxLength={MESSAGE_MAX}
                accessibilityLabel={isGroup ? `Message ${title}` : `Message ${firstName(others[0])}`}
              />
              <Pressable
                onPress={send}
                disabled={!text.trim() || sending}
                style={[styles.send, (!text.trim() || sending) && { opacity: 0.3 }]}
                accessibilityLabel="Send message"
              >
                <Ionicons name="arrow-up" size={18} color={colors.onAccent} />
              </Pressable>
            </View>
          )}
        </View>
      </View>

      <ReactionPicker
        visible={!!reactingTo}
        preview={
          reactingTo
            ? `${reactingTo.from === me ? 'You' : firstName(reactingTo.from)}: ${
                reactingTo.text ?? `shared "${store.goal(reactingTo.goalId ?? '')?.subject ?? 'a goal'}"`
              }`
            : ''
        }
        current={reactingTo?.reactions.find((r) => r.user === me)?.emoji}
        onPick={(emoji) => {
          if (reactingTo) store.react(reactingTo.id, emoji);
          setReactingTo(null);
        }}
        onClose={() => setReactingTo(null)}
        onReport={
          reactingTo && reactingTo.from !== me
            ? () => openReport({ kind: 'message', id: reactingTo.id, author: reactingTo.from })
            : undefined
        }
      />
      {reportSheet}
    </SafeAreaView>
  );
}

// One message: an optional shared-goal card, the text, then any reactions.
function Bubble({ message, mine, onLongPress }: { message: Message; mine: boolean; onLongPress: () => void }) {
  const store = useStore();
  const me = store.state.me;
  const goal = message.goalId ? store.goal(message.goalId) : undefined;
  const author = goal ? store.user(goal.author) : undefined;

  // Reactions grouped by emoji, most used first: "❤️ 2", "👍".
  const groups = new Map<string, string[]>();
  for (const r of message.reactions) groups.set(r.emoji, [...(groups.get(r.emoji) ?? []), r.user]);
  const reactionList = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
  const nameOf = (u: string) => (u === me ? 'you' : (store.user(u)?.name.split(' ')[0] ?? u));

  return (
    <View style={[styles.bubbleWrap, mine ? styles.right : styles.left]}>
      {/* A message with no text is a shared goal; if the goal was deleted
          since, the database cleared its link, so say it's gone. */}
      {(message.goalId || !message.text) && (
        <Pressable
          onPress={goal ? () => router.push({ pathname: '/goal/[id]', params: { id: goal.id } }) : undefined}
          onLongPress={onLongPress}
          delayLongPress={300}
          style={[styles.goalCard, mine && styles.goalCardMine]}
          accessibilityRole="link"
          accessibilityLabel={goal ? `Shared goal: ${goal.subject}` : 'Shared goal, deleted'}
          accessibilityHint="Press and hold to react"
        >
          <Text style={styles.goalLabel}>
            {goal ? `${mine ? 'You shared' : 'Shared'} ${author?.name ?? goal.author}'s goal` : 'Shared goal'}
          </Text>
          <Text style={styles.goalSubject}>{goal ? goal.subject : 'This goal was deleted.'}</Text>
          {goal && (
            <View style={styles.goalOpen}>
              <Text style={styles.goalOpenText}>Open goal</Text>
              <Ionicons name="chevron-forward" size={14} color={colors.lane} />
            </View>
          )}
        </Pressable>
      )}
      {message.text ? (
        <Pressable
          onLongPress={onLongPress}
          delayLongPress={300}
          style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}
          accessibilityHint="Press and hold to react"
          accessibilityActions={[{ name: 'longpress', label: 'React' }]}
          onAccessibilityAction={(e) => e.nativeEvent.actionName === 'longpress' && onLongPress()}
        >
          <Text style={styles.bubbleText}>{message.text}</Text>
        </Pressable>
      ) : null}
      {reactionList.length > 0 && (
        <View style={[styles.reactions, mine ? styles.right : styles.left]}>
          {reactionList.map(([emoji, users]) => {
            const mineToo = users.includes(me);
            return (
              <Pressable
                key={emoji}
                onPress={() => store.react(message.id, emoji)}
                style={[styles.reaction, mineToo && styles.reactionMine]}
                accessibilityRole="button"
                accessibilityLabel={`${emoji} from ${joinNames(users.map(nameOf))}. ${
                  mineToo ? 'Tap to remove yours.' : 'Tap to add yours.'
                }`}
              >
                <Text style={styles.reactionEmoji}>{emoji}</Text>
                {users.length > 1 && <Text style={styles.reactionCount}>{users.length}</Text>}
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  gone: { padding: space.xl, fontSize: 15, lineHeight: 21, color: colors.muted },
  headerWho: { flexDirection: 'row', alignItems: 'center', gap: space.sm, maxWidth: 240 },
  headerName: { fontSize: 17, fontWeight: '700', color: colors.navy },
  headerSub: { fontSize: 12, color: colors.navy, opacity: 0.8 },
  thread: { padding: space.lg, gap: space.sm, flexGrow: 1, justifyContent: 'flex-end' },
  empty: { fontSize: 15, lineHeight: 21, color: colors.muted, textAlign: 'center', paddingHorizontal: space.lg },
  stamp: { textAlign: 'center', fontSize: 12, color: colors.muted, marginVertical: space.sm },
  sender: { fontSize: 12, fontWeight: '700', color: colors.muted, marginLeft: 12, marginBottom: 2 },
  seen: { alignSelf: 'flex-end', fontSize: 12, color: colors.muted, marginTop: -2 },
  tip: { textAlign: 'center', fontSize: 12, color: colors.muted, marginTop: space.sm },
  bubbleWrap: { maxWidth: '80%', gap: 4 },
  left: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  right: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  bubble: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 18 },
  bubbleMine: { backgroundColor: colors.carolina, borderBottomRightRadius: 4 },
  bubbleTheirs: { backgroundColor: colors.wash, borderBottomLeftRadius: 4 },
  bubbleText: { fontSize: 16, lineHeight: 21, color: colors.ink },
  reactions: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: -2 },
  reaction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  reactionMine: { backgroundColor: colors.carolinaWash, borderColor: colors.carolina },
  reactionEmoji: { fontSize: 15 },
  reactionCount: { fontSize: 12, fontWeight: '700', color: colors.navy },
  goalCard: {
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.hairline,
    borderLeftWidth: 4,
    borderLeftColor: colors.carolina,
    borderRadius: 8,
    padding: space.md,
    gap: 2,
    minWidth: 220,
  },
  goalCardMine: { borderLeftColor: colors.navy },
  goalLabel: { fontSize: 12, fontWeight: '700', color: colors.muted },
  goalSubject: { fontFamily: fonts.display, fontSize: 22, lineHeight: 24, color: colors.navy },
  goalOpen: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 4 },
  goalOpenText: { fontSize: 13, fontWeight: '700', color: colors.lane },
  composer: {
    borderTopWidth: 1,
    borderTopColor: colors.ink,
    paddingHorizontal: space.lg,
    paddingVertical: 6,
    backgroundColor: colors.paper,
  },
  blocked: { fontSize: 14, lineHeight: 20, color: colors.muted, paddingVertical: space.sm },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  input: {
    flex: 1,
    backgroundColor: colors.wash,
    borderRadius: 18,
    paddingHorizontal: space.md,
    paddingTop: 8,
    paddingBottom: 8,
    fontSize: 16,
    minHeight: 36,
    maxHeight: 120,
    color: colors.ink,
  },
  send: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
