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
import { getEmployeeLiveStatus } from '../../utils/jobStatusHelper';
import { FilterPickerModal, PickerOption } from '../common/FilterPickerModal';
import { StatusBadge } from '../common/StatusBadge';

interface TransferJobModalProps {
  visible: boolean;
  onClose: () => void;
  job: any | null;
  employees: EmployeeItem[];
  mode: 'admin' | 'employee';
  currentEmployeeId?: string | null;
  defaultFromEmployeeId?: string;
  onTransferred: () => void | Promise<void>;
}

const ENTIRE_JOB_SENTINEL = '__ALL__';

const getEmpId = (emp: any): string => {
  if (!emp) return '';
  if (typeof emp === 'string') return emp;
  return String(emp._id || emp.id || '');
};

export const TransferJobModal: React.FC<TransferJobModalProps> = ({
  visible,
  onClose,
  job,
  employees,
  mode,
  currentEmployeeId,
  defaultFromEmployeeId,
  onTransferred,
}) => {
  const { colors } = useTheme();
  const [fromEmployeeId, setFromEmployeeId] = useState('');
  const [toEmployeeId, setToEmployeeId] = useState('');
  const [transferType, setTransferType] = useState<'Complete' | 'Partial'>('Complete');
  const [selectedWorkIds, setSelectedWorkIds] = useState<string[]>([]);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [fromPickerOpen, setFromPickerOpen] = useState(false);
  const [toPickerOpen, setToPickerOpen] = useState(false);

  const jobWorks: any[] = useMemo(() => {
    if (!job) return [];
    if (Array.isArray(job.works) && job.works.length > 0) return job.works;
    if (job.workMasterId && typeof job.workMasterId === 'object') return [job.workMasterId];
    return [];
  }, [job]);

  const allJobWorkIds: string[] = useMemo(
    () => jobWorks.map((w: any) => String(w._id || w.id)).filter(Boolean),
    [jobWorks]
  );

  const assignmentList: any[] = useMemo(() => {
    if (!job || !Array.isArray(job.employeeAssignments)) return [];
    return job.employeeAssignments;
  }, [job]);

  const assignmentByEmpId = useMemo(() => {
    const map = new Map<string, any>();
    for (const a of assignmentList) {
      const eid = getEmpId(a.employeeId);
      if (!eid) continue;
      const prev = map.get(eid);
      if (!prev || (a.isActive !== false && prev.isActive === false)) {
        map.set(eid, a);
      }
    }
    return map;
  }, [assignmentList]);

  const assignedEmployees: any[] = useMemo(() => {
    if (!job) return [];
    const seen = new Set<string>();
    const list: any[] = [];
    const pushEmp = (emp: any) => {
      const eid = getEmpId(emp);
      if (!eid || seen.has(eid)) return;
      const rec = assignmentByEmpId.get(eid);
      if (rec?.assignmentType === 'Doc Only') return;
      seen.add(eid);
      if (typeof emp === 'object' && emp.name) {
        list.push(emp);
      } else {
        const found = employees.find((e) => getEmpId(e) === eid);
        list.push(found || { _id: eid, name: 'Employee' });
      }
    };

    if (Array.isArray(job.employees) && job.employees.length > 0) {
      job.employees.forEach(pushEmp);
    } else if (Array.isArray(job.employeeIds) && job.employeeIds.length > 0) {
      job.employeeIds.forEach(pushEmp);
    } else if (job.employeeId) {
      pushEmp(job.employeeId);
    }

    for (const a of assignmentList) {
      if (a.isActive !== false && a.employeeId) {
        pushEmp(a.employeeId);
      }
    }
    return list;
  }, [job, employees, assignmentList]);

  const canTransferEntireJob = mode === 'admin' && assignedEmployees.length > 1;
  const isEntireJobTransfer =
    canTransferEntireJob &&
    transferType === 'Complete' &&
    fromEmployeeId === ENTIRE_JOB_SENTINEL;

  const currentlyAssignedIds = useMemo(
    () => new Set(assignedEmployees.map((e) => getEmpId(e))),
    [assignedEmployees]
  );

  const rejectedEmployeeIds = useMemo(() => {
    const set = new Set<string>();
    for (const a of assignmentList) {
      if (a.acceptanceStatus === 'Rejected') {
        const eid = getEmpId(a.employeeId);
        if (eid) set.add(eid);
      }
    }
    return set;
  }, [assignmentList]);

  const eligibleTargetEmployees = useMemo(() => {
    return employees.filter((emp) => {
      const eid = getEmpId(emp);
      if (!eid) return false;
      if (eid === String(fromEmployeeId)) return false;
      if (currentlyAssignedIds.has(eid)) return false;
      if (rejectedEmployeeIds.has(eid)) return false;
      return true;
    });
  }, [employees, fromEmployeeId, currentlyAssignedIds, rejectedEmployeeIds]);

  const isFromEmployeeRejected = Boolean(
    fromEmployeeId &&
      fromEmployeeId !== ENTIRE_JOB_SENTINEL &&
      assignmentByEmpId.get(String(fromEmployeeId))?.acceptanceStatus === 'Rejected'
  );

  useEffect(() => {
    if (!visible || !job) return;
    let initialFrom = '';
    if (mode === 'employee' && currentEmployeeId) {
      initialFrom = String(currentEmployeeId);
    } else if (defaultFromEmployeeId) {
      initialFrom = String(defaultFromEmployeeId);
    } else if (mode === 'admin' && assignedEmployees.length > 1) {
      initialFrom = ENTIRE_JOB_SENTINEL;
    } else if (assignedEmployees.length > 0) {
      initialFrom = getEmpId(assignedEmployees[0]);
    }
    setFromEmployeeId(initialFrom);
    setToEmployeeId('');
    setTransferType('Complete');
    setReason('');
  }, [visible, job, mode, currentEmployeeId, defaultFromEmployeeId, assignedEmployees]);

  useEffect(() => {
    if (!visible || !job) return;
    if (allJobWorkIds.length === 0) {
      setSelectedWorkIds([]);
      return;
    }
    if (fromEmployeeId === ENTIRE_JOB_SENTINEL || !fromEmployeeId) {
      setSelectedWorkIds(allJobWorkIds);
      return;
    }
    const rec = assignmentByEmpId.get(String(fromEmployeeId));
    const empWorks: string[] = Array.isArray(rec?.assignedWorkIds)
      ? rec.assignedWorkIds.map(String).filter((wid: string) => allJobWorkIds.includes(wid))
      : [];
    setSelectedWorkIds(empWorks.length > 0 ? empWorks : allJobWorkIds);
  }, [visible, job, fromEmployeeId, allJobWorkIds, assignmentByEmpId]);

  useEffect(() => {
    if (transferType === 'Partial' && fromEmployeeId === ENTIRE_JOB_SENTINEL) {
      const firstActive = assignedEmployees.find(
        (e) => assignmentByEmpId.get(getEmpId(e))?.acceptanceStatus !== 'Rejected'
      );
      setFromEmployeeId(firstActive ? getEmpId(firstActive) : getEmpId(assignedEmployees[0]));
    }
  }, [transferType, fromEmployeeId, assignedEmployees, assignmentByEmpId]);

  useEffect(() => {
    if (isFromEmployeeRejected && transferType === 'Partial') {
      setTransferType('Complete');
    }
  }, [isFromEmployeeRejected, transferType]);

  useEffect(() => {
    if (toEmployeeId && !eligibleTargetEmployees.some((e) => getEmpId(e) === String(toEmployeeId))) {
      setToEmployeeId('');
    }
  }, [toEmployeeId, eligibleTargetEmployees]);

  if (!job) return null;

  const clientLabel =
    job.companyName || job.clientId?.businessName || job.clientId?.name || 'Client';
  const worksLabel =
    jobWorks.length > 0
      ? jobWorks.map((w: any) => w?.workName).filter(Boolean).join(', ')
      : job.jobTitle || '';

  const fromEmpObj =
    fromEmployeeId && fromEmployeeId !== ENTIRE_JOB_SENTINEL
      ? assignedEmployees.find((e) => getEmpId(e) === String(fromEmployeeId)) ||
        employees.find((e) => getEmpId(e) === String(fromEmployeeId))
      : null;
  const toEmpObj = eligibleTargetEmployees.find((e) => getEmpId(e) === String(toEmployeeId));

  const fromOptions: PickerOption[] = [
    ...(canTransferEntireJob && transferType === 'Complete'
      ? [
          {
            value: ENTIRE_JOB_SENTINEL,
            label: `Entire Job - Replace All (${assignedEmployees.length})`,
            subtitle: `Replaces ${assignedEmployees.map((e) => e.name).join(', ')}`,
          },
        ]
      : []),
    ...assignedEmployees.map((emp) => {
      const eid = getEmpId(emp);
      const live = getEmployeeLiveStatus(assignmentByEmpId.get(eid), true);
      return {
        value: eid,
        label: emp.name,
        subtitle: [emp.designation, live.label].filter(Boolean).join(' · '),
      };
    }),
  ];

  const toOptions: PickerOption[] = eligibleTargetEmployees.map((emp) => ({
    value: getEmpId(emp),
    label: emp.name,
    subtitle: [emp.designation, emp.department].filter(Boolean).join(' · '),
  }));

  const toggleWorkChip = (wid: string) => {
    setSelectedWorkIds((prev) => {
      if (prev.includes(wid)) {
        if (prev.length === 1) {
          Alert.alert('Work Required', 'At least one work must be selected for transfer.');
          return prev;
        }
        return prev.filter((id) => id !== wid);
      }
      return [...prev, wid];
    });
  };

  const handleSubmit = async () => {
    if (!toEmployeeId) {
      Alert.alert('Select Target', 'Please select a target employee.');
      setToPickerOpen(true);
      return;
    }
    if (reason.trim().length < 3) {
      Alert.alert('Reason Required', 'Please enter a brief reason (at least 3 characters).');
      return;
    }

    try {
      setSubmitting(true);
      const res = await api.post(`/jobs/${job._id || job.jobId}/switch-employee`, {
        fromEmployeeId: isEntireJobTransfer ? undefined : fromEmployeeId || undefined,
        toEmployeeId,
        transferType,
        transferScope: isEntireJobTransfer ? 'all' : 'single',
        workMasterIds:
          jobWorks.length > 1 && selectedWorkIds.length > 0 ? selectedWorkIds : undefined,
        reason: reason.trim(),
      });
      Alert.alert('Success', res.data?.message || 'Job transferred successfully.');
      onClose();
      await onTransferred();
    } catch (err: any) {
      Alert.alert('Transfer Failed', err?.response?.data?.message || 'Failed to transfer job');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <View style={[styles.header, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
          <View style={styles.headerLeft}>
            <View style={[styles.iconBox, { backgroundColor: colors.amberBg }]}>
              <Ionicons name="repeat" size={18} color={colors.amber} />
            </View>
            <View style={styles.flex}>
              <Text style={[styles.title, { color: colors.textPrimary }]}>
                Transfer Job · {job.jobCode}
              </Text>
              <Text numberOfLines={1} style={[styles.sub, { color: colors.textMuted }]}>
                {clientLabel}
              </Text>
            </View>
          </View>
          <TouchableOpacity onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={24} color={colors.textMuted} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {/* Context Card */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.clientName, { color: colors.textPrimary }]}>{clientLabel}</Text>
            {!!worksLabel && (
              <Text style={[styles.worksLabel, { color: colors.textMuted }]}>{worksLabel}</Text>
            )}
            {assignedEmployees.length > 0 && (
              <View style={styles.teamChips}>
                {assignedEmployees.map((emp) => {
                  const eid = getEmpId(emp);
                  const live = getEmployeeLiveStatus(assignmentByEmpId.get(eid), true);
                  return (
                    <StatusBadge
                      key={eid}
                      label={`${emp.name} · ${live.shortLabel}`}
                      tone={live.tone}
                      showDot
                      compact
                    />
                  );
                })}
              </View>
            )}
          </View>

          {/* Transfer Mode */}
          <View style={styles.section}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>Transfer Mode *</Text>
            <View style={styles.modeGrid}>
              <TouchableOpacity
                onPress={() => setTransferType('Complete')}
                style={[
                  styles.modeCard,
                  {
                    backgroundColor: transferType === 'Complete' ? colors.amberBg : colors.card,
                    borderColor: transferType === 'Complete' ? colors.amber : colors.border,
                  },
                ]}
              >
                <Text style={[styles.modeTitle, { color: colors.textPrimary }]}>
                  Complete Transfer
                </Text>
                <Text style={[styles.modeDesc, { color: colors.textSecondary }]}>
                  Full handover. Replaces selected employee(s) and revokes access.
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                disabled={isFromEmployeeRejected}
                onPress={() => setTransferType('Partial')}
                style={[
                  styles.modeCard,
                  {
                    opacity: isFromEmployeeRejected ? 0.5 : 1,
                    backgroundColor: transferType === 'Partial' ? colors.brandSoft : colors.card,
                    borderColor: transferType === 'Partial' ? colors.brand : colors.border,
                  },
                ]}
              >
                <Text style={[styles.modeTitle, { color: colors.textPrimary }]}>
                  Partial Transfer
                </Text>
                <Text style={[styles.modeDesc, { color: colors.textSecondary }]}>
                  Shared work. Current team stays active alongside colleague.
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* From Employee */}
          {mode === 'admin' && assignedEmployees.length > 0 && (
            <View style={styles.section}>
              <Text style={[styles.label, { color: colors.textPrimary }]}>
                {transferType === 'Complete' && assignedEmployees.length > 1
                  ? 'Hand Over From *'
                  : 'From Employee *'}
              </Text>
              <TouchableOpacity
                onPress={() => setFromPickerOpen(true)}
                style={[styles.selectBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <Text numberOfLines={1} style={[styles.selectText, { color: colors.textPrimary }]}>
                  {isEntireJobTransfer
                    ? `Entire Job - Replace All (${assignedEmployees.length})`
                    : fromEmpObj?.name || 'Select From Employee'}
                </Text>
                <Ionicons name="chevron-down" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
          )}

          {/* Target Employee */}
          <View style={styles.section}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>
              {transferType === 'Partial' ? 'Share / Co-Assign To *' : 'Transfer To Employee *'}
            </Text>
            {eligibleTargetEmployees.length === 0 ? (
              <View style={[styles.warningBox, { backgroundColor: colors.amberBg, borderColor: colors.amberBorder }]}>
                <Text style={[styles.warningText, { color: colors.amber }]}>
                  No other eligible employees available (all others are already assigned or previously rejected this job).
                </Text>
              </View>
            ) : (
              <TouchableOpacity
                onPress={() => setToPickerOpen(true)}
                style={[styles.selectBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.selectText,
                    { color: toEmpObj ? colors.textPrimary : colors.textMuted },
                  ]}
                >
                  {toEmpObj
                    ? `${toEmpObj.name}${toEmpObj.designation ? ` (${toEmpObj.designation})` : ''}`
                    : `Select Target Employee (${eligibleTargetEmployees.length} available)`}
                </Text>
                <Ionicons name="chevron-down" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            )}
          </View>

          {/* Multi-Work Selector */}
          {jobWorks.length > 1 && (
            <View style={styles.section}>
              <Text style={[styles.label, { color: colors.textPrimary }]}>
                Works Assigned to Target ({selectedWorkIds.length}/{jobWorks.length})
              </Text>
              <View style={styles.workChips}>
                {jobWorks.map((w: any) => {
                  const wid = String(w._id || w.id);
                  const active = selectedWorkIds.includes(wid);
                  return (
                    <TouchableOpacity
                      key={wid}
                      onPress={() => toggleWorkChip(wid)}
                      style={[
                        styles.workChip,
                        {
                          backgroundColor: active ? colors.brand : colors.card,
                          borderColor: active ? colors.brand : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.workChipText,
                          { color: active ? '#FFFFFF' : colors.textSecondary },
                        ]}
                      >
                        {active ? '✓ ' : ''}
                        {w.workName}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          {/* Reason */}
          <View style={styles.section}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>
              Reason / Handover Notes *
            </Text>
            <TextInput
              value={reason}
              onChangeText={setReason}
              multiline
              numberOfLines={3}
              placeholder={
                transferType === 'Partial'
                  ? 'e.g. Need help with GST reconciliation'
                  : 'e.g. Workload rebalancing / employee on leave'
              }
              placeholderTextColor={colors.textMuted}
              style={[
                styles.textarea,
                { backgroundColor: colors.card, borderColor: colors.border, color: colors.textPrimary },
              ]}
            />
          </View>
        </ScrollView>

        <View style={[styles.footer, { backgroundColor: colors.card, borderTopColor: colors.border }]}>
          <TouchableOpacity
            onPress={onClose}
            style={[styles.cancelBtn, { borderColor: colors.border }]}
          >
            <Text style={[styles.cancelText, { color: colors.textSecondary }]}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleSubmit}
            disabled={submitting || eligibleTargetEmployees.length === 0}
            style={[
              styles.submitBtn,
              {
                backgroundColor: transferType === 'Partial' ? colors.brand : '#D97706',
                opacity: submitting || eligibleTargetEmployees.length === 0 ? 0.55 : 1,
              },
            ]}
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.submitText}>
                {transferType === 'Partial' ? 'Confirm Partial Transfer' : 'Confirm Transfer'}
              </Text>
            )}
          </TouchableOpacity>
        </View>

        <FilterPickerModal
          visible={fromPickerOpen}
          title="Hand Over From"
          options={fromOptions}
          selectedValue={fromEmployeeId}
          onSelect={setFromEmployeeId}
          onClose={() => setFromPickerOpen(false)}
          searchPlaceholder="Search assigned employee..."
        />

        <FilterPickerModal
          visible={toPickerOpen}
          title="Select Target Employee"
          options={toOptions}
          selectedValue={toEmployeeId}
          onSelect={setToEmployeeId}
          onClose={() => setToPickerOpen(false)}
          searchPlaceholder="Search employee name or role..."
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
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    gap: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 15.5, fontWeight: '800' },
  sub: { fontSize: 12, marginTop: 1 },
  body: { padding: 16, gap: 16 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 6,
  },
  clientName: { fontSize: 15, fontWeight: '700' },
  worksLabel: { fontSize: 12.5 },
  teamChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  section: { gap: 8 },
  label: { fontSize: 13, fontWeight: '700' },
  modeGrid: { flexDirection: 'row', gap: 10 },
  modeCard: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 12,
    gap: 5,
  },
  modeTitle: { fontSize: 13, fontWeight: '700' },
  modeDesc: { fontSize: 11.5, lineHeight: 16 },
  selectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  selectText: { flex: 1, fontSize: 13.5, fontWeight: '600', marginRight: 8 },
  warningBox: { borderWidth: 1, borderRadius: 12, padding: 12 },
  warningText: { fontSize: 12, fontWeight: '600', lineHeight: 17 },
  workChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  workChip: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 10, borderWidth: 1 },
  workChipText: { fontSize: 12, fontWeight: '700' },
  textarea: {
    borderWidth: 1,
    borderRadius: 13,
    padding: 12,
    fontSize: 13.5,
    minHeight: 84,
    textAlignVertical: 'top',
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    padding: 16,
    borderTopWidth: 1,
  },
  cancelBtn: {
    paddingHorizontal: 18,
    paddingVertical: 13,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: { fontSize: 13.5, fontWeight: '700' },
  submitBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '700' },
});
