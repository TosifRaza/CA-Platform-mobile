import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import api, {
  getApiBaseUrl,
  resetApiBaseUrl,
  setApiBaseUrl,
  testServerHealth,
} from '../services/api';
import { isAdminRole } from '../types';

interface LoginScreenProps {
  pendingWhatsAppFilesCount?: number;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ pendingWhatsAppFilesCount = 0 }) => {
  const { login } = useAuth();
  const { isDark, colors, toggleTheme } = useTheme();

  const [portalMode, setPortalMode] = useState<'admin' | 'employee'>('admin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  // Server config
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverUrl, setServerUrl] = useState('');
  const [testingConn, setTestingConn] = useState(false);
  const [connStatus, setConnStatus] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    getApiBaseUrl().then(setServerUrl).catch(() => {});
  }, []);

  const handleTestAndSaveUrl = async () => {
    setTestingConn(true);
    setConnStatus(null);
    try {
      const saved = await setApiBaseUrl(serverUrl);
      setServerUrl(saved);
      const res = await testServerHealth(saved);
      setConnStatus(res);
    } finally {
      setTestingConn(false);
    }
  };

  const handleResetUrl = async () => {
    const def = await resetApiBaseUrl();
    setServerUrl(def);
    setConnStatus(null);
  };

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      Alert.alert('Missing Details', 'Please enter your email and password.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.post('/auth/login', {
        email: email.trim(),
        password,
      });

      const payload = res.data?.data;
      if (!payload?.token || !payload?.user) {
        throw new Error('Invalid response from server');
      }

      const userIsAdmin = isAdminRole(payload.user.role);
      if (portalMode === 'admin' && !userIsAdmin) {
        Alert.alert(
          'Employee Account',
          'This is an Employee/Doc Only account. Switch to Employee mode to sign in.',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Sign In Anyway',
              onPress: () => login(payload.token, payload.user, payload.organization || null),
            },
          ]
        );
        return;
      }

      if (portalMode === 'employee' && userIsAdmin) {
        Alert.alert(
          'Admin Account',
          'This is an Admin account. Switch to Admin mode or continue directly.',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Sign In as Admin',
              onPress: () => login(payload.token, payload.user, payload.organization || null),
            },
          ]
        );
        return;
      }

      await login(payload.token, payload.user, payload.organization || null);
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        (err?.message?.includes('Network') || err?.code === 'ECONNABORTED'
          ? `Cannot connect to ${serverUrl}. Check Backend Server URL below.`
          : err?.message || 'Invalid email or password');
      Alert.alert('Sign In Failed', msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          {/* Top Theme Switch */}
          <View style={styles.topActions}>
            <TouchableOpacity
              onPress={toggleTheme}
              style={[styles.themeChip, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <Ionicons name={isDark ? 'sunny-outline' : 'moon-outline'} size={15} color={colors.textSecondary} />
              <Text style={[styles.themeText, { color: colors.textSecondary }]}>
                {isDark ? 'Light' : 'Dark'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Pending WhatsApp Share Notice */}
          {pendingWhatsAppFilesCount > 0 && (
            <View
              style={[
                styles.wpBanner,
                { backgroundColor: colors.whatsappBg, borderColor: colors.whatsappBorder },
              ]}
            >
              <Ionicons name="logo-whatsapp" size={20} color={colors.whatsapp} />
              <Text style={[styles.wpBannerText, { color: colors.whatsappDark }]}>
                {pendingWhatsAppFilesCount} WhatsApp file{pendingWhatsAppFilesCount > 1 ? 's' : ''} ready
                to import. Sign in to upload to a client vault.
              </Text>
            </View>
          )}

          {/* Brand Card */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.brandHeader}>
              <View style={[styles.logoCircle, { backgroundColor: colors.brand }]}>
                <Ionicons
                  name={portalMode === 'admin' ? 'shield-checkmark' : 'briefcase'}
                  size={26}
                  color="#FFFFFF"
                />
              </View>
              <Text style={[styles.appName, { color: colors.textPrimary }]}>CA ProFlow</Text>
              <Text style={[styles.tagline, { color: colors.textMuted }]}>
                Mobile Compliance · Job View &amp; Documents
              </Text>
            </View>

            {/* Portal Mode Switcher */}
            <View style={[styles.segmentWrap, { backgroundColor: colors.bg, borderColor: colors.border }]}>
              <TouchableOpacity
                onPress={() => setPortalMode('admin')}
                style={[
                  styles.segmentBtn,
                  portalMode === 'admin' && { backgroundColor: colors.brand },
                ]}
              >
                <Ionicons
                  name="shield-checkmark-outline"
                  size={15}
                  color={portalMode === 'admin' ? '#FFFFFF' : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.segmentText,
                    { color: portalMode === 'admin' ? '#FFFFFF' : colors.textSecondary },
                  ]}
                >
                  Admin / CA
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setPortalMode('employee')}
                style={[
                  styles.segmentBtn,
                  portalMode === 'employee' && { backgroundColor: colors.brand },
                ]}
              >
                <Ionicons
                  name="person-outline"
                  size={15}
                  color={portalMode === 'employee' ? '#FFFFFF' : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.segmentText,
                    { color: portalMode === 'employee' ? '#FFFFFF' : colors.textSecondary },
                  ]}
                >
                  Employee
                </Text>
              </TouchableOpacity>
            </View>

            {/* Email Input */}
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.textPrimary }]}>
                {portalMode === 'admin' ? 'Admin Email Address' : 'Employee Email Address'}
              </Text>
              <View style={[styles.inputBox, { backgroundColor: colors.bg, borderColor: colors.border }]}>
                <Ionicons name="mail-outline" size={18} color={colors.textMuted} />
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  autoCorrect={false}
                  placeholder={portalMode === 'admin' ? 'admin@firm.com' : 'employee@firm.com'}
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, { color: colors.textPrimary }]}
                />
              </View>
            </View>

            {/* Password Input */}
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.textPrimary }]}>Password</Text>
              <View style={[styles.inputBox, { backgroundColor: colors.bg, borderColor: colors.border }]}>
                <Ionicons name="lock-closed-outline" size={18} color={colors.textMuted} />
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                  placeholder="••••••••"
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, { color: colors.textPrimary }]}
                  onSubmitEditing={handleLogin}
                />
                <TouchableOpacity onPress={() => setShowPassword((v) => !v)} hitSlop={8}>
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={18}
                    color={colors.textMuted}
                  />
                </TouchableOpacity>
              </View>
            </View>

            {/* Submit */}
            <TouchableOpacity
              onPress={handleLogin}
              disabled={loading}
              activeOpacity={0.85}
              style={[styles.loginBtn, { backgroundColor: colors.brand, opacity: loading ? 0.7 : 1 }]}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Text style={styles.loginBtnText}>
                    {portalMode === 'admin' ? 'Sign In to Admin View' : 'Sign In to Mobile App'}
                  </Text>
                  <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
                </>
              )}
            </TouchableOpacity>

            {/* Server URL Collapsible */}
            <TouchableOpacity
              onPress={() => setShowServerConfig((v) => !v)}
              style={styles.serverToggle}
            >
              <Ionicons name="server-outline" size={15} color={colors.textMuted} />
              <Text style={[styles.serverToggleText, { color: colors.textMuted }]}>
                Backend Server Settings
              </Text>
              <Ionicons
                name={showServerConfig ? 'chevron-up' : 'chevron-down'}
                size={15}
                color={colors.textMuted}
              />
            </TouchableOpacity>

            {showServerConfig && (
              <View
                style={[
                  styles.serverBox,
                  { backgroundColor: colors.bg, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.serverHint, { color: colors.textMuted }]}>
                  Point to your CA-Platform-backend URL (e.g. http://192.168.x.x:5001/api/v1 for a phone on Wi-Fi, or http://10.0.2.2:5001/api/v1 for Android Emulator).
                </Text>
                <TextInput
                  value={serverUrl}
                  onChangeText={setServerUrl}
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="http://192.168.31.210:5001/api/v1"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.serverInput,
                    { backgroundColor: colors.card, borderColor: colors.border, color: colors.textPrimary },
                  ]}
                />
                {connStatus && (
                  <Text
                    style={[
                      styles.connStatusText,
                      { color: connStatus.ok ? colors.emerald : colors.rose },
                    ]}
                  >
                    {connStatus.ok ? '✓ ' : '✕ '}
                    {connStatus.message}
                  </Text>
                )}
                <View style={styles.serverActions}>
                  <TouchableOpacity
                    onPress={handleResetUrl}
                    style={[styles.secondaryBtn, { borderColor: colors.border }]}
                  >
                    <Text style={[styles.secondaryBtnText, { color: colors.textSecondary }]}>
                      Reset Default
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={handleTestAndSaveUrl}
                    disabled={testingConn}
                    style={[styles.primarySmallBtn, { backgroundColor: colors.brand }]}
                  >
                    <Text style={styles.primarySmallText}>
                      {testingConn ? 'Testing...' : 'Save & Test'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1 },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
    gap: 14,
  },
  topActions: {
    alignItems: 'flex-end',
  },
  themeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  themeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  wpBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 13,
    borderRadius: 16,
    borderWidth: 1,
  },
  wpBannerText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
  },
  card: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 22,
    gap: 16,
  },
  brandHeader: {
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  logoCircle: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  appName: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  tagline: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  segmentWrap: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 14,
    borderWidth: 1,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
  },
  segmentText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  input: {
    flex: 1,
    fontSize: 14,
    padding: 0,
  },
  loginBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: 4,
  },
  loginBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
  },
  serverToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 6,
  },
  serverToggleText: {
    fontSize: 12,
    fontWeight: '600',
  },
  serverBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  serverHint: {
    fontSize: 11,
    lineHeight: 16,
  },
  serverInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 12.5,
  },
  connStatusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  serverActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  secondaryBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  secondaryBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  primarySmallBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  primarySmallText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
});
