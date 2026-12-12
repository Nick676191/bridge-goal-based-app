// Delete your account, for good. Apple requires this to be inside the app.
// You confirm with your password, so nobody holding your unlocked phone can
// do it by accident.

import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useStore } from '@/data/store';
import { Button, Field } from '@/components/ui';
import { colors, space } from '@/theme';

const GONE = [
  'Your profile, photo and bio',
  'Every goal you posted, with its photos and videos',
  'Your tips, updates, replies, stars, commits and encouragements',
  'Messages you sent and your reactions',
  'Who you follow and who follows you',
];

export default function DeleteAccount() {
  const store = useStore();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const remove = async () => {
    if (!password || busy) return;
    setBusy(true);
    setError('');
    try {
      await store.deleteAccount(password);
      if (router.canDismiss()) router.dismissAll();
      router.replace('/welcome');
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Delete your account</Text>
        <Text style={styles.body}>This can’t be undone. Deleting removes:</Text>
        <View style={styles.list}>
          {GONE.map((g) => (
            <Text key={g} style={styles.item}>
              {'•  '}
              {g}
            </Text>
          ))}
        </View>
        <Text style={styles.body}>
          Group chats carry on for everyone else without your messages. Reports you filed stay with us, without your
          name.
        </Text>
        <Field
          label="Enter your password to confirm"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          textContentType="password"
          autoComplete="current-password"
          onSubmitEditing={remove}
          returnKeyType="done"
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button
          label={busy ? 'Deleting…' : 'Delete my account'}
          variant="danger"
          onPress={remove}
          disabled={!password || busy}
        />
        <Button label="Keep my account" variant="secondary" onPress={() => router.back()} disabled={busy} />
        <Text style={styles.small}>
          Forgot your password? Log out and use “Forgot password?” on the login screen, or email info@pynpro.net from
          your account’s email address and we’ll delete it for you.
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { padding: space.lg, gap: space.md, paddingBottom: 64 },
  title: { fontSize: 24, fontWeight: '800', color: colors.danger },
  body: { fontSize: 16, lineHeight: 22, color: colors.ink },
  list: { gap: 4, paddingLeft: space.sm },
  item: { fontSize: 15, lineHeight: 21, color: colors.ink },
  error: { fontSize: 15, lineHeight: 21, color: colors.danger },
  small: { fontSize: 13, lineHeight: 18, color: colors.muted },
});
