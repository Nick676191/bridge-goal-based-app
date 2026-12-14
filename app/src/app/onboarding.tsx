// Sign-up in three steps, then straight to writing your first goal.
//   1. Account: username, email, password (no phone number; see the plan doc).
//      Continue checks with the database that the username is free.
//   2. About you: name and an optional short bio
//   3. Categories you care about, which seed your home feed
// The account is created in Supabase at the end of step 3.

import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useStore } from '@/data/store';
import { USERNAME_RULE, textAllowed, usernameAvailable } from '@/data/api';
import { type Category } from '@/data/types';
import { Button, Chip, Field } from '@/components/ui';
import { colors, fonts, space } from '@/theme';

export default function Onboarding() {
  const store = useStore();
  const [step, setStep] = useState(1);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [interests, setInterests] = useState<Category[]>([]);
  const [busy, setBusy] = useState(false); // waiting on the database
  const [error, setError] = useState('');

  // Usernames are lowercase; capitals typed are lowered as you go.
  const handle = username.trim().toLowerCase();
  const handleOk = USERNAME_RULE.test(handle);
  const emailOk = /^\S+@\S+\.\S+$/.test(email.trim());
  const canNext =
    !busy &&
    (step === 1
      ? handleOk && emailOk && password.length >= 8
      : step === 2
        ? name.trim().length > 0
        : interests.length > 0);

  const next = async () => {
    setError('');
    if (step === 1) {
      setBusy(true);
      try {
        if (!(await textAllowed(handle))) {
          setError('That username isn’t allowed on PYN. Try another.');
          return;
        }
        if (!(await usernameAvailable(handle))) {
          setError(`@${handle} is taken. Try another username.`);
          return;
        }
        setStep(2);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
      return;
    }
    if (step === 2) {
      setBusy(true);
      try {
        if (!(await textAllowed(`${name} ${bio}`))) {
          setError('Some words in your name or bio aren’t allowed on PYN. Edit them and try again.');
          return;
        }
        setStep(3);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
      return;
    }

    // Step 3: create the account.
    setBusy(true);
    try {
      const loggedIn = await store.signUp({ email, password, username: handle, name, bio, interests });
      if (loggedIn) {
        if (router.canDismiss()) router.dismissAll();
        router.replace('/post');
      } else {
        // Supabase's "Confirm email" setting is on: they need to click the
        // link in their email before they can log in.
        setError('Almost there: open the link we just emailed you, then log in.');
        setBusy(false);
      }
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const toggleInterest = (c: Category) =>
    setInterests((list) => (list.includes(c) ? list.filter((x) => x !== c) : [...list, c]));

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => (step === 1 ? router.back() : setStep(step - 1))}
          hitSlop={10}
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={26} color={colors.ink} />
        </Pressable>
        <Text style={styles.stepText}>Step {step} of 3</Text>
      </View>
      <View style={styles.progress}>
        <View style={[styles.progressFill, { width: `${(step / 3) * 100}%` }]} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {step === 1 && (
            <>
              <Text style={styles.title}>Create your account</Text>
              {/* "Continue with Apple" comes back once PYN has an Apple
                  developer account (stage 4); Apple has to approve it. */}
              <Field
                label="Username"
                value={username}
                onChangeText={(t) => setUsername(t.toLowerCase())}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="3 to 24 characters"
                hint={
                  username && !handleOk
                    ? 'Use lowercase letters, numbers, dots or underscores, 3 to 24 characters.'
                    : undefined
                }
              />
              <Field
                label="Email"
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="emailAddress"
                autoComplete="email"
                placeholder="you@example.com"
              />
              <Field
                label="Password"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
                textContentType="newPassword"
                autoComplete="new-password"
                placeholder="at least 8 characters"
              />
            </>
          )}

          {step === 2 && (
            <>
              <Text style={styles.title}>About you</Text>
              <Field
                label="Name"
                value={name}
                onChangeText={setName}
                placeholder="How people will see you"
                autoCapitalize="words"
              />
              <Field
                label="Bio (optional)"
                value={bio}
                onChangeText={setBio}
                multiline
                max={160}
                placeholder="What you're working toward, in a sentence or two"
              />
            </>
          )}

          {step === 3 && (
            <>
              <Text style={styles.title}>What are you chasing now?</Text>
              <Text style={styles.hint}>Pick at least one. Your home feed starts with goals in these categories.</Text>
              <View style={styles.chips}>
                {store.allCategories.map((c) => (
                  <Chip key={c} label={c} selected={interests.includes(c)} onPress={() => toggleInterest(c)} />
                ))}
              </View>
            </>
          )}
          {error ? <Text style={styles.error}>{error}</Text> : null}
        </ScrollView>
        <View style={styles.footer}>
          <Button
            label={
              busy
                ? step === 3
                  ? 'Creating your account…'
                  : 'Checking…'
                : step === 3
                  ? 'Write your first goal'
                  : 'Continue'
            }
            onPress={next}
            disabled={!canNext}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  stepText: { fontSize: 14, fontWeight: '600', color: colors.muted },
  progress: { height: 3, backgroundColor: colors.hairline },
  progressFill: { height: 3, backgroundColor: colors.carolina },
  content: { padding: space.xl, gap: space.lg },
  title: { fontFamily: fonts.displayHeavy, fontSize: 40, lineHeight: 42, color: colors.ink },
  error: { fontSize: 15, lineHeight: 21, color: colors.danger },
  label: { fontSize: 14, fontWeight: '700', color: colors.ink },
  hint: { fontSize: 14, lineHeight: 20, color: colors.muted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  footer: { padding: space.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
});
