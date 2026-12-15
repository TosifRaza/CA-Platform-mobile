import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import api from '../services/api';
import { EmployeeAccountSecurityItem, isTopAdminRole } from '../types';
import { AppHeader } from '../components/common/AppHeader';
import { ScreenBackground } from '../components/common/ScreenBackground';
import { StatusBadge } from '../components/common/StatusBadge';
import { AppColors } from '../theme/theme';

type AccountsSecurityView =
  | 'hub'
  | 'admin'
  | 'admin-password'
  | 'employees'
  | 'employee-detail'
  | 'employee-password';

interface PasswordFieldProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  visible: boolean;
  onToggleVisible: () => void;
  colors: AppColors;
}

const PasswordField: React.FC<PasswordFieldProps> = ({
  label,
  value,
  onChangeText,
  placeholder,
  visible,
  onToggleVisible,
  colors,
}) => (
  <View style={styles.fieldGroup}>
    <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{label}</Text>
    <View
      style={[
        styles.inputWrap,
        { backgroundColor: colors.bg, borderColor: colors.border },
      ]}
    >
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        secureTextEntry={!visible}
        autoCapitalize="none"
        autoCorrect={false}
        style={[styles.input, { color: colors.textPrimary }]}
      />
      <TouchableOpacity
        onPress={onToggleVisible}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        accessibilityLabel={visible ? 'Hide password' : 'Show password'}
      >
        <Ionicons
          name={visible ? 'eye-off-outline' : 'eye-outline'}
          size={18}
          color={colors.textMuted}
        />
      </TouchableOpacity>
    </View>
  </View>
);

const getAccountKey = (item: EmployeeAccountSecurityItem): string =>
  item.employeeId || item.userId || item.email;

const getInitials = (name?: string): string =>
  (name || 'CA')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('') || 'CA';

export const SettingsScreen: React.FC = () => {
  const { user, organization, logout } = useAuth();
  const { isDark, colors, toggleTheme } = useTheme();
  const canManageAccounts = isTopAdminRole(user?.role);

  // Employee accounts state
  const [accounts, setAccounts] = useState<EmployeeAccountSecurityItem[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [togglingKey, setTogglingKey] = useState<string | null>(null);

  // Accounts & Security modal navigation
  const [modalOpen, setModalOpen] = useState(false);
  const [activeView, setActiveView] = useState<AccountsSecurityView>('hub');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [showSelectedExistingPwd, setShowSelectedExistingPwd] = useState(false);

  // Admin / Own Password Change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [confirmAdminPassword, setConfirmAdminPassword] = useState('');
  const [showAdminCurrentPwd, setShowAdminCurrentPwd] = useState(false);
  const [showAdminNewPwd, setShowAdminNewPwd] = useState(false);
  const [showAdminConfirmPwd, setShowAdminConfirmPwd] = useState(false);
  const [savingAdminPwd, setSavingAdminPwd] = useState(false);

  // Employee Update Password state
  const [empNewPassword, setEmpNewPassword] = useState('');
  const [empConfirmPassword, setEmpConfirmPassword] = useState('');
  const [showEmpNewPwd, setShowEmpNewPwd] = useState(false);
  const [showEmpConfirmPwd, setShowEmpConfirmPwd] = useState(false);
  const [savingEmpPwd, setSavingEmpPwd] = useState(false);

  const initials = getInitials(user?.name);

  const loadAccountsSecurity = useCallback(async () => {
    if (!canManageAccounts) return;
    setLoadingAccounts(true);
    setAccountsError(null);
    try {
      const res = await api.get('/settings/accounts-security');
      const list = res.data?.data?.employees;
      setAccounts(Array.isArray(list) ? list : []);
    } catch (err: any) {
      setAccountsError(
        err?.response?.data?.message || 'Unable to load employee accounts'
      );
    } finally {
      setLoadingAccounts(false);
    }
  }, [canManageAccounts]);

  useEffect(() => {
    void loadAccountsSecurity();
  }, [loadAccountsSecurity]);

  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.email.toLowerCase().includes(q) ||
        item.employeeCode.toLowerCase().includes(q) ||
        item.designation.toLowerCase().includes(q)
    );
  }, [accounts, searchQuery]);

  const summary = useMemo(() => {
    const active = accounts.filter((a) => a.loginEnabled).length;
    return {
      total: accounts.length,
      active,
      blocked: accounts.length - active,
    };
  }, [accounts]);

  const selectedEmployee = useMemo(
    () => accounts.find((a) => getAccountKey(a) === selectedKey) || null,
    [accounts, selectedKey]
  );

  const handleSelectMode = (targetDark: boolean) => {
    if (isDark !== targetDark) {
      toggleTheme();
    }
  };

  const openAccountsAndSecurity = () => {
    setSelectedKey(null);
    setSearchQuery('');
    setActiveView(canManageAccounts ? 'hub' : 'admin');
    setModalOpen(true);
    if (canManageAccounts) {
      void loadAccountsSecurity();
    }
  };

  const openAdminPasswordView = () => {
    setCurrentPassword('');
    setNewAdminPassword('');
    setConfirmAdminPassword('');
    setShowAdminCurrentPwd(false);
    setShowAdminNewPwd(false);
    setShowAdminConfirmPwd(false);
    setActiveView('admin-password');
  };

  const openEmployeeDetail = (item: EmployeeAccountSecurityItem) => {
    setSelectedKey(getAccountKey(item));
    setShowSelectedExistingPwd(false);
    setActiveView('employee-detail');
  };

  const openEmployeePasswordView = () => {
    setEmpNewPassword('');
    setEmpConfirmPassword('');
    setShowEmpNewPwd(false);
    setShowEmpConfirmPwd(false);
    setActiveView('employee-password');
  };

  const handleBack = () => {
    if (activeView === 'employee-password') {
      setActiveView('employee-detail');
      return;
    }
    if (activeView === 'employee-detail') {
      setSelectedKey(null);
      setActiveView('employees');
      return;
    }
    if (activeView === 'admin-password') {
      setActiveView('admin');
      return;
    }
    if ((activeView === 'admin' || activeView === 'employees') && canManageAccounts) {
      setActiveView('hub');
      return;
    }
    setModalOpen(false);
  };

  const closeModal = () => {
    setModalOpen(false);
    setActiveView('hub');
    setSelectedKey(null);
  };

  const handleToggleEmployeeAccess = async (
    item: EmployeeAccountSecurityItem,
    nextEnabled: boolean
  ) => {
    const key = getAccountKey(item);
    setTogglingKey(key);
    setAccounts((prev) =>
      prev.map((row) =>
        getAccountKey(row) === key
          ? {
              ...row,
              loginEnabled: nextEnabled,
              status: nextEnabled ? 'active' : 'blocked',
            }
          : row
      )
    );

    try {
      await api.patch('/settings/accounts-security/toggle-access', {
        ...(item.employeeId ? { employeeId: item.employeeId } : {}),
        ...(item.userId ? { userId: item.userId } : {}),
        loginEnabled: nextEnabled,
      });
    } catch (err: any) {
      setAccounts((prev) =>
        prev.map((row) =>
          getAccountKey(row) === key
            ? {
                ...row,
                loginEnabled: item.loginEnabled,
                status: item.status,
              }
            : row
        )
      );
      Alert.alert(
        'Access Update Failed',
        err?.response?.data?.message || 'Could not update employee access.'
      );
    } finally {
      setTogglingKey(null);
    }
  };

  const handleSaveAdminPassword = async () => {
    if (!currentPassword) {
      Alert.alert('Validation', 'Please enter your current password.');
      return;
    }
    if (newAdminPassword.trim().length < 6) {
      Alert.alert('Validation', 'New password must be at least 6 characters.');
      return;
    }
    if (newAdminPassword !== confirmAdminPassword) {
      Alert.alert('Validation', 'New password and confirm password do not match.');
      return;
    }

    setSavingAdminPwd(true);
    try {
      await api.post('/auth/change-password', {
        currentPassword,
        newPassword: newAdminPassword.trim(),
      });
      setActiveView('admin');
      Alert.alert('Password Updated', 'Your password has been changed successfully.');
    } catch (err: any) {
      Alert.alert(
        'Update Failed',
        err?.response?.data?.message || 'Could not change password.'
      );
    } finally {
      setSavingAdminPwd(false);
    }
  };

  const handleSaveEmployeePassword = async () => {
    if (!selectedEmployee) return;
    const trimmed = empNewPassword.trim();
    if (trimmed.length < 6) {
      Alert.alert('Validation', 'New password must be at least 6 characters.');
      return;
    }
    if (trimmed !== empConfirmPassword.trim()) {
      Alert.alert('Validation', 'New password and confirm password do not match.');
      return;
    }

    setSavingEmpPwd(true);
    try {
      const res = await api.patch('/settings/accounts-security/password', {
        ...(selectedEmployee.employeeId ? { employeeId: selectedEmployee.employeeId } : {}),
        ...(selectedEmployee.userId ? { userId: selectedEmployee.userId } : {}),
        password: trimmed,
      });

      const updated = res.data?.data;
      const targetKey = getAccountKey(selectedEmployee);
      setAccounts((prev) =>
        prev.map((row) =>
          getAccountKey(row) === targetKey
            ? {
                ...row,
                userId: updated?.userId ?? row.userId,
                hasPortalAccount: true,
                portalPassword: updated?.portalPassword ?? trimmed,
              }
            : row
        )
      );
      setShowSelectedExistingPwd(true);
      setActiveView('employee-detail');
      Alert.alert(
        'Password Updated',
        `Updated login password for ${selectedEmployee.name}.`
      );
    } catch (err: any) {
      Alert.alert(
        'Update Failed',
        err?.response?.data?.message || 'Could not update employee password.'
      );
    } finally {
      setSavingEmpPwd(false);
    }
  };

  const confirmLogout = () => {
    Alert.alert('Sign Out', 'Do you want to sign out of CA ProFlow?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: () => logout() },
    ]);
  };

  const modalTitle =
    activeView === 'hub'
      ? 'Accounts & Security'
      : activeView === 'admin'
      ? canManageAccounts
        ? 'Admin'
        : 'Account Info'
      : activeView === 'admin-password'
      ? canManageAccounts
        ? 'Change Admin Password'
        : 'Change Password'
      : activeView === 'employees'
      ? 'Employees'
      : activeView === 'employee-detail'
      ? selectedEmployee?.name || 'Employee Account'
      : 'Update Password';

  const modalSubtitle =
    activeView === 'hub'
      ? 'Choose Admin or Employees'
      : activeView === 'admin'
      ? user?.email || 'Administrator details'
      : activeView === 'admin-password'
      ? user?.email || 'Update login password'
      : activeView === 'employees'
      ? 'Select an employee to view email, password & access'
      : activeView === 'employee-detail'
      ? [selectedEmployee?.employeeCode, selectedEmployee?.role]
          .filter(Boolean)
          .join(' · ') || 'Employee Credentials'
      : selectedEmployee?.email || 'Enter new password';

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
                <Text style={styles.avatarText}>{initials}</Text>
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

          {/* Single Clickable Accounts & Security Row */}
          <TouchableOpacity
            onPress={openAccountsAndSecurity}
            activeOpacity={0.75}
            style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            <View style={styles.sectionHeader}>
              <View style={[styles.sectionIconBox, { backgroundColor: colors.indigoBg }]}>
                <Ionicons name="shield-checkmark-outline" size={18} color={colors.indigo} />
              </View>
              <View style={styles.sectionTitleWrap}>
                <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                  Accounts & Security
                </Text>
                <Text style={[styles.sectionSub, { color: colors.textMuted }]}>
                  {canManageAccounts
                    ? 'Admin info, employee credentials & access control'
                    : 'View account info & change password'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={19} color={colors.textMuted} />
            </View>
          </TouchableOpacity>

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

      {/* Accounts & Security Drill-Down Modal */}
      <Modal
        visible={modalOpen}
        animationType="slide"
        onRequestClose={handleBack}
      >
        <SafeAreaView
          edges={['top', 'bottom']}
          style={[styles.fullModalScreen, { backgroundColor: colors.bg }]}
        >
          {/* Modal Top Header */}
          <View
            style={[
              styles.fullModalHeader,
              { backgroundColor: colors.cardSolid, borderBottomColor: colors.border },
            ]}
          >
            <TouchableOpacity
              onPress={handleBack}
              style={[
                styles.headerIconBtn,
                { backgroundColor: colors.cardSecondary, borderColor: colors.border },
              ]}
              accessibilityLabel="Back"
            >
              <Ionicons name="arrow-back" size={18} color={colors.textPrimary} />
            </TouchableOpacity>

            <View style={styles.fullModalHeaderBody}>
              <Text numberOfLines={1} style={[styles.fullModalTitle, { color: colors.textPrimary }]}>
                {modalTitle}
              </Text>
              <Text numberOfLines={1} style={[styles.fullModalSub, { color: colors.textMuted }]}>
                {modalSubtitle}
              </Text>
            </View>

            {activeView === 'employees' ? (
              <TouchableOpacity
                onPress={() => void loadAccountsSecurity()}
                disabled={loadingAccounts}
                style={[
                  styles.headerIconBtn,
                  { backgroundColor: colors.cardSecondary, borderColor: colors.border },
                ]}
                accessibilityLabel="Refresh employees"
              >
                <Ionicons name="refresh" size={17} color={colors.textPrimary} />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                onPress={closeModal}
                style={[
                  styles.headerIconBtn,
                  { backgroundColor: colors.cardSecondary, borderColor: colors.border },
                ]}
                accessibilityLabel="Close"
              >
                <Ionicons name="close" size={18} color={colors.textPrimary} />
              </TouchableOpacity>
            )}
          </View>

          <ScreenBackground>
            {/* HUB: Admin option & Employees option */}
            {activeView === 'hub' && (
              <ScrollView
                contentContainerStyle={styles.modalScrollContent}
                showsVerticalScrollIndicator={false}
              >
                <TouchableOpacity
                  onPress={() => setActiveView('admin')}
                  activeOpacity={0.75}
                  style={[styles.hubCard, { backgroundColor: colors.card, borderColor: colors.border }]}
                >
                  <View style={[styles.hubIconBox, { backgroundColor: colors.indigoBg }]}>
                    <Ionicons name="person-circle-outline" size={22} color={colors.indigo} />
                  </View>
                  <View style={styles.hubBody}>
                    <Text style={[styles.hubTitle, { color: colors.textPrimary }]}>Admin</Text>
                    <Text style={[styles.hubSub, { color: colors.textMuted }]}>
                      View admin info & change admin password
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={19} color={colors.textMuted} />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    setSearchQuery('');
                    setActiveView('employees');
                    void loadAccountsSecurity();
                  }}
                  activeOpacity={0.75}
                  style={[styles.hubCard, { backgroundColor: colors.card, borderColor: colors.border }]}
                >
                  <View style={[styles.hubIconBox, { backgroundColor: colors.emeraldBg }]}>
                    <Ionicons name="people-outline" size={22} color={colors.emerald} />
                  </View>
                  <View style={styles.hubBody}>
                    <Text style={[styles.hubTitle, { color: colors.textPrimary }]}>Employees</Text>
                    <Text style={[styles.hubSub, { color: colors.textMuted }]}>
                      View employee emails, passwords & block toggle
                    </Text>
                  </View>
                  {accounts.length > 0 && (
                    <View
                      style={[
                        styles.countPill,
                        { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder },
                      ]}
                    >
                      <Text style={[styles.countPillText, { color: colors.brandText }]}>
                        {accounts.length}
                      </Text>
                    </View>
                  )}
                  <Ionicons name="chevron-forward" size={19} color={colors.textMuted} />
                </TouchableOpacity>
              </ScrollView>
            )}

            {/* ADMIN INFO VIEW */}
            {activeView === 'admin' && (
              <ScrollView
                contentContainerStyle={styles.modalScrollContent}
                showsVerticalScrollIndicator={false}
              >
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <View style={styles.profileRow}>
                    <View style={[styles.avatarCircle, { backgroundColor: colors.brand }]}>
                      <Text style={styles.avatarText}>{initials}</Text>
                    </View>
                    <View style={styles.profileBody}>
                      <Text style={[styles.userName, { color: colors.textPrimary }]}>
                        {user?.name || 'Admin'}
                      </Text>
                      <Text style={[styles.userEmail, { color: colors.textSecondary }]}>
                        {user?.email || 'No email'}
                      </Text>
                      <View style={styles.badgeRow}>
                        {!!user?.role && <StatusBadge label={user.role} tone="blue" compact />}
                        <StatusBadge label="Active" tone="emerald" compact />
                      </View>
                    </View>
                  </View>
                </View>

                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                    {canManageAccounts ? 'Admin Information' : 'Account Information'}
                  </Text>

                  <View
                    style={[
                      styles.detailFieldBox,
                      { backgroundColor: colors.bg, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.detailFieldLabel, { color: colors.textMuted }]}>Full Name</Text>
                    <Text style={[styles.detailFieldValue, { color: colors.textPrimary }]}>
                      {user?.name || '—'}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.detailFieldBox,
                      { backgroundColor: colors.bg, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.detailFieldLabel, { color: colors.textMuted }]}>Email</Text>
                    <Text selectable style={[styles.detailFieldValue, { color: colors.textPrimary }]}>
                      {user?.email || '—'}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.detailFieldBox,
                      { backgroundColor: colors.bg, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.detailFieldLabel, { color: colors.textMuted }]}>Role</Text>
                    <Text style={[styles.detailFieldValue, { color: colors.textPrimary }]}>
                      {user?.role || '—'}
                    </Text>
                  </View>

                  {!!organization?.name && (
                    <View
                      style={[
                        styles.detailFieldBox,
                        { backgroundColor: colors.bg, borderColor: colors.border },
                      ]}
                    >
                      <Text style={[styles.detailFieldLabel, { color: colors.textMuted }]}>
                        Organization
                      </Text>
                      <Text style={[styles.detailFieldValue, { color: colors.textPrimary }]}>
                        {organization.name}
                      </Text>
                    </View>
                  )}

                  <TouchableOpacity
                    onPress={openAdminPasswordView}
                    style={[
                      styles.updatePasswordPrimaryBtn,
                      { backgroundColor: colors.brand },
                    ]}
                  >
                    <Ionicons name="key-outline" size={17} color="#FFFFFF" />
                    <Text style={styles.updatePasswordPrimaryText}>
                      {canManageAccounts ? 'Change Admin Password' : 'Change Password'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            )}

            {/* CHANGE ADMIN PASSWORD VIEW */}
            {activeView === 'admin-password' && (
              <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                style={styles.flex}
              >
                <ScrollView
                  contentContainerStyle={styles.modalScrollContent}
                  keyboardShouldPersistTaps="handled"
                >
                  <View
                    style={[
                      styles.card,
                      { backgroundColor: colors.card, borderColor: colors.border },
                    ]}
                  >
                    <View style={styles.sectionHeader}>
                      <View style={[styles.sectionIconBox, { backgroundColor: colors.brandSoft }]}>
                        <Ionicons name="key-outline" size={17} color={colors.brandText} />
                      </View>
                      <View style={styles.sectionTitleWrap}>
                        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                          {canManageAccounts ? 'Change Admin Password' : 'Change Password'}
                        </Text>
                        <Text style={[styles.sectionSub, { color: colors.textMuted }]}>
                          {user?.email}
                        </Text>
                      </View>
                    </View>

                    <PasswordField
                      label="Current Password"
                      value={currentPassword}
                      onChangeText={setCurrentPassword}
                      placeholder="Enter current password"
                      visible={showAdminCurrentPwd}
                      onToggleVisible={() => setShowAdminCurrentPwd((p) => !p)}
                      colors={colors}
                    />
                    <PasswordField
                      label="New Password (min 6 chars)"
                      value={newAdminPassword}
                      onChangeText={setNewAdminPassword}
                      placeholder="Enter new password"
                      visible={showAdminNewPwd}
                      onToggleVisible={() => setShowAdminNewPwd((p) => !p)}
                      colors={colors}
                    />
                    <PasswordField
                      label="Confirm New Password"
                      value={confirmAdminPassword}
                      onChangeText={setConfirmAdminPassword}
                      placeholder="Re-enter new password"
                      visible={showAdminConfirmPwd}
                      onToggleVisible={() => setShowAdminConfirmPwd((p) => !p)}
                      colors={colors}
                    />

                    <View style={styles.modalActions}>
                      <TouchableOpacity
                        onPress={() => setActiveView('admin')}
                        disabled={savingAdminPwd}
                        style={[
                          styles.modalBtn,
                          { backgroundColor: colors.cardSecondary, borderColor: colors.border },
                        ]}
                      >
                        <Text style={[styles.modalBtnText, { color: colors.textSecondary }]}>
                          Cancel
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => void handleSaveAdminPassword()}
                        disabled={savingAdminPwd}
                        style={[
                          styles.modalBtn,
                          { backgroundColor: colors.brand, borderColor: colors.brand },
                        ]}
                      >
                        {savingAdminPwd ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <Text style={[styles.modalBtnText, { color: '#FFFFFF' }]}>
                            Save Password
                          </Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  </View>
                </ScrollView>
              </KeyboardAvoidingView>
            )}

            {/* EMPLOYEES LIST VIEW */}
            {activeView === 'employees' && (
              <ScrollView
                contentContainerStyle={styles.modalScrollContent}
                showsVerticalScrollIndicator={false}
              >
                <View style={styles.summaryRow}>
                  <View
                    style={[
                      styles.summaryChip,
                      { backgroundColor: colors.card, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.summaryChipText, { color: colors.textSecondary }]}>
                      Total: {summary.total}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.summaryChip,
                      { backgroundColor: colors.emeraldBg, borderColor: colors.emeraldBorder },
                    ]}
                  >
                    <Text style={[styles.summaryChipText, { color: colors.emerald }]}>
                      Active: {summary.active}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.summaryChip,
                      { backgroundColor: colors.roseBg, borderColor: colors.roseBorder },
                    ]}
                  >
                    <Text style={[styles.summaryChipText, { color: colors.rose }]}>
                      Blocked: {summary.blocked}
                    </Text>
                  </View>
                </View>

                <View
                  style={[
                    styles.searchWrap,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                >
                  <Ionicons name="search-outline" size={16} color={colors.textMuted} />
                  <TextInput
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    placeholder="Search employee name, email or code..."
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="none"
                    style={[styles.searchInput, { color: colors.textPrimary }]}
                  />
                  {searchQuery.length > 0 && (
                    <TouchableOpacity onPress={() => setSearchQuery('')}>
                      <Ionicons name="close-circle" size={16} color={colors.textMuted} />
                    </TouchableOpacity>
                  )}
                </View>

                {loadingAccounts ? (
                  <View style={styles.centerBox}>
                    <ActivityIndicator size="small" color={colors.brand} />
                    <Text style={[styles.helperText, { color: colors.textMuted }]}>
                      Loading employees...
                    </Text>
                  </View>
                ) : accountsError ? (
                  <View
                    style={[
                      styles.errorBanner,
                      { backgroundColor: colors.roseBg, borderColor: colors.roseBorder },
                    ]}
                  >
                    <Text style={[styles.errorText, { color: colors.rose }]}>{accountsError}</Text>
                  </View>
                ) : filteredAccounts.length === 0 ? (
                  <View style={styles.centerBox}>
                    <Text style={[styles.helperText, { color: colors.textMuted }]}>
                      {accounts.length === 0
                        ? 'No employee accounts found.'
                        : 'No employee matches your search.'}
                    </Text>
                  </View>
                ) : (
                  <View style={styles.employeeList}>
                    {filteredAccounts.map((item) => {
                      const key = getAccountKey(item);
                      const isBusy = togglingKey === key;

                      return (
                        <TouchableOpacity
                          key={key}
                          onPress={() => openEmployeeDetail(item)}
                          activeOpacity={0.75}
                          style={[
                            styles.employeeRowCard,
                            {
                              backgroundColor: colors.card,
                              borderColor: item.loginEnabled
                                ? colors.border
                                : colors.roseBorder,
                            },
                          ]}
                        >
                          <View
                            style={[
                              styles.empAvatar,
                              {
                                backgroundColor: item.loginEnabled
                                  ? colors.brandSoft
                                  : colors.roseBg,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.empAvatarText,
                                {
                                  color: item.loginEnabled ? colors.brandText : colors.rose,
                                },
                              ]}
                            >
                              {getInitials(item.name)}
                            </Text>
                          </View>

                          <View style={styles.empRowInfo}>
                            <View style={styles.accountNameRow}>
                              <Text
                                numberOfLines={1}
                                style={[styles.accountName, { color: colors.textPrimary }]}
                              >
                                {item.name}
                              </Text>
                              {!!item.employeeCode && (
                                <Text style={[styles.codeBadge, { color: colors.textMuted }]}>
                                  {item.employeeCode}
                                </Text>
                              )}
                            </View>
                            <Text
                              numberOfLines={1}
                              style={[styles.accountMeta, { color: colors.textSecondary }]}
                            >
                              {[item.designation, item.department, item.role]
                                .filter(Boolean)
                                .join(' · ')}
                            </Text>
                          </View>

                          <View style={styles.empRowRight}>
                            <StatusBadge
                              label={item.loginEnabled ? 'Active' : 'Blocked'}
                              tone={item.loginEnabled ? 'emerald' : 'rose'}
                              compact
                            />
                            <Switch
                              value={item.loginEnabled}
                              disabled={isBusy}
                              onValueChange={(val) => void handleToggleEmployeeAccess(item, val)}
                              trackColor={{ false: colors.roseBorder, true: colors.emerald }}
                              thumbColor="#FFFFFF"
                              accessibilityLabel={`Toggle login access for ${item.name}`}
                            />
                            <Ionicons name="chevron-forward" size={17} color={colors.textMuted} />
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </ScrollView>
            )}

            {/* EMPLOYEE DETAIL VIEW: Email, Existing Password, Toggle, Update Password */}
            {activeView === 'employee-detail' && selectedEmployee && (
              <ScrollView
                contentContainerStyle={styles.modalScrollContent}
                showsVerticalScrollIndicator={false}
              >
                <View
                  style={[
                    styles.card,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                >
                  <View style={styles.profileRow}>
                    <View
                      style={[
                        styles.avatarCircle,
                        {
                          backgroundColor: selectedEmployee.loginEnabled
                            ? colors.brand
                            : colors.rose,
                        },
                      ]}
                    >
                      <Text style={styles.avatarText}>
                        {getInitials(selectedEmployee.name)}
                      </Text>
                    </View>
                    <View style={styles.profileBody}>
                      <Text style={[styles.userName, { color: colors.textPrimary }]}>
                        {selectedEmployee.name}
                      </Text>
                      <Text style={[styles.accountMeta, { color: colors.textSecondary }]}>
                        {[
                          selectedEmployee.employeeCode,
                          selectedEmployee.designation,
                          selectedEmployee.department,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                      <View style={styles.badgeRow}>
                        <StatusBadge
                          label={selectedEmployee.loginEnabled ? 'Active' : 'Blocked'}
                          tone={selectedEmployee.loginEnabled ? 'emerald' : 'rose'}
                          compact
                        />
                        <StatusBadge
                          label={selectedEmployee.role || 'Employee'}
                          tone="blue"
                          compact
                        />
                      </View>
                    </View>
                  </View>
                </View>

                <View
                  style={[
                    styles.card,
                    {
                      backgroundColor: colors.card,
                      borderColor: selectedEmployee.loginEnabled
                        ? colors.border
                        : colors.roseBorder,
                    },
                  ]}
                >
                  <View style={styles.sectionHeader}>
                    <View
                      style={[
                        styles.sectionIconBox,
                        {
                          backgroundColor: selectedEmployee.loginEnabled
                            ? colors.emeraldBg
                            : colors.roseBg,
                        },
                      ]}
                    >
                      <Ionicons
                        name={
                          selectedEmployee.loginEnabled
                            ? 'lock-open-outline'
                            : 'ban-outline'
                        }
                        size={17}
                        color={
                          selectedEmployee.loginEnabled ? colors.emerald : colors.rose
                        }
                      />
                    </View>
                    <View style={styles.sectionTitleWrap}>
                      <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                        Employee Login Access
                      </Text>
                      <Text style={[styles.sectionSub, { color: colors.textMuted }]}>
                        {selectedEmployee.loginEnabled
                          ? 'Toggle off to block this employee from logging in'
                          : 'Blocked — employee cannot log in'}
                      </Text>
                    </View>
                    <Switch
                      value={selectedEmployee.loginEnabled}
                      disabled={togglingKey === getAccountKey(selectedEmployee)}
                      onValueChange={(val) =>
                        void handleToggleEmployeeAccess(selectedEmployee, val)
                      }
                      trackColor={{ false: colors.roseBorder, true: colors.emerald }}
                      thumbColor="#FFFFFF"
                      accessibilityLabel={`Toggle login access for ${selectedEmployee.name}`}
                    />
                  </View>
                </View>

                <View
                  style={[
                    styles.card,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                >
                  <View style={styles.sectionHeader}>
                    <View style={[styles.sectionIconBox, { backgroundColor: colors.brandSoft }]}>
                      <Ionicons name="key-outline" size={17} color={colors.brandText} />
                    </View>
                    <View style={styles.sectionTitleWrap}>
                      <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                        Login Credentials
                      </Text>
                      <Text style={[styles.sectionSub, { color: colors.textMuted }]}>
                        Email and existing password
                      </Text>
                    </View>
                  </View>

                  <View
                    style={[
                      styles.detailFieldBox,
                      { backgroundColor: colors.bg, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.detailFieldLabel, { color: colors.textMuted }]}>
                      Email
                    </Text>
                    <Text selectable style={[styles.detailFieldValue, { color: colors.textPrimary }]}>
                      {selectedEmployee.email || 'Not set'}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.detailFieldBox,
                      { backgroundColor: colors.bg, borderColor: colors.border },
                    ]}
                  >
                    <View style={styles.detailFieldHeader}>
                      <Text style={[styles.detailFieldLabel, { color: colors.textMuted }]}>
                        Existing Password
                      </Text>
                      {!!selectedEmployee.portalPassword && (
                        <TouchableOpacity
                          onPress={() => setShowSelectedExistingPwd((prev) => !prev)}
                          style={styles.eyePillBtn}
                        >
                          <Ionicons
                            name={showSelectedExistingPwd ? 'eye-off-outline' : 'eye-outline'}
                            size={15}
                            color={colors.brand}
                          />
                          <Text style={[styles.eyePillText, { color: colors.brand }]}>
                            {showSelectedExistingPwd ? 'Hide' : 'Show'}
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                    <Text
                      selectable={
                        showSelectedExistingPwd && Boolean(selectedEmployee.portalPassword)
                      }
                      style={[
                        styles.detailFieldValue,
                        {
                          color: selectedEmployee.portalPassword
                            ? colors.textPrimary
                            : colors.textMuted,
                          fontStyle: selectedEmployee.portalPassword ? 'normal' : 'italic',
                        },
                      ]}
                    >
                      {selectedEmployee.portalPassword
                        ? showSelectedExistingPwd
                          ? selectedEmployee.portalPassword
                          : '••••••••'
                        : 'Not saved yet — tap Update Password to set'}
                    </Text>
                  </View>

                  <TouchableOpacity
                    onPress={openEmployeePasswordView}
                    style={[
                      styles.updatePasswordPrimaryBtn,
                      { backgroundColor: colors.brand },
                    ]}
                  >
                    <Ionicons name="create-outline" size={17} color="#FFFFFF" />
                    <Text style={styles.updatePasswordPrimaryText}>Update Password</Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            )}

            {/* EMPLOYEE UPDATE PASSWORD VIEW */}
            {activeView === 'employee-password' && selectedEmployee && (
              <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                style={styles.flex}
              >
                <ScrollView
                  contentContainerStyle={styles.modalScrollContent}
                  keyboardShouldPersistTaps="handled"
                >
                  <View
                    style={[
                      styles.card,
                      { backgroundColor: colors.card, borderColor: colors.border },
                    ]}
                  >
                    <View style={styles.sectionHeader}>
                      <View style={[styles.sectionIconBox, { backgroundColor: colors.brandSoft }]}>
                        <Ionicons name="lock-closed-outline" size={17} color={colors.brandText} />
                      </View>
                      <View style={styles.sectionTitleWrap}>
                        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                          Enter New Password
                        </Text>
                        <Text style={[styles.sectionSub, { color: colors.textMuted }]}>
                          {selectedEmployee.name} · {selectedEmployee.email}
                        </Text>
                      </View>
                    </View>

                    <PasswordField
                      label="Enter New Password (min 6 chars)"
                      value={empNewPassword}
                      onChangeText={setEmpNewPassword}
                      placeholder="Enter new password"
                      visible={showEmpNewPwd}
                      onToggleVisible={() => setShowEmpNewPwd((p) => !p)}
                      colors={colors}
                    />

                    <PasswordField
                      label="Confirm New Password"
                      value={empConfirmPassword}
                      onChangeText={setEmpConfirmPassword}
                      placeholder="Re-enter new password"
                      visible={showEmpConfirmPwd}
                      onToggleVisible={() => setShowEmpConfirmPwd((p) => !p)}
                      colors={colors}
                    />

                    <View style={styles.modalActions}>
                      <TouchableOpacity
                        onPress={() => setActiveView('employee-detail')}
                        disabled={savingEmpPwd}
                        style={[
                          styles.modalBtn,
                          { backgroundColor: colors.cardSecondary, borderColor: colors.border },
                        ]}
                      >
                        <Text style={[styles.modalBtnText, { color: colors.textSecondary }]}>
                          Cancel
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => void handleSaveEmployeePassword()}
                        disabled={savingEmpPwd}
                        style={[
                          styles.modalBtn,
                          { backgroundColor: colors.brand, borderColor: colors.brand },
                        ]}
                      >
                        {savingEmpPwd ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <Text style={[styles.modalBtnText, { color: '#FFFFFF' }]}>
                            Save Password
                          </Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  </View>
                </ScrollView>
              </KeyboardAvoidingView>
            )}
          </ScreenBackground>
        </SafeAreaView>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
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
  hubCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  hubIconBox: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hubBody: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  hubTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  hubSub: {
    fontSize: 12,
    fontWeight: '500',
  },
  countPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  countPillText: {
    fontSize: 12,
    fontWeight: '800',
  },
  fullModalScreen: {
    flex: 1,
  },
  fullModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullModalHeaderBody: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  fullModalTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  fullModalSub: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  modalScrollContent: {
    padding: 14,
    gap: 12,
    paddingBottom: 32,
  },
  summaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  summaryChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  summaryChipText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    paddingVertical: 0,
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 20,
  },
  helperText: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  errorBanner: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  errorText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  employeeList: {
    gap: 9,
  },
  employeeRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  empAvatar: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empAvatarText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  empRowInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  accountNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  accountName: {
    fontSize: 14,
    fontWeight: '800',
    flexShrink: 1,
  },
  codeBadge: {
    fontSize: 11,
    fontWeight: '700',
  },
  accountMeta: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  empRowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  detailFieldBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  detailFieldHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  detailFieldLabel: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  detailFieldValue: {
    fontSize: 14,
    fontWeight: '700',
  },
  eyePillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  eyePillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  updatePasswordPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 2,
  },
  updatePasswordPrimaryText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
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
  fieldGroup: {
    gap: 5,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  input: {
    flex: 1,
    fontSize: 13.5,
    paddingVertical: 0,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  modalBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  modalBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
});
