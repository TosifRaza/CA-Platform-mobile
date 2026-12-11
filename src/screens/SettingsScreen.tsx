import React from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { AppHeader } from '../components/common/AppHeader';
import { ScreenBackground } from '../components/common/ScreenBackground';
import { StatusBadge } from '../components/common/StatusBadge';

export const SettingsScreen: React.FC = () => {
  const { user, organization, logout } = useAuth();
  const { isDark, colors, toggleTheme } = useTheme();

  const initials = (user?.name || 'CA')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('');

  const handleSelectMode = (targetDark: boolean) => {
    if (isDark !== targetDark) {
      toggleTheme();
    }
  };

  const confirmLogout = () => {
    Alert.alert('Sign Out', 'Do you want to sign out of CA ProFlow?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: () => logout() },
    ]);
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.bg }]}>
      <AppHeader
        title="Settings"
        subtitle={organization?.name || user?.name || 'Account & Preferences'}
        icon="settings"
      />

      <ScreenBackground>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {/* Account Info Card */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.profileRow}>
              <View style={[styles.avatarCircle, { backgroundColor: colors.brand }]}>
                <Text style={styles.avatarText}>{initials || 'CA'}</Text>
              </View>
              <View style={styles.profileBody}>
                <Text numberOfLines={1} style={[styles.userName, { color: colors.textPrimary }]}>
                  {user?.name || 'User'}
                </Text>
                {!!user?.email && (
                  <Text numberOfLines={1} style={[styles.userEmail, { color: colors.textSecondary }]}>
                    {user.email}
                  </Text>
                )}
                <View style={styles.badgeRow}>
                  {!!user?.role && <StatusBadge label={user.role} tone="blue" compact />}
                  {!!organization?.name && (
                    <View
                      style={[
                        styles.firmPill,
                        { backgroundColor: colors.cardSecondary, borderColor: colors.border },
                      ]}
                    >
                      <Ionicons name="business-outline" size={11} color={colors.textMuted} />
                      <Text numberOfLines={1} style={[styles.firmText, { color: colors.textSecondary }]}>
                        {organization.name}
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            </View>
          </View>

          {/* Appearance / Color Mode Card */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.sectionHeader}>
              <View style={[styles.sectionIconBox, { backgroundColor: colors.brandSoft }]}>
                <Ionicons
                  name={isDark ? 'moon-outline' : 'sunny-outline'}
                  size={16}
                  color={colors.brand}
                />
              </View>
              <View style={styles.sectionTitleWrap}>
                <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Appearance</Text>
                <Text style={[styles.sectionSub, { color: colors.textMuted }]}>
                  Switch between Light and Dark mode
                </Text>
              </View>
              <Switch
                value={isDark}
                onValueChange={() => toggleTheme()}
                trackColor={{ false: colors.border, true: colors.brand }}
                thumbColor="#FFFFFF"
                accessibilityLabel="Toggle Dark Mode"
              />
            </View>

            <View
              style={[
                styles.modeSegmented,
                { backgroundColor: colors.bg, borderColor: colors.border },
              ]}
            >
              <TouchableOpacity
                onPress={() => handleSelectMode(false)}
                style={[
                  styles.modeOption,
                  !isDark && { backgroundColor: colors.brand },
                ]}
              >
                <Ionicons
                  name="sunny-outline"
                  size={15}
                  color={!isDark ? '#FFFFFF' : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.modeOptionText,
                    { color: !isDark ? '#FFFFFF' : colors.textSecondary },
                  ]}
                >
                  Light Mode
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => handleSelectMode(true)}
                style={[
                  styles.modeOption,
                  isDark && { backgroundColor: colors.brand },
                ]}
              >
                <Ionicons
                  name="moon-outline"
                  size={15}
                  color={isDark ? '#FFFFFF' : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.modeOptionText,
                    { color: isDark ? '#FFFFFF' : colors.textSecondary },
                  ]}
                >
                  Dark Mode
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Session / Logout Card */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.sectionHeader}>
              <View style={[styles.sectionIconBox, { backgroundColor: colors.roseBg }]}>
                <Ionicons name="log-out-outline" size={16} color={colors.rose} />
              </View>
              <View style={styles.sectionTitleWrap}>
                <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Account Session</Text>
                <Text style={[styles.sectionSub, { color: colors.textMuted }]}>
                  Sign out from this device securely
                </Text>
              </View>
            </View>

            <TouchableOpacity
              onPress={confirmLogout}
              style={[
                styles.logoutBtn,
                { backgroundColor: colors.roseBg, borderColor: colors.roseBorder },
              ]}
            >
              <Ionicons name="log-out-outline" size={18} color={colors.rose} />
              <Text style={[styles.logoutText, { color: colors.rose }]}>Sign Out</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </ScreenBackground>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    padding: 14,
    gap: 12,
    paddingBottom: 28,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarCircle: {
    width: 50,
    height: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
  },
  profileBody: {
    flex: 1,
    gap: 3,
    minWidth: 0,
  },
  userName: {
    fontSize: 16,
    fontWeight: '800',
  },
  userEmail: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  firmPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    maxWidth: '75%',
  },
  firmText: {
    fontSize: 11,
    fontWeight: '600',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sectionIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitleWrap: {
    flex: 1,
    gap: 1,
  },
  sectionTitle: {
    fontSize: 14.5,
    fontWeight: '800',
  },
  sectionSub: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  modeSegmented: {
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: 1,
    padding: 4,
    gap: 6,
  },
  modeOption: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 9,
  },
  modeOptionText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  logoutText: {
    fontSize: 14,
    fontWeight: '800',
  },
});
