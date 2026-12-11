// A group chat's details: its name (anyone in the group can change it), who's
// in it, adding people, and leaving.

import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { showError, useStore } from '@/data/store';
import { GROUP_MAX, GROUP_NAME_MAX } from '@/data/types';
import { Avatar } from '@/components/Avatar';
import { confirm } from '@/components/ProfileView';
import { Button, Divider, TextBox } from '@/components/ui';
import { colors, space } from '@/theme';

export default function GroupDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const me = store.state.me;
  const conversation = store.conversation(id);
  const [name, setName] = useState(conversation?.name ?? '');
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState<'' | 'name' | 'add' | 'leave'>('');

  // People you could add: those you follow or who follow you, not already in.
  const candidates = useMemo(() => {
    if (!conversation) return [];
    const followers = store.followers(me).map((u) => u.username);
    return [...new Set([...store.meUser.following, ...followers])]
      .filter((u) => !conversation.members.includes(u) && !store.state.blocked.includes(u))
      .map((u) => store.user(u))
      .filter((u): u is NonNullable<typeof u> => !!u);
  }, [store, conversation, me]);

  if (!conversation || !conversation.isGroup) {
    return <Text style={styles.gone}>This group isn’t available. You may have left it.</Text>;
  }

  const room = GROUP_MAX - conversation.members.length;
  const nameChanged = name.trim() !== (conversation.name ?? '');
  // You first, then everyone else by name.
  const members = conversation.members
    .map((u) => ({ username: u, user: store.user(u) }))
    .sort((a, b) =>
      a.username === me ? -1 : b.username === me ? 1 : (a.user?.name ?? '').localeCompare(b.user?.name ?? ''),
    );

  const saveName = async () => {
    setBusy('name');
    try {
      await store.renameGroup(id, name);
    } catch (e) {
      showError('Couldn’t rename the group', (e as Error).message);
    } finally {
      setBusy('');
    }
  };

  const add = async () => {
    setBusy('add');
    try {
      await store.addToGroup(id, picked);
      setPicked([]);
      setAdding(false);
    } catch (e) {
      showError('Couldn’t add them', (e as Error).message);
    } finally {
      setBusy('');
    }
  };

  const leave = () =>
    confirm(
      'Leave this group?',
      'You won’t get its messages any more, and it leaves your inbox. Someone in the group can add you back.',
      'Leave',
      async () => {
        setBusy('leave');
        try {
          await store.leaveGroup(id);
          if (router.canDismiss()) router.dismissAll();
          router.replace('/messages');
        } catch (e) {
          showError('Couldn’t leave the group', (e as Error).message);
          setBusy('');
        }
      },
    );

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={{ gap: space.xs }}>
        <Text style={styles.label}>Group name</Text>
        <View style={styles.nameRow}>
          <TextBox
            value={name}
            onChangeText={setName}
            autoCapitalize="words"
            placeholder={store.conversationTitle({ ...conversation, name: undefined })}
            maxLength={GROUP_NAME_MAX}
            style={styles.nameInput}
            accessibilityLabel="Group name"
          />
          <Button label={busy === 'name' ? 'Saving…' : 'Save'} onPress={saveName} disabled={!nameChanged || !!busy} />
        </View>
        <Text style={styles.hint}>Everyone in the group can change the name.</Text>
      </View>

      <View style={{ gap: space.sm }}>
        <Text style={styles.label}>{conversation.members.length} people</Text>
        <View style={styles.list}>
          {members.map(({ username, user }, i) => (
            <View key={username}>
              {i > 0 && <Divider />}
              <Pressable
                onPress={
                  username === me
                    ? undefined
                    : () => router.push({ pathname: '/user/[username]', params: { username } })
                }
                disabled={username === me}
                style={styles.person}
                accessibilityRole={username === me ? undefined : 'link'}
              >
                <Avatar name={user?.name ?? username} uri={user?.avatarUri} size={36} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.personName}>
                    {user?.name ?? username}
                    {username === me ? ' (you)' : ''}
                  </Text>
                  <Text style={styles.personHandle}>@{username}</Text>
                </View>
                {username !== me && <Ionicons name="chevron-forward" size={18} color={colors.muted} />}
              </Pressable>
            </View>
          ))}
        </View>
      </View>

      {/* Add people: pick from people you follow or who follow you. */}
      {!adding ? (
        <Button label="Add people" variant="secondary" onPress={() => setAdding(true)} disabled={room <= 0} />
      ) : (
        <View style={{ gap: space.sm }}>
          <Text style={styles.label}>Add people</Text>
          {candidates.length === 0 ? (
            <Text style={styles.hint}>
              Everyone you follow is already here. Follow more people from Explore to add them.
            </Text>
          ) : (
            <View style={styles.list}>
              {candidates.map((u, i) => {
                const on = picked.includes(u.username);
                return (
                  <View key={u.username}>
                    {i > 0 && <Divider />}
                    <Pressable
                      onPress={() =>
                        setPicked((p) =>
                          p.includes(u.username)
                            ? p.filter((x) => x !== u.username)
                            : p.length < room
                              ? [...p, u.username]
                              : p,
                        )
                      }
                      style={styles.person}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                    >
                      <Avatar name={u.name} uri={u.avatarUri} size={36} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.personName}>{u.name}</Text>
                        <Text style={styles.personHandle}>@{u.username}</Text>
                      </View>
                      <Ionicons
                        name={on ? 'checkmark-circle' : 'ellipse-outline'}
                        size={24}
                        color={on ? colors.lane : colors.hairline}
                      />
                    </Pressable>
                  </View>
                );
              })}
            </View>
          )}
          <View style={styles.addRow}>
            <Button
              label="Cancel"
              variant="secondary"
              style={{ flex: 1 }}
              onPress={() => {
                setAdding(false);
                setPicked([]);
              }}
            />
            <Button
              label={busy === 'add' ? 'Adding…' : picked.length ? `Add ${picked.length}` : 'Add'}
              style={{ flex: 1 }}
              onPress={add}
              disabled={!picked.length || !!busy}
            />
          </View>
        </View>
      )}
      {room <= 0 && <Text style={styles.hint}>This group is full ({GROUP_MAX} people).</Text>}

      <Button
        label={busy === 'leave' ? 'Leaving…' : 'Leave group'}
        variant="danger"
        onPress={leave}
        disabled={!!busy}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { padding: space.lg, gap: space.xl, paddingBottom: 64 },
  gone: { padding: space.xl, fontSize: 15, lineHeight: 21, color: colors.muted },
  label: { fontSize: 16, fontWeight: '800', color: colors.navy },
  hint: { fontSize: 13, lineHeight: 18, color: colors.muted },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  nameInput: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: colors.navy,
    borderRadius: 4,
    paddingHorizontal: space.md,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.ink,
  },
  list: { borderWidth: 1, borderColor: colors.hairline, borderRadius: 4 },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md,
    paddingVertical: 10,
  },
  personName: { fontSize: 15, fontWeight: '700', color: colors.ink },
  personHandle: { fontSize: 13, color: colors.muted },
  addRow: { flexDirection: 'row', gap: space.sm },
});
