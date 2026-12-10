import React from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';

interface AppHeaderProps {
  title: string;
  subtitle?: string;
  icon?: keyof typeof Ionicons.glyphMap;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  title,
  subtitle,
  icon = 'briefcase',
}) => {
  const { user, organization, logout } = useAuth();
  const { isDark, colors, toggleTheme } = useTheme();

  const confirmLogout = () => {
    Alert.alert('Sign Out', 'Do you want to sign out of CA ProFlow?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: () => logout() },
    ]);
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.safe, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
      <View style={styles.row}>
        <View style={styles.brandWrap}>
          <View style={[styles.logoBox, { backgroundColor: colors.brand }]}>
            <Ionicons name={icon} size={18} color="#FFFFFF" />
          </View>
          <View style={styles.titleWrap}>
            <Text numberOfLines={1} style={[styles.title, { color: colors.textPrimary }]}>
              {title}
            </Text>
            <Text numberOfLines={1} style={[styles.subtitle, { color: colors.textMuted }]}>
              {subtitle || organization?.name || user?.name || 'CA ProFlow'}
            </Text>
          </View>
        </View>

        <View style={styles.actions}>
          <TouchableOpacity
            onPress={toggleTheme}
            accessibilityLabel="Toggle color theme"
            style={[styles.iconBtn, { backgroundColor: colors.bg, borderColor: colors.border }]}
          >
            <Ionicons name={isDark ? 'sunny-outline' : 'moon-outline'} size={18} color={colors.textSecondary} />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={confirmLogout}
            accessibilityLabel="Sign out"
            style={[styles.iconBtn, { backgroundColor: colors.roseBg, borderColor: colors.roseBorder }]}
          >
            <Ionicons name="log-out-outline" size={18} color={colors.rose} />
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: {
    borderBottomWidth: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 11,
    gap: 10,
  },
  brandWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  logoBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: {
    flex: 1,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 11.5,
    fontWeight: '500',
    marginTop: 1,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  iconBtn: {
    width: 35,
    height: 35,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
