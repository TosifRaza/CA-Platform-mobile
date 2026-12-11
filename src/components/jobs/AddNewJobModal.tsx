   import React, { useEffect, useMemo, useState } from 'react';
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
import { EmployeeItem } from '../../types';
import { resolveSelectedWorkLabels } from '../../utils/workTreeHelpers';
import { FilterPickerModal, PickerOption } from '../common/FilterPickerModal';
import { QuickAddEmployeeModal } from './QuickAddEmployeeModal';
import { QuickAddMappingModal } from './QuickAddMappingModal';
import { WorkTreeSelectList } from './WorkTreeSelectList';

interface AddNewJobModalProps {
  visible: boolean;
  onClose: () => void;
  onCreated: () => void | Promise<void>;
}

export const AddNewJobModal: React.FC<AddNewJobModalProps> = ({
  visible,
  onClose,
  onCreated,
}) => {
  const { colors } = useTheme();
  const [mappings, setMappings] = useState<any[]>([]);
  const [employees, setEmployees] = useState<EmployeeItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [selectedMappingId, setSelectedMappingId] = useState('');
  const [mappingPickerOpen, setMappingPickerOpen] = useState(false);
  const [selectedWorkIds, setSelectedWorkIds] = useState<string[]>([]);
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);
  const [empSearch, setEmpSearch] = useState('');

  const [quickMappingOpen, setQuickMappingOpen] = useState(false);
  const [quickEmployeeOpen, setQuickEmployeeOpen] = useState(false);
  const [assignConfirmOpen, setAssignConfirmOpen] = useState(false);

  const loadDeps = async () => {
    try {
      setLoading(true);
      const [mRes, eRes] = await Promise.all([
        api.get('/client-work-mappings?limit=200'),
        api.get('/employees?limit=200'),
      ]);
      setMappings(mRes.data?.data?.mappings || []);
      setEmployees(
        (eRes.data?.data?.employees || []).filter(
          (emp: EmployeeItem) => !emp.status || emp.status === 'active'
        )
      );
    } catch {
      Alert.alert('Load Failed', 'Could not load client mappings and employees.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!visible) return;
    setSelectedMappingId('');
    setSelectedWorkIds([]);
    setSelectedEmployeeIds([]);
    setEmpSearch('');
    setAssignConfirmOpen(false);
    loadDeps();
  }, [visible]);

  useEffect(() => {
    setSelectedWorkIds([]);
  }, [selectedMappingId]);

  const selectedMapping = useMemo(
    () => mappings.find((m) => String(m._id) === String(selectedMappingId)) || null,
    [mappings, selectedMappingId]
  );

  const selectedClientWorks = useMemo(() => {
    if (!selectedMapping) return [];
    const works = Array.isArray(selectedMapping.works) ? selectedMapping.works : [];
    const allowedIds = Array.isArray(selectedMapping.workMasterIds)
      ? new Set(selectedMapping.workMasterIds.map(String))
      : null;
    const seen = new Set<string>();
    return works.filter((w: any) => {
      const id = String(w?._id || '');
      if (!id || seen.has(id)) return false;
      if (allowedIds && allowedIds.size > 0 && !allowedIds.has(id)) return false;
      seen.add(id);
      return true;
    });
  }, [selectedMapping]);

  const selectedWorkLabels = useMemo(
    () => resolveSelectedWorkLabels(selectedClientWorks, selectedWorkIds),
    [selectedClientWorks, selectedWorkIds]
  );

  const filteredEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter(
      (emp: any) =>
        (emp.name || '').toLowerCase().includes(q) ||
        (emp.designation || '').toLowerCase().includes(q) ||
        (emp.department || '').toLowerCase().includes(q) ||
        (emp.employeeCode || '').toLowerCase().includes(q)
    );
  }, [employees, empSearch]);

  const selectedEmployeeObjects = useMemo(
    () => employees.filter((e) => selectedEmployeeIds.includes(String(e._id || e.id))),
    [employees, selectedEmployeeIds]
  );

  const mappingOptions: PickerOption[] = mappings.map((m) => ({
    value: m._id,
    label: `${m.companyName || m.clientId?.businessName || m.clientId?.name || 'Client'} (${m.mappingCode})`,
    subtitle: [m.clientId?.name, m.clientId?.mobile].filter(Boolean).join(' · '),
  }));

  const toggleEmployee = (empId: string) => {
    setSelectedEmployeeIds((prev) =>
      prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId]
    );
  };

  const handleRequestSave = () => {
    if (!selectedMappingId) {
      Alert.alert('Required', 'Please select a Client first.');
      return;
    }
    if (selectedWorkIds.length === 0) {
      Alert.alert('Required', 'Please select at least 1 Work.');
      return;
    }
    if (selectedEmployeeIds.length === 0) {
      Alert.alert('Required', 'Please select at least 1 Employee.');
      return;
    }
    setAssignConfirmOpen(true);
  };

  const handleSaveJob = async (assignImmediately: boolean) => {
    try {
      setSaving(true);
      const res = await api.post('/jobs/from-mapping', {
        jobType: 'Client Work',
        clientWorkMappingId: selectedMappingId,
        workMasterIds: selectedWorkIds,
        priority: 'Medium',
        employeeIds: selectedEmployeeIds,
        isAssigned: assignImmediately,
      });
      setAssignConfirmOpen(false);
      Alert.alert('Job Created', res.data?.message || 'New job created successfully.');
      await onCreated();
      onClose();
    } catch (err: any) {
      Alert.alert('Save Failed', err?.response?.data?.message || 'Failed to create job');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        {/* Header */}
        <View style={[styles.header, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
          <View style={styles.headerLeft}>
            <View style={[styles.iconBox, { backgroundColor: colors.brandSoft }]}>
              <Ionicons name="briefcase" size={18} color={colors.brand} />
            </View>
            <View style={styles.flex}>
              <Text style={[styles.title, { color: colors.textPrimary }]}>Add New Job</Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                Select client mapping, works &amp; team members
              </Text>
            </View>
          </View>
          <TouchableOpacity onPress={onClose} style={[styles.closeBtn, { backgroundColor: colors.bg }]}>
            <Ionicons name="close" size={20} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.brand} />
            <Text style={[styles.metaText, { color: colors.textMuted }]}>
              Loading mappings &amp; team...
            </Text>
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {/* Step 1: Select Client Mapping */}
            <View style={[styles.stepCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.stepHeader}>
                <View style={styles.stepTitleLeft}>
                  <View style={[styles.stepBadge, { backgroundColor: colors.brand }]}>
                    <Text style={styles.stepBadgeText}>1</Text>
                  </View>
                  <Text style={[styles.stepTitle, { color: colors.textPrimary }]}>
                    Select Client *
                  </Text>
                </View>
                <TouchableOpacity onPress={() => setQuickMappingOpen(true)}>
                  <Text style={[styles.quickLink, { color: colors.brand }]}>+ New Mapping</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                onPress={() => setMappingPickerOpen(true)}
                style={[styles.pickerBtn, { backgroundColor: colors.bg, borderColor: colors.border }]}
              >
                <Ionicons name="business-outline" size={16} color={colors.brand} />
                <Text
                  numberOfLines={1}
                  style={[
                    styles.pickerText,
                    { color: selectedMapping ? colors.textPrimary : colors.textMuted },
                  ]}
                >
                  {selectedMapping
                    ? `${selectedMapping.companyName || selectedMapping.clientId?.businessName || selectedMapping.clientId?.name} (${selectedMapping.mappingCode})`
                    : '-- Select Client Mapping --'}
                </Text>
                <Ionicons name="chevron-down" size={16} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            {/* Step 2: Select Work(s) */}
            <View style={[styles.stepCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.stepHeader}>
                <View style={styles.stepTitleLeft}>
                  <View style={[styles.stepBadge, { backgroundColor: colors.brand }]}>
                    <Text style={styles.stepBadgeText}>2</Text>
                  </View>
                  <Text style={[styles.stepTitle, { color: colors.textPrimary }]}>
                    Select Work(s) *
                  </Text>
                </View>
                {selectedWorkIds.length > 0 && (
                  <View style={styles.stepRightRow}>
                    <View style={[styles.countPill, { backgroundColor: colors.brandSoft }]}>
                      <Text style={[styles.countPillText, { color: colors.brandText }]}>
                        {selectedWorkIds.length} Selected
                      </Text>
                    </View>
                    <TouchableOpacity onPress={() => setSelectedWorkIds([])}>
                      <Text style={[styles.clearText, { color: colors.rose }]}>Clear</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>

              {!selectedMapping ? (
                <Text style={[styles.hintText, { color: colors.textMuted }]}>
                  Select a client mapping above to view linked works and sub-works.
                </Text>
              ) : (
                <WorkTreeSelectList
                  works={selectedClientWorks}
                  selectedIds={selectedWorkIds}
                  onChange={setSelectedWorkIds}
                  emptyMessage="No works linked to this client mapping."
                />
              )}

              {selectedWorkLabels.length > 0 && (
                <View style={styles.chipsWrap}>
                  {selectedWorkLabels.map((item) => (
                    <TouchableOpacity
                      key={item.id}
                      onPress={() =>
                        setSelectedWorkIds((prev) => prev.filter((id) => id !== item.id))
                      }
                      style={[
                        styles.chip,
                        { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder },
                      ]}
                    >
                      <Text numberOfLines={1} style={[styles.chipText, { color: colors.brandText }]}>
                        {item.label}
                        {item.isEntireWork ? ` (All ${item.subCount})` : ''}
                      </Text>
                      <Ionicons name="close" size={12} color={colors.brand} />
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>

            {/* Step 3: Select Employees */}
            <View style={[styles.stepCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.stepHeader}>
                <View style={styles.stepTitleLeft}>
                  <View style={[styles.stepBadge, { backgroundColor: colors.brand }]}>
                    <Text style={styles.stepBadgeText}>3</Text>
                  </View>
                  <Text style={[styles.stepTitle, { color: colors.textPrimary }]}>
                    Select Employees *
                  </Text>
                </View>
                <View style={styles.stepRightRow}>
                  {selectedEmployeeIds.length > 0 && (
                    <View style={[styles.countPill, { backgroundColor: colors.brandSoft }]}>
                      <Text style={[styles.countPillText, { color: colors.brandText }]}>
                        {selectedEmployeeIds.length} Selected
                      </Text>
                    </View>
                  )}
                  <TouchableOpacity onPress={() => setQuickEmployeeOpen(true)}>
                    <Text style={[styles.quickLink, { color: colors.brand }]}>+ New Employee</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={[styles.searchBox, { backgroundColor: colors.bg, borderColor: colors.border }]}>
                <Ionicons name="search" size={15} color={colors.textMuted} />
                <TextInput
                  value={empSearch}
                  onChangeText={setEmpSearch}
                  placeholder="Search employees by name, role, code..."
                  placeholderTextColor={colors.textMuted}
                  style={[styles.searchInput, { color: colors.textPrimary }]}
                />
                {empSearch.length > 0 && (
                  <TouchableOpacity onPress={() => setEmpSearch('')}>
                    <Ionicons name="close-circle" size={15} color={colors.textMuted} />
                  </TouchableOpacity>
                )}
              </View>

              <View style={[styles.empListBox, { borderColor: colors.border, backgroundColor: colors.bg }]}>
                {filteredEmployees.length === 0 ? (
                  <Text style={[styles.hintText, { color: colors.textMuted, padding: 16 }]}>
                    No active employees found.
                  </Text>
                ) : (
                  <ScrollView nestedScrollEnabled style={styles.empScroll}>
                    {filteredEmployees.map((emp: any, idx: number) => {
                      const eid = String(emp._id || emp.id);
                      const checked = selectedEmployeeIds.includes(eid);
                      const sub = [emp.designation, emp.department, emp.employeeCode]
                        .filter(Boolean)
                        .join(' · ');
                      return (
                        <TouchableOpacity
                          key={eid}
                          onPress={() => toggleEmployee(eid)}
                          style={[
                            styles.empRow,
                            idx > 0 && {
                              borderTopWidth: StyleSheet.hairlineWidth,
                              borderTopColor: colors.border,
                            },
                            checked && { backgroundColor: colors.brandSoft },
                          ]}
                        >
                          <Ionicons
                            name={checked ? 'checkbox' : 'square-outline'}
                            size={19}
                            color={checked ? colors.brand : colors.textMuted}
                          />
                          <View style={styles.flex}>
                            <Text numberOfLines={1} style={[styles.empName, { color: colors.textPrimary }]}>
                              {emp.name}
                            </Text>
                            {!!sub && (
                              <Text numberOfLines={1} style={[styles.empSub, { color: colors.textMuted }]}>
                                {sub}
                              </Text>
                            )}
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                )}
              </View>

              {selectedEmployeeObjects.length > 0 && (
                <View style={styles.chipsWrap}>
                  {selectedEmployeeObjects.map((emp: any) => {
                    const eid = String(emp._id || emp.id);
                    return (
                      <TouchableOpacity
                        key={eid}
                        onPress={() => toggleEmployee(eid)}
                        style={[
                          styles.chip,
                          { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder },
                        ]}
                      >
                        <Text numberOfLines={1} style={[styles.chipText, { color: colors.brandText }]}>
                          {emp.name}
                        </Text>
                        <Ionicons name="close" size={12} color={colors.brand} />
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </View>
          </ScrollView>
        )}

        {/* Footer */}
        <View style={[styles.footer, { backgroundColor: colors.card, borderTopColor: colors.border }]}>
          <TouchableOpacity
            onPress={onClose}
            style={[styles.cancelBtn, { borderColor: colors.border, backgroundColor: colors.bg }]}
          >
            <Text style={[styles.cancelText, { color: colors.textSecondary }]}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            disabled={saving || loading}
            onPress={handleRequestSave}
            style={[
              styles.submitBtn,
              { backgroundColor: colors.brand, opacity: saving || loading ? 0.6 : 1 },
            ]}
          >
            <Ionicons name="save-outline" size={16} color="#FFFFFF" />
            <Text style={styles.submitText}>Save Job</Text>
          </TouchableOpacity>
        </View>

        {/* Assign Immediately Confirmation Modal */}
        <Modal
          visible={assignConfirmOpen}
          transparent
          animationType="fade"
          onRequestClose={() => {
            if (!saving) setAssignConfirmOpen(false);
          }}
        >
          <View style={styles.confirmBackdrop}>
            <View style={[styles.confirmCard, { backgroundColor: colors.cardSolid, borderColor: colors.border }]}>
              <View style={styles.confirmHeader}>
                <View style={[styles.confirmIconBox, { backgroundColor: colors.brandSoft }]}>
                  <Ionicons name="person-add" size={18} color={colors.brand} />
                </View>
                <Text style={[styles.confirmTitle, { color: colors.textPrimary }]}>
                  Assign Job Immediately?
                </Text>
              </View>
              <Text style={[styles.confirmDesc, { color: colors.textSecondary }]}>
                Do you want to assign this job to the {selectedEmployeeIds.length} selected{' '}
                {selectedEmployeeIds.length === 1 ? 'employee' : 'employees'} immediately? If you choose
                Save Unassigned, it is saved as a draft you can assign later.
              </Text>
              <View style={styles.confirmBtns}>
                <TouchableOpacity
                  disabled={saving}
                  onPress={() => handleSaveJob(false)}
                  style={[styles.draftBtn, { backgroundColor: colors.bg, borderColor: colors.border }]}
                >
                  <Text style={[styles.draftBtnText, { color: colors.textPrimary }]}>
                    {saving ? 'Saving...' : 'Save Unassigned'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  disabled={saving}
                  onPress={() => handleSaveJob(true)}
                  style={[styles.assignNowBtn, { backgroundColor: '#059669' }]}
                >
                  {saving ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <>
                      <Ionicons name="checkmark" size={15} color="#FFFFFF" />
                      <Text style={styles.assignNowText}>Assign Now</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        <FilterPickerModal
          visible={mappingPickerOpen}
          title="Select Client Work Mapping"
          options={mappingOptions}
          selectedValue={selectedMappingId}
          onSelect={(val) => setSelectedMappingId(val)}
          onClose={() => setMappingPickerOpen(false)}
        />

        <QuickAddMappingModal
          visible={quickMappingOpen}
          onClose={() => setQuickMappingOpen(false)}
          onCreated={async (created) => {
            await loadDeps();
            if (created?._id) {
              setSelectedMappingId(String(created._id));
            }
          }}
        />

        <QuickAddEmployeeModal
          visible={quickEmployeeOpen}
          onClose={() => setQuickEmployeeOpen(false)}
          onCreated={async (created) => {
            await loadDeps();
            const cid = created?._id || created?.id;
            if (cid) {
              setSelectedEmployeeIds((prev) => Array.from(new Set([...prev, String(cid)])));
            }
          }}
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
  title: { fontSize: 16.5, fontWeight: '800' },
  subtitle: { fontSize: 11.5, marginTop: 1 },
  closeBtn: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  metaText: { fontSize: 13 },
  body: { padding: 14, gap: 12, paddingBottom: 30 },
  stepCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 13,
    gap: 10,
  },
  stepHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  stepTitleLeft: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  stepBadge: {
    width: 20,
    height: 20,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBadgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  stepTitle: { fontSize: 13.5, fontWeight: '800' },
  stepRightRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  quickLink: { fontSize: 12, fontWeight: '700' },
  clearText: { fontSize: 11.5, fontWeight: '700' },
  countPill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  countPillText: { fontSize: 10.5, fontWeight: '800' },
  pickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    gap: 8,
  },
  pickerText: { flex: 1, fontSize: 13, fontWeight: '600' },
  hintText: { fontSize: 12, textAlign: 'center', paddingVertical: 8 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    maxWidth: '100%',
  },
  chipText: { fontSize: 11.5, fontWeight: '700', flexShrink: 1 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  searchInput: { flex: 1, fontSize: 12.5, padding: 0 },
  empListBox: { borderRadius: 12, borderWidth: 1, overflow: 'hidden' },
  empScroll: { maxHeight: 200 },
  empRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  empName: { fontSize: 12.5, fontWeight: '700' },
  empSub: { fontSize: 11, marginTop: 1 },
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
  confirmBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  confirmCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  confirmHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  confirmIconBox: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  confirmTitle: { fontSize: 15.5, fontWeight: '800', flex: 1 },
  confirmDesc: { fontSize: 12.5, lineHeight: 18 },
  confirmBtns: { flexDirection: 'row', gap: 9, marginTop: 4 },
  draftBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
  },
  draftBtnText: { fontSize: 12.5, fontWeight: '700' },
  assignNowBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 11,
    borderRadius: 11,
  },
  assignNowText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '700' },
});
