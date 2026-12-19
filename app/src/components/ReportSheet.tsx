// Reporting: pick a reason, add details if you like, send. Afterwards you
// can also block the person. Reports go to PYN (you review them in the
// Supabase dashboard); the person reported is never told who reported them.
//
// Screens use it through useReport():
//   const { openReport, reportSheet } = useReport();
//   ... onPress={() => openReport({ kind: 'goal', id: goal.id, author: goal.author })}
//   ... render {reportSheet} anywhere in the screen.

import React, { useState } from 'react';
import { Alert, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useStore } from '@/data/store';
import { withRetryHint, type ReportKind } from '@/data/api';
import { Button, TextBox } from './ui';
import { colors, space } from '@/theme';

export const REPORT_REASONS = [
  'Harassment or bullying',
  'Hate speech',
  'Sexual content',
  'Violence or threats',
  'Self-harm or dangerous advice',
  'Spam or scam',
  'Pretending to be someone else',
  'Something else',
];

const NOUN: Record<ReportKind, string> = {
  profile: 'account',
  goal: 'goal',
  tip: 'tip',
  update: 'update',
  reply: 'reply',
  message: 'message',
};

export type ReportTarget = { kind: ReportKind; id: string; author: string };

export function useReport() {
  const [target, setTarget] = useState<ReportTarget | null>(null);
  return {
    openReport: (t: ReportTarget) => setTarget(t),
    reportSheet: <ReportSheet target={target} onClose={() => setTarget(null)} />,
  };
}

function ReportSheet({ target, onClose }: { target: ReportTarget | null; onClose: () => void }) {
  const store = useStore();
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [step, setStep] = useState<'form' | 'sending' | 'done'>('form');
  const [error, setError] = useState('');

  const close = () => {
    setReason('');
    setDetails('');
    setStep('form');
    setError('');
    onClose();
  };

  if (!target) return null;
  const noun = NOUN[target.kind];
  const person = store.user(target.author);
  const firstName = person?.name.split(' ')[0] ?? target.author;
  const alreadyBlocked = store.state.blocked.includes(target.author);
  const isMe = target.author === store.state.me;

  const send = async () => {
    if (!reason) return;
    setStep('sending');
    setError('');
    try {
      await store.report(target.kind, target.id, reason, details);
      setStep('done');
    } catch (e) {
      setError(withRetryHint(e).replace(/\n+/g, ' '));
      setStep('form');
    }
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <View style={styles.head}>
            <Text style={styles.title}>{step === 'done' ? 'Thanks for telling us' : `Report this ${noun}`}</Text>
            <Pressable onPress={close} hitSlop={10} accessibilityLabel="Close">
              <Ionicons name="close" size={26} color={colors.navy} />
            </Pressable>
          </View>

          {step === 'done' ? (
            <View style={{ gap: space.md }}>
              <Text style={styles.body}>
                We review reports within 24 hours and remove anything that breaks PYN’s rules. {firstName} won’t
                know you reported this.
              </Text>
              {!isMe && !alreadyBlocked && (
                <Button
                  label={`Also block ${firstName}`}
                  variant="danger"
                  onPress={() => {
                    store.block(target.author);
                    close();
                  }}
                />
              )}
              <Button label="Done" onPress={close} />
            </View>
          ) : (
            <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ gap: space.md }} keyboardShouldPersistTaps="handled">
              <Text style={styles.body}>What’s wrong with it?</Text>
              <View style={styles.reasons}>
                {REPORT_REASONS.map((r) => {
                  const on = reason === r;
                  return (
                    <Pressable
                      key={r}
                      onPress={() => setReason(r)}
                      style={[styles.reason, on && styles.reasonOn]}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                    >
                      <Ionicons
                        name={on ? 'radio-button-on' : 'radio-button-off'}
                        size={20}
                        color={on ? colors.lane : colors.muted}
                      />
                      <Text style={styles.reasonText}>{r}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <TextBox
                value={details}
                onChangeText={setDetails}
                placeholder="Anything else we should know? (optional)"
                multiline
                maxLength={500}
                style={styles.details}
                accessibilityLabel="Details"
              />
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <Button
                label={step === 'sending' ? 'Sending…' : 'Send report'}
                onPress={send}
                disabled={!reason || step === 'sending'}
              />
              {!isMe && !alreadyBlocked && (
                <Pressable
                  onPress={() => {
                    store.block(target.author);
                    close();
                  }}
                  style={styles.blockLink}
                  accessibilityRole="button"
                >
                  <Text style={styles.blockText}>Just block {firstName} instead</Text>
                </Pressable>
              )}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(19, 41, 75, 0.35)' },
  sheet: {
    backgroundColor: colors.paper,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 2,
    borderColor: colors.navy,
    padding: space.lg,
    paddingBottom: space.xl + 16,
    gap: space.md,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 20, fontWeight: '800', color: colors.navy },
  body: { fontSize: 15, lineHeight: 21, color: colors.ink },
  reasons: { gap: 2 },
  reason: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 9, paddingHorizontal: space.sm, borderRadius: 8 },
  reasonOn: { backgroundColor: colors.carolinaWash },
  reasonText: { fontSize: 15, color: colors.ink },
  details: {
    backgroundColor: colors.wash,
    borderRadius: 8,
    padding: space.md,
    minHeight: 70,
    fontSize: 15,
    color: colors.ink,
    textAlignVertical: 'top',
  },
  error: { fontSize: 14, color: colors.danger },
  blockLink: { alignSelf: 'center', paddingVertical: space.sm },
  blockText: { fontSize: 15, fontWeight: '700', color: colors.danger },
});

// The "..." menu on someone else's content: Report, or Block its author.
// On iPhone it's the standard pop-up menu; in the web preview it goes
// straight to the report sheet (which also offers Block).
export function showMoreMenu(title: string, noun: string, onReport: () => void, onBlock?: () => void) {
  if (Platform.OS === 'web') return onReport();
  Alert.alert(title, undefined, [
    { text: `Report ${noun}`, onPress: onReport },
    ...(onBlock ? [{ text: 'Block', style: 'destructive' as const, onPress: onBlock }] : []),
    { text: 'Cancel', style: 'cancel' as const },
  ]);
}

// The "..." menu on your own goal, tip, update or reply: Delete, then a
// second "are you sure" step, since it can't be undone. In the web preview
// the browser's own confirm box stands in for both.
export function showOwnMenu(title: string, noun: string, onDelete: () => void) {
  const question = `Delete this ${noun}?`;
  const detail =
    noun === 'goal'
      ? 'Its tips, updates and replies go with it. This can’t be undone.'
      : noun === 'reply'
        ? 'This can’t be undone.'
        : 'Replies to it go with it. This can’t be undone.';
  if (Platform.OS === 'web') {
    if (globalThis.confirm?.(`${question}\n${detail}`)) onDelete();
    return;
  }
  Alert.alert(title, undefined, [
    {
      text: `Delete ${noun}`,
      style: 'destructive',
      onPress: () =>
        Alert.alert(question, detail, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete', style: 'destructive', onPress: onDelete },
        ]),
    },
    { text: 'Cancel', style: 'cancel' },
  ]);
}
