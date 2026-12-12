// The pop-up for reacting to a message: press and hold a message to open it.
// Six quick reactions on top (heart, thumbs up, thumbs down, !!, ?, haha),
// "More" for a grid of other emoji, and a box to type any emoji at all.
// Picking the reaction you already gave removes it.

import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { TextBox } from './ui';
import { colors, space } from '@/theme';

export const QUICK_REACTIONS = ['❤️', '👍', '👎', '‼️', '❓', '😂'];

// A starter set for the "More" grid, grouped loosely: faces, hands, sport,
// and celebration. Anything else can be typed below the grid.
const MORE_EMOJI = [
  '😀',
  '😁',
  '😅',
  '🤣',
  '😊',
  '😍',
  '🥹',
  '😎',
  '🤔',
  '😮',
  '😬',
  '😢',
  '😭',
  '😤',
  '🥵',
  '🫡',
  '👏',
  '🙌',
  '💪',
  '🤝',
  '🙏',
  '👊',
  '✌️',
  '🫶',
  '👀',
  '🔥',
  '💯',
  '⭐',
  '✅',
  '🎯',
  '🏆',
  '🥇',
  '🎉',
  '🏃',
  '🚴',
  '🏊',
  '🏋️',
  '🧗',
  '🤸',
  '⚽',
  '🏀',
  '🏈',
  '⚾',
  '🎾',
  '⛳',
  '🏒',
  '🥅',
  '🏁',
];

// True for text that's only emoji: no letters, digits or spaces. Matches the
// database rule, which refuses anything else.
export function looksLikeEmoji(text: string) {
  const t = text.trim();
  return t.length > 0 && t.length <= 16 && !/[A-Za-z0-9\s]/.test(t);
}

export function ReactionPicker({
  visible,
  preview,
  current,
  onPick,
  onClose,
  onReport,
}: {
  visible: boolean;
  preview: string; // the message, shortened, so you know what you're reacting to
  current?: string; // your reaction now, highlighted
  onPick: (emoji: string) => void;
  onClose: () => void;
  onReport?: () => void; // shown for other people's messages
}) {
  const [more, setMore] = useState(false);
  const [typed, setTyped] = useState('');

  const pick = (emoji: string) => {
    onPick(emoji);
    setMore(false);
    setTyped('');
  };
  const close = () => {
    setMore(false);
    setTyped('');
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      {/* Tap outside the card to close. */}
      <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close reactions">
        <Pressable style={styles.card} onPress={() => {}} accessible={false}>
          <Text style={styles.preview} numberOfLines={2}>
            {preview}
          </Text>

          <View style={styles.quickRow}>
            {QUICK_REACTIONS.map((e) => (
              <Pressable
                key={e}
                onPress={() => pick(e)}
                style={[styles.quick, current === e && styles.picked]}
                accessibilityRole="button"
                accessibilityLabel={current === e ? `Remove ${e} reaction` : `React with ${e}`}
              >
                <Text style={styles.quickEmoji}>{e}</Text>
              </Pressable>
            ))}
            <Pressable
              onPress={() => setMore((m) => !m)}
              style={[styles.quick, more && styles.picked]}
              accessibilityRole="button"
              accessibilityLabel={more ? 'Fewer emoji' : 'More emoji'}
            >
              <Text style={styles.plus}>{more ? '−' : '+'}</Text>
            </Pressable>
          </View>

          {more && (
            <>
              <ScrollView style={{ maxHeight: 220 }} contentContainerStyle={styles.grid}>
                {MORE_EMOJI.map((e) => (
                  <Pressable
                    key={e}
                    onPress={() => pick(e)}
                    style={[styles.cell, current === e && styles.picked]}
                    accessibilityRole="button"
                    accessibilityLabel={`React with ${e}`}
                  >
                    <Text style={styles.cellEmoji}>{e}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              {/* Any other emoji: switch to the emoji keyboard (the smiley or
                  globe key) and type one here. */}
              <View style={styles.typeRow}>
                <TextBox
                  value={typed}
                  onChangeText={setTyped}
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="Or type any emoji"
                  maxLength={16}
                  style={styles.typeInput}
                  onSubmitEditing={() => looksLikeEmoji(typed) && pick(typed.trim())}
                  accessibilityLabel="Type any emoji"
                />
                <Pressable
                  onPress={() => pick(typed.trim())}
                  disabled={!looksLikeEmoji(typed)}
                  style={[styles.useBtn, !looksLikeEmoji(typed) && { opacity: 0.35 }]}
                  accessibilityRole="button"
                >
                  <Text style={styles.useText}>React</Text>
                </Pressable>
              </View>
              {typed.trim() && !looksLikeEmoji(typed) ? (
                <Text style={styles.typeHint}>Reactions are emoji only: no letters or numbers.</Text>
              ) : null}
            </>
          )}

          {onReport && (
            <Pressable
              onPress={() => {
                close();
                onReport();
              }}
              style={styles.reportRow}
              accessibilityRole="button"
            >
              <Text style={styles.reportText}>Report message</Text>
            </Pressable>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(19, 41, 75, 0.35)', // navy, see-through
    justifyContent: 'center',
    padding: space.lg,
  },
  card: {
    backgroundColor: colors.paper,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: colors.navy,
    padding: space.lg,
    gap: space.md,
    maxWidth: 420,
    width: '100%',
    alignSelf: 'center',
  },
  preview: { fontSize: 15, lineHeight: 20, color: colors.muted },
  quickRow: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4 },
  quick: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.wash,
  },
  picked: { backgroundColor: colors.carolinaWash, borderWidth: 2, borderColor: colors.carolina },
  quickEmoji: { fontSize: 22 },
  plus: { fontSize: 24, fontWeight: '700', color: colors.navy, marginTop: -2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  cell: { width: 40, height: 40, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  cellEmoji: { fontSize: 24 },
  typeRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  typeInput: {
    flex: 1,
    backgroundColor: colors.wash,
    borderRadius: 10,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    fontSize: 18,
    color: colors.ink,
  },
  useBtn: { paddingHorizontal: space.lg, paddingVertical: 10, borderRadius: 999, backgroundColor: colors.accent },
  useText: { color: colors.onAccent, fontWeight: '700', fontSize: 15 },
  typeHint: { fontSize: 13, color: colors.danger },
  reportRow: { alignSelf: 'center', paddingTop: space.xs },
  reportText: { fontSize: 14, fontWeight: '700', color: colors.danger },
});
