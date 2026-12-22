import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ImageBackground,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused, useNavigation, useRoute } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { EmployeeItem, isAdminRole } from '../types';
import { formatDate, formatDateTime } from '../utils/fileHelper';
import {
  getJobDocuments,
  getJobEmployees,
  getJobWorks,
  getPrimaryDueDate,
} from '../utils/jobHelpers';
import {
  getEmployeeLiveStatus,
  getJobLiveStatus,
  getJobStatusTone,
} from '../utils/jobStatusHelper';
import { StatusBadge } from '../components/common/StatusBadge';
import { WorkPathBadge } from '../components/common/WorkPathBadge';
import { ClientDocumentsPanel } from '../components/documents/ClientDocumentsPanel';
import { EmployeeStatusModal } from '../components/jobs/EmployeeStatusModal';
import { MissingDocumentModal } from '../components/jobs/MissingDocumentModal';
import { TransferJobModal } from '../components/jobs/TransferJobModal';
import { getFriendlyErrorMessage } from '../utils/secureStorage';

const JOB_DETAILS_HEADER_BG = require('../../assets/ca-jobview-header-bg.jpg');
const JOB_DETAILS_BODY_BG = require('../../assets/ca-jobdetails-light-bg.jpg');

export type JobDetailTab = 'overview' | 'dates' | 'docs' | 'team' | 'activity' | 'submission';

export interface JobDetailsRouteParams {
  job: any;
  allEmployees: EmployeeItem[];
  initialTab?: JobDetailTab;
  openAssignInitially?: boolean;
}

interface JobDetailsScreenProps {
  onOpenWhatsAppImportForClient?: (clientId: string, presetDocName?: string) => void;
}

export const JobDetailsScreen: React.FC<JobDetailsScreenProps> = ({
  onOpenWhatsAppImportForClient,
}) => {
  const navigation = useNavigation<any>();
  const isFocused = useIsFocused();
  const route = useRoute<any>();
  const { user } = useAuth();
  const { isDark, colors } = useTheme();
  const isAdminOrCA = isAdminRole(user?.role);

  const params = (route.params || {}) as JobDetailsRouteParams;
  const [job, setJob] = useState<any>(params.job);
  const allEmployees: EmployeeItem[] = params.allEmployees || [];

  const [activeTab, setActiveTab] = useState<JobDetailTab>(params.initialTab || 'overview');
  const [refreshing, setRefreshing] = useState(false);
  const [reviewRemarks, setReviewRemarks] = useState(params.job?.reviewRemarks || '');
  const [completingJob, setCompletingJob] = useState(false);
  const [reopeningEmpId, setReopeningEmpId] = useState<string | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferFromEmpId, setTransferFromEmpId] = useState<string>('');

  // Admin Team Management inside Job Details (Assign + Revoke)
  const [showAssignPanel, setShowAssignPanel] = useState(
    Boolean(params.openAssignInitially && isAdminOrCA && params.job?.status !== 'Completed')
  );
  const [assignSearch, setAssignSearch] = useState('');
  const [selectedNewEmpIds, setSelectedNewEmpIds] = useState<string[]>([]);
  const [assigningEmployees, setAssigningEmployees] = useState(false);
  const [revokeTargetEmpId, setRevokeTargetEmpId] = useState<string | null>(null);
  const [revokeReason, setRevokeReason] = useState('');
  const [revokingEmp, setRevokingEmp] = useState(false);

  // Per-work employee assignment state (for multi-work jobs)
  const [assignWorkIds, setAssignWorkIds] = useState<string[]>([]);
  const [scopeTargetEmpId, setScopeTargetEmpId] = useState<string | null>(null);
  const [scopeWorkIds, setScopeWorkIds] = useState<string[]>([]);
  const [savingScope, setSavingScope] = useState(false);
  const [deletingJob, setDeletingJob] = useState(false);
  const [missingDocModalOpen, setMissingDocModalOpen] = useState(false);
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [startingWork, setStartingWork] = useState(false);
  const [respondingInvite, setRespondingInvite] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [fetchedClient, setFetchedClient] = useState<any>(null);

  if (!job) return null;

  const jobClientObj =
    job.clientId && typeof job.clientId === 'object' ? job.clientId : null;
  const mergedClient = fetchedClient
    ? { ...(jobClientObj || {}), ...fetchedClient }
    : jobClientObj;

  const companyName =
    job.companyName || mergedClient?.businessName || mergedClient?.name || 'Client';
  const clientPersonName =
    mergedClient?.name || mergedClient?.contactPerson || companyName;
  const contactClientName =
    clientPersonName && clientPersonName !== companyName ? clientPersonName : null;
  const clientMobile = String(
    mergedClient?.mobile || mergedClient?.alternateMobile || ''
  ).trim();
  const clientAltMobile =
    mergedClient?.alternateMobile &&
    String(mergedClient.alternateMobile).trim() !== clientMobile
      ? String(mergedClient.alternateMobile).trim()
      : '';
  const clientEmail = String(
    mergedClient?.email || mergedClient?.secondaryEmail || ''
  ).trim();
  const clientSecEmail =
    mergedClient?.secondaryEmail &&
    String(mergedClient.secondaryEmail).trim() !== clientEmail
      ? String(mergedClient.secondaryEmail).trim()
      : '';

  const openContactApp = async (url: string, label: string) => {
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Unable to Open', `No ${label.toLowerCase()} app is available on this device.`);
    }
  };
  const activeWorks = getJobWorks(job);
  const allJobWorkIds = useMemo(
    () => activeWorks.map((w: any) => String(w?._id || w?.id)).filter(Boolean),
    [activeWorks]
  );
  const activeDocs = getJobDocuments(job);
  const activeEmployees = getJobEmployees(job);
  const activeTransfers = Array.isArray(job.switchHistory) ? job.switchHistory : [];
  const dailyLogs = Array.isArray(job.dailyLogs) ? job.dailyLogs : [];
  const live = getJobLiveStatus(job);
  const primaryDue = getPrimaryDueDate(job);

  const jobClientId =
    typeof job.clientId === 'object' ? job.clientId?._id || job.clientId?.id : job.clientId;

  const [clientVaultDocs, setClientVaultDocs] = useState<any[]>([]);

  const loadClientDetails = useCallback(async () => {
    if (!jobClientId) {
      setFetchedClient(null);
      return;
    }
    try {
      const res = await api.get(`/clients/${encodeURIComponent(String(jobClientId))}`);
      const c = res.data?.data?.client || res.data?.data;
      if (c && typeof c === 'object') {
        setFetchedClient(c);
      }
    } catch {
      // keep job.clientId fields on silent error
    }
  }, [jobClientId]);

  const loadClientVaultDocs = useCallback(async () => {
    if (!jobClientId) {
      setClientVaultDocs([]);
      return;
    }
    try {
      const res = await api.get(`/documents?clientId=${encodeURIComponent(String(jobClientId))}&limit=200`);
      setClientVaultDocs(res.data?.data?.documents || []);
    } catch {
      // keep existing count on silent error
    }
  }, [jobClientId]);

  useEffect(() => {
    loadClientDetails();
    loadClientVaultDocs();
  }, [loadClientDetails, loadClientVaultDocs]);

  const totalDocsCount = useMemo(() => {
    const names = new Set<string>();
    for (const d of activeDocs) {
      const n = (d.name || '').trim().toLowerCase();
      if (n) names.add(n);
    }
    let count = names.size;
    for (const cd of clientVaultDocs) {
      const k1 = (cd?.documentName || cd?.categoryId?.name || cd?.originalName || '').trim().toLowerCase();
      const k2 = (cd?.categoryId?.name || '').trim().toLowerCase();
      if (!names.has(k1) && !names.has(k2)) {
        count += 1;
      }
    }
    return count;
  }, [activeDocs, clientVaultDocs]);

  const refreshJob = async () => {
    try {
      setRefreshing(true);
      const [fresh] = await Promise.all([
        api.get(`/jobs/${job._id}`),
        loadClientDetails(),
        loadClientVaultDocs(),
      ]);
      if (fresh.data?.data) {
        setJob(fresh.data.data);
      }
    } catch {
      // ignore silent refresh failure
    } finally {
      setRefreshing(false);
    }
  };

  const handleReopenEmployee = async (employeeId: string, employeeName: string) => {
    try {
      setReopeningEmpId(employeeId);
      const res = await api.patch(`/jobs/${job._id}/reopen-employee`, {
        employeeId,
        remarks: 'Reopened by Admin from Mobile Job View',
      });
      Alert.alert('Task Reopened', res.data?.message || `Reopened ${employeeName}'s task.`);
      await refreshJob();
    } catch (err: any) {
      Alert.alert('Failed', err?.response?.data?.message || 'Failed to reopen task');
    } finally {
      setReopeningEmpId(null);
    }
  };

  const buildWorkAssignmentsPayload = (
    overrideEmpId?: string,
    overrideWorkIds?: string[],
    extraNewEmpIds: string[] = [],
    extraNewWorkIds: string[] = []
  ): Record<string, string[]> | undefined => {
    if (allJobWorkIds.length <= 1) return undefined;
    const map: Record<string, string[]> = {};
    const assigns: any[] = Array.isArray(job.employeeAssignments) ? job.employeeAssignments : [];
    const currentNonDocIds = activeEmployees
      .map((e: any) => String(e._id || e.id))
      .filter((eid) => {
        const rec = assigns.find(
          (a: any) => String(a.employeeId?._id || a.employeeId) === eid && a.isActive !== false
        );
        return rec?.assignmentType !== 'Doc Only';
      });

    for (const eid of currentNonDocIds) {
      if (overrideEmpId && eid === overrideEmpId && overrideWorkIds) {
        map[eid] = overrideWorkIds;
        continue;
      }
      const rec = assigns.find(
        (a: any) => String(a.employeeId?._id || a.employeeId) === eid && a.isActive !== false
      );
      const saved: string[] = Array.isArray(rec?.assignedWorkIds)
        ? rec.assignedWorkIds.map(String).filter((wid: string) => allJobWorkIds.includes(wid))
        : [];
      map[eid] = saved.length > 0 ? saved : [...allJobWorkIds];
    }

    for (const eid of extraNewEmpIds) {
      map[eid] = extraNewWorkIds.length > 0 ? extraNewWorkIds : [...allJobWorkIds];
    }
    return Object.keys(map).length > 0 ? map : undefined;
  };

  const handleAssignEmployees = async () => {
    if (selectedNewEmpIds.length === 0) {
      Alert.alert('Required', 'Please select at least 1 employee to assign.');
      return;
    }
    try {
      setAssigningEmployees(true);
      const currentAssignedIds =
        job.status === 'Unassigned'
          ? []
          : activeEmployees.map((e: any) => String(e._id || e.id)).filter(Boolean);
      const nextEmployeeIds = Array.from(new Set([...currentAssignedIds, ...selectedNewEmpIds]));
      const targetWorksForNew =
        assignWorkIds.length > 0 ? assignWorkIds : allJobWorkIds;
      const employeeWorkAssignments = buildWorkAssignmentsPayload(
        undefined,
        undefined,
        selectedNewEmpIds,
        targetWorksForNew
      );

      const res = await api.patch(`/jobs/${job._id}/toggle-assign`, {
        isAssigned: true,
        employeeIds: nextEmployeeIds,
        employeeWorkAssignments,
      });
      Alert.alert('Assigned', res.data?.message || 'Employee(s) assigned successfully.');
      setShowAssignPanel(false);
      setAssignSearch('');
      setSelectedNewEmpIds([]);
      setAssignWorkIds([]);
      await refreshJob();
    } catch (err: any) {
      Alert.alert('Assign Failed', err?.response?.data?.message || 'Failed to assign employee(s)');
    } finally {
      setAssigningEmployees(false);
    }
  };

  const handleSaveEmployeeWorkScope = async (empId: string) => {
    if (scopeWorkIds.length === 0) {
      Alert.alert(
        'Work Required',
        'Each assigned member needs at least 1 work. Use Revoke or Transfer to remove them.'
      );
      return;
    }
    try {
      setSavingScope(true);
      const currentAssignedIds = activeEmployees
        .map((e: any) => String(e._id || e.id))
        .filter(Boolean);
      const employeeWorkAssignments = buildWorkAssignmentsPayload(empId, scopeWorkIds);
      const res = await api.patch(`/jobs/${job._id}/toggle-assign`, {
        isAssigned: true,
        employeeIds: currentAssignedIds,
        employeeWorkAssignments,
      });
      Alert.alert('Updated', res.data?.message || 'Work assignment updated.');
      setScopeTargetEmpId(null);
      setScopeWorkIds([]);
      await refreshJob();
    } catch (err: any) {
      Alert.alert('Update Failed', err?.response?.data?.message || 'Failed to update work scope');
    } finally {
      setSavingScope(false);
    }
  };

  const handleDeleteJob = () => {
    Alert.alert(
      `Delete ${job.jobCode}?`,
      `This will permanently remove ${job.jobCode} for ${companyName} along with its transfer history.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Job',
          style: 'destructive',
          onPress: async () => {
            try {
              setDeletingJob(true);
              await api.delete(`/jobs/${job._id}`);
              Alert.alert('Deleted', `Deleted ${job.jobCode}`);
              navigation.goBack();
            } catch (err: any) {
              Alert.alert('Delete Failed', err?.response?.data?.message || 'Failed to delete job');
            } finally {
              setDeletingJob(false);
            }
          },
        },
      ]
    );
  };

  const handleRevokeEmployee = async (empId: string, requiresReason: boolean) => {
    if (requiresReason && revokeReason.trim().length < 3) {
      Alert.alert(
        'Reason Required',
        'Please enter a reason (at least 3 characters) to revoke access.'
      );
      return;
    }
    try {
      setRevokingEmp(true);
      const res = await api.post(`/jobs/${job._id}/revoke-employee`, {
        employeeId: empId,
        reason: revokeReason.trim() || undefined,
      });
      Alert.alert('Revoked', res.data?.message || 'Employee assignment revoked.');
      setRevokeTargetEmpId(null);
      setRevokeReason('');
      await refreshJob();
    } catch (err: any) {
      Alert.alert('Revoke Failed', err?.response?.data?.message || 'Failed to revoke employee');
    } finally {
      setRevokingEmp(false);
    }
  };

  const handleMarkJobCompleted = async (decision: 'approve' | 'revision' = 'approve') => {
    try {
      setCompletingJob(true);
      const res = await api.patch(`/jobs/${job._id}/review-accept`, {
        decision,
        reviewRemarks: reviewRemarks.trim() || undefined,
      });
      Alert.alert(
        'Updated',
        res.data?.message ||
          (decision === 'approve'
            ? `Job ${job.jobCode} approved and marked Completed!`
            : `Job ${job.jobCode} sent back for revision`)
      );
      await refreshJob();
    } catch (err: any) {
      Alert.alert('Review Failed', err?.response?.data?.message || 'Failed to update job review');
    } finally {
      setCompletingJob(false);
    }
  };

  const pageBg = isDark ? colors.bg : '#FFFFFF';
  const subtleBg = isDark ? colors.card : 'rgba(241, 246, 255, 0.82)';
  const subtleBorder = isDark ? colors.border : '#E5ECF4';

  const myEmployeeId = user?.employeeId ? String(user.employeeId) : '';
  const myAssignment = useMemo(() => {
    if (isAdminOrCA) return null;
    if (job.myAssignment) return job.myAssignment;
    if (!myEmployeeId || !Array.isArray(job.employeeAssignments)) return null;
    return (
      job.employeeAssignments.find(
        (a: any) =>
          String(a.employeeId?._id || a.employeeId || '') === myEmployeeId &&
          a.isActive !== false
      ) || null
    );
  }, [isAdminOrCA, job, myEmployeeId]);

  const myAccStatus = myAssignment?.acceptanceStatus || 'Pending';
  const myWorkStatus = myAssignment?.workStatus || 'Not Started';
  const isMyDocOnly = myAssignment?.assignmentType === 'Doc Only';
  const isPausedJob =
    job.status === 'Paused' || job.isWorkPushed || myWorkStatus === 'Paused';

  const handleEmployeeAccept = async () => {
    try {
      setRespondingInvite(true);
      const res = await api.patch(`/jobs/${job._id}/respond`, { action: 'accept' });
      Alert.alert('Accepted', res.data?.message || `Accepted ${job.jobCode}`);
      await refreshJob();
    } catch (err: any) {
      Alert.alert('Failed', getFriendlyErrorMessage(err, 'Could not accept job'));
    } finally {
      setRespondingInvite(false);
    }
  };

  const handleEmployeeReject = async () => {
    if (rejectReason.trim().length < 3) {
      Alert.alert('Reason Required', 'Please enter a short reason (min 3 characters).');
      return;
    }
    try {
      setRespondingInvite(true);
      const res = await api.patch(`/jobs/${job._id}/respond`, {
        action: 'reject',
        reason: rejectReason.trim(),
      });
      Alert.alert('Rejected', res.data?.message || `Rejected ${job.jobCode}`);
      setRejectOpen(false);
      setRejectReason('');
      navigation.goBack();
    } catch (err: any) {
      Alert.alert('Failed', getFriendlyErrorMessage(err, 'Could not reject job'));
    } finally {
      setRespondingInvite(false);
    }
  };

  const handleEmployeeQuickStartOrResume = async () => {
    try {
      setStartingWork(true);
      if (isPausedJob) {
        const res = await api.patch(`/jobs/${job._id}/work-push`, { isWorkPushed: false });
        Alert.alert('Work Resumed', res.data?.message || 'Status updated to In Progress.');
      } else {
        const res = await api.patch(`/jobs/${job._id}/start`, {});
        Alert.alert('Work Started', res.data?.message || 'Job marked as In Progress.');
      }
      await refreshJob();
    } catch (err: any) {
      Alert.alert('Failed', getFriendlyErrorMessage(err, 'Could not update work status'));
    } finally {
      setStartingWork(false);
    }
  };

  const tabs: { key: JobDetailTab; label: string; icon: any; count: number | null }[] = [
    { key: 'overview', label: 'Overview', icon: 'layers-outline', count: null },
    { key: 'dates', label: 'Dates', icon: 'calendar-outline', count: null },
    { key: 'docs', label: 'Documents', icon: 'document-text-outline', count: totalDocsCount },
    { key: 'team', label: 'Team', icon: 'people-outline', count: activeEmployees.length },
    { key: 'activity', label: 'Daily Logs', icon: 'pulse-outline', count: dailyLogs.length },
    { key: 'submission', label: 'Submissions', icon: 'checkmark-done-outline', count: null },
  ];

  return (
    <View style={[styles.safe, { backgroundColor: pageBg }]}>
      {isFocused && <StatusBar style="light" />}

      {/* Fixed Top Header Banner */}
      <View style={[styles.heroBannerWrap, { backgroundColor: isDark ? '#0B1730' : '#0E244D' }]}>
        <ImageBackground
          source={JOB_DETAILS_HEADER_BG}
          resizeMode="cover"
          imageStyle={{ opacity: isDark ? 0.35 : 0.96 }}
        >
          <View pointerEvents="none" style={styles.heroScrim} />
          <SafeAreaView edges={['top']} style={styles.headerBannerInner}>
            <View style={styles.headerTop}>
              <TouchableOpacity
                onPress={() => navigation.goBack()}
                hitSlop={10}
                style={[
                  styles.backBtn,
                  {
                    backgroundColor: 'rgba(255, 255, 255, 0.92)',
                    borderColor: 'rgba(255, 255, 255, 0.55)',
                  },
                ]}
              >
                <Ionicons name="arrow-back" size={20} color="#0F172A" />
              </TouchableOpacity>

              <View style={styles.headerCenter}>
                <Text numberOfLines={1} style={[styles.clientTitle, { color: '#FFFFFF' }]}>
                  {companyName}
                </Text>
                {!!contactClientName && (
                  <Text numberOfLines={1} style={[styles.metaLine, { color: 'rgba(226, 232, 240, 0.9)' }]}>
                    Client: {contactClientName}
                  </Text>
                )}
              </View>

              <View style={styles.headerRightBtns}>
                <TouchableOpacity
                  onPress={refreshJob}
                  disabled={refreshing}
                  style={[
                    styles.backBtn,
                    {
                      backgroundColor: 'rgba(255, 255, 255, 0.92)',
                      borderColor: 'rgba(255, 255, 255, 0.55)',
                    },
                  ]}
                >
                  {refreshing ? (
                    <ActivityIndicator size="small" color="#2563EB" />
                  ) : (
                    <Ionicons name="refresh" size={18} color="#0F172A" />
                  )}
                </TouchableOpacity>
                {isAdminOrCA && (
                  <TouchableOpacity
                    onPress={handleDeleteJob}
                    disabled={deletingJob}
                    style={[
                      styles.backBtn,
                      {
                        backgroundColor: 'rgba(255, 255, 255, 0.94)',
                        borderColor: '#FECACA',
                      },
                    ]}
                  >
                    {deletingJob ? (
                      <ActivityIndicator size="small" color="#E11D48" />
                    ) : (
                      <Ionicons name="trash-outline" size={17} color="#E11D48" />
                    )}
                  </TouchableOpacity>
                )}
              </View>
            </View>

            <View style={styles.headerMetaRow}>
              <View style={[styles.codeBadge, { backgroundColor: 'rgba(239, 246, 255, 0.95)', borderColor: '#BFDBFE' }]}>
                <Text style={[styles.codeText, { color: '#1D4ED8' }]}>{job.jobCode}</Text>
              </View>
              <StatusBadge label={live.label} tone={live.tone} showDot compact />
              {!!job.period && <StatusBadge label={job.period} tone="indigo" compact />}
            </View>
          </SafeAreaView>
        </ImageBackground>
      </View>

      {/* Scrollable Tabs + Body over CA Background */}
      <ImageBackground
        source={JOB_DETAILS_BODY_BG}
        resizeMode="cover"
        style={[styles.flex, { backgroundColor: pageBg }]}
        imageStyle={{ opacity: isDark ? 0.07 : 0.72 }}
      >
        <ScrollView
          contentContainerStyle={styles.scrollPageContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Underline Tab Bar (scrolls with body below fixed header) */}
          <View style={[styles.headerWrap, { borderBottomColor: colors.border }]}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.tabScroll}
              contentContainerStyle={styles.tabBar}
            >
                {tabs.map((tab, tIdx) => {
                  const active = activeTab === tab.key;
                  return (
                    <React.Fragment key={tab.key}>
                      <TouchableOpacity
                        onPress={() => setActiveTab(tab.key)}
                        style={[
                          styles.tabBtn,
                          {
                            borderBottomColor: active ? colors.brand : 'transparent',
                          },
                        ]}
                      >
                        <Ionicons
                          name={tab.icon}
                          size={15}
                          color={active ? colors.brand : colors.textSecondary}
                        />
                        <Text
                          style={[
                            styles.tabText,
                            {
                              color: active ? colors.brand : colors.textSecondary,
                              fontWeight: active ? '700' : '600',
                            },
                          ]}
                        >
                          {tab.label}
                        </Text>
                        {tab.count !== null && (
                          <View
                            style={[
                              styles.tabCount,
                              {
                                backgroundColor: active
                                  ? colors.brandSoft
                                  : isDark
                                  ? colors.cardSecondary
                                  : '#EEF2F7',
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.tabCountText,
                                { color: active ? colors.brand : colors.textSecondary },
                              ]}
                            >
                              {tab.count}
                            </Text>
                          </View>
                        )}
                      </TouchableOpacity>
                      {tIdx < tabs.length - 1 && (
                        <View style={[styles.tabDivider, { backgroundColor: colors.border }]} />
                      )}
                    </React.Fragment>
                  );
                })}
            </ScrollView>
          </View>

          <View style={styles.body}>
        {activeTab === 'overview' && (
          <View>
            {/* Pause / Hold Banner (visible to both Admin & Employee) */}
            {(job.status === 'Paused' || job.isWorkPushed) && !!job.workPushReason && (
              <View
                style={[
                  styles.infoBanner,
                  {
                    backgroundColor: colors.amberBg,
                    borderColor: colors.amberBorder,
                    marginTop: 12,
                    marginBottom: 4,
                  },
                ]}
              >
                <Text style={[styles.infoBannerTitle, { color: colors.amber }]}>
                  Job Paused / On Hold
                </Text>
                <Text style={[styles.infoBannerSub, { color: colors.textSecondary }]}>
                  Reason: {job.workPushReason}
                </Text>
              </View>
            )}

            {/* Employee Work Status Controls (Accept / Start / Change Status) */}
            {!isAdminOrCA &&
              myAssignment &&
              !isMyDocOnly &&
              job.status !== 'Completed' &&
              myWorkStatus !== 'Submitted' && (
                <View style={styles.empStatusControlBar}>
                  {myAccStatus === 'Pending' ? (
                    <View style={styles.empStatusInner}>
                      <View style={styles.empStatusBtns}>
                        <TouchableOpacity
                          disabled={respondingInvite}
                          onPress={handleEmployeeAccept}
                          style={[styles.empStartBtn, { backgroundColor: '#059669' }]}
                        >
                          {respondingInvite ? (
                            <ActivityIndicator size="small" color="#FFFFFF" />
                          ) : (
                            <>
                              <Ionicons name="checkmark-circle-outline" size={16} color="#FFFFFF" />
                              <Text style={styles.empStartBtnText}>Accept Job</Text>
                            </>
                          )}
                        </TouchableOpacity>
                        <TouchableOpacity
                          disabled={respondingInvite}
                          onPress={() => setRejectOpen((v) => !v)}
                          style={[
                            styles.empStatusSecondaryBtn,
                            { backgroundColor: colors.roseBg, borderColor: colors.roseBorder },
                          ]}
                        >
                          <Ionicons name="close-circle-outline" size={16} color={colors.rose} />
                          <Text style={[styles.empStatusSecondaryText, { color: colors.rose }]}>
                            Reject
                          </Text>
                        </TouchableOpacity>
                      </View>
                      {rejectOpen && (
                        <View
                          style={[
                            styles.revokeBox,
                            { backgroundColor: colors.roseBg, borderColor: colors.roseBorder },
                          ]}
                        >
                          <TextInput
                            value={rejectReason}
                            onChangeText={setRejectReason}
                            placeholder="Reason for rejecting (min 3 chars)..."
                            placeholderTextColor={colors.textMuted}
                            style={[
                              styles.revokeInput,
                              {
                                backgroundColor: pageBg,
                                borderColor: colors.roseBorder,
                                color: colors.textPrimary,
                              },
                            ]}
                          />
                          <View style={styles.revokeBtnsRow}>
                            <TouchableOpacity
                              onPress={() => {
                                setRejectOpen(false);
                                setRejectReason('');
                              }}
                              style={[
                                styles.revokeCancelBtn,
                                { backgroundColor: pageBg, borderColor: colors.border },
                              ]}
                            >
                              <Text style={[styles.revokeCancelText, { color: colors.textSecondary }]}>
                                Cancel
                              </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              disabled={respondingInvite}
                              onPress={handleEmployeeReject}
                              style={[styles.revokeConfirmBtn, { backgroundColor: '#E11D48' }]}
                            >
                              <Text style={styles.revokeConfirmText}>Confirm Reject</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      )}
                    </View>
                  ) : myAccStatus === 'Accepted' ? (
                    <View style={styles.empStatusBtns}>
                      {(myWorkStatus === 'Not Started' || isPausedJob) && (
                        <TouchableOpacity
                          disabled={startingWork}
                          onPress={handleEmployeeQuickStartOrResume}
                          style={[styles.empStartBtn, { backgroundColor: colors.brand }]}
                        >
                          {startingWork ? (
                            <ActivityIndicator size="small" color="#FFFFFF" />
                          ) : (
                            <>
                              <Ionicons name="play" size={15} color="#FFFFFF" />
                              <Text style={styles.empStartBtnText}>
                                {isPausedJob ? 'Resume Work' : 'Start Work'}
                              </Text>
                            </>
                          )}
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity
                        onPress={() => setStatusModalOpen(true)}
                        style={[
                          styles.empStatusSecondaryBtn,
                          {
                            backgroundColor: colors.brandSoft,
                            borderColor: colors.brandBorder,
                            flex: myWorkStatus === 'Not Started' || isPausedJob ? undefined : 1,
                          },
                        ]}
                      >
                        <Ionicons name="swap-horizontal-outline" size={16} color={colors.brand} />
                        <Text style={[styles.empStatusSecondaryText, { color: colors.brandText }]}>
                          Change Status
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}
                  <View style={[styles.hairline, { backgroundColor: colors.border, marginTop: 12 }]} />
                </View>
              )}

            {/* Client Details Section (Compact, card-free) */}
            <View style={styles.clientCompactSection}>
              <View style={styles.rowBetween}>
                <View style={styles.sectionTitleRow}>
                  <View style={[styles.sectionIconSolid, { backgroundColor: colors.brandSoft }]}>
                    <Ionicons name="business-outline" size={15} color={colors.brand} />
                  </View>
                  <Text style={[styles.flatSectionTitle, { color: colors.textPrimary }]}>
                    Client Details
                  </Text>
                </View>
                {!!mergedClient?.clientCode && (
                  <Text style={[styles.clientCodeMuted, { color: colors.textMuted }]}>
                    {mergedClient.clientCode}
                  </Text>
                )}
              </View>

              <View style={styles.clientInlinePair}>
                <View style={styles.clientInlineCol}>
                  <Text style={[styles.clientInlineLabel, { color: colors.textMuted }]}>Company</Text>
                  <Text numberOfLines={1} style={[styles.clientInlineVal, { color: colors.textPrimary }]}>
                    {companyName}
                  </Text>
                </View>
                <View style={[styles.clientInlineSep, { backgroundColor: colors.border }]} />
                <View style={[styles.clientInlineCol, styles.clientInlineColRight]}>
                  <Text style={[styles.clientInlineLabel, { color: colors.textMuted }]}>Client</Text>
                  <Text numberOfLines={1} style={[styles.clientInlineVal, { color: colors.textPrimary }]}>
                    {clientPersonName}
                  </Text>
                </View>
              </View>

              <View style={[styles.hairline, { backgroundColor: colors.border }]} />

              {clientMobile ? (
                <TouchableOpacity
                  activeOpacity={0.7}
                  accessibilityRole="link"
                  onPress={() =>
                    openContactApp(
                      `tel:${clientMobile.replace(/[^\d+]/g, '') || clientMobile.trim()}`,
                      'Phone'
                    )
                  }
                  style={styles.clientCompactContactRow}
                >
                  <Ionicons name="call-outline" size={16} color={colors.brand} />
                  <Text numberOfLines={1} style={[styles.clientCompactContactText, { color: colors.textPrimary }]}>
                    {clientMobile}
                    {clientAltMobile ? `  ·  ${clientAltMobile}` : ''}
                  </Text>
                  <Ionicons name="open-outline" size={14} color={colors.textMuted} />
                </TouchableOpacity>
              ) : (
                <View style={styles.clientCompactContactRow}>
                  <Ionicons name="call-outline" size={16} color={colors.textMuted} />
                  <Text style={[styles.clientCompactContactText, { color: colors.textMuted }]}>
                    No contact number
                  </Text>
                </View>
              )}

              <View style={[styles.hairline, { backgroundColor: colors.border }]} />

              {clientEmail ? (
                <TouchableOpacity
                  activeOpacity={0.7}
                  accessibilityRole="link"
                  onPress={() => openContactApp(`mailto:${clientEmail.trim()}`, 'Email')}
                  style={styles.clientCompactContactRow}
                >
                  <Ionicons name="mail-outline" size={16} color={colors.brand} />
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                    style={[styles.clientCompactContactText, { color: colors.textPrimary }]}
                  >
                    {clientEmail}
                    {clientSecEmail ? `  ·  ${clientSecEmail}` : ''}
                  </Text>
                  <Ionicons name="open-outline" size={14} color={colors.textMuted} />
                </TouchableOpacity>
              ) : (
                <View style={styles.clientCompactContactRow}>
                  <Ionicons name="mail-outline" size={16} color={colors.textMuted} />
                  <Text style={[styles.clientCompactContactText, { color: colors.textMuted }]}>
                    No contact email
                  </Text>
                </View>
              )}
            </View>

            <View style={[styles.hairline, { backgroundColor: colors.border }]} />

            {/* Work Details Section (Clear, labeled, card-free) */}
            <View style={styles.flatSectionBlock}>
              <View style={styles.rowBetween}>
                <View style={styles.sectionTitleRow}>
                  <View style={[styles.sectionIconSolid, { backgroundColor: colors.brand }]}>
                    <Ionicons name="briefcase" size={15} color="#FFFFFF" />
                  </View>
                  <Text style={[styles.flatSectionTitle, { color: colors.textPrimary }]}>
                    Work Details ({activeWorks.length})
                  </Text>
                </View>
                <TouchableOpacity onPress={() => setActiveTab('dates')}>
                  <Text style={[styles.linkText, { color: colors.brand }]}>Schedule →</Text>
                </TouchableOpacity>
              </View>

              {activeWorks.length > 0 ? (
                <View>
                  {activeWorks.map((w: any, wIdx: number) => {
                    const tax = w?.taxId && typeof w.taxId === 'object' ? w.taxId : null;
                    const rawTitle = String(w?.workName || 'Work').trim();
                    const pathParts = rawTitle.split(' › ').map((s) => s.trim()).filter(Boolean);
                    const isNested = pathParts.length > 1;
                    const mainTitle = isNested ? pathParts[pathParts.length - 1] : rawTitle;
                    const parentPath = isNested ? pathParts.slice(0, -1).join(' › ') : '';

                    const workCategory = w?.category || tax?.taxGroup || 'General';
                    const taxLabel = tax?.taxName || 'General (No Tax)';
                    const fyLabel = tax?.applicableFinancialYear
                      ? `FY ${tax.applicableFinancialYear}`
                      : job.period || '-';
                    const freqLabel =
                      tax?.frequency ||
                      tax?.filingFrequency ||
                      (w?.workNature === 'Fixed'
                        ? w?.recurrenceRule || w?.fixedKind || 'Fixed'
                        : 'One-Time / Deadline');
                    const workDueRaw =
                      tax?.extendedDueDate ||
                      tax?.effectiveDueDate ||
                      tax?.originalDueDate ||
                      (Array.isArray(tax?.filingSchedule) && tax.filingSchedule[0]?.filingDate) ||
                      primaryDue;
                    const workDueText = workDueRaw ? formatDate(workDueRaw) : '-';

                    return (
                      <View
                        key={w?._id || wIdx}
                        style={[
                          styles.workDetailFlatItem,
                          wIdx > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
                        ]}
                      >
                        <View style={styles.workTitleTopRow}>
                          <View style={styles.workTitleCol}>
                            {!!parentPath && (
                              <Text numberOfLines={1} style={[styles.workBreadcrumb, { color: colors.textMuted }]}>
                                {parentPath}
                              </Text>
                            )}
                            <Text style={[styles.workTitlePlain, { color: colors.textPrimary }]}>
                              {mainTitle}
                            </Text>
                          </View>
                          {workDueText !== '-' && (
                            <StatusBadge label={`Due ${workDueText}`} tone="blue" compact />
                          )}
                        </View>

                        <View style={styles.workMetaStrip}>
                          <View style={styles.workMetaCol}>
                            <Text style={[styles.clientInlineLabel, { color: colors.textMuted }]}>
                              Category
                            </Text>
                            <Text numberOfLines={1} style={[styles.workMetaVal, { color: colors.textPrimary }]}>
                              {workCategory}
                            </Text>
                          </View>
                          <View style={[styles.clientInlineSep, { backgroundColor: colors.border }]} />
                          <View style={[styles.workMetaCol, styles.workMetaColPad]}>
                            <Text style={[styles.clientInlineLabel, { color: colors.textMuted }]}>
                              Tax / Return
                            </Text>
                            <Text numberOfLines={1} style={[styles.workMetaVal, { color: colors.textPrimary }]}>
                              {taxLabel}
                            </Text>
                          </View>
                          <View style={[styles.clientInlineSep, { backgroundColor: colors.border }]} />
                          <View style={[styles.workMetaCol, styles.workMetaColPad]}>
                            <Text style={[styles.clientInlineLabel, { color: colors.textMuted }]}>
                              Period
                            </Text>
                            <Text numberOfLines={1} style={[styles.workMetaVal, { color: colors.textPrimary }]}>
                              {fyLabel}
                            </Text>
                          </View>
                        </View>

                        <Text numberOfLines={1} style={[styles.workSubMetaLine, { color: colors.textSecondary }]}>
                          Frequency: {freqLabel}
                          {w?.workNature ? `  ·  Type: ${w.workNature}` : ''}
                        </Text>

                        {!!w?.description && (
                          <Text numberOfLines={2} style={[styles.workDescLine, { color: colors.textMuted }]}>
                            {w.description}
                          </Text>
                        )}
                      </View>
                    );
                  })}
                </View>
              ) : (
                <Text style={[styles.emptySmall, { color: colors.textMuted }]}>
                  {job.jobTitle || 'No works linked.'}
                </Text>
              )}
            </View>

            <View style={[styles.hairline, { backgroundColor: colors.border }]} />

            {/* Assigned Team Section (Card-free) */}
            <View style={styles.flatSectionBlock}>
              <View style={styles.rowBetween}>
                <View style={styles.sectionTitleRow}>
                  <View
                    style={[
                      styles.sectionIconSolid,
                      { backgroundColor: isDark ? colors.amberBg : '#FFF4ED' },
                    ]}
                  >
                    <Ionicons name="people-outline" size={16} color={colors.amber} />
                  </View>
                  <Text style={[styles.flatSectionTitle, { color: colors.textPrimary }]}>
                    Employee Details ({activeEmployees.length})
                  </Text>
                </View>
                <TouchableOpacity onPress={() => setActiveTab('team')}>
                  <Text style={[styles.linkText, { color: colors.brand }]}>
                    {isAdminOrCA ? 'Manage / Transfer →' : 'View Team →'}
                  </Text>
                </TouchableOpacity>
              </View>

              {activeEmployees.length === 0 ? (
                <Text style={[styles.emptyFlatText, { color: colors.textMuted }]}>
                  No employees assigned yet.
                </Text>
              ) : (
                <View style={styles.chipsWrap}>
                  {activeEmployees.map((emp: any, idx: number) => {
                    const eid = String(emp._id || emp.id);
                    const rec = (job.employeeAssignments || []).find(
                      (a: any) =>
                        String(a.employeeId?._id || a.employeeId) === eid && a.isActive !== false
                    );
                    const empLive = getEmployeeLiveStatus(rec, true);
                    return (
                      <StatusBadge
                        key={eid || idx}
                        label={`${emp.name} · ${empLive.shortLabel}`}
                        tone={empLive.tone}
                        showDot
                      />
                    );
                  })}
                </View>
              )}
            </View>
          </View>
        )}

        {activeTab === 'dates' && (
          <View>
            <View style={styles.flatKpiStrip}>
              <View style={[styles.quickStripCol, styles.quickStripDivider, { borderRightColor: colors.border }]}>
                <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Work Given</Text>
                <Text style={[styles.kpiValue, { color: colors.textPrimary }]}>
                  {formatDate(job.clientWorkMappingId?.workGivenDate)}
                </Text>
              </View>
              <View style={styles.quickStripCol}>
                <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Assigned On</Text>
                <Text style={[styles.kpiValue, { color: colors.textPrimary }]}>
                  {formatDate(job.assignedAt)}
                </Text>
              </View>
            </View>

            <View style={[styles.hairline, { backgroundColor: colors.border }]} />

            <View
              style={[
                styles.dueHeroFlat,
                { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder },
              ]}
            >
              <View style={[styles.dueHeroIcon, { backgroundColor: colors.brand }]}>
                <Ionicons name="calendar" size={18} color="#FFFFFF" />
              </View>
              <View>
                <Text style={[styles.kpiLabel, { color: colors.brandText }]}>Primary Due Date</Text>
                <Text style={[styles.dueHeroVal, { color: colors.brandText }]}>
                  {formatDate(primaryDue)}
                </Text>
              </View>
            </View>

            <View style={[styles.hairline, { backgroundColor: colors.border }]} />

            {activeWorks.length > 0 ? (
              activeWorks.map((w: any, idx: number) => {
                const tax = w?.taxId && typeof w.taxId === 'object' ? w.taxId : null;
                const schedule = Array.isArray(tax?.filingSchedule) ? tax.filingSchedule : [];
                return (
                  <View
                    key={w?._id || idx}
                    style={[
                      styles.flatSectionBlock,
                      idx > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
                    ]}
                  >
                    <View style={styles.cardHeaderRow}>
                      <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                        {w?.workName}
                        {tax?.taxName ? ` - ${tax.taxName}` : ''}
                      </Text>
                      {!!tax?.applicableFinancialYear && (
                        <StatusBadge
                          label={`FY ${tax.applicableFinancialYear}${tax.frequency || tax.filingFrequency ? ` · ${tax.frequency || tax.filingFrequency}` : ''}`}
                          tone="blue"
                          compact
                        />
                      )}
                    </View>
                    {schedule.length > 0 ? (
                      <View style={styles.scheduleList}>
                        {schedule.map((p: any, pIdx: number) => (
                          <View
                            key={pIdx}
                            style={[
                              styles.scheduleItem,
                              { backgroundColor: subtleBg, borderColor: subtleBorder },
                            ]}
                          >
                            <Text style={[styles.schedulePeriod, { color: colors.textPrimary }]}>
                              {formatDate(p.periodFrom)} – {formatDate(p.periodTo)}
                            </Text>
                            <View style={styles.scheduleGrid}>
                              <Text style={[styles.scheduleMeta, { color: colors.brandText }]}>
                                Filing Due: {formatDate(p.filingDate)}
                              </Text>
                              <Text style={[styles.scheduleMeta, { color: colors.textSecondary }]}>
                                Submission: {formatDate(p.submissionDate)}
                              </Text>
                              <Text style={[styles.scheduleMeta, { color: colors.textSecondary }]}>
                                Reconcil.: {formatDate(p.reconciliationDate)}
                              </Text>
                              {formatDate(p.extendedDate) !== '-' && (
                                <Text style={[styles.scheduleMeta, { color: colors.amber }]}>
                                  Extended: {formatDate(p.extendedDate)}
                                </Text>
                              )}
                            </View>
                          </View>
                        ))}
                      </View>
                    ) : (
                      <Text style={[styles.emptyFlatText, { color: colors.textMuted }]}>
                        No Tax Calendar periods configured for this work.
                      </Text>
                    )}
                  </View>
                );
              })
            ) : (
              <Text style={[styles.emptyFlatText, { color: colors.textMuted }]}>
                No linked works or tax calendars found for this job.
              </Text>
            )}
          </View>
        )}

        {activeTab === 'docs' && (
          <View style={styles.sectionGap}>
            {jobClientId ? (
              <ClientDocumentsPanel
                clientId={String(jobClientId)}
                clientName={companyName}
                requiredDocumentNames={activeDocs.map((d) => d.name)}
                variant={isAdminOrCA ? 'cards' : 'split-table'}
                onRequestDocs={!isAdminOrCA ? () => setMissingDocModalOpen(true) : undefined}
                onDocumentsChanged={loadClientVaultDocs}
                onOpenWhatsAppImport={(cId, preset) =>
                  onOpenWhatsAppImportForClient?.(cId, preset)
                }
              />
            ) : activeDocs.length === 0 ? (
              <Text style={[styles.emptyFlatText, { color: colors.textMuted }]}>
                No required documents linked to this job.
              </Text>
            ) : (
              activeDocs.map((doc, idx) => (
                <View
                  key={`${doc.name}-${idx}`}
                  style={[
                    styles.flatListRow,
                    idx > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
                  ]}
                >
                  <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                    {idx + 1}. {doc.name}
                  </Text>
                  <Text style={[styles.metaLine, { color: colors.textMuted }]}>
                    {doc.source}
                    {doc.fileName ? ` · File: ${doc.fileName}` : ''}
                  </Text>
                </View>
              ))
            )}
          </View>
        )}

        {activeTab === 'team' && (
          <View style={styles.sectionGap}>
            <View style={styles.rowBetween}>
              <Text style={[styles.sectionHeading, { color: colors.textMuted }]}>
                CURRENTLY ASSIGNED ({activeEmployees.length})
              </Text>
              {isAdminOrCA && job.status !== 'Completed' && (
                <View style={styles.teamHeaderActions}>
                  <TouchableOpacity
                    onPress={() => {
                      const nextOpen = !showAssignPanel;
                      setShowAssignPanel(nextOpen);
                      setAssignSearch('');
                      setSelectedNewEmpIds([]);
                      if (nextOpen && allJobWorkIds.length > 1) {
                        const covered = new Set<string>();
                        const assigns: any[] = Array.isArray(job.employeeAssignments)
                          ? job.employeeAssignments
                          : [];
                        for (const a of assigns) {
                          if (a.isActive === false || a.assignmentType === 'Doc Only') continue;
                          const ids: string[] = Array.isArray(a.assignedWorkIds)
                            ? a.assignedWorkIds.map(String)
                            : [];
                          (ids.length > 0 ? ids : allJobWorkIds).forEach((wid) => covered.add(wid));
                        }
                        const uncovered = allJobWorkIds.filter((wid) => !covered.has(wid));
                        setAssignWorkIds(uncovered.length > 0 ? uncovered : allJobWorkIds);
                      } else {
                        setAssignWorkIds(allJobWorkIds);
                      }
                    }}
                    style={[
                      styles.transferBtn,
                      {
                        backgroundColor: showAssignPanel ? colors.cardSecondary : colors.brand,
                        borderWidth: showAssignPanel ? 1 : 0,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Ionicons
                      name={showAssignPanel ? 'close' : 'person-add-outline'}
                      size={14}
                      color={showAssignPanel ? colors.textPrimary : '#FFFFFF'}
                    />
                    <Text
                      style={[
                        styles.transferBtnText,
                        { color: showAssignPanel ? colors.textPrimary : '#FFFFFF' },
                      ]}
                    >
                      {showAssignPanel ? 'Cancel' : 'Assign'}
                    </Text>
                  </TouchableOpacity>

                  {activeEmployees.length > 0 && (
                    <TouchableOpacity
                      onPress={() => {
                        setTransferFromEmpId('');
                        setTransferOpen(true);
                      }}
                      style={[styles.transferBtn, { backgroundColor: '#D97706' }]}
                    >
                      <Ionicons name="repeat" size={14} color="#FFFFFF" />
                      <Text style={styles.transferBtnText}>Transfer</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}
            </View>

            {/* Inline Assign / Add Employee Panel */}
            {isAdminOrCA &&
              job.status !== 'Completed' &&
              showAssignPanel &&
              (() => {
                const alreadyAssignedIds = new Set(
                  activeEmployees.map((e: any) => String(e._id || e.id))
                );
                const q = assignSearch.trim().toLowerCase();
                const candidates = allEmployees.filter((emp: any) => {
                  if (emp.status && emp.status !== 'active') return false;
                  const eid = String(emp._id || emp.id);
                  if (!eid || alreadyAssignedIds.has(eid)) return false;
                  if (!q) return true;
                  return (
                    (emp.name || '').toLowerCase().includes(q) ||
                    (emp.designation || '').toLowerCase().includes(q) ||
                    (emp.department || '').toLowerCase().includes(q) ||
                    (emp.employeeCode || '').toLowerCase().includes(q)
                  );
                });

                return (
                  <View
                    style={[
                      styles.assignPanel,
                      { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder },
                    ]}
                  >
                    <View style={styles.rowBetween}>
                      <View style={styles.assignTitleRow}>
                        <Ionicons name="person-add-outline" size={15} color={colors.brand} />
                        <Text style={[styles.assignTitle, { color: colors.brandText }]}>
                          Select Employee(s) to Assign
                        </Text>
                      </View>
                      <Text style={[styles.assignCountText, { color: colors.brandText }]}>
                        {selectedNewEmpIds.length} selected
                      </Text>
                    </View>

                    {activeWorks.length > 1 && (
                      <View style={styles.scopeWrap}>
                        <Text style={[styles.scopeLabel, { color: colors.brandText }]}>
                          Assign to Work(s):
                        </Text>
                        <View style={styles.chipsWrap}>
                          {activeWorks.map((w: any) => {
                            const wid = String(w?._id || w?.id);
                            const selected = assignWorkIds.includes(wid);
                            return (
                              <TouchableOpacity
                                key={wid}
                                onPress={() =>
                                  setAssignWorkIds((prev) => {
                                    if (prev.includes(wid)) {
                                      return prev.length > 1 ? prev.filter((id) => id !== wid) : prev;
                                    }
                                    return [...prev, wid];
                                  })
                                }
                                style={[
                                  styles.scopeWorkPill,
                                  {
                                    backgroundColor: selected ? colors.brand : colors.card,
                                    borderColor: selected ? colors.brand : colors.border,
                                  },
                                ]}
                              >
                                <Ionicons
                                  name={selected ? 'checkbox' : 'square-outline'}
                                  size={13}
                                  color={selected ? '#FFFFFF' : colors.textMuted}
                                />
                                <Text
                                  numberOfLines={1}
                                  style={[
                                    styles.scopeWorkText,
                                    { color: selected ? '#FFFFFF' : colors.textPrimary },
                                  ]}
                                >
                                  {w?.workName || 'Work'}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      </View>
                    )}

                    <View
                      style={[
                        styles.assignSearchBox,
                        { backgroundColor: colors.card, borderColor: colors.border },
                      ]}
                    >
                      <Ionicons name="search" size={14} color={colors.textMuted} />
                      <TextInput
                        value={assignSearch}
                        onChangeText={setAssignSearch}
                        placeholder="Search active employees by name, role, code..."
                        placeholderTextColor={colors.textMuted}
                        style={[styles.assignSearchInput, { color: colors.textPrimary }]}
                      />
                      {assignSearch.length > 0 && (
                        <TouchableOpacity onPress={() => setAssignSearch('')}>
                          <Ionicons name="close-circle" size={15} color={colors.textMuted} />
                        </TouchableOpacity>
                      )}
                    </View>

                    <View
                      style={[
                        styles.candidateListBox,
                        { backgroundColor: colors.card, borderColor: colors.border },
                      ]}
                    >
                      {candidates.length === 0 ? (
                        <Text style={[styles.emptySmall, { color: colors.textMuted }]}>
                          No available unassigned employees found.
                        </Text>
                      ) : (
                        <ScrollView nestedScrollEnabled style={styles.candidateScroll}>
                          {candidates.map((emp: any, cIdx: number) => {
                            const eid = String(emp._id || emp.id);
                            const checked = selectedNewEmpIds.includes(eid);
                            const subInfo = [emp.designation, emp.department, emp.employeeCode]
                              .filter(Boolean)
                              .join(' · ');
                            return (
                              <TouchableOpacity
                                key={eid}
                                onPress={() =>
                                  setSelectedNewEmpIds((prev) =>
                                    prev.includes(eid)
                                      ? prev.filter((id) => id !== eid)
                                      : [...prev, eid]
                                  )
                                }
                                style={[
                                  styles.candidateRow,
                                  cIdx > 0 && {
                                    borderTopWidth: StyleSheet.hairlineWidth,
                                    borderTopColor: colors.border,
                                  },
                                  checked && { backgroundColor: colors.brandSoft },
                                ]}
                              >
                                <Ionicons
                                  name={checked ? 'checkbox' : 'square-outline'}
                                  size={18}
                                  color={checked ? colors.brand : colors.textMuted}
                                />
                                <View style={styles.flex}>
                                  <Text
                                    numberOfLines={1}
                                    style={[styles.candidateName, { color: colors.textPrimary }]}
                                  >
                                    {emp.name}
                                  </Text>
                                  {!!subInfo && (
                                    <Text
                                      numberOfLines={1}
                                      style={[styles.candidateSub, { color: colors.textMuted }]}
                                    >
                                      {subInfo}
                                    </Text>
                                  )}
                                </View>
                              </TouchableOpacity>
                            );
                          })}
                        </ScrollView>
                      )}
                    </View>

                    <View style={styles.assignFooterBtns}>
                      <TouchableOpacity
                        onPress={() => {
                          setShowAssignPanel(false);
                          setSelectedNewEmpIds([]);
                        }}
                        style={[
                          styles.assignCancelBtn,
                          { backgroundColor: colors.card, borderColor: colors.border },
                        ]}
                      >
                        <Text style={[styles.assignCancelText, { color: colors.textSecondary }]}>
                          Cancel
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        disabled={assigningEmployees || selectedNewEmpIds.length === 0}
                        onPress={handleAssignEmployees}
                        style={[
                          styles.assignSubmitBtn,
                          {
                            backgroundColor: colors.brand,
                            opacity:
                              assigningEmployees || selectedNewEmpIds.length === 0 ? 0.5 : 1,
                          },
                        ]}
                      >
                        <Ionicons name="person-add-outline" size={14} color="#FFFFFF" />
                        <Text style={styles.transferBtnText}>
                          {assigningEmployees
                            ? 'Assigning...'
                            : `Assign${selectedNewEmpIds.length > 0 ? ` (${selectedNewEmpIds.length})` : ''}`}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })()}

            {activeEmployees.length === 0 ? (
              <View style={styles.flatEmptyWrap}>
                <Text style={[styles.emptyFlatText, { color: colors.textMuted }]}>
                  No employees assigned yet.
                </Text>
                {isAdminOrCA && job.status !== 'Completed' && !showAssignPanel && (
                  <TouchableOpacity
                    onPress={() => setShowAssignPanel(true)}
                    style={[styles.emptyAssignCta, { backgroundColor: colors.brand }]}
                  >
                    <Ionicons name="person-add-outline" size={15} color="#FFFFFF" />
                    <Text style={styles.transferBtnText}>Assign Employee to This Job</Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : (
              activeEmployees.map((emp: any, idx: number) => {
                const eid = String(emp._id || emp.id);
                const assignInfo = (job.employeeAssignments || []).find(
                  (a: any) =>
                    String(a.employeeId?._id || a.employeeId) === eid && a.isActive !== false
                );
                const empLive = getEmployeeLiveStatus(assignInfo, true);
                const accStatus = assignInfo?.acceptanceStatus || 'Pending';
                const isEmpSubmitted = assignInfo?.workStatus === 'Submitted';
                const isDocOnly = assignInfo?.assignmentType === 'Doc Only';
                const hasStartedOrAccepted =
                  !isDocOnly &&
                  (accStatus === 'Accepted' ||
                    ['In Progress', 'Submitted', 'Completed'].includes(
                      assignInfo?.workStatus || ''
                    ));
                const isRevokeOpen = revokeTargetEmpId === eid;
                const isScopeOpen = scopeTargetEmpId === eid;
                const currentEmpWorkIds: string[] = (() => {
                  const saved: string[] = Array.isArray(assignInfo?.assignedWorkIds)
                    ? assignInfo.assignedWorkIds.map(String).filter((wid: string) => allJobWorkIds.includes(wid))
                    : [];
                  return saved.length > 0 ? saved : allJobWorkIds;
                })();

                return (
                  <View
                    key={eid || idx}
                    style={[
                      styles.flatBlockItem,
                      {
                        backgroundColor: subtleBg,
                        borderColor: isRevokeOpen ? colors.roseBorder : subtleBorder,
                      },
                    ]}
                  >
                    <View style={styles.empHeader}>
                      <View style={[styles.avatar, { backgroundColor: colors.brand }]}>
                        <Text style={styles.avatarText}>
                          {(emp.name || 'E').charAt(0).toUpperCase()}
                        </Text>
                      </View>
                      <View style={styles.flex}>
                        <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                          {emp.name}
                        </Text>
                        <Text style={[styles.metaLine, { color: colors.textMuted }]}>
                          {emp.designation || 'Team Member'}
                          {emp.employeeCode ? ` · ${emp.employeeCode}` : ''}
                        </Text>
                      </View>
                      <StatusBadge label={empLive.label} tone={empLive.tone} showDot compact />
                    </View>

                    {Array.isArray(assignInfo?.assignedWorks) &&
                      assignInfo.assignedWorks.length > 0 &&
                      activeWorks.length > 1 && (
                        <View style={styles.chipsWrap}>
                          {assignInfo.assignedWorks.map((w: any, wIdx: number) => (
                            <WorkPathBadge
                              key={w?._id || wIdx}
                              workName={w?.workName || 'Work'}
                              variant="blue"
                            />
                          ))}
                        </View>
                      )}

                    <View style={styles.chipsWrap}>
                      {assignInfo?.assignmentType === 'Partial' && (
                        <StatusBadge label="Partial Share" tone="purple" compact />
                      )}
                      {assignInfo?.todayLog?.workStatus && !isEmpSubmitted && (
                        <StatusBadge
                          label={`Today: ${assignInfo.todayLog.workStatus}`}
                          tone={
                            assignInfo.todayLog.workStatus === 'Blocked'
                              ? 'rose'
                              : assignInfo.todayLog.workStatus === 'Did Not Start'
                              ? 'orange'
                              : 'blue'
                          }
                          compact
                        />
                      )}
                    </View>

                    {isEmpSubmitted && (
                      <View
                        style={[
                          styles.infoBanner,
                          { backgroundColor: colors.indigoBg, borderColor: colors.indigoBorder },
                        ]}
                      >
                        <Text style={[styles.infoBannerTitle, { color: colors.indigo }]}>
                          {assignInfo.submissionScope === 'My Part'
                            ? 'Part Completed & Locked'
                            : 'Submitted for CA Approval'}
                          {assignInfo.submittedAt
                            ? ` · ${formatDateTime(assignInfo.submittedAt)}`
                            : ''}
                        </Text>
                        {!!assignInfo.submissionRemarks && (
                          <Text style={[styles.infoBannerSub, { color: colors.textSecondary }]}>
                            &ldquo;{assignInfo.submissionRemarks}&rdquo;
                          </Text>
                        )}
                      </View>
                    )}

                    {assignInfo?.acceptanceStatus === 'Rejected' &&
                      assignInfo?.rejectionReason && (
                        <Text style={[styles.rejectedNote, { color: colors.rose }]}>
                          Rejected: {assignInfo.rejectionReason}
                        </Text>
                      )}

                    {isAdminOrCA && job.status !== 'Completed' && (
                      <View style={styles.empActionsRow}>
                        {isEmpSubmitted && (
                          <TouchableOpacity
                            onPress={() => handleReopenEmployee(eid, emp.name)}
                            disabled={reopeningEmpId === eid}
                            style={[
                              styles.reopenBtn,
                              { backgroundColor: colors.amberBg, borderColor: colors.amberBorder },
                            ]}
                          >
                            <Ionicons name="refresh" size={13} color={colors.amber} />
                            <Text style={[styles.reopenText, { color: colors.amber }]}>
                              {reopeningEmpId === eid ? 'Reopening...' : 'Reopen'}
                            </Text>
                          </TouchableOpacity>
                        )}
                        {!isDocOnly && activeWorks.length > 1 && (
                          <TouchableOpacity
                            onPress={() => {
                              if (isScopeOpen) {
                                setScopeTargetEmpId(null);
                                setScopeWorkIds([]);
                              } else {
                                setScopeTargetEmpId(eid);
                                setScopeWorkIds(currentEmpWorkIds);
                              }
                            }}
                            style={[
                              styles.reopenBtn,
                              { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder },
                            ]}
                          >
                            <Ionicons name="layers-outline" size={13} color={colors.brand} />
                            <Text style={[styles.reopenText, { color: colors.brandText }]}>
                              Works
                            </Text>
                          </TouchableOpacity>
                        )}
                        {!isDocOnly && (
                          <TouchableOpacity
                            onPress={() => {
                              setTransferFromEmpId(eid);
                              setTransferOpen(true);
                            }}
                            style={[
                              styles.reopenBtn,
                              { backgroundColor: colors.amberBg, borderColor: colors.amberBorder },
                            ]}
                          >
                            <Ionicons name="repeat" size={13} color={colors.amber} />
                            <Text style={[styles.reopenText, { color: colors.amber }]}>
                              Transfer
                            </Text>
                          </TouchableOpacity>
                        )}
                        <TouchableOpacity
                          onPress={() => {
                            if (isRevokeOpen) {
                              setRevokeTargetEmpId(null);
                              setRevokeReason('');
                            } else {
                              setRevokeTargetEmpId(eid);
                              setRevokeReason('');
                            }
                          }}
                          style={[
                            styles.reopenBtn,
                            { backgroundColor: colors.roseBg, borderColor: colors.roseBorder },
                          ]}
                        >
                          <Ionicons name="person-remove-outline" size={13} color={colors.rose} />
                          <Text style={[styles.reopenText, { color: colors.rose }]}>Revoke</Text>
                        </TouchableOpacity>
                      </View>
                    )}

                    {isScopeOpen && activeWorks.length > 1 && (
                      <View
                        style={[
                          styles.scopeBox,
                          { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder },
                        ]}
                      >
                        <Text style={[styles.scopeLabel, { color: colors.brandText }]}>
                          Assign Specific Works for {emp.name}:
                        </Text>
                        <View style={styles.chipsWrap}>
                          {activeWorks.map((w: any) => {
                            const wid = String(w?._id || w?.id);
                            const checked = scopeWorkIds.includes(wid);
                            return (
                              <TouchableOpacity
                                key={wid}
                                onPress={() =>
                                  setScopeWorkIds((prev) => {
                                    if (prev.includes(wid)) {
                                      if (prev.length <= 1) {
                                        Alert.alert(
                                          'Minimum 1 Work',
                                          'Each assigned member needs at least 1 work. Use Transfer or Revoke to remove them.'
                                        );
                                        return prev;
                                      }
                                      return prev.filter((id) => id !== wid);
                                    }
                                    return [...prev, wid];
                                  })
                                }
                                style={[
                                  styles.scopeWorkPill,
                                  {
                                    backgroundColor: checked ? colors.brand : colors.card,
                                    borderColor: checked ? colors.brand : colors.border,
                                  },
                                ]}
                              >
                                <Ionicons
                                  name={checked ? 'checkbox' : 'square-outline'}
                                  size={13}
                                  color={checked ? '#FFFFFF' : colors.textMuted}
                                />
                                <Text
                                  numberOfLines={1}
                                  style={[
                                    styles.scopeWorkText,
                                    { color: checked ? '#FFFFFF' : colors.textPrimary },
                                  ]}
                                >
                                  {w?.workName || 'Work'}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                        <View style={styles.revokeBtnsRow}>
                          <TouchableOpacity
                            disabled={savingScope}
                            onPress={() => {
                              setScopeTargetEmpId(null);
                              setScopeWorkIds([]);
                            }}
                            style={[
                              styles.revokeCancelBtn,
                              { backgroundColor: colors.card, borderColor: colors.border },
                            ]}
                          >
                            <Text style={[styles.revokeCancelText, { color: colors.textSecondary }]}>
                              Cancel
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            disabled={savingScope}
                            onPress={() => handleSaveEmployeeWorkScope(eid)}
                            style={[
                              styles.revokeConfirmBtn,
                              { backgroundColor: colors.brand, opacity: savingScope ? 0.6 : 1 },
                            ]}
                          >
                            <Text style={styles.revokeConfirmText}>
                              {savingScope ? 'Saving...' : 'Save Works'}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    )}

                    {isRevokeOpen && (
                      <View
                        style={[
                          styles.revokeBox,
                          { backgroundColor: colors.roseBg, borderColor: colors.roseBorder },
                        ]}
                      >
                        <View style={styles.revokeWarnRow}>
                          <Ionicons name="warning-outline" size={15} color={colors.rose} />
                          <Text style={[styles.revokeWarnText, { color: colors.rose }]}>
                            {hasStartedOrAccepted
                              ? `${emp.name} has already accepted/started this job. Provide a reason (min 3 chars) to revoke access.`
                              : `${emp.name} has not accepted this job yet. You can revoke their assignment immediately (reason optional).`}
                          </Text>
                        </View>
                        <TextInput
                          value={revokeReason}
                          onChangeText={setRevokeReason}
                          placeholder={
                            hasStartedOrAccepted
                              ? 'Reason for revoking access (required)...'
                              : 'Optional reason for revoking...'
                          }
                          placeholderTextColor={colors.textMuted}
                          style={[
                            styles.revokeInput,
                            {
                              backgroundColor: colors.card,
                              borderColor: colors.roseBorder,
                              color: colors.textPrimary,
                            },
                          ]}
                        />
                        <View style={styles.revokeBtnsRow}>
                          <TouchableOpacity
                            disabled={revokingEmp}
                            onPress={() => {
                              setRevokeTargetEmpId(null);
                              setRevokeReason('');
                            }}
                            style={[
                              styles.revokeCancelBtn,
                              { backgroundColor: colors.card, borderColor: colors.border },
                            ]}
                          >
                            <Text style={[styles.revokeCancelText, { color: colors.textSecondary }]}>
                              Cancel
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            disabled={
                              revokingEmp ||
                              (hasStartedOrAccepted && revokeReason.trim().length < 3)
                            }
                            onPress={() => handleRevokeEmployee(eid, hasStartedOrAccepted)}
                            style={[
                              styles.revokeConfirmBtn,
                              {
                                backgroundColor: '#E11D48',
                                opacity:
                                  revokingEmp ||
                                  (hasStartedOrAccepted && revokeReason.trim().length < 3)
                                    ? 0.5
                                    : 1,
                              },
                            ]}
                          >
                            <Text style={styles.revokeConfirmText}>
                              {revokingEmp
                                ? 'Revoking...'
                                : hasStartedOrAccepted
                                  ? 'Confirm Revoke Access'
                                  : 'Confirm Revoke'}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    )}
                  </View>
                );
              })
            )}

            <View style={[styles.hairline, { backgroundColor: colors.border, marginTop: 8 }]} />

            <Text style={[styles.sectionHeading, { color: colors.textMuted, marginTop: 8 }]}>
              TRANSFER &amp; HANDOVER TRAIL ({activeTransfers.length})
            </Text>
            {activeTransfers.length === 0 ? (
              <Text style={[styles.emptyFlatText, { color: colors.textMuted }]}>
                No transfers recorded for this job.
              </Text>
            ) : (
              activeTransfers.map((log: any, lIdx: number) => (
                <View
                  key={log._id}
                  style={[
                    styles.flatListRow,
                    lIdx > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
                  ]}
                >
                  <View style={styles.transferTrailRow}>
                    <StatusBadge
                      label={log.fromEmployeeId?.name || 'Previous'}
                      tone="rose"
                      compact
                    />
                    <Ionicons name="arrow-forward" size={14} color={colors.textMuted} />
                    <StatusBadge
                      label={log.toEmployeeId?.name || 'New'}
                      tone="emerald"
                      compact
                    />
                    <StatusBadge
                      label={log.transferType || 'Complete'}
                      tone={log.transferType === 'Partial' ? 'blue' : 'amber'}
                      compact
                    />
                  </View>
                  {!!log.reason && (
                    <Text style={[styles.trailReason, { color: colors.textSecondary }]}>
                      Reason: {log.reason}
                    </Text>
                  )}
                  <Text style={[styles.metaLine, { color: colors.textMuted }]}>
                    {formatDateTime(log.switchedAt)}
                    {log.switchedBy?.name ? ` · By ${log.switchedBy.name}` : ''}
                  </Text>
                </View>
              ))
            )}
          </View>
        )}

        {activeTab === 'activity' && (
          <View style={styles.sectionGap}>
            <Text style={[styles.sectionHeading, { color: colors.textMuted }]}>
              EMPLOYEE DAILY WORK UPDATES ({dailyLogs.length})
            </Text>
            {dailyLogs.length === 0 ? (
              <Text style={[styles.emptyFlatText, { color: colors.textMuted }]}>
                No daily work updates logged for this job yet.
              </Text>
            ) : (
              dailyLogs.map((dl: any, dlIdx: number) => (
                <View
                  key={dl._id}
                  style={[
                    styles.flatListRow,
                    dlIdx > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
                  ]}
                >
                  <View style={styles.rowBetween}>
                    <View style={styles.chipsWrap}>
                      <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                        {dl.employeeId?.name || 'Employee'}
                      </Text>
                      <StatusBadge
                        label={dl.workStatus}
                        tone={
                          dl.workStatus === 'Blocked'
                            ? 'rose'
                            : dl.workStatus === 'Did Not Start'
                            ? 'amber'
                            : 'emerald'
                        }
                        compact
                      />
                    </View>
                    <Text style={[styles.metaLine, { color: colors.textMuted }]}>
                      {formatDate(dl.logDate)}
                      {dl.hoursSpent != null ? ` · ${dl.hoursSpent}h` : ''}
                    </Text>
                  </View>
                  <Text style={[styles.logSummary, { color: colors.textSecondary }]}>
                    {dl.summary}
                  </Text>
                </View>
              ))
            )}
          </View>
        )}

        {activeTab === 'submission' && (
          <View>
            <View style={styles.flatKpiStrip}>
              <View style={[styles.quickStripCol, styles.quickStripDivider, { borderRightColor: colors.border }]}>
                <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Current Status</Text>
                <View style={{ marginTop: 6 }}>
                  <StatusBadge label={job.status} tone={getJobStatusTone(job.status)} />
                </View>
              </View>
              <View style={styles.quickStripCol}>
                <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Priority</Text>
                <Text style={[styles.kpiValue, { color: colors.textPrimary }]}>
                  {job.priority || 'Medium'}
                </Text>
              </View>
            </View>

            <View style={[styles.hairline, { backgroundColor: colors.border }]} />

            <View style={styles.flatSectionBlock}>
              <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                Submission &amp; Completion
              </Text>
              <View style={styles.grid2}>
                <View style={[styles.miniCell, { backgroundColor: subtleBg }]}>
                  <Text style={[styles.miniLabel, { color: colors.textMuted }]}>Submitted At</Text>
                  <Text style={[styles.miniValue, { color: colors.textPrimary }]}>
                    {formatDateTime(job.submittedAt)}
                  </Text>
                </View>
                <View style={[styles.miniCell, { backgroundColor: subtleBg }]}>
                  <Text style={[styles.miniLabel, { color: colors.textMuted }]}>Completed At</Text>
                  <Text style={[styles.miniValue, { color: colors.textPrimary }]}>
                    {formatDateTime(job.completedAt)}
                  </Text>
                </View>
                <View style={[styles.miniCell, { backgroundColor: subtleBg }]}>
                  <Text style={[styles.miniLabel, { color: colors.textMuted }]}>Submitted By</Text>
                  <Text style={[styles.miniValue, { color: colors.textPrimary }]}>
                    {job.submittedBy?.name || '-'}
                  </Text>
                </View>
                <View style={[styles.miniCell, { backgroundColor: subtleBg }]}>
                  <Text style={[styles.miniLabel, { color: colors.textMuted }]}>Reviewed By</Text>
                  <Text style={[styles.miniValue, { color: colors.textPrimary }]}>
                    {job.reviewedBy?.name || '-'}
                  </Text>
                </View>
              </View>
              {!!job.submissionRemarks && (
                <Text style={[styles.remarkLine, { color: colors.textSecondary }]}>
                  Submission Remarks: {job.submissionRemarks}
                </Text>
              )}
              {!!job.reviewRemarks && (
                <Text style={[styles.remarkLine, { color: colors.emerald }]}>
                  Review Remarks: {job.reviewRemarks}
                </Text>
              )}
            </View>

            {!!job.remarks && (
              <>
                <View style={[styles.hairline, { backgroundColor: colors.border }]} />
                <View style={styles.flatSectionBlock}>
                  <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>Job Notes</Text>
                  <Text style={[styles.logSummary, { color: colors.textSecondary }]}>
                    {job.remarks}
                  </Text>
                </View>
              </>
            )}

            {Array.isArray(job.employeeAssignments) &&
              job.employeeAssignments.filter((a: any) => a.isActive !== false).length > 0 && (
                <>
                  <View style={[styles.hairline, { backgroundColor: colors.border }]} />
                  <View style={styles.flatSectionBlock}>
                    <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                      Team Member Submission Status
                    </Text>
                    {job.employeeAssignments
                      .filter((a: any) => a.isActive !== false)
                      .map((a: any) => {
                        const empLive = getEmployeeLiveStatus(a, true);
                        const eid = String(a.employeeId?._id || a.employeeId);
                        return (
                          <View
                            key={a._id}
                            style={[styles.subRow, { backgroundColor: subtleBg, borderColor: subtleBorder }]}
                          >
                            <View style={styles.rowBetween}>
                              <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                                {a.employeeId?.name || 'Employee'}
                              </Text>
                              <StatusBadge label={empLive.label} tone={empLive.tone} compact />
                            </View>
                            <Text style={[styles.metaLine, { color: colors.textMuted }]}>
                              {a.submittedAt
                                ? `Submitted ${formatDateTime(a.submittedAt)}`
                                : 'Not submitted yet'}
                            </Text>
                            {isAdminOrCA &&
                              a.workStatus === 'Submitted' &&
                              job.status !== 'Completed' && (
                                <TouchableOpacity
                                  onPress={() =>
                                    handleReopenEmployee(eid, a.employeeId?.name || 'Employee')
                                  }
                                  disabled={reopeningEmpId === eid}
                                  style={[
                                    styles.reopenBtn,
                                    { backgroundColor: colors.amberBg, borderColor: colors.amberBorder },
                                  ]}
                                >
                                  <Ionicons name="refresh" size={13} color={colors.amber} />
                                  <Text style={[styles.reopenText, { color: colors.amber }]}>
                                    {reopeningEmpId === eid ? 'Reopening...' : 'Reopen'}
                                  </Text>
                                </TouchableOpacity>
                              )}
                          </View>
                        );
                      })}
                  </View>
                </>
              )}

            {isAdminOrCA && job.status !== 'Completed' && (
              <View
                style={[
                  styles.flatBlockItem,
                  { backgroundColor: colors.emeraldBg, borderColor: colors.emeraldBorder, marginTop: 8 },
                ]}
              >
                <Text style={[styles.cardTitle, { color: colors.emerald }]}>
                  CA Final Approval &amp; Close Cycle
                </Text>
                {job.status === 'Unassigned' ? (
                  <Text style={[styles.metaLine, { color: colors.amber }]}>
                    Assign at least one employee to this job before marking it Completed.
                  </Text>
                ) : (
                  <>
                    <TextInput
                      value={reviewRemarks}
                      onChangeText={setReviewRemarks}
                      placeholder="Optional CA review remarks..."
                      placeholderTextColor={colors.textMuted}
                      style={[
                        styles.input,
                        {
                          backgroundColor: colors.card,
                          borderColor: colors.emeraldBorder,
                          color: colors.textPrimary,
                        },
                      ]}
                    />
                    <View style={styles.approvalBtns}>
                      {job.status === 'Submitted for Review' && (
                        <TouchableOpacity
                          onPress={() => handleMarkJobCompleted('revision')}
                          disabled={completingJob}
                          style={[
                            styles.revisionBtn,
                            { backgroundColor: colors.amberBg, borderColor: colors.amberBorder },
                          ]}
                        >
                          <Text style={[styles.revisionText, { color: colors.amber }]}>
                            Send Back
                          </Text>
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity
                        onPress={() => handleMarkJobCompleted('approve')}
                        disabled={completingJob}
                        style={[styles.approveBtn, { backgroundColor: '#059669' }]}
                      >
                        {completingJob ? (
                          <ActivityIndicator color="#FFFFFF" />
                        ) : (
                          <Text style={styles.approveText}>Approve &amp; Mark Completed</Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  </>
                )}
              </View>
            )}
          </View>
        )}
          </View>
        </ScrollView>
      </ImageBackground>

      <TransferJobModal
        visible={transferOpen}
        onClose={() => {
          setTransferOpen(false);
          setTransferFromEmpId('');
        }}
        job={job}
        employees={allEmployees}
        mode="admin"
        defaultFromEmployeeId={transferFromEmpId || undefined}
        onTransferred={async () => {
          setTransferFromEmpId('');
          await refreshJob();
        }}
      />

      <MissingDocumentModal
        visible={missingDocModalOpen}
        onClose={() => setMissingDocModalOpen(false)}
        job={job}
        onCreated={refreshJob}
      />

      <EmployeeStatusModal
        visible={statusModalOpen}
        job={job}
        myAssignment={myAssignment}
        onClose={() => setStatusModalOpen(false)}
        onUpdated={refreshJob}
        onOpenMissingDoc={() => setMissingDocModalOpen(true)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1 },
  headerWrap: {
    borderBottomWidth: 1,
  },
  heroBannerWrap: {
    overflow: 'hidden',
  },
  heroScrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(11, 25, 56, 0.24)',
  },
  headerBannerInner: {
    paddingTop: 10,
    paddingBottom: 13,
    gap: 11,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 10,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: { flex: 1, gap: 2 },
  headerRightBtns: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    paddingHorizontal: 16,
    gap: 8,
  },
  codeBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  codeText: { fontSize: 11.5, fontWeight: '800' },
  clientTitle: { fontSize: 18, fontWeight: '800', letterSpacing: -0.2 },
  metaLine: { fontSize: 12 },
  tabScroll: {
    backgroundColor: 'transparent',
  },
  tabBar: {
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  tabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 11,
    borderBottomWidth: 2.5,
  },
  tabDivider: {
    width: 1,
    height: 16,
  },
  tabText: { fontSize: 13 },
  tabCount: { paddingHorizontal: 7, paddingVertical: 1.5, borderRadius: 999 },
  tabCountText: { fontSize: 11, fontWeight: '700' },
  scrollPageContent: { flexGrow: 1, paddingBottom: 34 },
  body: { paddingHorizontal: 16, paddingTop: 4 },
  empStatusControlBar: { paddingTop: 12 },
  empStatusInner: { gap: 10 },
  empStatusBtns: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  empStartBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 11,
  },
  empStartBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  empStatusSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 11,
    borderWidth: 1,
  },
  empStatusSecondaryText: { fontSize: 13, fontWeight: '700' },
  sectionGap: { gap: 12, paddingTop: 10 },
  hairline: {
    height: StyleSheet.hairlineWidth || 1,
    width: '100%',
  },
  contactFlatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
  },
  contactFlatValue: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '600',
  },
  quickStrip: {
    flexDirection: 'row',
    paddingVertical: 14,
  },
  flatKpiStrip: {
    flexDirection: 'row',
    paddingVertical: 14,
  },
  quickStripCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    gap: 4,
  },
  quickStripDivider: {
    borderRightWidth: 1,
  },
  quickTileVal: { fontSize: 13.5, fontWeight: '800', marginTop: 2, textAlign: 'center' },
  quickTileSub: { fontSize: 11, fontWeight: '500', textAlign: 'center' },
  flatSectionBlock: {
    paddingVertical: 16,
    gap: 12,
  },
  flatSectionTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  sectionIconSolid: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  workDetailFlatItem: {
    paddingVertical: 6,
    gap: 8,
  },
  workTitleTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  workTitleCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  workBreadcrumb: {
    fontSize: 11,
    fontWeight: '500',
  },
  workTitlePlain: {
    fontSize: 15.5,
    fontWeight: '800',
  },
  workMetaStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 2,
  },
  workMetaCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
    paddingRight: 8,
  },
  workMetaColPad: {
    paddingLeft: 10,
  },
  workMetaVal: {
    fontSize: 13,
    fontWeight: '700',
  },
  workSubMetaLine: {
    fontSize: 12,
    fontWeight: '500',
  },
  workDescLine: {
    fontSize: 12,
    lineHeight: 17,
  },
  flatListRow: {
    paddingVertical: 13,
    gap: 5,
  },
  flatBlockItem: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 13,
    gap: 9,
  },
  flatEmptyWrap: {
    paddingVertical: 16,
    alignItems: 'center',
    gap: 10,
  },
  emptyFlatText: {
    fontSize: 13.5,
    textAlign: 'center',
    paddingVertical: 10,
  },
  dueHeroFlat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 12,
    borderWidth: 1,
    padding: 13,
    marginVertical: 14,
  },
  linkText: { fontSize: 13, fontWeight: '700' },
  kpiLabel: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  kpiValue: { fontSize: 15, fontWeight: '800', marginTop: 2 },
  dueHeroIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dueHeroVal: { fontSize: 16.5, fontWeight: '800', marginTop: 2 },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  cardHeaderRow: { gap: 6 },
  cardTitle: { fontSize: 14, fontWeight: '700' },
  scheduleList: { gap: 8, marginTop: 4 },
  scheduleItem: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    gap: 5,
  },
  schedulePeriod: { fontSize: 12.5, fontWeight: '700' },
  scheduleGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  scheduleMeta: { fontSize: 11.5, fontWeight: '600' },
  emptySmall: { fontSize: 12.5, textAlign: 'center', paddingVertical: 8 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionHeading: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  transferBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
  },
  transferBtnText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '700' },
  teamHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  assignPanel: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 13,
    gap: 10,
  },
  assignTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  assignTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  assignCountText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  assignSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  assignSearchInput: {
    flex: 1,
    fontSize: 12.5,
    padding: 0,
  },
  candidateListBox: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
  },
  candidateScroll: {
    maxHeight: 200,
  },
  candidateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  candidateName: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  candidateSub: {
    fontSize: 11,
    marginTop: 1,
  },
  assignFooterBtns: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  assignCancelBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  assignCancelText: {
    fontSize: 12,
    fontWeight: '600',
  },
  assignSubmitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  emptyAssignCta: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 11,
    marginTop: 4,
  },
  empActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  revokeBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  revokeWarnRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  revokeWarnText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: '600',
  },
  revokeInput: {
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 12,
  },
  revokeBtnsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 7,
  },
  revokeCancelBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  revokeCancelText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  revokeConfirmBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  revokeConfirmText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  scopeWrap: { gap: 6 },
  scopeBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  scopeLabel: { fontSize: 11.5, fontWeight: '700' },
  scopeWorkPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    maxWidth: '100%',
  },
  scopeWorkText: { fontSize: 11.5, fontWeight: '700', flexShrink: 1 },
  empHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  infoBanner: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 3 },
  infoBannerTitle: { fontSize: 11.5, fontWeight: '700' },
  infoBannerSub: { fontSize: 11.5 },
  rejectedNote: { fontSize: 11.5, fontWeight: '600' },
  reopenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
  },
  reopenText: { fontSize: 11.5, fontWeight: '700' },
  transferTrailRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  trailReason: { fontSize: 12.5, lineHeight: 18 },
  logSummary: { fontSize: 13, lineHeight: 19 },
  grid2: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  clientCompactSection: {
    paddingTop: 14,
    paddingBottom: 6,
    gap: 8,
  },
  clientCodeMuted: { fontSize: 11.5, fontWeight: '700' },
  clientInlinePair: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
  },
  clientInlineCol: { flex: 1, minWidth: 0, gap: 1, paddingRight: 10 },
  clientInlineColRight: { paddingRight: 0, paddingLeft: 12 },
  clientInlineSep: { width: 1, height: 28 },
  clientInlineLabel: { fontSize: 10.5, fontWeight: '600' },
  clientInlineVal: { fontSize: 13.5, fontWeight: '700' },
  clientCompactContactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
  },
  clientCompactContactText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
  },
  miniCell: { width: '48%', borderRadius: 11, padding: 10, gap: 3 },
  miniCellFull: { width: '100%', borderRadius: 11, padding: 10, gap: 5 },
  miniLabel: { fontSize: 11 },
  miniValue: { fontSize: 12.5, fontWeight: '700' },
  contactStack: { gap: 6, marginTop: 1 },
  contactLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 1,
  },
  contactValue: { flex: 1, fontSize: 12.5, fontWeight: '700' },
  remarkLine: { fontSize: 12.5, lineHeight: 18 },
  subRow: { borderRadius: 11, borderWidth: 1, padding: 10, gap: 6 },
  input: {
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
  },
  approvalBtns: { flexDirection: 'row', gap: 8 },
  revisionBtn: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
  },
  revisionText: { fontSize: 12.5, fontWeight: '700' },
  approveBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 11,
    alignItems: 'center',
  },
  approveText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '700' },
});
