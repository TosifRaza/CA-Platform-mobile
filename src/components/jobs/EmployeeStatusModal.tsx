import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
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
import { getFriendlyErrorMessage } from '../../utils/secureStorage';
import { getJobLiveStatus } from '../../utils/jobStatusHelper';
import { StatusBadge } from '../common/StatusBadge';

const PAUSE_PRESETS = [
  'Waiting for client documents',
  'Waiting for client clarification',
  'Occupied with urgent filing',
  'Portal / technical issue',
];

type ModalMode = 'menu' | 'pause' | 'daily-log' | 'submit';

interface EmployeeStatusModalProps {
  visible: boolean;
  job: any | null;
  myAssignment?: any | null;
  onClose: () => void;
  onUpdated: () => void | Promise<void>;
  onOpenDailyLog?: (job: any) => void;
  onOpenSubmit?: (job: any) => void;
  onOpenMissingDoc?: (job: any) => void;
}

export const EmployeeStatusModal: React.FC<EmployeeStatusModalProps> = ({
  visible,
  job,
  myAssignment,
  onClose,
  onUpdated,
  onOpenDailyLog,
  onOpenSubmit,
  onOpenMissingDoc,
}) => {
  const { isDark, colors } = useTheme();
  const [step, setStep] = useState<ModalMode>('menu');
  const [saving, setSaving] = useState(false);

  const [pauseReason, setPauseReason] = useState('');
  const [dailyStatus, setDailyStatus] = useState<'Worked' | 'Did Not Start' | 'Blocked' | 'Completed'>('Worked');
  const [dailySummary, setDailySummary] = useState('');
  const [dailyHours, setDailyHours] = useState('');

  const [submissionScope, setSubmissionScope] = useState<'My Part' | 'Full Job'>('Full Job');
  const [submissionRemarks, setSubmissionRemarks] = useState('');

  useEffect(() => {
    if (!visible || !job) return;
    setStep('menu');
    setSaving(false);
    setPauseReason(job.workPushReason || '');
    const existingLog = job.myTodayLog;
    setDailyStatus(existingLog?.workStatus || 'Worked');
    setDailySummary(existingLog?.summary || '');
    setDailyHours(existingLog?.hoursSpent != null ? String(existingLog.hoursSpent) : '');

    const activeWorkTeam = Array.isArray(job.employeeAssignments)
      ? job.employeeAssignments.filter(
          (a: any) => a.isActive !== false && a.assignmentType !== 'Doc Only'
        )
      : [];
    const isTeamJob =
      activeWorkTeam.length > 1 ||
      (Array.isArray(job.employeeIds) && job.employeeIds.length > 1);
    setSubmissionScope(isTeamJob ? 'My Part' : 'Full Job');
    setSubmissionRemarks('');
  }, [visible, job]);

  if (!job) return null;

  const clientName =
    job.companyName || job.clientId?.businessName || job.clientId?.name || 'Client';
  const live = getJobLiveStatus(job);
  const assign = myAssignment || job.myAssignment;
  const workStatus = assign?.workStatus || 'Not Started';
  const isPaused = job.status === 'Paused' || job.isWorkPushed || workStatus === 'Paused';
  const isInProgress = !isPaused && (workStatus === 'In Progress' || job.status === 'In Progress');

  const handleStartOrResume = async () => {
    try {
      setSaving(true);
      if (isPaused) {
        const res = await api.patch(`/jobs/${job._id}/work-push`, { isWorkPushed: false });
        Alert.alert('Work Resumed', res.data?.message || 'Status updated to In Progress and Admin notified.');
      } else {
        const res = await api.patch(`/jobs/${job._id}/start`, {});
        Alert.alert('Work Started', res.data?.message || 'Job marked as In Progress and Admin notified.');
      }
      await onUpdated();
      onClose();
    } catch (err: any) {
      Alert.alert('Update Failed', getFriendlyErrorMessage(err, 'Could not update work status'));
    } finally {
      setSaving(false);
    }
  };

  const handlePauseConfirm = async () => {
    if (pauseReason.trim().length < 3) {
      Alert.alert('Reason Required', 'Please select or enter a short reason (min 3 characters).');
      return;
    }
    try {
      setSaving(true);
      const res = await api.patch(`/jobs/${job._id}/work-push`, {
        isWorkPushed: true,
        workPushReason: pauseReason.trim(),
      });
      Alert.alert('Job Paused', res.data?.message || 'Job paused and Admin notified.');
      await onUpdated();
      onClose();
    } catch (err: any) {
      Alert.alert('Pause Failed', getFriendlyErrorMessage(err, 'Could not pause job'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDailyLog = async () => {
    if (dailyStatus === 'Worked' && dailySummary.trim().length < 2) {
      Alert.alert('Summary Required', 'Please describe what you worked on today.');
      return;
    }
    try {
      setSaving(true);
      const todayKey = new Date().toISOString().slice(0, 10);
      const parsedHours = dailyHours.trim() ? Number(dailyHours) : null;
      const res = await api.post(`/jobs/${job._id}/daily-log`, {
        logDate: todayKey,
        workStatus: dailyStatus,
        summary: dailySummary.trim(),
        hoursSpent: parsedHours !== null && !Number.isNaN(parsedHours) ? parsedHours : null,
      });
      Alert.alert('Saved', res.data?.message || 'Daily work log saved and synced with Admin.');
      await onUpdated();
      onClose();
    } catch (err: any) {
      Alert.alert('Save Failed', getFriendlyErrorMessage(err, 'Could not save daily log'));
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitCompletion = async () => {
    try {
      setSaving(true);
      const res = await api.patch(`/jobs/${job._id}/submit-completion`, {
        submissionScope,
        submissionRemarks: submissionRemarks.trim() || undefined,
      });
      Alert.alert('Submitted', res.data?.message || `Job ${job.jobCode} submitted for CA review.`);
      await onUpdated();
      onClose();
    } catch (err: any) {
      Alert.alert('Submit Failed', getFriendlyErrorMessage(err, 'Could not submit job'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (!saving) onClose();
      }}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: isDark ? colors.cardSolid : '#FFFFFF',
              borderColor: colors.border,
            },
          ]}
        >
          {/* Sheet Header */}
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <View style={styles.headerTextWrap}>
              <View style={styles.titleRow}>
                <Text numberOfLines={1} style={[styles.title, { color: colors.textPrimary }]}>
                  {step === 'menu'
                    ? 'Update Work Status'
                    : step === 'pause'
                    ? 'Pause / Put On Hold'
                    : step === 'daily-log'
                    ? 'Daily Work Update'
                    : 'Submit for CA Review'}
                </Text>
                <StatusBadge label={live.label} tone={live.tone} showDot compact />
              </View>
              <Text numberOfLines={1} style={[styles.sub, { color: colors.textMuted }]}>
                {job.jobCode} · {clientName}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                if (saving) return;
                if (step !== 'menu') setStep('menu');
                else onClose();
              }}
              hitSlop={8}
              style={[styles.closeBtn, { backgroundColor: colors.bg, borderColor: colors.border }]}
            >
              <Ionicons
                name={step !== 'menu' ? 'arrow-back' : 'close'}
                size={18}
                color={colors.textSecondary}
              />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {step === 'menu' && (
              <View style={styles.menuList}>
                {/* 1. Start / Resume Work */}
                <TouchableOpacity
                  activeOpacity={0.75}
                  disabled={saving || isInProgress}
                  onPress={handleStartOrResume}
                  style={[
                    styles.optionRow,
                    {
                      backgroundColor: isInProgress ? colors.brandSoft : colors.bg,
                      borderColor: isInProgress ? colors.brandBorder : colors.border,
                    },
                  ]}
                >
                  <View style={[styles.optionIcon, { backgroundColor: colors.brandSoft }]}>
                    <Ionicons
                      name={isInProgress ? 'checkmark-circle' : 'play'}
                      size={18}
                      color={colors.brand}
                    />
                  </View>
                  <View style={styles.optionInfo}>
                    <Text style={[styles.optionTitle, { color: colors.textPrimary }]}>
                      {isInProgress
                        ? 'Currently In Progress'
                        : isPaused
                        ? 'Resume Work (In Progress)'
                        : 'Start Work (In Progress)'}
                    </Text>
                    <Text style={[styles.optionSub, { color: colors.textMuted }]}>
                      {isInProgress
                        ? 'Admin sees you actively working on this job'
                        : 'Updates status to In Progress & notifies CA Admin'}
                    </Text>
                  </View>
                  {saving ? (
                    <ActivityIndicator size="small" color={colors.brand} />
                  ) : isInProgress ? (
                    <StatusBadge label="Active" tone="blue" compact />
                  ) : (
                    <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                  )}
                </TouchableOpacity>

                {/* 2. Pause / Put On Hold */}
                <TouchableOpacity
                  activeOpacity={0.75}
                  disabled={saving}
                  onPress={() => setStep('pause')}
                  style={[
                    styles.optionRow,
                    {
                      backgroundColor: isPaused ? colors.amberBg : colors.bg,
                      borderColor: isPaused ? colors.amberBorder : colors.border,
                    },
                  ]}
                >
                  <View style={[styles.optionIcon, { backgroundColor: colors.amberBg }]}>
                    <Ionicons name="pause-circle-outline" size={19} color={colors.amber} />
                  </View>
                  <View style={styles.optionInfo}>
                    <Text style={[styles.optionTitle, { color: colors.textPrimary }]}>
                      {isPaused ? 'Update Pause Reason' : 'Pause / Put On Hold'}
                    </Text>
                    <Text style={[styles.optionSub, { color: colors.textMuted }]}>
                      Alert Admin with a reason if waiting on docs or blocked
                    </Text>
                  </View>
                  {isPaused ? (
                    <StatusBadge label="Paused" tone="amber" compact />
                  ) : (
                    <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                  )}
                </TouchableOpacity>

                {/* 3. Log Daily Work Update */}
                <TouchableOpacity
                  activeOpacity={0.75}
                  disabled={saving}
                  onPress={() => {
                    if (onOpenDailyLog) {
                      onClose();
                      onOpenDailyLog(job);
                    } else {
                      setStep('daily-log');
                    }
                  }}
                  style={[styles.optionRow, { backgroundColor: colors.bg, borderColor: colors.border }]}
                >
                  <View style={[styles.optionIcon, { backgroundColor: colors.indigoBg }]}>
                    <Ionicons name="pulse-outline" size={18} color={colors.indigo} />
                  </View>
                  <View style={styles.optionInfo}>
                    <Text style={[styles.optionTitle, { color: colors.textPrimary }]}>
                      Log Daily Work Update
                    </Text>
                    <Text style={[styles.optionSub, { color: colors.textMuted }]}>
                      Record Worked / Blocked / Hours for Admin tracker
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                </TouchableOpacity>

                {/* 4. Submit for CA Approval */}
                <TouchableOpacity
                  activeOpacity={0.75}
                  disabled={saving}
                  onPress={() => {
                    if (onOpenSubmit) {
                      onClose();
                      onOpenSubmit(job);
                    } else {
                      setStep('submit');
                    }
                  }}
                  style={[styles.optionRow, { backgroundColor: colors.bg, borderColor: colors.border }]}
                >
                  <View style={[styles.optionIcon, { backgroundColor: colors.emeraldBg }]}>
                    <Ionicons name="checkmark-done-outline" size={18} color={colors.emerald} />
                  </View>
                  <View style={styles.optionInfo}>
                    <Text style={[styles.optionTitle, { color: colors.textPrimary }]}>
                      Submit for CA Approval
                    </Text>
                    <Text style={[styles.optionSub, { color: colors.textMuted }]}>
                      Mark your part / full job done for Admin final review
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                </TouchableOpacity>

                {/* 5. Report Missing Document (optional) */}
                {onOpenMissingDoc && (
                  <TouchableOpacity
                    activeOpacity={0.75}
                    disabled={saving}
                    onPress={() => {
                      onClose();
                      onOpenMissingDoc(job);
                    }}
                    style={[styles.optionRow, { backgroundColor: colors.bg, borderColor: colors.border }]}
                  >
                    <View style={[styles.optionIcon, { backgroundColor: colors.roseBg }]}>
                      <Ionicons name="document-attach-outline" size={18} color={colors.rose} />
                    </View>
                    <View style={styles.optionInfo}>
                      <Text style={[styles.optionTitle, { color: colors.textPrimary }]}>
                        Request Missing Document
                      </Text>
                      <Text style={[styles.optionSub, { color: colors.textMuted }]}>
                        Flag missing client documents to CA Admin
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                  </TouchableOpacity>
                )}
              </View>
            )}

            {step === 'pause' && (
              <View style={styles.formGap}>
                <Text style={[styles.fieldLabel, { color: colors.textPrimary }]}>
                  Reason for pausing (sent to CA Admin) *
                </Text>
                <View style={styles.chipsWrap}>
                  {PAUSE_PRESETS.map((preset) => {
                    const selected = pauseReason === preset;
                    return (
                      <TouchableOpacity
                        key={preset}
                        onPress={() => setPauseReason(preset)}
                        style={[
                          styles.presetChip,
                          {
                            backgroundColor: selected ? colors.amberBg : colors.bg,
                            borderColor: selected ? colors.amberBorder : colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.presetText,
                            { color: selected ? colors.amber : colors.textSecondary },
                          ]}
                        >
                          {preset}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <TextInput
                  value={pauseReason}
                  onChangeText={setPauseReason}
                  multiline
                  numberOfLines={3}
                  textAlignVertical="top"
                  placeholder="Enter exact reason for holding this job..."
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.textarea,
                    { backgroundColor: colors.bg, borderColor: colors.border, color: colors.textPrimary },
                  ]}
                />
                <View style={styles.formBtns}>
                  <TouchableOpacity
                    onPress={() => setStep('menu')}
                    disabled={saving}
                    style={[styles.cancelBtn, { borderColor: colors.border, backgroundColor: colors.bg }]}
                  >
                    <Text style={[styles.cancelText, { color: colors.textSecondary }]}>Back</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={handlePauseConfirm}
                    disabled={saving}
                    style={[styles.primaryBtn, { backgroundColor: '#D97706', opacity: saving ? 0.6 : 1 }]}
                  >
                    {saving ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.primaryBtnText}>Pause &amp; Notify Admin</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {step === 'daily-log' && (
              <View style={styles.formGap}>
                <Text style={[styles.fieldLabel, { color: colors.textPrimary }]}>Work Status *</Text>
                <View style={styles.chipsWrap}>
                  {(['Worked', 'Did Not Start', 'Blocked', 'Completed'] as const).map((st) => {
                    const active = dailyStatus === st;
                    return (
                      <TouchableOpacity
                        key={st}
                        onPress={() => setDailyStatus(st)}
                        style={[
                          styles.statusPill,
                          {
                            backgroundColor: active ? colors.brand : colors.bg,
                            borderColor: active ? colors.brand : colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusPillText,
                            { color: active ? '#FFFFFF' : colors.textPrimary },
                          ]}
                        >
                          {st}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <Text style={[styles.fieldLabel, { color: colors.textPrimary }]}>
                  Summary {dailyStatus === 'Worked' ? '*' : '(Optional)'}
                </Text>
                <TextInput
                  value={dailySummary}
                  onChangeText={setDailySummary}
                  multiline
                  numberOfLines={3}
                  textAlignVertical="top"
                  placeholder="Describe work done or blocker..."
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.textarea,
                    { backgroundColor: colors.bg, borderColor: colors.border, color: colors.textPrimary },
                  ]}
                />
                <Text style={[styles.fieldLabel, { color: colors.textPrimary }]}>
                  Hours Spent (Optional)
                </Text>
                <TextInput
                  value={dailyHours}
                  onChangeText={setDailyHours}
                  keyboardType="decimal-pad"
                  placeholder="e.g. 2.5"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    { backgroundColor: colors.bg, borderColor: colors.border, color: colors.textPrimary },
                  ]}
                />
                <View style={styles.formBtns}>
                  <TouchableOpacity
                    onPress={() => setStep('menu')}
                    disabled={saving}
                    style={[styles.cancelBtn, { borderColor: colors.border, backgroundColor: colors.bg }]}
                  >
                    <Text style={[styles.cancelText, { color: colors.textSecondary }]}>Back</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={handleSaveDailyLog}
                    disabled={saving}
                    style={[styles.primaryBtn, { backgroundColor: colors.brand, opacity: saving ? 0.6 : 1 }]}
                  >
                    {saving ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.primaryBtnText}>Save Daily Log</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {step === 'submit' && (
              <View style={styles.formGap}>
                <Text style={[styles.fieldLabel, { color: colors.textPrimary }]}>
                  Submission Scope
                </Text>
                <View style={styles.chipsWrap}>
                  {(['Full Job', 'My Part'] as const).map((sc) => {
                    const active = submissionScope === sc;
                    return (
                      <TouchableOpacity
                        key={sc}
                        onPress={() => setSubmissionScope(sc)}
                        style={[
                          styles.statusPill,
                          {
                            backgroundColor: active ? colors.brand : colors.bg,
                            borderColor: active ? colors.brand : colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusPillText,
                            { color: active ? '#FFFFFF' : colors.textPrimary },
                          ]}
                        >
                          {sc}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <Text style={[styles.fieldLabel, { color: colors.textPrimary }]}>
                  Remarks for CA Admin (Optional)
                </Text>
                <TextInput
                  value={submissionRemarks}
                  onChangeText={setSubmissionRemarks}
                  multiline
                  numberOfLines={3}
                  textAlignVertical="top"
                  placeholder="Summary or filing notes for CA Admin..."
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.textarea,
                    { backgroundColor: colors.bg, borderColor: colors.border, color: colors.textPrimary },
                  ]}
                />
                <View style={styles.formBtns}>
                  <TouchableOpacity
                    onPress={() => setStep('menu')}
                    disabled={saving}
                    style={[styles.cancelBtn, { borderColor: colors.border, backgroundColor: colors.bg }]}
                  >
                    <Text style={[styles.cancelText, { color: colors.textSecondary }]}>Back</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={handleSubmitCompletion}
                    disabled={saving}
                    style={[styles.primaryBtn, { backgroundColor: '#059669', opacity: saving ? 0.6 : 1 }]}
                  >
                    {saving ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.primaryBtnText}>Submit for Review</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.52)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    maxHeight: '85%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  headerTextWrap: { flex: 1, gap: 3 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  title: { fontSize: 16, fontWeight: '800' },
  sub: { fontSize: 12, fontWeight: '500' },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { padding: 16, paddingBottom: 28 },
  menuList: { gap: 10 },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 13,
    borderWidth: 1,
  },
  optionIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionInfo: { flex: 1, gap: 2 },
  optionTitle: { fontSize: 13.5, fontWeight: '700' },
  optionSub: { fontSize: 11.5, lineHeight: 16 },
  formGap: { gap: 11 },
  fieldLabel: { fontSize: 12.5, fontWeight: '700' },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  presetText: { fontSize: 11.5, fontWeight: '600' },
  statusPill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  statusPillText: { fontSize: 12, fontWeight: '700' },
  input: {
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
  },
  textarea: {
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    minHeight: 84,
  },
  formBtns: { flexDirection: 'row', gap: 10, marginTop: 4 },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
  },
  cancelText: { fontSize: 12.5, fontWeight: '700' },
  primaryBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
});
