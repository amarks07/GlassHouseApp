import { View } from 'react-native';

import { T } from '@/components/controls';
import { haUserRole, type HaUser } from '@/ha/HomeAssistantProvider';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/** The Home Assistant user an access token belongs to, with its server. */
export function HaUserCard({ user, server }: { user: HaUser | null; server: string }) {
  const p = usePalette();
  const host = server.replace(/^https?:\/\//, '');
  const label = user ? `Home Assistant user ${user.name}, ${haUserRole(user)}, on ${host}` : `Connected to ${host}`;
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 18, backgroundColor: p.surfaceStrong }}>
      <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: user ? colors.blueStrong : p.textFaint, alignItems: 'center', justifyContent: 'center' }}>
        <T v="body" style={{ color: '#fff', fontWeight: '700' }}>{user ? initials(user.name) : '?'}</T>
      </View>
      <View style={{ flex: 1 }}>
        <T v="body" numberOfLines={1}>{user ? user.name : 'Unknown user'}</T>
        <T v="caption" numberOfLines={1}>
          {user ? `${haUserRole(user)} · ${host}` : `${host} didn't say who this token belongs to`}
        </T>
      </View>
    </View>
  );
}
