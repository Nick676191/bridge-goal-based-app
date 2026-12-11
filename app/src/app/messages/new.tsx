// Start a conversation. Pick one person for a one-on-one chat, or two or
// more for a group (you can name it). The list is people you follow or who
// follow you.

import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { showError, useStore } from '@/data/store';
import { GROUP_MAX, GROUP_NAME_MAX } from '@/data/types';
import { Avatar } from '@/components/Avatar';
import { Button, Divider, TextBox } from '@/components/ui';
import { colors, space } from '@/theme';

export default function NewMessage() {
  const store = useStore();
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [groupName, setGroupName] = useState('');
  const [busy, setBusy] = useState(false);

  // People you follow first, then followers; not you or anyone blocked.
  const people = useMemo(() => {
    const me = store.state.me;
    const followers = store.followers(me).map((u) => u.username);
    const names = [...new Set([...store.meUser.following, ...followers])].filter(
      (u) => u !== me && !store.state.blocked.includes(u),
    );
    return names.map((u) => store.user(u)).filter((u): u is NonNullable<typeof u> => !!u);
  }, [store]);

  const q = query.trim().toLowerCase();
  const shown = q ? people.filter((u) => u.name.toLowerCase().includes(q) || u.username.includes(q)) : people;
  const full = picked.length >= GROUP_MAX - 1;
  const toggle = (u: string) => setPicked((p) => (p.includes(u) ? p.filter((x) => x !== u) : full ? p : [...p, u]));
  const isGroup = picked.length >= 2;

  const start = async () => {
    if (!picked.length || busy) return;
    setBusy(true);
    try {
      const id = isGroup ? await store.createGroup(groupName, picked) : await store.openDirect(picked[0]);
      // replace, not push: Back from the conversation returns to the inbox.
      router.replace({ pathname: '/messages/[id]', params: { id } });
    } catch (e) {
      showError(isGroup ? 'Couldn’t start the group' : 'Couldn’t open the chat', (e as Error).message);
      setBusy(false);
    }
  };

  const firstNames = picked.map((u) => store.user(u)?.name.split(' ')[0] ?? u);

  return (
    <View style={styles.screen}>
      <View style={styles.search}>
        <Ionicons name="search" size={16} color={colors.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search people"
          placeholderTextColor={colors.muted}
          style={styles.searchInput}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>

      {isGroup && (
        <View style={styles.groupBox}>
          <Text style={styles.groupLabel}>Group name (optional)</Text>
          <TextBox
            value={groupName}
            onChangeText={setGroupName}
            autoCapitalize="words"
            placeholder={firstNames.join(', ')}
            maxLength={GROUP_NAME_MAX}
            style={styles.groupInput}
            accessibilityLabel="Group name"
          />
        </View>
      )}

      <FlatList
        data={shown}
        keyExtractor={(u) => u.username}
        keyboardShouldPersistTaps="handled"
        ItemSeparatorComponent={() => <Divider />}
        renderItem={({ item }) => {
          const on = picked.includes(item.username);
          return (
            <Pressable
              onPress={() => toggle(item.username)}
              style={styles.person}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
            >
              <Avatar name={item.name} uri={item.avatarUri} size={40} />
              <View style={{ flex: 1 }}>
                <Text style={styles.personName}>{item.name}</Text>
                <Text style={styles.personHandle}>@{item.username}</Text>
              </View>
              <Ionicons
                name={on ? 'checkmark-circle' : 'ellipse-outline'}
                size={24}
                color={on ? colors.lane : colors.hairline}
              />
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <Text style={styles.none}>No one matches. Follow people from Explore to message them.</Text>
        }
      />

      <View style={styles.footer}>
        {full && <Text style={styles.note}>Groups can have up to {GROUP_MAX} people, you included.</Text>}
        <Button
          label={
            busy
              ? 'Opening…'
              : picked.length === 0
                ? 'Pick one person, or more for a group'
                : isGroup
                  ? `Start group with ${picked.length} people`
                  : `Message ${firstNames[0]}`
          }
          onPress={start}
          disabled={!picked.length || busy}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.wash,
    borderRadius: 4,
    paddingHorizontal: space.md,
    minHeight: 40,
    margin: space.lg,
    marginBottom: space.sm,
  },
  searchInput: { flex: 1, fontSize: 15, color: colors.ink, paddingVertical: space.sm },
  groupBox: { paddingHorizontal: space.lg, paddingBottom: space.sm, gap: 4 },
  groupLabel: { fontSize: 13, fontWeight: '700', color: colors.muted },
  groupInput: {
    borderWidth: 1.5,
    borderColor: colors.navy,
    borderRadius: 4,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    fontSize: 16,
    color: colors.ink,
  },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: 10,
  },
  personName: { fontSize: 15, fontWeight: '700', color: colors.ink },
  personHandle: { fontSize: 13, color: colors.muted },
  none: { padding: space.lg, fontSize: 14, color: colors.muted },
  footer: {
    padding: space.lg,
    gap: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.hairline,
  },
  note: { fontSize: 13, color: colors.muted, textAlign: 'center' },
});
