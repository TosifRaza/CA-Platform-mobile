import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { EmployeeItem } from '../types';
import { getFriendlyErrorMessage } from '../utils/secureStorage';
import { formatDate } from '../utils/fileHelper';
import { getJobWorks, getPrimaryDueDate } from '../utils/jobHelpers';
import { getJobLiveStatus } from '../utils/jobStatusHelper';
import { AppHeader } from '../components/common/AppHeader';
import { ScreenBackground } from '../components/common/ScreenBackground';
import { StatusBadge } from '../components/common/StatusBadge';
import { WorkPathBadge } from '../components/common/WorkPathBadge';
import { EmployeeStatusModal } from '../components/jobs/EmployeeStatusModal';
import { MissingDocumentModal } from '../components/jobs/MissingDocumentModal';
import { TransferJobModal } from '../components/jobs/TransferJobModal';

const DID_NOT_START_PRESETS = [
  'Waiting for client documents',
  'Occupied with urgent tax filing',
  'Will start tomorrow morning',
  'Awaiting clarification from CA/Admin',
];

interface EmployeePortalScreenProps {
  mode?: 'jobs' | 'daily-log';
}

export const EmployeePortalScreen: React.FC<EmployeePortalScreenProps> = ({
  mode = 'jobs',
}) => {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const { colors } = useTheme();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [employeeProfile, setEmployeeProfile] = useState<EmployeeItem | null>(null);
  const [jobs, setJobs] = useState<any[]>([]);
  const [allEmployees, setAllEmployees] = useState<EmployeeItem[]>([]);
  const [todayKey, setTodayKey] = useState<string>(new Date().toISOString().slice(0, 10));
  const [summary, setSummary] = useState({
    total: 0,
    pendingAcceptance: 0,
    acceptedActive: 0,
    rejected: 0,
    loggedToday: 0,
    didNotStartToday: 0,
    submitted: 0,
    completed: 0,
  });

  const [search, setSearch] = useState('');
  const [filterPill, setFilterPill] = useState<'All' | 'Pending' | 'Active' | 'Submitted' | 'Completed'>('All');

  // Action Modals
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [rejectJob, setRejectJob] = useState<any | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const [dailyLogJob, setDailyLogJob] = useState<any | null>(null);
  const [dailyStatus, setDailyStatus] = useState<'Worked' | 'Did Not Start' | 'Blocked' | 'Completed'>('Worked');
  const [dailySummary, setDailySummary] = useState('');
  const [dailyHours, setDailyHours] = useState('');
  const [savingLog, setSavingLog] = useState(false);

  const [submitJob, setSubmitJob] = useState<any | null>(null);
  const [submissionScope, setSubmissionScope] = useState<'My Part' | 'Full Job'>('Full Job');
  const [submissionRemarks, setSubmissionRemarks] = useState('');
  const [submittingCompletion, setSubmittingCompletion] = useState(false);

  const [transferJob, setTransferJob] = useState<any | null>(null);
  const [missingDocJob, setMissingDocJob] = useState<any | null>(null);
  const [resolvingDocId, setResolvingDocId] = useState<string | null>(null);
  const [statusModalJob, setStatusModalJob] = useState<any | null>(null);
  const [startingId, setStartingId] = useState<string | null>(null);

  const loadMyJobs = useCallback(async (isPull = false) => {
    try {
      setErrorMsg(null);
      if (isPull) setRefreshing(true);
      else setLoading(true);

      const [myRes, empRes] = await Promise.all([
        api.get('/jobs/my-jobs'),
        api.get('/employees?limit=200').catch(() => ({ data: { data: { employees: [] } } })),
      ]);

      const payload = myRes.data?.data;
      if (payload) {
        setEmployeeProfile(payload.employee || null);
        setJobs(Array.isArray(payload.jobs) ? payload.jobs : []);
        if (payload.todayKey) setTodayKey(payload.todayKey);
        if (payload.summary) setSummary((prev) => ({ ...prev, ...payload.summary }));
      }
      setAllEmployees(
        (empRes.data?.data?.employees || []).filter(
          (e: EmployeeItem) => !e.status || e.status === 'active'
        )
      );
    } catch (err: any) {
      setErrorMsg(getFriendlyErrorMessage(err, 'Failed to load your assigned jobs'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadMyJobs(jobs.length > 0);
    }, [loadMyJobs])
  );

  const currentEmpId = employeeProfile?._id || user?.employeeId || null;

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs.filter((job) => {
      const acc = job.myAssignment?.acceptanceStatus || 'Pending';
      const workStatus = job.myAssignment?.workStatus || 'Not Started';

      if (mode === 'daily-log') {
        if (acc !== 'Accepted' || job.status === 'Completed' || workStatus === 'Submitted') {
          return false;
        }
      } else {
        if (filterPill === 'Pending' && (acc !== 'Pending' || job.status === 'Completed')) {
          return false;
        }
        if (
          filterPill === 'Active' &&
          (acc !== 'Accepted' || job.status === 'Completed' || workStatus === 'Submitted')
        ) {
          return false;
        }
        if (filterPill === 'Submitted' && workStatus !== 'Submitted') return false;
        if (filterPill === 'Completed' && job.status !== 'Completed') return false;
      }

      if (!q) return true;
      const clientName = (
        job.companyName ||
        job.clientId?.businessName ||
        job.clientId?.name ||
        ''
      ).toLowerCase();
      const works = getJobWorks(job)
        .map((w: any) => (w?.workName || '').toLowerCase())
        .join(' ');
      return (
        (job.jobCode || '').toLowerCase().includes(q) ||
        clientName.includes(q) ||
        works.includes(q) ||
        (job.jobTitle || '').toLowerCase().includes(q)
      );
    });
  }, [jobs, search, filterPill, mode]);

  const handleAcceptJob = async (job: any) => {
    try {
      setRespondingId(job._id);
      const res = await api.patch(`/jobs/${job._id}/respond`, { action: 'accept' });
      Alert.alert('Accepted', res.data?.message || `Accepted ${job.jobCode}`);
      await loadMyJobs(true);
    } catch (err: any) {
      Alert.alert('Failed', getFriendlyErrorMessage(err, 'Could not accept job'));
    } finally {
      setRespondingId(null);
    }
  };

  const handleRejectSubmit = async () => {
    if (!rejectJob) return;
    if (rejectReason.trim().length < 3) {
      Alert.alert('Reason Required', 'Please enter a short reason (min 3 characters).');
      return;
    }
    try {
      setRespondingId(rejectJob._id);
      const res = await api.patch(`/jobs/${rejectJob._id}/respond`, {
        action: 'reject',
        reason: rejectReason.trim(),
      });
      Alert.alert('Rejected', res.data?.message || `Rejected ${rejectJob.jobCode}`);
      setRejectJob(null);
      setRejectReason('');
      await loadMyJobs(true);
    } catch (err: any) {
      Alert.alert('Failed', getFriendlyErrorMessage(err, 'Could not reject job'));
    } finally {
      setRespondingId(null);
    }
  };

  const openDailyLogModal = (job: any) => {
    const existing = job.myTodayLog;
    setDailyLogJob(job);
    setDailyStatus(existing?.workStatus || 'Worked');
    setDailySummary(existing?.summary || '');
    setDailyHours(existing?.hoursSpent != null ? String(existing.hoursSpent) : '');
  };

  const handleSaveDailyLog = async () => {
    if (!dailyLogJob) return;
    if (dailyStatus === 'Worked' && dailySummary.trim().length < 2) {
      Alert.alert('Summary Required', 'Please describe what you worked on today.');
      return;
    }
    try {
      setSavingLog(true);
      const parsedHours = dailyHours.trim() ? Number(dailyHours) : null;
      const res = await api.post(`/jobs/${dailyLogJob._id}/daily-log`, {
        logDate: todayKey,
        workStatus: dailyStatus,
        summary: dailySummary.trim(),
        hoursSpent: parsedHours !== null && !Number.isNaN(parsedHours) ? parsedHours : null,
      });
      Alert.alert('Saved', res.data?.message || 'Daily work log saved.');
      setDailyLogJob(null);
      setDailySummary('');
      setDailyHours('');
      await loadMyJobs(true);
    } catch (err: any) {
      Alert.alert('Save Failed', getFriendlyErrorMessage(err, 'Could not save daily log'));
    } finally {
      setSavingLog(false);
    }
  };

  const handleSubmitCompletion = async () => {
    if (!submitJob) return;
    try {
      setSubmittingCompletion(true);
      const res = await api.patch(`/jobs/${submitJob._id}/submit-completion`, {
        submissionScope,
        submissionRemarks: submissionRemarks.trim() || undefined,
      });
      Alert.alert('Submitted', res.data?.message || `Job ${submitJob.jobCode} submitted for CA review.`);
      setSubmitJob(null);
      setSubmissionRemarks('');
      await loadMyJobs(true);
    } catch (err: any) {
      Alert.alert('Submit Failed', getFriendlyErrorMessage(err, 'Could not submit job'));
    } finally {
      setSubmittingCompletion(false);
    }
  };

  const handleResolveDocReq = async (docReqId: string, docName: string) => {
    try {
      setResolvingDocId(docReqId);
      const res = await api.patch(`/document-requests/${docReqId}/resolve`, {});
      Alert.alert('Resolved', res.data?.message || `"${docName}" marked received.`);
      await loadMyJobs(true);
    } catch (err: any) {
      Alert.alert('Failed', getFriendlyErrorMessage(err, 'Could not resolve document request'));
    } finally {
      setResolvingDocId(null);
    }
  };

  const handleQuickStartOrResume = async (job: any) => {
    const workStatus = job.myAssignment?.workStatus || 'Not Started';
    const isPaused = job.status === 'Paused' || job.isWorkPushed || workStatus === 'Paused';
    try {
      setStartingId(job._id);
      if (isPaused) {
        const res = await api.patch(`/jobs/${job._id}/work-push`, { isWorkPushed: false });
        Alert.alert('Work Resumed', res.data?.message || 'Status updated to In Progress and Admin notified.');
      } else {
        const res = await api.patch(`/jobs/${job._id}/start`, {});
        Alert.alert('Work Started', res.data?.message || 'Job marked as In Progress and Admin notified.');
      }
      await loadMyJobs(true);
    } catch (err: any) {
      Alert.alert('Status Update Failed', getFriendlyErrorMessage(err, 'Could not start work'));
    } finally {
      setStartingId(null);
    }
  };

  const renderJobCard = ({ item: job }: { item: any }) => {
    const clientName =
      job.companyName || job.clientId?.businessName || job.clientId?.name || 'Client';
    const acc = job.myAssignment?.acceptanceStatus || 'Pending';
    const workStatus = job.myAssignment?.workStatus || 'Not Started';
    const isCompleted = job.status === 'Completed';
    const isSubmitted = workStatus === 'Submitted';
    const isPending = acc === 'Pending' && !isCompleted;
    const isAccepted = acc === 'Accepted' && !isCompleted && !isSubmitted;
    const isDocOnly = job.myAssignment?.assignmentType === 'Doc Only';
    const isPaused = job.status === 'Paused' || job.isWorkPushed || workStatus === 'Paused';
    const isNotStarted = !isPaused && workStatus === 'Not Started';
    const todayLog = job.myTodayLog;
    const works = getJobWorks(job);
    const dueDate = getPrimaryDueDate(job);
    const openDocReqs: any[] = Array.isArray(job.documentRequests)
      ? job.documentRequests.filter((dr: any) => dr.status === 'Open')
      : [];

    const liveStatus = getJobLiveStatus(job);
    const badge = isCompleted
      ? { label: 'Completed', tone: 'emerald' as const }
      : acc === 'Rejected'
      ? { label: 'Rejected', tone: 'rose' as const }
      : isSubmitted
      ? { label: 'Submitted', tone: 'indigo' as const }
      : isPending
      ? { label: 'Pending Accept', tone: 'amber' as const }
      : { label: liveStatus.label, tone: liveStatus.tone };

    return (
      <TouchableOpacity
        activeOpacity={0.82}
        onPress={() => navigation.navigate('JobDetails', { job, allEmployees })}
        style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
      >
        <View style={styles.cardTop}>
          <View style={[styles.codeBadge, { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder }]}>
            <Text style={[styles.codeText, { color: colors.brandText }]}>{job.jobCode}</Text>
          </View>
          <StatusBadge label={badge.label} tone={badge.tone} showDot compact />
          {!!dueDate && (
            <Text style={[styles.dueText, { color: colors.textMuted }]}>
              Due {formatDate(dueDate)}
            </Text>
          )}
        </View>

        <Text numberOfLines={1} style={[styles.clientTitle, { color: colors.textPrimary }]}>
          {clientName}
        </Text>

        {works.length > 0 && (
          <View style={styles.worksWrap}>
            {works.slice(0, 3).map((w: any, idx: number) => (
              <WorkPathBadge key={w?._id || idx} workName={w?.workName || 'Work'} variant="plain" />
            ))}
          </View>
        )}

        {isPaused && !!job.workPushReason && (
          <View style={[styles.todayBox, { backgroundColor: colors.amberBg, borderColor: colors.amberBorder }]}>
            <Text style={[styles.todayLabel, { color: colors.amber }]}>
              Paused: {job.workPushReason}
            </Text>
          </View>
        )}

        {todayLog && (
          <View style={[styles.todayBox, { backgroundColor: colors.bg, borderColor: colors.border }]}>
            <Text style={[styles.todayLabel, { color: colors.brandText }]}>
              Today: {todayLog.workStatus}
              {todayLog.hoursSpent != null ? ` (${todayLog.hoursSpent}h)` : ''}
            </Text>
            {!!todayLog.summary && (
              <Text numberOfLines={2} style={[styles.todaySummary, { color: colors.textSecondary }]}>
                {todayLog.summary}
              </Text>
            )}
          </View>
        )}

        {openDocReqs.length > 0 && (
          <View style={[styles.docReqBox, { backgroundColor: colors.amberBg, borderColor: colors.amberBorder }]}>
            <Text style={[styles.docReqTitle, { color: colors.amber }]}>
              Pending Missing Docs ({openDocReqs.length})
            </Text>
            {openDocReqs.slice(0, 2).map((dr) => (
              <View key={dr._id} style={styles.docReqRow}>
                <Text numberOfLines={1} style={[styles.docReqName, { color: colors.textPrimary }]}>
                  • {dr.documentName} ({dr.emailStatus})
                </Text>
                <TouchableOpacity
                  disabled={resolvingDocId === dr._id}
                  onPress={(e) => {
                    e.stopPropagation?.();
                    handleResolveDocReq(dr._id, dr.documentName);
                  }}
                >
                  <Text style={[styles.resolveLink, { color: colors.emerald }]}>
                    {resolvingDocId === dr._id ? '...' : 'Received'}
                  </Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}

        {/* Role-scoped Employee Actions */}
        {isPending && (
          <View style={[styles.actionsBar, { borderTopColor: colors.border }]}>
            <TouchableOpacity
              disabled={respondingId === job._id}
              onPress={(e) => {
                e.stopPropagation?.();
                handleAcceptJob(job);
              }}
              style={[styles.primaryAction, { backgroundColor: '#059669' }]}
            >
              <Ionicons name="checkmark-circle-outline" size={15} color="#FFFFFF" />
              <Text style={styles.primaryActionText}>Accept Job</Text>
            </TouchableOpacity>
            <TouchableOpacity
              disabled={respondingId === job._id}
              onPress={(e) => {
                e.stopPropagation?.();
                setRejectJob(job);
                setRejectReason('');
              }}
              style={[styles.outlineAction, { backgroundColor: colors.roseBg, borderColor: colors.roseBorder }]}
            >
              <Ionicons name="close-circle-outline" size={15} color={colors.rose} />
              <Text style={[styles.outlineActionText, { color: colors.rose }]}>Reject</Text>
            </TouchableOpacity>
          </View>
        )}

        {isAccepted && !isDocOnly && (
          <View style={[styles.actionsBar, { borderTopColor: colors.border }]}>
            {(isNotStarted || isPaused) ? (
              <TouchableOpacity
                disabled={startingId === job._id}
                onPress={(e) => {
                  e.stopPropagation?.();
                  handleQuickStartOrResume(job);
                }}
                style={[
                  styles.outlineAction,
                  {
                    backgroundColor: colors.brand,
                    borderColor: colors.brand,
                  },
                ]}
              >
                {startingId === job._id ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="play" size={13} color="#FFFFFF" />
                )}
                <Text style={[styles.outlineActionText, { color: '#FFFFFF' }]}>
                  {isPaused ? 'Resume' : 'Start Work'}
                </Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              onPress={(e) => {
                e.stopPropagation?.();
                setStatusModalJob(job);
              }}
              style={[
                styles.outlineAction,
                { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder },
              ]}
            >
              <Ionicons name="swap-horizontal-outline" size={14} color={colors.brand} />
              <Text style={[styles.outlineActionText, { color: colors.brandText }]}>Status</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={(e) => {
                e.stopPropagation?.();
                openDailyLogModal(job);
              }}
              style={[styles.outlineAction, { backgroundColor: colors.indigoBg, borderColor: colors.indigoBorder }]}
            >
              <Ionicons name="create-outline" size={14} color={colors.indigo} />
              <Text style={[styles.outlineActionText, { color: colors.indigo }]}>
                {todayLog ? 'Update Log' : 'Daily Log'}
              </Text>
            </TouchableOpacity>

            {mode === 'jobs' && (
              <>
                <TouchableOpacity
                  onPress={(e) => {
                    e.stopPropagation?.();
                    const activeWorkTeam = (
                      Array.isArray(job.employeeAssignments)
                        ? job.employeeAssignments.filter(
                            (a: any) => a.isActive !== false && a.assignmentType !== 'Doc Only'
                          )
                        : []
                    );
                    const isTeamJob =
                      activeWorkTeam.length > 1 ||
                      (Array.isArray(job.employeeIds) && job.employeeIds.length > 1);
                    setSubmitJob(job);
                    setSubmissionScope(isTeamJob ? 'My Part' : 'Full Job');
                    setSubmissionRemarks('');
                  }}
                  style={[styles.outlineAction, { backgroundColor: colors.emeraldBg, borderColor: colors.emeraldBorder }]}
                >
                  <Ionicons name="send-outline" size={14} color={colors.emerald} />
                  <Text style={[styles.outlineActionText, { color: colors.emerald }]}>Submit</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={(e) => {
                    e.stopPropagation?.();
                    setTransferJob(job);
                  }}
                  style={[styles.iconAction, { backgroundColor: colors.bg, borderColor: colors.border }]}
                >
                  <Ionicons name="repeat" size={15} color={colors.textSecondary} />
                </TouchableOpacity>
              </>
            )}
          </View>
        )}
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.bg }]}>
      <AppHeader
        title={mode === 'daily-log' ? 'Daily Work Log' : 'My Jobs'}
        subtitle={
          mode === 'daily-log'
            ? `${summary.loggedToday} logged today · ${todayKey}`
            : `${summary.acceptedActive} Active · ${summary.pendingAcceptance} Pending Accept`
        }
        icon={mode === 'daily-log' ? 'pulse' : 'briefcase'}
      />

      <View style={[styles.toolbar, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
        <View style={[styles.searchBox, { backgroundColor: colors.bg, borderColor: colors.border }]}>
          <Ionicons name="search" size={16} color={colors.textMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search your assigned jobs..."
            placeholderTextColor={colors.textMuted}
            style={[styles.searchInput, { color: colors.textPrimary }]}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={16} color={colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        {mode === 'jobs' && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.pillsRow}
          >
            {(
              [
                { key: 'All', label: `All (${summary.total})` },
                { key: 'Pending', label: `Pending (${summary.pendingAcceptance})` },
                { key: 'Active', label: `Active (${summary.acceptedActive})` },
                { key: 'Submitted', label: `Submitted (${summary.submitted})` },
                { key: 'Completed', label: `Completed (${summary.completed})` },
              ] as const
            ).map((p) => {
              const active = filterPill === p.key;
              return (
                <TouchableOpacity
                  key={p.key}
                  onPress={() => setFilterPill(p.key)}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: active ? colors.brand : colors.bg,
                      borderColor: active ? colors.brand : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.pillText,
                      { color: active ? '#FFFFFF' : colors.textSecondary },
                    ]}
                  >
                    {p.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}
      </View>

      <ScreenBackground>
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.brand} />
            <Text style={[styles.mutedText, { color: colors.textMuted }]}>
              Loading your jobs...
            </Text>
          </View>
        ) : errorMsg ? (
          <View style={styles.center}>
            <Ionicons name="alert-circle-outline" size={34} color={colors.rose} />
            <Text style={[styles.mutedText, { color: colors.rose, textAlign: 'center', paddingHorizontal: 24 }]}>
              {errorMsg}
            </Text>
            <TouchableOpacity
              onPress={() => loadMyJobs()}
              style={[styles.retryBtn, { backgroundColor: colors.brand }]}
            >
              <Text style={styles.retryBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            data={filteredJobs}
            keyExtractor={(item) => item._id}
            renderItem={renderJobCard}
            contentContainerStyle={styles.listContent}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={() => loadMyJobs(true)} />
            }
            ListEmptyComponent={
              <View style={[styles.emptyBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Ionicons name="briefcase-outline" size={34} color={colors.textMuted} />
                <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
                  {mode === 'daily-log' ? 'No active jobs to log today' : 'No jobs found'}
                </Text>
                <Text style={[styles.mutedText, { color: colors.textMuted, textAlign: 'center' }]}>
                  Pull down to refresh or adjust your filters.
                </Text>
              </View>
            }
          />
        )}
      </ScreenBackground>

      {/* Reject Job Modal */}
      <Modal
        visible={Boolean(rejectJob)}
        transparent
        animationType="fade"
        onRequestClose={() => setRejectJob(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.dialogCard, { backgroundColor: colors.cardSolid, borderColor: colors.border }]}>
            <Text style={[styles.dialogTitle, { color: colors.textPrimary }]}>
              Reject {rejectJob?.jobCode}?
            </Text>
            <Text style={[styles.mutedText, { color: colors.textMuted }]}>
              Provide a short reason so CA Admin can reassign this job.
            </Text>
            <TextInput
              value={rejectReason}
              onChangeText={setRejectReason}
              placeholder="Reason for rejecting (min 3 chars)..."
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { backgroundColor: colors.bg, borderColor: colors.border, color: colors.textPrimary }]}
            />
            <View style={styles.dialogBtns}>
              <TouchableOpacity
                onPress={() => setRejectJob(null)}
                style={[styles.cancelBtn, { borderColor: colors.border, backgroundColor: colors.bg }]}
              >
                <Text style={[styles.cancelText, { color: colors.textSecondary }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={respondingId === rejectJob?._id}
                onPress={handleRejectSubmit}
                style={[styles.confirmDangerBtn, { backgroundColor: '#E11D48' }]}
              >
                <Text style={styles.confirmBtnText}>Reject Job</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Daily Log Modal */}
      <Modal
        visible={Boolean(dailyLogJob)}
        animationType="slide"
        onRequestClose={() => {
          if (!savingLog) setDailyLogJob(null);
        }}
      >
        <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg }]}>
          <View style={[styles.modalBar, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
            <View style={styles.flex}>
              <Text style={[styles.dialogTitle, { color: colors.textPrimary }]}>Daily Work Update</Text>
              <Text style={[styles.mutedText, { color: colors.textMuted }]}>
                {dailyLogJob?.jobCode} · {todayKey}
              </Text>
            </View>
            <TouchableOpacity onPress={() => !savingLog && setDailyLogJob(null)} hitSlop={8}>
              <Ionicons name="close" size={22} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
            <Text style={[styles.fieldLabel, { color: colors.textPrimary }]}>Work Status *</Text>
            <View style={styles.statusGrid}>
              {(['Worked', 'Did Not Start', 'Blocked', 'Completed'] as const).map((st) => {
                const active = dailyStatus === st;
                return (
                  <TouchableOpacity
                    key={st}
                    onPress={() => setDailyStatus(st)}
                    style={[
                      styles.statusBtn,
                      {
                        backgroundColor: active ? colors.brand : colors.card,
                        borderColor: active ? colors.brand : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusBtnText,
                        { color: active ? '#FFFFFF' : colors.textPrimary },
                      ]}
                    >
                      {st}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {dailyStatus === 'Did Not Start' && (
              <View style={styles.worksWrap}>
                {DID_NOT_START_PRESETS.map((preset) => (
                  <TouchableOpacity
                    key={preset}
                    onPress={() => setDailySummary(preset)}
                    style={[styles.presetChip, { backgroundColor: colors.card, borderColor: colors.border }]}
                  >
                    <Text style={[styles.presetText, { color: colors.textSecondary }]}>{preset}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            <View style={styles.field}>
              <Text style={[styles.fieldLabel, { color: colors.textPrimary }]}>
                Summary {dailyStatus === 'Worked' ? '*' : '(Optional)'}
              </Text>
              <TextInput
                value={dailySummary}
                onChangeText={setDailySummary}
                multiline
                numberOfLines={4}
                textAlignVertical="top"
                placeholder="What did you complete or encounter today?"
                placeholderTextColor={colors.textMuted}
                style={[styles.textarea, { backgroundColor: colors.card, borderColor: colors.border, color: colors.textPrimary }]}
              />
            </View>

            <View style={styles.field}>
              <Text style={[styles.fieldLabel, { color: colors.textPrimary }]}>Hours Spent (Optional)</Text>
              <TextInput
                value={dailyHours}
                onChangeText={setDailyHours}
                keyboardType="decimal-pad"
                placeholder="e.g. 2.5"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.textPrimary }]}
              />
            </View>
          </ScrollView>

          <View style={[styles.modalFoot, { backgroundColor: colors.card, borderTopColor: colors.border }]}>
            <TouchableOpacity
              onPress={() => setDailyLogJob(null)}
              style={[styles.cancelBtn, { borderColor: colors.border, backgroundColor: colors.bg }]}
            >
              <Text style={[styles.cancelText, { color: colors.textSecondary }]}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              disabled={savingLog}
              onPress={handleSaveDailyLog}
              style={[styles.saveBtn, { backgroundColor: colors.brand, opacity: savingLog ? 0.6 : 1 }]}
            >
              {savingLog ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.confirmBtnText}>Save Daily Log</Text>
              )}
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </Modal>

      {/* Submit Completion Modal */}
      <Modal
        visible={Boolean(submitJob)}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!submittingCompletion) setSubmitJob(null);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.dialogCard, { backgroundColor: colors.cardSolid, borderColor: colors.border }]}>
            <Text style={[styles.dialogTitle, { color: colors.textPrimary }]}>
              Submit {submitJob?.jobCode}
            </Text>
            <View style={styles.statusGrid}>
              {(['Full Job', 'My Part'] as const).map((sc) => {
                const active = submissionScope === sc;
                return (
                  <TouchableOpacity
                    key={sc}
                    onPress={() => setSubmissionScope(sc)}
                    style={[
                      styles.statusBtn,
                      {
                        backgroundColor: active ? colors.brand : colors.bg,
                        borderColor: active ? colors.brand : colors.border,
                      },
                    ]}
                  >
                    <Text style={[styles.statusBtnText, { color: active ? '#FFFFFF' : colors.textPrimary }]}>
                      {sc}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <TextInput
              value={submissionRemarks}
              onChangeText={setSubmissionRemarks}
              placeholder="Submission notes for CA Admin (optional)..."
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { backgroundColor: colors.bg, borderColor: colors.border, color: colors.textPrimary }]}
            />
            <View style={styles.dialogBtns}>
              <TouchableOpacity
                onPress={() => setSubmitJob(null)}
                style={[styles.cancelBtn, { borderColor: colors.border, backgroundColor: colors.bg }]}
              >
                <Text style={[styles.cancelText, { color: colors.textSecondary }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={submittingCompletion}
                onPress={handleSubmitCompletion}
                style={[styles.confirmSuccessBtn, { backgroundColor: '#059669' }]}
              >
                <Text style={styles.confirmBtnText}>
                  {submittingCompletion ? 'Submitting...' : 'Submit for Review'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <TransferJobModal
        visible={Boolean(transferJob)}
        onClose={() => setTransferJob(null)}
        job={transferJob}
        employees={allEmployees}
        mode="employee"
        currentEmployeeId={currentEmpId}
        onTransferred={() => loadMyJobs(true)}
      />

      <MissingDocumentModal
        visible={Boolean(missingDocJob)}
        onClose={() => setMissingDocJob(null)}
        job={missingDocJob}
        onCreated={() => loadMyJobs(true)}
      />

      <EmployeeStatusModal
        visible={Boolean(statusModalJob)}
        job={statusModalJob}
        onClose={() => setStatusModalJob(null)}
        onUpdated={() => loadMyJobs(true)}
        onOpenDailyLog={(targetJob) => openDailyLogModal(targetJob)}
        onOpenMissingDoc={(targetJob) => setMissingDocJob(targetJob)}
        onOpenSubmit={(targetJob) => {
          const activeWorkTeam = Array.isArray(targetJob.employeeAssignments)
            ? targetJob.employeeAssignments.filter(
                (a: any) => a.isActive !== false && a.assignmentType !== 'Doc Only'
              )
            : [];
          const isTeamJob =
            activeWorkTeam.length > 1 ||
            (Array.isArray(targetJob.employeeIds) && targetJob.employeeIds.length > 1);
          setSubmitJob(targetJob);
          setSubmissionScope(isTeamJob ? 'My Part' : 'Full Job');
          setSubmissionRemarks('');
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1 },
  toolbar: {
    borderBottomWidth: 1,
    paddingVertical: 10,
    gap: 9,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 14,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  searchInput: { flex: 1, fontSize: 13, padding: 0 },
  pillsRow: { paddingHorizontal: 14, gap: 8 },
  pill: {
    paddingHorizontal: 11,
    paddingVertical: 6.5,
    borderRadius: 999,
    borderWidth: 1,
  },
  pillText: { fontSize: 11.5, fontWeight: '700' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  mutedText: { fontSize: 12.5 },
  retryBtn: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10 },
  retryBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  listContent: { padding: 14, gap: 11, paddingBottom: 28 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 13,
    gap: 8,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 7, flexWrap: 'wrap' },
  codeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 7,
    borderWidth: 1,
  },
  codeText: { fontSize: 11, fontWeight: '800' },
  dueText: { fontSize: 11, fontWeight: '600', marginLeft: 'auto' },
  clientTitle: { fontSize: 15, fontWeight: '800' },
  worksWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  todayBox: { borderRadius: 10, borderWidth: 1, padding: 9, gap: 2 },
  todayLabel: { fontSize: 11.5, fontWeight: '700' },
  todaySummary: { fontSize: 12 },
  docReqBox: { borderRadius: 10, borderWidth: 1, padding: 9, gap: 4 },
  docReqTitle: { fontSize: 11.5, fontWeight: '700' },
  docReqRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  docReqName: { flex: 1, fontSize: 11.5, fontWeight: '600' },
  resolveLink: { fontSize: 11.5, fontWeight: '800' },
  actionsBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 7,
    paddingTop: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  primaryAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: 10,
  },
  primaryActionText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '700' },
  outlineAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 1,
  },
  outlineActionText: { fontSize: 11.5, fontWeight: '700' },
  iconAction: {
    width: 32,
    height: 32,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 'auto',
  },
  emptyBox: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 28,
    alignItems: 'center',
    gap: 8,
    marginTop: 18,
  },
  emptyTitle: { fontSize: 15, fontWeight: '700' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  dialogCard: { borderRadius: 18, borderWidth: 1, padding: 18, gap: 12 },
  dialogTitle: { fontSize: 16, fontWeight: '800' },
  dialogBtns: { flexDirection: 'row', gap: 9, justifyContent: 'flex-end' },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  cancelText: { fontSize: 12.5, fontWeight: '700' },
  confirmDangerBtn: { paddingHorizontal: 16, paddingVertical: 11, borderRadius: 10, alignItems: 'center' },
  confirmSuccessBtn: { flex: 1, paddingVertical: 11, borderRadius: 10, alignItems: 'center' },
  confirmBtnText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '700' },
  modalBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: 1,
  },
  modalBody: { padding: 16, gap: 13 },
  field: { gap: 6 },
  fieldLabel: { fontSize: 12.5, fontWeight: '700' },
  statusGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statusBtn: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  statusBtnText: { fontSize: 12, fontWeight: '700' },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  presetText: { fontSize: 11.5, fontWeight: '600' },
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
    minHeight: 96,
  },
  modalFoot: {
    flexDirection: 'row',
    gap: 10,
    padding: 14,
    borderTopWidth: 1,
  },
  saveBtn: { flex: 1, paddingVertical: 12, borderRadius: 11, alignItems: 'center' },
});
