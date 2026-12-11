// Notifications: encouragements, commits, replies, updates from people
// committed to your goals, new followers, reactions to your messages, being
// added to a group, new group messages, and reminders to post an update.
// In the real app, reminders arrive every 24-72 hours as push notifications,
// capped at one a day (see Settings).

import React from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useStore } from '@/data/store';
import type { AppNotification } from '@/data/types';
import { Divider, ScreenTitle } from '@/components/ui';
import { timeAgo } from '@/lib/format';
import { colors, space } from '@/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export default function Notifications() {
  const store = useStore();
  const list = store.myNotifications.filter((n) => !n.actor || !store.state.blocked.includes(n.actor));

  // Load the newest activity when you open this tab, and mark everything
  // read when you leave it, so unread items stay highlighted while you look.
  const { refresh } = store;
  const markRead = React.useRef(store.markAllRead);
  React.useEffect(() => {
    markRead.current = store.markAllRead;
  });
  useFocusEffect(
    React.useCallback(() => {
      refresh().catch(() => {});
      return () => {
        markRead.current();
      };
    }, [refresh])
  );

  const describe = (n: AppNotification): { icon: IconName | 'pen'; color: string; text: string } => {
    const who = n.actor ? store.user(n.actor)?.name ?? n.actor : '';
    const subject = n.goalId ? store.goal(n.goalId)?.subject : '';
    const chat = n.conversationId ? store.conversation(n.conversationId) : undefined;
    const chatName = chat ? store.conversationTitle(chat) : 'a group';
    switch (n.kind) {
      case 'reminder':
        return { icon: 'time-outline', color: colors.lane, text: `Time for an update on "${subject}". How did this week go?` };
      case 'encourage':
        return { icon: 'arrow-forward-circle', color: colors.lane, text: `${who} encouraged "${subject}"` };
      case 'commit':
        return { icon: 'pen', color: colors.ink, text: `${who} committed to "${subject}"` };
      case 'share':
        return {
          icon: 'paper-plane-outline',
          color: colors.lane,
          text: `${who} sent you "${subject}"${n.message ? `: "${n.message}"` : ''}`,
        };
      case 'achieved':
        return {
          icon: 'trophy',
          color: colors.navy,
          text: `${who} achieved "${subject}", a goal you committed to. Send some congrats.`,
        };
      case 'tip':
        return { icon: 'chatbubble-outline', color: colors.ink, text: `${who} left a tip on "${subject}"` };
      case 'update':
        return { icon: 'flag-outline', color: colors.ink, text: `${who} posted an update on "${subject}"` };
      case 'reply':
        return { icon: 'return-down-forward-outline', color: colors.ink, text: `${who} replied to you on "${subject}"` };
      case 'follow':
        return { icon: 'person-add-outline', color: colors.ink, text: `${who} followed you` };
      case 'reaction':
        return {
          icon: 'happy-outline',
          color: colors.lane,
          text: `${who} reacted ${n.detail ?? ''} to your message${chat?.isGroup ? ` in ${chatName}` : ''}`,
        };
      case 'group_added':
        return { icon: 'people-outline', color: colors.ink, text: `${who} added you to ${chatName}` };
      case 'group_message':
        return { icon: 'chatbubbles-outline', color: colors.ink, text: `New messages in ${chatName}, latest from ${who}` };
    }
  };

  const open = (n: AppNotification) => {
    if (n.conversationId) {
      // A chat you've since left can't be opened; go to the inbox instead.
      if (store.conversation(n.conversationId)) router.push({ pathname: '/messages/[id]', params: { id: n.conversationId } });
      else router.push('/messages');
    } else if (n.goalId)
      router.push({
        pathname: '/goal/[id]',
        params: { id: n.goalId, tab: n.kind === 'tip' ? 'tips' : 'updates', compose: n.kind === 'reminder' ? '1' : undefined },
      });
    else if (n.actor) router.push({ pathname: '/user/[username]', params: { username: n.actor } });
  };

  return (
    <SafeAreaView style={styles.screen} edges={[]}>
      <ScreenTitle>Activity</ScreenTitle>
      <FlatList
        data={list}
        keyExtractor={(n) => n.id}
        ItemSeparatorComponent={() => <Divider />}
        renderItem={({ item }) => {
          const d = describe(item);
          return (
            <Pressable
              onPress={() => open(item)}
              style={[styles.row, !item.read && styles.unread]}
              accessibilityRole="link"
            >
              <View style={styles.icon}>
                {d.icon === 'pen' ? (
                  <MaterialCommunityIcons name="draw-pen" size={20} color={d.color} />
                ) : (
                  <Ionicons name={d.icon} size={20} color={d.color} />
                )}
              </View>
              <Text style={[styles.text, !item.read && { fontWeight: '600' }]}>{d.text}</Text>
              <Text style={styles.time}>{timeAgo(item.createdAt)}</Text>
            </Pressable>
          );
        }}
        ListEmptyComponent={<Text style={styles.empty}>Nothing yet. Post a goal and people will find it.</Text>}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, padding: space.lg },
  unread: { backgroundColor: colors.laneWash },
  icon: { width: 24, alignItems: 'center', paddingTop: 1 },
  text: { flex: 1, fontSize: 15, lineHeight: 21, color: colors.ink },
  time: { fontSize: 13, color: colors.muted },
  empty: { padding: space.xl, fontSize: 16, color: colors.muted },
});
