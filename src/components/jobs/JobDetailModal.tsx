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
import { EmployeeItem } from '../../types';
import { formatDate, formatDateTime } from '../../utils/fileHelper';
import {
  getEmployeeLiveStatus,
  getJobLiveStatus,
  getJobStatusTone,
} from '../../utils/jobStatusHelper';
import { StatusBadge } from '../common/StatusBadge';
import { ClientDocumentsPanel } from '../documents/ClientDocumentsPanel';
import { TransferJobModal } from './TransferJobModal';

export type JobDetailTab = 'dates' | 'docs' | 'team' | 'activity' | 'submission';

export const getJobEmployees = (job: any): any[] => {
  if (Array.isArray(job?.employees) && job.employees.length > 0) return job.employees;
  if (job?.employeeId && typeof job.employeeId === 'object') return [job.employeeId];
  return [];
};

export const getJobWorks = (job: any): any[] => {
  if (Array.isArray(job?.works) && job.works.length > 0) return job.works;
  if (job?.workMasterId && typeof job.workMasterId === 'object') return [job.workMasterId];
  return [];
};

export const getJobDocuments = (
  job: any
): { name: string; source: string; fileName?: string }[] => {
  const seen = new Map<string, { name: string; source: string; fileName?: string }>();
  for (const w of getJobWorks(job)) {
    const defaults: string[] = Array.isArray(w?.defaultDocuments) ? w.defaultDocuments : [];
    const files: any[] = Array.isArray(w?.defaultDocumentFiles) ? w.defaultDocumentFiles : [];
    for (const docName of defaults) {
      if (!docName) continue;
      const matchedFile = files.find((f) => f.documentName === docName);
      if (!seen.has(docName)) {
        seen.set(docName, {
          name: docName,
          source: w.workName || 'Work Master',
          fileName: matchedFile?.fileName,
        });
      }
    }
  }
  const requested: any[] = Array.isArray(job?.clientWorkMappingId?.requestedDocuments)
    ? job.clientWorkMappingId.requestedDocuments
    : [];
  for (const item of requested) {
    const name = typeof item === 'string' ? item : item?.name || item?.documentName || '';
    if (name && !seen.has(name)) {
      seen.set(name, { name, source: 'Requested from Client' });
    }
  }
  return Array.from(seen.values());
};

export const getPrimaryDueDate = (job: any): string | null => {
  if (job?.dueDate) return job.dueDate;
  for (const w of getJobWorks(job)) {
    const tax = w?.taxId;
    if (tax && typeof tax === 'object') {
      if (tax.extendedDueDate) return tax.extendedDueDate;
      if (tax.originalDueDate) return tax.originalDueDate;
      if (Array.isArray(tax.filingSchedule) && tax.filingSchedule[0]?.filingDate) {
        return tax.filingSchedule[0].filingDate;
      }
    }
  }
  return null;
};

interface JobDetailModalProps {
  visible: boolean;
  job: any | null;
  initialTab: JobDetailTab;
  isAdminOrCA: boolean;
  allEmployees: EmployeeItem[];
  onClose: () => void;
  onJobUpdated: () => Promise<void>;
  onRefreshSingleJob: (job: any) => void;
  onOpenWhatsAppImport?: (clientId: string, presetDocName?: string) => void;
}

export const JobDetailModal: React.FC<JobDetailModalProps> = ({
  visible,
  job,
  initialTab,
  isAdminOrCA,
  allEmployees,
  onClose,
  onJobUpdated,
  onRefreshSingleJob,
  onOpenWhatsAppImport,
}) => {
  const { colors } = useTheme();
  const [activeTab, setActiveTab] = useState<JobDetailTab>(initialTab);
  const [reviewRemarks, setReviewRemarks] = useState('');
  const [completingJob, setCompletingJob] = useState(false);
  const [reopeningEmpId, setReopeningEmpId] = useState<string | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);

  useEffect(() => {
    if (visible && job) {
      setActiveTab(initialTab);
      setReviewRemarks(job.reviewRemarks || '');
    }
  }, [visible, job, initialTab]);

  if (!job) return null;

  const activeClientName =
    job.companyName || job.clientId?.businessName || job.clientId?.name || 'Client';
  const activePan = job.clientId?.pan || '';
  const activeWorks = getJobWorks(job);
  const activeDocs = getJobDocuments(job);
  const activeEmployees = getJobEmployees(job);
  const activeTransfers = Array.isArray(job.switchHistory) ? job.switchHistory : [];
  const dailyLogs = Array.isArray(job.dailyLogs) ? job.dailyLogs : [];
  const live = getJobLiveStatus(job);

  const jobClientId =
    typeof job.clientId === 'object' ? job.clientId?._id || job.clientId?.id : job.clientId;

  const handleReopenEmployee = async (employeeId: string, employeeName: string) => {
    try {
      setReopeningEmpId(employeeId);
      const res = await api.patch(`/jobs/${job._id}/reopen-employee`, {
        employeeId,
        remarks: 'Reopened by Admin from Mobile Job View',
      });
      Alert.alert('Task Reopened', res.data?.message || `Reopened ${employeeName}'s task.`);
      await onJobUpdated();
      const fresh = await api.get(`/jobs/${job._id}`);
      if (fresh.data?.data) onRefreshSingleJob(fresh.data.data);
    } catch (err: any) {
      Alert.alert('Failed', err?.response?.data?.message || 'Failed to reopen task');
    } finally {
      setReopeningEmpId(null);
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
      onClose();
      await onJobUpdated();
    } catch (err: any) {
      Alert.alert('Review Failed', err?.response?.data?.message || 'Failed to update job review');
    } finally {
      setCompletingJob(false);
    }
  };

  const tabs: { key: JobDetailTab; label: string; icon: any; count: number | null }[] = [
    { key: 'dates', label: 'Dates', icon: 'calendar-outline', count: null },
    { key: 'docs', label: 'Documents', icon: 'document-text-outline', count: activeDocs.length },
    { key: 'team', label: 'Team', icon: 'people-outline', count: activeEmployees.length },
    { key: 'activity', label: 'Daily Logs', icon: 'pulse-outline', count: dailyLogs.length },
    { key: 'submission', label: 'Submissions', icon: 'checkmark-done-outline', count: null },
  ];

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        {/* Header */}
        <View style={[styles.header, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
          <View style={styles.headerTop}>
            <View style={styles.headerLeft}>
              <View style={styles.codeBadgeRow}>
                <View style={[styles.codeBadge, { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder }]}>
                  <Text style={[styles.codeText, { color: colors.brandText }]}>{job.jobCode}</Text>
                </View>
                <StatusBadge label={live.label} tone={live.tone} compact />
              </View>
              <Text numberOfLines={2} style={[styles.clientTitle, { color: colors.textPrimary }]}>
                {activeClientName}
              </Text>
              <Text style={[styles.metaLine, { color: colors.textMuted }]}>
                {[
                  job.jobType || 'Client Work',
                  activePan ? `PAN: ${activePan}` : null,
                  job.period ? `Period: ${job.period}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={[styles.closeBtn, { backgroundColor: colors.bg }]}>
              <Ionicons name="close" size={22} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          {/* Segmented Tab Bar */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabBar}
          >
            {tabs.map((tab) => {
              const active = activeTab === tab.key;
              return (
                <TouchableOpacity
                  key={tab.key}
                  onPress={() => setActiveTab(tab.key)}
                  style={[
                    styles.tabBtn,
                    {
                      backgroundColor: active ? colors.brand : colors.bg,
                      borderColor: active ? colors.brand : colors.border,
                    },
                  ]}
                >
                  <Ionicons
                    name={tab.icon}
                    size={14}
                    color={active ? '#FFFFFF' : colors.textSecondary}
                  />
                  <Text style={[styles.tabText, { color: active ? '#FFFFFF' : colors.textSecondary }]}>
                    {tab.label}
                  </Text>
                  {tab.count !== null && (
                    <View
                      style={[
                        styles.tabCount,
                        { backgroundColor: active ? 'rgba(255,255,255,0.22)' : colors.cardSecondary },
                      ]}
                    >
                      <Text
                        style={[
                          styles.tabCountText,
                          { color: active ? '#FFFFFF' : colors.textSecondary },
                        ]}
                      >
                        {tab.count}
                      </Text>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Body */}
        <ScrollView contentContainerStyle={styles.body}>
          {activeTab === 'dates' && (
            <View style={styles.sectionGap}>
              <View style={styles.kpiRow}>
                <View style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Work Given</Text>
                  <Text style={[styles.kpiValue, { color: colors.textPrimary }]}>
                    {formatDate(job.clientWorkMappingId?.workGivenDate)}
                  </Text>
                </View>
                <View style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Assigned On</Text>
                  <Text style={[styles.kpiValue, { color: colors.textPrimary }]}>
                    {formatDate(job.assignedAt)}
                  </Text>
                </View>
              </View>

              <View
                style={[
                  styles.dueHero,
                  { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder },
                ]}
              >
                <View style={[styles.dueHeroIcon, { backgroundColor: colors.brand }]}>
                  <Ionicons name="calendar" size={18} color="#FFFFFF" />
                </View>
                <View>
                  <Text style={[styles.kpiLabel, { color: colors.brandText }]}>Primary Due Date</Text>
                  <Text style={[styles.dueHeroVal, { color: colors.brandText }]}>
                    {formatDate(getPrimaryDueDate(job))}
                  </Text>
                </View>
              </View>

              {activeWorks.length > 0 ? (
                activeWorks.map((w: any, idx: number) => {
                  const tax = w?.taxId && typeof w.taxId === 'object' ? w.taxId : null;
                  const schedule = Array.isArray(tax?.filingSchedule) ? tax.filingSchedule : [];
                  return (
                    <View
                      key={w?._id || idx}
                      style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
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
                                { backgroundColor: colors.bg, borderColor: colors.border },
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
                        <Text style={[styles.emptySmall, { color: colors.textMuted }]}>
                          No Tax Calendar periods configured for this work.
                        </Text>
                      )}
                    </View>
                  );
                })
              ) : (
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={[styles.emptySmall, { color: colors.textMuted }]}>
                    No linked works or tax calendars found for this job.
                  </Text>
                </View>
              )}
            </View>
          )}

          {activeTab === 'docs' && (
            <View style={styles.sectionGap}>
              {jobClientId ? (
                <ClientDocumentsPanel
                  clientId={String(jobClientId)}
                  clientName={activeClientName}
                  requiredDocumentNames={activeDocs.map((d) => d.name)}
                  onOpenWhatsAppImport={onOpenWhatsAppImport}
                />
              ) : activeDocs.length === 0 ? (
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={[styles.emptySmall, { color: colors.textMuted }]}>
                    No required documents linked to this job.
                  </Text>
                </View>
              ) : (
                activeDocs.map((doc, idx) => (
                  <View
                    key={`${doc.name}-${idx}`}
                    style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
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
                {isAdminOrCA && job.status !== 'Completed' && activeEmployees.length > 0 && (
                  <TouchableOpacity
                    onPress={() => setTransferOpen(true)}
                    style={[styles.transferBtn, { backgroundColor: '#D97706' }]}
                  >
                    <Ionicons name="repeat" size={14} color="#FFFFFF" />
                    <Text style={styles.transferBtnText}>Transfer</Text>
                  </TouchableOpacity>
                )}
              </View>

              {activeEmployees.length === 0 ? (
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={[styles.emptySmall, { color: colors.textMuted }]}>
                    No employees assigned yet.
                  </Text>
                </View>
              ) : (
                activeEmployees.map((emp: any, idx: number) => {
                  const eid = String(emp._id || emp.id);
                  const assignInfo = (job.employeeAssignments || []).find(
                    (a: any) =>
                      String(a.employeeId?._id || a.employeeId) === eid && a.isActive !== false
                  );
                  const empLive = getEmployeeLiveStatus(assignInfo, true);
                  const isEmpSubmitted = assignInfo?.workStatus === 'Submitted';

                  return (
                    <View
                      key={eid || idx}
                      style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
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
                              <StatusBadge
                                key={w?._id || wIdx}
                                label={w?.workName || 'Work'}
                                tone="blue"
                                compact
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

                      {isAdminOrCA && isEmpSubmitted && job.status !== 'Completed' && (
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
                            {reopeningEmpId === eid ? 'Reopening...' : 'Reopen Task'}
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  );
                })
              )}

              <Text style={[styles.sectionHeading, { color: colors.textMuted, marginTop: 8 }]}>
                TRANSFER &amp; HANDOVER TRAIL ({activeTransfers.length})
              </Text>
              {activeTransfers.length === 0 ? (
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={[styles.emptySmall, { color: colors.textMuted }]}>
                    No transfers recorded for this job.
                  </Text>
                </View>
              ) : (
                activeTransfers.map((log: any) => (
                  <View
                    key={log._id}
                    style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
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
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={[styles.emptySmall, { color: colors.textMuted }]}>
                    No daily work updates logged for this job yet.
                  </Text>
                </View>
              ) : (
                dailyLogs.map((dl: any) => (
                  <View
                    key={dl._id}
                    style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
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
            <View style={styles.sectionGap}>
              <View style={styles.kpiRow}>
                <View style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Current Status</Text>
                  <View style={{ marginTop: 6 }}>
                    <StatusBadge label={job.status} tone={getJobStatusTone(job.status)} />
                  </View>
                </View>
                <View style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Priority</Text>
                  <Text style={[styles.kpiValue, { color: colors.textPrimary }]}>
                    {job.priority || 'Medium'}
                  </Text>
                </View>
              </View>

              <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                  Submission &amp; Completion
                </Text>
                <View style={styles.grid2}>
                  <View style={[styles.miniCell, { backgroundColor: colors.bg }]}>
                    <Text style={[styles.miniLabel, { color: colors.textMuted }]}>Submitted At</Text>
                    <Text style={[styles.miniValue, { color: colors.textPrimary }]}>
                      {formatDateTime(job.submittedAt)}
                    </Text>
                  </View>
                  <View style={[styles.miniCell, { backgroundColor: colors.bg }]}>
                    <Text style={[styles.miniLabel, { color: colors.textMuted }]}>Completed At</Text>
                    <Text style={[styles.miniValue, { color: colors.textPrimary }]}>
                      {formatDateTime(job.completedAt)}
                    </Text>
                  </View>
                  <View style={[styles.miniCell, { backgroundColor: colors.bg }]}>
                    <Text style={[styles.miniLabel, { color: colors.textMuted }]}>Submitted By</Text>
                    <Text style={[styles.miniValue, { color: colors.textPrimary }]}>
                      {job.submittedBy?.name || '-'}
                    </Text>
                  </View>
                  <View style={[styles.miniCell, { backgroundColor: colors.bg }]}>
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
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>Job Notes</Text>
                  <Text style={[styles.logSummary, { color: colors.textSecondary }]}>
                    {job.remarks}
                  </Text>
                </View>
              )}

              {Array.isArray(job.employeeAssignments) &&
                job.employeeAssignments.filter((a: any) => a.isActive !== false).length > 0 && (
                  <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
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
                            style={[styles.subRow, { backgroundColor: colors.bg, borderColor: colors.border }]}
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
                )}

              {isAdminOrCA && job.status !== 'Completed' && (
                <View
                  style={[
                    styles.card,
                    { backgroundColor: colors.emeraldBg, borderColor: colors.emeraldBorder },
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
        </ScrollView>

        <TransferJobModal
          visible={transferOpen}
          onClose={() => setTransferOpen(false)}
          job={job}
          employees={allEmployees}
          mode="admin"
          onTransferred={async () => {
            onClose();
            await onJobUpdated();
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
    borderBottomWidth: 1,
    paddingTop: 12,
    paddingBottom: 10,
    gap: 10,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    gap: 10,
  },
  headerLeft: { flex: 1, gap: 5 },
  codeBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  codeBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  codeText: { fontSize: 12, fontWeight: '800' },
  clientTitle: { fontSize: 17, fontWeight: '800' },
  metaLine: { fontSize: 11.5 },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBar: {
    paddingHorizontal: 16,
    gap: 8,
  },
  tabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 11,
    borderWidth: 1,
  },
  tabText: { fontSize: 12, fontWeight: '700' },
  tabCount: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
  },
  tabCountText: { fontSize: 10, fontWeight: '800' },
  body: { padding: 16, paddingBottom: 34 },
  sectionGap: { gap: 12 },
  kpiRow: { flexDirection: 'row', gap: 10 },
  kpiCard: {
    flex: 1,
    borderRadius: 15,
    borderWidth: 1,
    padding: 13,
    gap: 4,
  },
  kpiLabel: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  kpiValue: { fontSize: 15, fontWeight: '800', marginTop: 2 },
  dueHero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
  },
  dueHeroIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dueHeroVal: { fontSize: 16.5, fontWeight: '800', marginTop: 2 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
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
  miniCell: { width: '48%', borderRadius: 11, padding: 10, gap: 3 },
  miniLabel: { fontSize: 11 },
  miniValue: { fontSize: 12.5, fontWeight: '700' },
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
