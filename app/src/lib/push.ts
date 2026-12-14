// Push notifications on the phone: asking permission, telling PYN's
// database where to send pushes, opening the right screen when one is
// tapped, and the number on the app icon.
//
// The database decides when to send (see the push_notifications SQL file);
// Expo's push service delivers them. Pushes need a real build of the app
// (TestFlight or the App Store). In Expo Go and the web preview, every
// function here quietly does nothing.

import { useEffect } from 'react';
import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { router } from 'expo-router';
import { supabase } from './supabase';

// While PYN is open, still show a banner for a new push (and play its sound).
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
}

// Expo Go can't receive pushes; real builds can.
const canPush = () =>
  Platform.OS !== 'web' && Device.isDevice && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

let registeredToken: string | null = null;

// Asks for permission (iPhone shows its "Allow notifications?" box once),
// then registers this phone for the logged-in account. Safe to call on every
// launch: it only asks the first time.
export async function registerForPush() {
  if (!canPush()) return;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'PYN',
        importance: AndroidImportance.DEFAULT,
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return; // they said no; Settings on the phone can change it later

    // The EAS project id is added to app.json by `npx eas-cli@latest init`.
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) {
      console.warn('Push: no EAS project id yet. Run `npx eas-cli@latest init` in the app folder.');
      return;
    }
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const { error } = await supabase.rpc('register_push_token', {
      push_token: token,
      device_platform: Platform.OS,
      device_timezone: timezone,
    });
    if (error) throw new Error(error.message);
    registeredToken = token;
  } catch (e) {
    // Pushes are a bonus; never interrupt the app over them.
    console.warn('Push registration failed:', (e as Error).message);
  }
}

// Stops pushes to this phone (when logging out).
export async function unregisterForPush() {
  if (!registeredToken) return;
  try {
    await supabase.rpc('unregister_push_token', { push_token: registeredToken });
  } catch {
    // Logging out matters more; the database drops stale phones anyway.
  }
  registeredToken = null;
}

// The number on the app icon.
export function setBadge(count: number) {
  if (!canPush()) return;
  Notifications.setBadgeCountAsync(count).catch(() => {});
}

// Opens the screen a push points to when it's tapped, including when the
// tap is what launched the app. Used once, in the tab bar's layout, so it
// only runs once someone is logged in and the app has loaded.
export function useOpenTappedPush(enabled: boolean) {
  useEffect(() => {
    if (Platform.OS === 'web' || !enabled) return;
    const open = (response: Notifications.NotificationResponse | null) => {
      const url = response?.notification.request.content.data?.url;
      if (typeof url === 'string' && url.startsWith('/')) {
        // The app's routes match the paths the database sends
        // ("/messages/<id>", "/goal/<id>", "/user/<username>").
        router.push(url as never);
        Notifications.clearLastNotificationResponse();
      }
    };
    open(Notifications.getLastNotificationResponse());
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [enabled]);
}
