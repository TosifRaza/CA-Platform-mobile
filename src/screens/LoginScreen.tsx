import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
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
import { getFriendlyErrorMessage } from '../utils/secureStorage';
import { ScreenBackground } from '../components/common/ScreenBackground';

interface LoginScreenProps {
  pendingWhatsAppFilesCount?: number;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ pendingWhatsAppFilesCount = 0 }) => {
  const { login, sessionNotice, clearSessionNotice } = useAuth();
  const { isDark, colors, toggleTheme } = useTheme();

  // Role toggle is purely for UI guidance; backend user.role controls actual access & routing
  const [portalMode, setPortalMode] = useState<'admin' | 'employee'>('admin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Forgot Password Modal
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');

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
    setFormError(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setFormError('Please enter a valid registered email address.');
      return;
    }
    if (!password || password.length < 6) {
      setFormError('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.post('/auth/login', {
        email: trimmedEmail,
        password,
      });

      const payload = res.data?.data;
      if (!payload?.token || !payload?.user) {
        throw new Error('Invalid response from server');
      }

      // Actual access & destination screen are enforced by backend user.role
      await login(payload.token, payload.user, payload.organization || null);
    } catch (err: any) {
      const msg = getFriendlyErrorMessage(err, 'Invalid email or password');
      setFormError(
        !err?.response && serverUrl
          ? `${msg} (${serverUrl})`
          : msg
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe}>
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
                accessibilityRole="button"
                accessibilityLabel="Toggle color theme"
                style={[styles.themeChip, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <Ionicons name={isDark ? 'sunny-outline' : 'moon-outline'} size={15} color={colors.textSecondary} />
                <Text style={[styles.themeText, { color: colors.textSecondary }]}>
                  {isDark ? 'Light' : 'Dark'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Session Expired / Revoked Notice */}
            {!!sessionNotice && (
              <View
                style={[
                  styles.noticeBanner,
                  { backgroundColor: colors.amberBg, borderColor: colors.amberBorder },
                ]}
              >
                <Ionicons name="time-outline" size={18} color={colors.amber} />
                <Text style={[styles.noticeText, { color: colors.amber }]}>{sessionNotice}</Text>
                <TouchableOpacity onPress={clearSessionNotice} hitSlop={8} accessibilityLabel="Dismiss notice">
                  <Ionicons name="close" size={16} color={colors.amber} />
                </TouchableOpacity>
              </View>
            )}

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
                  Simplifying Compliance · Secure Mobile Portal
                </Text>
              </View>

              {/* UI Role Mode Switcher (visual only; server enforces actual role access) */}
              <View style={[styles.segmentWrap, { backgroundColor: colors.bg, borderColor: colors.border }]}>
                <TouchableOpacity
                  onPress={() => {
                    setPortalMode('admin');
                    setFormError(null);
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: portalMode === 'admin' }}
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
                  onPress={() => {
                    setPortalMode('employee');
                    setFormError(null);
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: portalMode === 'employee' }}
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

              {/* Inline Validation / Auth Error */}
              {!!formError && (
                <View
                  style={[
                    styles.errorBanner,
                    { backgroundColor: colors.roseBg, borderColor: colors.roseBorder },
                  ]}
                >
                  <Ionicons name="alert-circle-outline" size={16} color={colors.rose} />
                  <Text style={[styles.errorText, { color: colors.rose }]}>{formError}</Text>
                </View>
              )}

              {/* Email Input */}
              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.textPrimary }]}>
                  {portalMode === 'admin' ? 'Admin Email Address' : 'Employee Email Address'}
                </Text>
                <View style={[styles.inputBox, { backgroundColor: colors.bg, borderColor: colors.border }]}>
                  <Ionicons name="mail-outline" size={18} color={colors.textMuted} />
                  <TextInput
                    value={email}
                    onChangeText={(v) => {
                      setEmail(v);
                      if (formError) setFormError(null);
                    }}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    autoCorrect={false}
                    accessibilityLabel="Email address"
                    placeholder={portalMode === 'admin' ? 'admin@firm.com' : 'employee@firm.com'}
                    placeholderTextColor={colors.textMuted}
                    style={[styles.input, { color: colors.textPrimary }]}
                  />
                </View>
              </View>

              {/* Password Input */}
              <View style={styles.field}>
                <View style={styles.labelRow}>
                  <Text style={[styles.label, { color: colors.textPrimary }]}>Password</Text>
                  <TouchableOpacity
                    onPress={() => {
                      setForgotEmail(email.trim());
                      setForgotOpen(true);
                    }}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Forgot password"
                  >
                    <Text style={[styles.forgotLink, { color: colors.brand }]}>
                      Forgot Password?
                    </Text>
                  </TouchableOpacity>
                </View>
                <View style={[styles.inputBox, { backgroundColor: colors.bg, borderColor: colors.border }]}>
                  <Ionicons name="lock-closed-outline" size={18} color={colors.textMuted} />
                  <TextInput
                    value={password}
                    onChangeText={(v) => {
                      setPassword(v);
                      if (formError) setFormError(null);
                    }}
                    secureTextEntry={!showPassword}
                    accessibilityLabel="Password"
                    placeholder="••••••••"
                    placeholderTextColor={colors.textMuted}
                    style={[styles.input, { color: colors.textPrimary }]}
                    onSubmitEditing={handleLogin}
                  />
                  <TouchableOpacity
                    onPress={() => setShowPassword((v) => !v)}
                    hitSlop={8}
                    accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  >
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
                accessibilityRole="button"
                accessibilityLabel="Sign in"
                style={[styles.loginBtn, { backgroundColor: colors.brand, opacity: loading ? 0.7 : 1 }]}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <>
                    <Text style={styles.loginBtnText}>
                      {portalMode === 'admin' ? 'Sign In to Admin Portal' : 'Sign In to Employee Portal'}
                    </Text>
                    <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
                  </>
                )}
              </TouchableOpacity>

              <Text style={[styles.securityNote, { color: colors.textMuted }]}>
                Access and screens are verified automatically by your firm account permissions.
              </Text>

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

        {/* Forgot Password Guidance Modal */}
        <Modal
          visible={forgotOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setForgotOpen(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalCard, { backgroundColor: colors.cardSolid, borderColor: colors.border }]}>
              <View style={styles.modalHeader}>
                <View style={[styles.modalIconBox, { backgroundColor: colors.brandSoft }]}>
                  <Ionicons name="key-outline" size={18} color={colors.brand} />
                </View>
                <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
                  Reset Password
                </Text>
                <TouchableOpacity onPress={() => setForgotOpen(false)} hitSlop={8}>
                  <Ionicons name="close" size={20} color={colors.textMuted} />
                </TouchableOpacity>
              </View>

              <Text style={[styles.modalDesc, { color: colors.textSecondary }]}>
                Self-service email password reset is not configured on the firm server. To regain access securely:
              </Text>

              <View style={[styles.modalInfoBox, { backgroundColor: colors.bg, borderColor: colors.border }]}>
                <Text style={[styles.modalStep, { color: colors.textPrimary }]}>
                  • Employee / Doc Only users: Ask your CA Admin or Super Admin to reset or update your portal password in Employee Master / Users &amp; Roles.
                </Text>
                <Text style={[styles.modalStep, { color: colors.textPrimary }]}>
                  • CA Admin / Manager users: Contact your organization Super Admin to reset your credentials.
                </Text>
              </View>

              <TextInput
                value={forgotEmail}
                onChangeText={setForgotEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder="Your registered email..."
                placeholderTextColor={colors.textMuted}
                style={[styles.modalInput, { backgroundColor: colors.bg, borderColor: colors.border, color: colors.textPrimary }]}
              />

              <View style={styles.modalFooter}>
                <TouchableOpacity
                  onPress={() => {
                    if (!forgotEmail.trim()) {
                      Alert.alert('Enter Email', 'Enter your registered email so you can share it with your CA Admin.');
                      return;
                    }
                    Alert.alert(
                      'Admin Verification Required',
                      `Please contact your firm administrator to reset the password for ${forgotEmail.trim()}.`
                    );
                    setForgotOpen(false);
                  }}
                  style={[styles.modalPrimaryBtn, { backgroundColor: colors.brand }]}
                >
                  <Text style={styles.modalPrimaryText}>Got It</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    </ScreenBackground>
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
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  noticeText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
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
    gap: 15,
  },
  brandHeader: {
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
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
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 11,
    borderWidth: 1,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  field: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  forgotLink: {
    fontSize: 12,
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
  securityNote: {
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 15,
  },
  serverToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 4,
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
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  modalIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    flex: 1,
    fontSize: 15.5,
    fontWeight: '800',
  },
  modalDesc: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  modalInfoBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  modalStep: {
    fontSize: 12,
    lineHeight: 17,
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
  },
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  modalPrimaryBtn: {
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 11,
  },
  modalPrimaryText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
