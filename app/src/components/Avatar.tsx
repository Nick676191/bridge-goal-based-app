// A round profile photo. Shows the person's initials until they add a photo.

import React from 'react';
import { Image, Text, View } from 'react-native';
import { colors } from '@/theme';

export function Avatar({ name, uri, size = 36 }: { name: string; uri?: string; size?: number }) {
  const circle = { width: size, height: size, borderRadius: size / 2 };
  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={[circle, { backgroundColor: colors.wash }]}
        accessibilityIgnoresInvertColors
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
    );
  }
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={[circle, { backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }]}
    >
      <Text style={{ color: colors.paper, fontWeight: '700', fontSize: size * 0.38 }}>{initials}</Text>
    </View>
  );
}

// A group chat's picture: the first two members' circles, overlapped.
export function GroupAvatar({ people, size = 48 }: { people: { name: string; uri?: string }[]; size?: number }) {
  const small = Math.round(size * 0.68);
  const [a, b] = people;
  return (
    <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no">
      {b && (
        <View style={{ position: 'absolute', right: 0, top: 0 }}>
          <Avatar name={b.name} uri={b.uri} size={small} />
        </View>
      )}
      {a && (
        <View
          style={{
            position: 'absolute',
            left: 0,
            bottom: 0,
            borderRadius: small,
            borderWidth: 2,
            borderColor: colors.paper,
          }}
        >
          <Avatar name={a.name} uri={a.uri} size={small} />
        </View>
      )}
    </View>
  );
}
