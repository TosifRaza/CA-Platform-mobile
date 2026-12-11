import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import api from '../../services/api';
import { useTheme } from '../../context/ThemeContext';
import { FilterPickerModal, PickerOption } from '../common/FilterPickerModal';

interface QuickAddEmployeeModalProps {
  visible: boolean;
  onClose: () => void;
  onCreated: (employee: any) => void | Promise<void>;
}

export const QuickAddEmployeeModal: React.FC<QuickAddEmployeeModalProps> = ({
  visible,
  onClose,
  onCreated,
}) => {
  const { colors } = useTheme();
  const [name, setName] = useState('');
  const [designation, setDesignation] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [department, setDepartment] = useState('');
  const [groupName, setGroupName] = useState('');
  const [portalPassword, setPortalPassword] = useState('Password123!');
  const [showPassword, setShowPassword] = useState(false);

  const [categories, setCategories] = useState<Array<{ _id: string; name: string }>>([]);
  const [groups, setGroups] = useState<Array<{ _id: string; name: string }>>([]);
  const [catPickerOpen, setCatPickerOpen] = useState(false);
  const [groupPickerOpen, setGroupPickerOpen] = useState(false);

  const [inlineSubKind, setInlineSubKind] = useState<'category' | 'group' | null>(null);
  const [inlineSubName, setInlineSubName] = useState('');
  const [savingSub, setSavingSub] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadDeps = async (selectFirstCategory = false) => {
    const [cRes, gRes] = await Promise.all([
      api.get('/employees/categories').catch(() => ({ data: { data: [] } })),
      api.get('/employees/groups').catch(() => ({ data: { data: [] } })),
    ]);
    const cats = cRes.data?.data || [];
    const grps = gRes.data?.data || [];
    setCategories(cats);
    setGroups(grps);
    if (selectFirstCategory && cats.length > 0) {
      setDepartment(cats[0].name);
    }
  };

  useEffect(() => {
    if (!visible) return;
    setName('');
    setDesignation('');
    setEmail('');
    setMobile('');
    setDepartment('');
    setGroupName('');
    setPortalPassword('Password123!');
    setShowPassword(false);
    setInlineSubKind(null);
    setInlineSubName('');
    loadDeps(true);
  }, [visible]);

  const handleSaveSubMaster = async () => {
    const trimmed = inlineSubName.trim();
    if (trimmed.length < 2) {
      Alert.alert('Required', 'Please enter at least 2 characters.');
      return;
    }
    const endpoint =
      inlineSubKind === 'category' ? '/employees/categories' : '/employees/groups';
    try {
      setSavingSub(true);
      await api.post(endpoint, { name: trimmed });
      await loadDeps(false);
      if (inlineSubKind === 'category') setDepartment(trimmed);
      if (inlineSubKind === 'group') setGroupName(trimmed);
      setInlineSubKind(null);
      setInlineSubName('');
    } catch (err: any) {
      Alert.alert('Failed', err?.response?.data?.message || 'Could not add item');
    } finally {
      setSavingSub(false);
    }
  };

  const handleSubmit = async () => {
    const cleanMobile = mobile.replace(/\D/g, '').slice(0, 10);
    if (name.trim().length < 2) {
      Alert.alert('Required', 'Employee full name is required.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      Alert.alert('Required', 'Enter a valid employee email.');
      return;
    }
    if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
      Alert.alert('Invalid Mobile', 'Enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (!department.trim()) {
      Alert.alert('Required', 'Please select or add an employee category.');
      return;
    }
    if (portalPassword.trim().length < 6) {
      Alert.alert('Invalid Password', 'Portal password must be at least 6 characters.');
      return;
    }

    try {
      setSaving(true);
      const res = await api.post('/employees', {
        name: name.trim(),
        email: email.trim(),
        mobile: cleanMobile,
        designation: designation.trim() || 'Article / Staff',
        department: department.trim(),
        groupName: groupName.trim() || null,
        createPortalAccount: true,
        portalPassword: portalPassword.trim(),
        status: 'active',
      });
      const created = res.data?.data;
      Alert.alert('Employee Added', `"${created?.name || name.trim()}" added and selected.`);
      await onCreated(created);
      onClose();
    } catch (err: any) {
      Alert.alert('Failed', err?.response?.data?.message || 'Failed to add employee');
    } finally {
      setSaving(false);
    }
  };

  const categoryOptions: PickerOption[] = categories.map((c) => ({
    value: c.name,
    label: c.name,
  }));
  const groupOptions: PickerOption[] = [
    { value: '', label: 'None (Optional)' },
    ...groups.map((g) => ({ value: g.name, label: g.name })),
  ];

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <View style={[styles.header, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
          <View style={styles.headerLeft}>
            <View style={[styles.iconBox, { backgroundColor: colors.brandSoft }]}>
              <Ionicons name="person-add" size={18} color={colors.brand} />
            </View>
            <View style={styles.flex}>
              <Text style={[styles.title, { color: colors.textPrimary }]}>Add Employee</Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                Saves to Employee Master &amp; selects immediately
              </Text>
            </View>
          </View>
          <TouchableOpacity onPress={onClose} style={[styles.closeBtn, { backgroundColor: colors.bg }]}>
            <Ionicons name="close" size={20} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>Full Name *</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="e.g. Rahul Sharma"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.textPrimary }]}
            />
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>Designation *</Text>
            <TextInput
              value={designation}
              onChangeText={setDesignation}
              placeholder="e.g. Senior Executive, Article"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.textPrimary }]}
            />
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>Email *</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              placeholder="rahul@firm.com"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.textPrimary }]}
            />
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>Mobile (10 digits) *</Text>
            <TextInput
              value={mobile}
              onChangeText={(t) => setMobile(t.replace(/\D/g, '').slice(0, 10))}
              keyboardType="phone-pad"
              maxLength={10}
              placeholder="9876543210"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.textPrimary }]}
            />
          </View>

          <View style={styles.field}>
            <View style={styles.labelRow}>
              <Text style={[styles.label, { color: colors.textPrimary }]}>Category *</Text>
              <TouchableOpacity
                onPress={() => {
                  setInlineSubKind(inlineSubKind === 'category' ? null : 'category');
                  setInlineSubName('');
                }}
              >
                <Text style={[styles.linkText, { color: colors.brand }]}>+ New Category</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              onPress={() => setCatPickerOpen(true)}
              style={[styles.pickerBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <Text style={[styles.pickerText, { color: department ? colors.textPrimary : colors.textMuted }]}>
                {department || '-- Select Category --'}
              </Text>
              <Ionicons name="chevron-down" size={16} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <View style={styles.field}>
            <View style={styles.labelRow}>
              <Text style={[styles.label, { color: colors.textPrimary }]}>Group (Optional)</Text>
              <TouchableOpacity
                onPress={() => {
                  setInlineSubKind(inlineSubKind === 'group' ? null : 'group');
                  setInlineSubName('');
                }}
              >
                <Text style={[styles.linkText, { color: colors.brand }]}>+ New Group</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              onPress={() => setGroupPickerOpen(true)}
              style={[styles.pickerBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <Text style={[styles.pickerText, { color: groupName ? colors.textPrimary : colors.textMuted }]}>
                {groupName || '-- Optional Group --'}
              </Text>
              <Ionicons name="chevron-down" size={16} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          {inlineSubKind && (
            <View style={[styles.inlineBox, { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder }]}>
              <Text style={[styles.label, { color: colors.brandText }]}>
                New {inlineSubKind === 'category' ? 'Category' : 'Group'} Name
              </Text>
              <View style={styles.inlineRow}>
                <TextInput
                  value={inlineSubName}
                  onChangeText={setInlineSubName}
                  placeholder={inlineSubKind === 'category' ? 'e.g. Audit, GST' : 'e.g. Team Alpha'}
                  placeholderTextColor={colors.textMuted}
                  style={[styles.inlineInput, { backgroundColor: colors.card, borderColor: colors.border, color: colors.textPrimary }]}
                />
                <TouchableOpacity
                  disabled={savingSub}
                  onPress={handleSaveSubMaster}
                  style={[styles.inlineSaveBtn, { backgroundColor: colors.brand }]}
                >
                  <Text style={styles.inlineSaveText}>{savingSub ? '...' : 'Add'}</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>Portal Login Password *</Text>
            <View style={[styles.pwdWrap, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <TextInput
                value={portalPassword}
                onChangeText={setPortalPassword}
                secureTextEntry={!showPassword}
                placeholder="Min 6 characters"
                placeholderTextColor={colors.textMuted}
                style={[styles.pwdInput, { color: colors.textPrimary }]}
              />
              <TouchableOpacity onPress={() => setShowPassword((p) => !p)} hitSlop={8}>
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={18}
                  color={colors.textMuted}
                />
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>

        <View style={[styles.footer, { backgroundColor: colors.card, borderTopColor: colors.border }]}>
          <TouchableOpacity
            onPress={onClose}
            style={[styles.cancelBtn, { borderColor: colors.border, backgroundColor: colors.bg }]}
          >
            <Text style={[styles.cancelText, { color: colors.textSecondary }]}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            disabled={saving}
            onPress={handleSubmit}
            style={[styles.submitBtn, { backgroundColor: colors.brand, opacity: saving ? 0.6 : 1 }]}
          >
            {saving ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <>
                <Ionicons name="add" size={16} color="#FFFFFF" />
                <Text style={styles.submitText}>Add Employee</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        <FilterPickerModal
          visible={catPickerOpen}
          title="Select Category"
          options={categoryOptions}
          selectedValue={department}
          onSelect={(val) => setDepartment(val)}
          onClose={() => setCatPickerOpen(false)}
        />
        <FilterPickerModal
          visible={groupPickerOpen}
          title="Select Group"
          options={groupOptions}
          selectedValue={groupName}
          onSelect={(val) => setGroupName(val)}
          onClose={() => setGroupPickerOpen(false)}
        />
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  iconBox: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 16, fontWeight: '800' },
  subtitle: { fontSize: 11.5, marginTop: 1 },
  closeBtn: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  body: { padding: 16, gap: 13, paddingBottom: 30 },
  field: { gap: 6 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontSize: 12.5, fontWeight: '700' },
  linkText: { fontSize: 11.5, fontWeight: '700' },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
  },
  pickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  pickerText: { fontSize: 13, fontWeight: '600' },
  inlineBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 11,
    gap: 8,
  },
  inlineRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  inlineInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12.5,
  },
  inlineSaveBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
  },
  inlineSaveText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  pwdWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 4,
    gap: 8,
  },
  pwdInput: { flex: 1, fontSize: 13, paddingVertical: 6 },
  footer: {
    flexDirection: 'row',
    gap: 10,
    padding: 14,
    borderTopWidth: 1,
  },
  cancelBtn: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  cancelText: { fontSize: 13, fontWeight: '700' },
  submitBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
  },
  submitText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
});
