import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { EmployeeItem, isAdminRole } from '../types';
import { exportCsvFile, formatDate } from '../utils/fileHelper';
import { getEmployeeLiveStatus, getJobLiveStatus } from '../utils/jobStatusHelper';
import { AppHeader } from '../components/common/AppHeader';
import { FilterPickerModal, PickerOption } from '../components/common/FilterPickerModal';
import { StatusBadge } from '../components/common/StatusBadge';
import {
  getJobDocuments,
  getJobEmployees,
  getJobWorks,
  getPrimaryDueDate,
  JobDetailModal,
  JobDetailTab,
} from '../components/jobs/JobDetailModal';

interface JobViewScreenProps {
  onOpenWhatsAppImportForClient?: (clientId: string, presetDocName?: string) => void;
}

export const JobViewScreen: React.FC<JobViewScreenProps> = ({
  onOpenWhatsAppImportForClient,
}) => {
  const { user } = useAuth();
  const { colors } = useTheme();
  const isAdminOrCA = isAdminRole(user?.role);

  const [jobs, setJobs] = useState<any[]>([]);
  const [allEmployees, setAllEmployees] = useState<EmployeeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // View Mode: clean mobile Cards OR horizontal Spreadsheet Grid (same columns as web)
  const [viewMode, setViewMode] = useState<'cards' | 'grid'>('cards');

  // Filters (independent reset matching JobViewPage.tsx)
  const [search, setSearch] = useState('');
  const [jobTypeFilter, setJobTypeFilter] = useState('All');
  const [clientFilter, setClientFilter] = useState('All');
  const [employeeFilter, setEmployeeFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [activePicker, setActivePicker] = useState<
    'type' | 'client' | 'employee' | 'status' | null
  >(null);

  // Active modal
  const [activeJob, setActiveJob] = useState<any | null>(null);
  const [modalTab, setModalTab] = useState<JobDetailTab>('dates');

  const loadJobs = useCallback(async (isPull = false) => {
    try {
      if (isPull) setRefreshing(true);
      else setLoading(true);
      const [jobsRes, empsRes] = await Promise.all([
        api.get('/jobs?limit=200'),
        api.get('/employees?limit=200').catch(() => ({ data: { data: { employees: [] } } })),
      ]);
      setJobs(jobsRes.data?.data?.jobs || []);
      setAllEmployees(empsRes.data?.data?.employees || []);
    } catch (err: any) {
      Alert.alert('Load Failed', err?.response?.data?.message || 'Failed to load Job View data');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const employeeOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const emp of allEmployees) {
      const id = emp?._id || emp?.id;
      if (id && emp?.name) map.set(String(id), emp.name);
    }
    for (const job of jobs) {
      for (const emp of getJobEmployees(job)) {
        const id = emp?._id || emp?.id;
        if (id && emp?.name) map.set(String(id), emp.name);
      }
    }
    return Array.from(map.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [allEmployees, jobs]);

  const clientOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const job of jobs) {
      const c = job.clientId;
      const id = c?._id || c?.id || (typeof c === 'string' ? c : '');
      const name = job.companyName || c?.businessName || c?.name || '';
      if (id && name) map.set(String(id), name);
    }
    return Array.from(map.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [jobs]);

  const handleFilterSelect = (kind: 'type' | 'client' | 'employee' | 'status', val: string) => {
    if (kind === 'type') {
      setJobTypeFilter(val);
      if (val !== 'All') {
        setSearch('');
        setClientFilter('All');
        setEmployeeFilter('All');
        setStatusFilter('All');
      }
    } else if (kind === 'client') {
      setClientFilter(val);
      if (val !== 'All') {
        setSearch('');
        setJobTypeFilter('All');
        setEmployeeFilter('All');
        setStatusFilter('All');
      }
    } else if (kind === 'employee') {
      setEmployeeFilter(val);
      if (val !== 'All') {
        setSearch('');
        setJobTypeFilter('All');
        setClientFilter('All');
        setStatusFilter('All');
      }
    } else {
      setStatusFilter(val);
      if (val !== 'All') {
        setSearch('');
        setJobTypeFilter('All');
        setClientFilter('All');
        setEmployeeFilter('All');
      }
    }
  };

  const hasActiveFilter =
    search.trim() !== '' ||
    jobTypeFilter !== 'All' ||
    clientFilter !== 'All' ||
    employeeFilter !== 'All' ||
    statusFilter !== 'All';

  const resetAllFilters = () => {
    setSearch('');
    setJobTypeFilter('All');
    setClientFilter('All');
    setEmployeeFilter('All');
    setStatusFilter('All');
  };

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs.filter((job) => {
      if (jobTypeFilter !== 'All' && (job.jobType || 'Client Work') !== jobTypeFilter) return false;
      if (statusFilter !== 'All' && job.status !== statusFilter) return false;

      if (employeeFilter !== 'All') {
        const matchEmp = getJobEmployees(job).some(
          (e) => String(e?._id || e?.id) === employeeFilter
        );
        if (!matchEmp) return false;
      }

      if (clientFilter !== 'All') {
        const cid = String(job.clientId?._id || job.clientId?.id || job.clientId || '');
        if (cid !== clientFilter) return false;
      }

      if (!q) return true;
      const clientName = (
        job.companyName ||
        job.clientId?.businessName ||
        job.clientId?.name ||
        ''
      ).toLowerCase();
      const pan = (job.clientId?.pan || '').toLowerCase();
      const jobCode = (job.jobCode || '').toLowerCase();
      const workNames = getJobWorks(job)
        .map((w) => (w?.workName || '').toLowerCase())
        .join(' ');
      const empNames = getJobEmployees(job)
        .map((e) => (e?.name || '').toLowerCase())
        .join(' ');
      return (
        jobCode.includes(q) ||
        clientName.includes(q) ||
        pan.includes(q) ||
        workNames.includes(q) ||
        empNames.includes(q)
      );
    });
  }, [jobs, search, jobTypeFilter, statusFilter, employeeFilter, clientFilter]);

  const handleExportCsv = async () => {
    if (filteredJobs.length === 0) {
      Alert.alert('Nothing to Export', 'No jobs match the current filters.');
      return;
    }
    const headers = [
      'Job Code',
      'Client',
      'PAN',
      'Work(s)',
      'Assigned Date',
      'Due Date',
      'Documents Count',
      'Assigned Team',
      'Transfers',
      'Status',
    ];
    const rows = filteredJobs.map((job) => {
      const client = job.companyName || job.clientId?.businessName || job.clientId?.name || '';
      const pan = job.clientId?.pan || '';
      const works = getJobWorks(job)
        .map((w) => w?.workName || '')
        .filter(Boolean)
        .join('; ');
      const emps = getJobEmployees(job)
        .map((e) => e?.name || '')
        .filter(Boolean)
        .join('; ');
      const docs = getJobDocuments(job).length;
      const transfers = Array.isArray(job.switchHistory) ? job.switchHistory.length : 0;
      return [
        job.jobCode || '',
        client,
        pan,
        works,
        formatDate(job.assignedAt),
        formatDate(getPrimaryDueDate(job)),
        String(docs),
        emps || 'Unassigned',
        String(transfers),
        job.status || '',
      ];
    });
    const csv = [headers, ...rows]
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    try {
      await exportCsvFile(csv, `job-view-${new Date().toISOString().slice(0, 10)}.csv`);
    } catch (err: any) {
      Alert.alert('Export Failed', err?.message || 'Could not export CSV');
    }
  };

  const openModal = (job: any, tab: JobDetailTab) => {
    setActiveJob(job);
    setModalTab(tab);
  };

  const pickerConfig = useMemo((): {
    title: string;
    selected: string;
    options: PickerOption[];
  } => {
    if (activePicker === 'type') {
      return {
        title: 'Filter by Job Type',
        selected: jobTypeFilter,
        options: [
          { value: 'All', label: 'All Types' },
          { value: 'Client Work', label: 'Client Work' },
          { value: 'Internal', label: 'Internal' },
          { value: 'Others', label: 'Others' },
        ],
      };
    }
    if (activePicker === 'client') {
      return {
        title: 'Filter by Client',
        selected: clientFilter,
        options: [{ value: 'All', label: 'All Clients' }, ...clientOptions],
      };
    }
    if (activePicker === 'employee') {
      return {
        title: 'Filter by Employee',
        selected: employeeFilter,
        options: [{ value: 'All', label: 'All Employees' }, ...employeeOptions],
      };
    }
    return {
      title: 'Filter by Status',
      selected: statusFilter,
      options: [
        { value: 'All', label: 'All Statuses' },
        { value: 'Assigned', label: 'Assigned' },
        { value: 'In Progress', label: 'In Progress' },
        { value: 'Submitted for Review', label: 'Submitted for Review' },
        { value: 'Completed', label: 'Completed' },
        { value: 'Unassigned', label: 'Unassigned' },
      ],
    };
  }, [
    activePicker,
    jobTypeFilter,
    clientFilter,
    employeeFilter,
    statusFilter,
    clientOptions,
    employeeOptions,
  ]);

  const activeClientLabel =
    clientOptions.find((c) => c.value === clientFilter)?.label || 'All Clients';
  const activeEmpLabel =
    employeeOptions.find((e) => e.value === employeeFilter)?.label || 'All Employees';

  const renderJobCard = ({ item: job, index }: { item: any; index: number }) => {
    const clientName = job.companyName || job.clientId?.businessName || job.clientId?.name || 'Client';
    const pan = job.clientId?.pan || '';
    const works = getJobWorks(job);
    const emps = getJobEmployees(job);
    const docs = getJobDocuments(job);
    const transfersCount = Array.isArray(job.switchHistory) ? job.switchHistory.length : 0;
    const primaryDue = getPrimaryDueDate(job);
    const live = getJobLiveStatus(job);

    const assignList = Array.isArray(job.employeeAssignments) ? job.employeeAssignments : [];
    const sortedEmps = [...emps].sort((a, b) => {
      const rank = (e: any) => {
        const rec = assignList.find(
          (r: any) => String(r.employeeId?._id || r.employeeId) === String(e._id || e.id) && r.isActive !== false
        );
        if (rec?.acceptanceStatus === 'Rejected') return 0;
        if (rec?.todayLog?.workStatus === 'Blocked') return 1;
        if (rec?.acceptanceStatus === 'Pending') return 2;
        return 3;
      };
      return rank(a) - rank(b);
    });
    const visibleEmps = sortedEmps.slice(0, 2);
    const extraCount = Math.max(0, sortedEmps.length - 2);

    return (
      <View style={[styles.jobCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {/* Top Row: # + Job Code + Status */}
        <View style={styles.cardTop}>
          <View style={styles.codeGroup}>
            <Text style={[styles.rowNum, { color: colors.textMuted }]}>#{index + 1}</Text>
            <View style={[styles.codePill, { backgroundColor: colors.bg, borderColor: colors.border }]}>
              <Text style={[styles.codePillText, { color: colors.textPrimary }]}>{job.jobCode}</Text>
            </View>
            {!!job.period && (
              <Text style={[styles.periodText, { color: colors.textMuted }]}>{job.period}</Text>
            )}
          </View>
          <StatusBadge label={live.label} tone={live.tone} compact />
        </View>

        {/* Client Row */}
        <View style={styles.clientSection}>
          <View style={styles.clientTitleRow}>
            {(job.jobType === 'Internal' || job.jobType === 'Others') && (
              <StatusBadge
                label={job.jobType}
                tone={job.jobType === 'Internal' ? 'purple' : 'slate'}
                compact
              />
            )}
            <Text numberOfLines={1} style={[styles.clientName, { color: colors.textPrimary }]}>
              {clientName}
            </Text>
          </View>
          {!!(pan || job.clientId?.clientCode) && (
            <Text style={[styles.panText, { color: colors.textMuted }]}>
              {pan ? `PAN: ${pan}` : job.clientId?.clientCode}
            </Text>
          )}
        </View>

        {/* Work & Tax Badges */}
        <View style={styles.worksSection}>
          {works.length > 0 ? (
            works.map((w: any, wIdx: number) => {
              const tax = w?.taxId && typeof w.taxId === 'object' ? w.taxId : null;
              return (
                <View key={w?._id || wIdx} style={styles.workLine}>
                  <Text style={[styles.workName, { color: colors.textPrimary }]}>
                    {w?.workName || 'Work'}
                  </Text>
                  {!!tax?.taxName && <StatusBadge label={tax.taxName} tone="blue" compact />}
                  {!!tax?.applicableFinancialYear && (
                    <Text style={[styles.fyText, { color: colors.textMuted }]}>
                      FY {tax.applicableFinancialYear}
                    </Text>
                  )}
                </View>
              );
            })
          ) : (
            <Text style={[styles.workName, { color: colors.textPrimary }]}>
              {job.jobTitle || '-'}
            </Text>
          )}
        </View>

        {/* Team Chips */}
        {emps.length > 0 && (
          <View style={styles.teamRow}>
            {visibleEmps.map((e: any, eIdx: number) => {
              const eid = String(e._id || e.id);
              const rec = assignList.find(
                (a: any) =>
                  String(a.employeeId?._id || a.employeeId) === eid && a.isActive !== false
              );
              const empLive = getEmployeeLiveStatus(rec, true);
              return (
                <StatusBadge
                  key={eid || eIdx}
                  label={`${e.name} · ${empLive.shortLabel}`}
                  tone={empLive.tone}
                  showDot
                  compact
                />
              );
            })}
            {extraCount > 0 && (
              <StatusBadge label={`+${extraCount} more`} tone="blue" compact />
            )}
            {transfersCount > 0 && (
              <StatusBadge label={`${transfersCount}x Transfer`} tone="amber" compact />
            )}
          </View>
        )}

        {/* 4 Quick Action Buttons matching Web Spreadsheet Columns */}
        <View style={[styles.actionGrid, { borderTopColor: colors.border }]}>
          <TouchableOpacity
            onPress={() => openModal(job, 'dates')}
            style={[styles.actionTile, { backgroundColor: colors.bg, borderColor: colors.border }]}
          >
            <Ionicons name="calendar-outline" size={14} color={colors.brand} />
            <Text numberOfLines={1} style={[styles.actionTileText, { color: colors.textPrimary }]}>
              {primaryDue ? formatDate(primaryDue) : 'Dates'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => openModal(job, 'docs')}
            style={[styles.actionTile, { backgroundColor: colors.bg, borderColor: colors.border }]}
          >
            <Ionicons name="document-text-outline" size={14} color={colors.indigo} />
            <Text numberOfLines={1} style={[styles.actionTileText, { color: colors.textPrimary }]}>
              {docs.length} {docs.length === 1 ? 'Doc' : 'Docs'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => openModal(job, 'team')}
            style={[styles.actionTile, { backgroundColor: colors.bg, borderColor: colors.border }]}
          >
            <Ionicons name="people-outline" size={14} color={colors.amber} />
            <Text numberOfLines={1} style={[styles.actionTileText, { color: colors.textPrimary }]}>
              {emps.length > 0 ? `Team (${emps.length})` : 'Unassigned'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => openModal(job, 'submission')}
            style={[styles.actionTile, { backgroundColor: colors.bg, borderColor: colors.border }]}
          >
            <Ionicons name="clipboard-outline" size={14} color={colors.emerald} />
            <Text numberOfLines={1} style={[styles.actionTileText, { color: colors.textPrimary }]}>
              Info
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderSpreadsheetGrid = () => (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadJobs(true)} />}
    >
      <View style={styles.tableWrap}>
        <View style={[styles.tableHeader, { backgroundColor: colors.cardSecondary, borderColor: colors.border }]}>
          <Text style={[styles.th, { width: 42, color: colors.textSecondary }]}>#</Text>
          <Text style={[styles.th, { width: 120, color: colors.textSecondary }]}>Job Code</Text>
          <Text style={[styles.th, { width: 175, color: colors.textSecondary }]}>Client</Text>
          <Text style={[styles.th, { width: 210, color: colors.textSecondary }]}>Work &amp; Tax</Text>
          <Text style={[styles.th, { width: 125, color: colors.textSecondary }]}>Dates</Text>
          <Text style={[styles.th, { width: 105, color: colors.textSecondary }]}>Docs</Text>
          <Text style={[styles.th, { width: 170, color: colors.textSecondary }]}>Team &amp; Transfers</Text>
          <Text style={[styles.th, { width: 175, color: colors.textSecondary }]}>Status &amp; Info</Text>
        </View>

        <FlatList
          data={filteredJobs}
          keyExtractor={(item) => item._id}
          ListEmptyComponent={
            <Text style={[styles.emptyGridText, { color: colors.textMuted }]}>
              No jobs match the current filters.
            </Text>
          }
          renderItem={({ item: job, index }) => {
            const clientName =
              job.companyName || job.clientId?.businessName || job.clientId?.name || 'Client';
            const works = getJobWorks(job);
            const emps = getJobEmployees(job);
            const docs = getJobDocuments(job);
            const primaryDue = getPrimaryDueDate(job);
            const live = getJobLiveStatus(job);

            return (
              <View
                style={[
                  styles.tableRow,
                  {
                    backgroundColor: index % 2 === 1 ? colors.bg : colors.card,
                    borderBottomColor: colors.border,
                  },
                ]}
              >
                <Text style={[styles.td, { width: 42, color: colors.textMuted }]}>{index + 1}</Text>
                <View style={[styles.tdCell, { width: 120 }]}>
                  <Text style={[styles.tdBold, { color: colors.textPrimary }]}>{job.jobCode}</Text>
                  {!!job.period && (
                    <Text style={[styles.tdMuted, { color: colors.textMuted }]}>{job.period}</Text>
                  )}
                </View>
                <View style={[styles.tdCell, { width: 175 }]}>
                  <Text numberOfLines={2} style={[styles.tdBold, { color: colors.textPrimary }]}>
                    {clientName}
                  </Text>
                  {!!job.clientId?.pan && (
                    <Text style={[styles.tdMuted, { color: colors.textMuted }]}>
                      PAN: {job.clientId.pan}
                    </Text>
                  )}
                </View>
                <View style={[styles.tdCell, { width: 210 }]}>
                  {works.map((w: any, i: number) => (
                    <Text key={i} numberOfLines={1} style={[styles.tdBold, { color: colors.textPrimary }]}>
                      {w?.workName}
                      {w?.taxId?.taxName ? ` (${w.taxId.taxName})` : ''}
                    </Text>
                  ))}
                </View>
                <TouchableOpacity
                  onPress={() => openModal(job, 'dates')}
                  style={[styles.tdCell, { width: 125 }]}
                >
                  <Text style={[styles.tdLink, { color: colors.brand }]}>
                    {primaryDue ? formatDate(primaryDue) : 'View Dates'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => openModal(job, 'docs')}
                  style={[styles.tdCell, { width: 105 }]}
                >
                  <Text style={[styles.tdLink, { color: colors.indigo }]}>
                    {docs.length} {docs.length === 1 ? 'Doc' : 'Docs'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => openModal(job, 'team')}
                  style={[styles.tdCell, { width: 170 }]}
                >
                  <Text numberOfLines={2} style={[styles.tdLink, { color: colors.textPrimary }]}>
                    {emps.length > 0 ? emps.map((e) => e.name).join(', ') : 'Unassigned'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => openModal(job, 'submission')}
                  style={[styles.tdCell, { width: 175 }]}
                >
                  <StatusBadge label={live.label} tone={live.tone} compact />
                </TouchableOpacity>
              </View>
            );
          }}
        />
      </View>
    </ScrollView>
  );

  return (
    <View style={[styles.screen, { backgroundColor: colors.bg }]}>
      <AppHeader title="Job View" subtitle={`${filteredJobs.length} ${filteredJobs.length === 1 ? 'Job' : 'Jobs'} · Live Tracker`} />

      {/* Top Toolbar: Search + View Mode + Export */}
      <View style={[styles.toolbar, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
        <View style={styles.searchRow}>
          <View style={[styles.searchBox, { backgroundColor: colors.bg, borderColor: colors.border }]}>
            <Ionicons name="search" size={16} color={colors.textMuted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search client, job code, work, employee..."
              placeholderTextColor={colors.textMuted}
              style={[styles.searchInput, { color: colors.textPrimary }]}
            />
            {search.length > 0 && (
              <TouchableOpacity onPress={() => setSearch('')}>
                <Ionicons name="close-circle" size={16} color={colors.textMuted} />
              </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity
            onPress={() => setViewMode((m) => (m === 'cards' ? 'grid' : 'cards'))}
            style={[styles.toolBtn, { backgroundColor: colors.bg, borderColor: colors.border }]}
          >
            <Ionicons
              name={viewMode === 'cards' ? 'grid-outline' : 'albums-outline'}
              size={18}
              color={colors.brand}
            />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleExportCsv}
            style={[styles.csvBtn, { backgroundColor: colors.brand }]}
          >
            <Ionicons name="download-outline" size={16} color="#FFFFFF" />
            <Text style={styles.csvBtnText}>CSV</Text>
          </TouchableOpacity>
        </View>

        {/* Horizontal Filter Pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterPills}
        >
          <TouchableOpacity
            onPress={() => setActivePicker('type')}
            style={[
              styles.filterChip,
              {
                backgroundColor: jobTypeFilter !== 'All' ? colors.brandSoft : colors.bg,
                borderColor: jobTypeFilter !== 'All' ? colors.brand : colors.border,
              },
            ]}
          >
            <Text
              style={[
                styles.filterChipText,
                { color: jobTypeFilter !== 'All' ? colors.brandText : colors.textSecondary },
              ]}
            >
              {jobTypeFilter === 'All' ? 'All Types' : jobTypeFilter}
            </Text>
            <Ionicons name="chevron-down" size={13} color={colors.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setActivePicker('client')}
            style={[
              styles.filterChip,
              {
                backgroundColor: clientFilter !== 'All' ? colors.brandSoft : colors.bg,
                borderColor: clientFilter !== 'All' ? colors.brand : colors.border,
              },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.filterChipText,
                { color: clientFilter !== 'All' ? colors.brandText : colors.textSecondary },
              ]}
            >
              {activeClientLabel}
            </Text>
            <Ionicons name="chevron-down" size={13} color={colors.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setActivePicker('employee')}
            style={[
              styles.filterChip,
              {
                backgroundColor: employeeFilter !== 'All' ? colors.brandSoft : colors.bg,
                borderColor: employeeFilter !== 'All' ? colors.brand : colors.border,
              },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.filterChipText,
                { color: employeeFilter !== 'All' ? colors.brandText : colors.textSecondary },
              ]}
            >
              {activeEmpLabel}
            </Text>
            <Ionicons name="chevron-down" size={13} color={colors.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setActivePicker('status')}
            style={[
              styles.filterChip,
              {
                backgroundColor: statusFilter !== 'All' ? colors.brandSoft : colors.bg,
                borderColor: statusFilter !== 'All' ? colors.brand : colors.border,
              },
            ]}
          >
            <Text
              style={[
                styles.filterChipText,
                { color: statusFilter !== 'All' ? colors.brandText : colors.textSecondary },
              ]}
            >
              {statusFilter === 'All' ? 'All Statuses' : statusFilter}
            </Text>
            <Ionicons name="chevron-down" size={13} color={colors.textMuted} />
          </TouchableOpacity>

          {hasActiveFilter && (
            <TouchableOpacity
              onPress={resetAllFilters}
              style={[styles.filterChip, { backgroundColor: colors.roseBg, borderColor: colors.roseBorder }]}
            >
              <Ionicons name="close" size={13} color={colors.rose} />
              <Text style={[styles.filterChipText, { color: colors.rose }]}>Clear</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      </View>

      {/* Main Content */}
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.brand} />
          <Text style={[styles.centerText, { color: colors.textMuted }]}>Loading Job View...</Text>
        </View>
      ) : viewMode === 'grid' ? (
        renderSpreadsheetGrid()
      ) : (
        <FlatList
          data={filteredJobs}
          keyExtractor={(item) => item._id}
          renderItem={renderJobCard}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => loadJobs(true)} />
          }
          ListEmptyComponent={
            <View style={[styles.emptyBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Ionicons name="briefcase-outline" size={34} color={colors.textMuted} />
              <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
                No matching jobs
              </Text>
              <Text style={[styles.centerText, { color: colors.textMuted }]}>
                Try clearing filters or pull down to refresh.
              </Text>
            </View>
          }
        />
      )}

      <FilterPickerModal
        visible={Boolean(activePicker)}
        title={pickerConfig.title}
        options={pickerConfig.options}
        selectedValue={pickerConfig.selected}
        onSelect={(val) => activePicker && handleFilterSelect(activePicker, val)}
        onClose={() => setActivePicker(null)}
      />

      <JobDetailModal
        visible={Boolean(activeJob)}
        job={activeJob}
        initialTab={modalTab}
        isAdminOrCA={isAdminOrCA}
        allEmployees={allEmployees}
        onClose={() => setActiveJob(null)}
        onJobUpdated={() => loadJobs(true)}
        onRefreshSingleJob={setActiveJob}
        onOpenWhatsAppImport={(cId, preset) => {
          setActiveJob(null);
          onOpenWhatsAppImportForClient?.(cId, preset);
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  toolbar: {
    borderBottomWidth: 1,
    paddingTop: 10,
    paddingBottom: 10,
    gap: 10,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 8,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  searchInput: { flex: 1, fontSize: 13, padding: 0 },
  toolBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  csvBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    height: 38,
    borderRadius: 11,
  },
  csvBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  filterPills: { paddingHorizontal: 14, gap: 8 },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6.5,
    borderRadius: 999,
    borderWidth: 1,
    maxWidth: 165,
  },
  filterChipText: { fontSize: 12, fontWeight: '600' },
  listContent: { padding: 14, gap: 12, paddingBottom: 26 },
  jobCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  codeGroup: { flexDirection: 'row', alignItems: 'center', gap: 7, flex: 1 },
  rowNum: { fontSize: 11.5, fontWeight: '700' },
  codePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
    borderWidth: 1,
  },
  codePillText: { fontSize: 12, fontWeight: '800' },
  periodText: { fontSize: 11.5 },
  clientSection: { gap: 2 },
  clientTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  clientName: { fontSize: 15, fontWeight: '800', flex: 1 },
  panText: { fontSize: 11.5, fontWeight: '500' },
  worksSection: { gap: 4 },
  workLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  workName: { fontSize: 13, fontWeight: '700' },
  fyText: { fontSize: 11.5 },
  teamRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  actionGrid: {
    flexDirection: 'row',
    gap: 7,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  actionTile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  actionTileText: { fontSize: 11, fontWeight: '700' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  centerText: { fontSize: 13 },
  emptyBox: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 32,
    alignItems: 'center',
    gap: 8,
    marginTop: 20,
  },
  emptyTitle: { fontSize: 15, fontWeight: '700' },
  tableWrap: { flex: 1 },
  tableHeader: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  th: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase', paddingHorizontal: 6 },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 11,
    paddingHorizontal: 8,
  },
  td: { fontSize: 11.5, paddingHorizontal: 6 },
  tdCell: { paddingHorizontal: 6, gap: 2 },
  tdBold: { fontSize: 12, fontWeight: '700' },
  tdMuted: { fontSize: 10.5 },
  tdLink: { fontSize: 12, fontWeight: '700' },
  emptyGridText: { padding: 30, fontSize: 13 },
});
