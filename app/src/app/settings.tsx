// Settings: a link to Edit profile, push notification choices, blocked accounts, legal links,
// log out and delete account. Apple requires in-app account deletion and a
// privacy policy link (see "App Store requirements" in the plan doc).

import React from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useStore } from '@/data/store';
import { Button, Divider } from '@/components/ui';
import { colors, space } from '@/theme';

export default function Settings() {
  const store = useStore();
  const { settings, blocked } = store.state;

  const signOut = async () => {
    await store.logOut();
    if (router.canDismiss()) router.dismissAll();
    router.replace('/welcome');
  };

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.section}>Profile</Text>
      <Pressable onPress={() => router.push('/edit-profile')} style={styles.row} accessibilityRole="button">
        <Text style={styles.label}>Edit photo, name and bio</Text>
        <Text style={styles.link}>Edit</Text>
      </Pressable>

      <Divider />
      <Text style={styles.section}>Notifications</Text>
      <Toggle
        label="Messages"
        detail="New messages, reactions to yours, and being added to a group."
        value={settings.messages}
        onChange={(v) => store.setNotificationSetting('messages', v)}
      />
      <Toggle
        label="Activity"
        detail="Encouragements, commits, tips, updates, replies and new followers."
        value={settings.activity}
        onChange={(v) => store.setNotificationSetting('activity', v)}
      />
      <Toggle
        label="Update reminders"
        detail="A nudge to post an update on an active goal, every 1 to 3 days. Never more than one a day, and only between 9am and 8pm."
        value={settings.reminders}
        onChange={(v) => store.setNotificationSetting('reminders', v)}
      />
      <Toggle
        label="Quiet hours, 10pm to 8am"
        detail="No activity notifications overnight. Messages still come through."
        value={settings.quietHours}
        onChange={(v) => store.setNotificationSetting('quietHours', v)}
      />
      <Text style={styles.detail}>
        To stop all notifications from PYN, turn them off in your iPhone’s Settings app under Notifications.
      </Text>

      <Divider />
      <Text style={styles.section}>Blocked accounts</Text>
      {blocked.length === 0 ? (
        <Text style={styles.detail}>{"You haven't blocked anyone. Block someone from the menu on their profile."}</Text>
      ) : (
        blocked.map((u) => (
          <View key={u} style={styles.row}>
            <Text style={styles.label}>@{u}</Text>
            <Pressable onPress={() => store.unblock(u)} accessibilityRole="button" accessibilityLabel={`Unblock @${u}`}>
              <Text style={styles.link}>Unblock</Text>
            </Pressable>
          </View>
        ))
      )}

      <Divider />
      <Text style={styles.section}>About</Text>
      <Pressable onPress={() => Linking.openURL('https://pynpro.net/privacy-policy/')}>
        <Text style={styles.link}>Privacy policy</Text>
      </Pressable>
      <Pressable onPress={() => Linking.openURL('https://pynpro.net/terms-of-use/')}>
        <Text style={styles.link}>Terms of use</Text>
      </Pressable>
      <Text style={styles.detail}>Questions, or a report to follow up on? Email info@pynpro.net.</Text>

      <Divider />
      <Button label="Log out" variant="secondary" onPress={signOut} />
      <Button label="Delete account" variant="danger" onPress={() => router.push('/delete-account')} />
    </ScrollView>
  );
}

function Toggle({ label, detail, value, onChange }: { label: string; detail: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.detail}>{detail}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.lane, false: colors.hairline }}
        thumbColor={colors.paper} accessibilityLabel={label} />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.lg, paddingBottom: 64, backgroundColor: colors.paper },
  section: { fontSize: 20, fontWeight: '800', color: colors.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, justifyContent: 'space-between' },
  label: { fontSize: 16, fontWeight: '600', color: colors.ink },
  detail: { fontSize: 13, lineHeight: 18, color: colors.muted },
  link: { fontSize: 16, fontWeight: '600', color: colors.lane },
});
