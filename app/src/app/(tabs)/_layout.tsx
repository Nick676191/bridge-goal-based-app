// The bottom tab bar: Home, Explore, Post, Activity (notifications), Profile.
// If nobody is signed in, send them to the welcome screen first.

import React, { useEffect } from 'react';
import { Redirect, Tabs } from 'expo-router';
import { Platform, StyleSheet, View, type ColorValue } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useStore } from '@/data/store';
import { registerForPush, setBadge, useOpenTappedPush } from '@/lib/push';
import { colors } from '@/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
// Filled icon when the tab is selected, outline when it isn't.
function icon(on: IconName, off: IconName) {
  return function TabIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
    return <Ionicons name={focused ? on : off} size={25} color={color as string} />;
  };
}

export default function TabsLayout() {
  const store = useStore();
  const { signedIn, me } = store.state;

  // Once logged in: ask to send notifications (the first time only) and
  // register this phone for the account.
  useEffect(() => {
    if (signedIn) registerForPush();
  }, [signedIn, me]);

  // Tapping a push opens the screen it's about.
  useOpenTappedPush(signedIn);

  // The number on the app icon: unread Activity plus unread chats.
  const badge = store.unreadCount + store.unreadConversations;
  useEffect(() => {
    if (signedIn) setBadge(badge);
  }, [signedIn, badge]);

  if (!signedIn) return <Redirect href="/welcome" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.ink,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          borderTopColor: colors.navy,
          borderTopWidth: 2,
          backgroundColor: colors.paper,
          ...(Platform.OS === 'web' ? { height: 64, paddingBottom: 8 } : null),
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('home', 'home-outline') }} />
      <Tabs.Screen name="explore" options={{ title: 'Explore', tabBarIcon: icon('search', 'search-outline') }} />
      <Tabs.Screen
        name="post"
        options={{
          title: 'Post',
          // A navy button with a white plus: the one filled spot in the tab bar.
          tabBarIcon: ({ focused }) => (
            <View style={[styles.postButton, focused && styles.postButtonOn]}>
              <Ionicons name="add" size={22} color={colors.onAccent} />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: 'Activity',
          tabBarIcon: icon('notifications', 'notifications-outline'),
          tabBarBadge: store.unreadCount > 0 ? store.unreadCount : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.accent, color: colors.onAccent, fontSize: 11, fontWeight: '700' },
        }}
      />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: icon('person', 'person-outline') }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  postButton: {
    width: 34,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  postButtonOn: { borderWidth: 2, borderColor: colors.carolina },
});
