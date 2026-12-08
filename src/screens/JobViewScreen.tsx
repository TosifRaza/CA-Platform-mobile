import React, { useCallback, useMemo, useState } from 'react';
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
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import api from '../services/api';
import { useTheme } from '../context/ThemeContext';
import { EmployeeItem } from '../types';
import { exportCsvFile, formatDate } from '../utils/fileHelper';
import {
  getJobDocuments,
  getJobEmployees,
  getJobWorks,
  getPrimaryDueDate,
} from '../utils/jobHelpers';
import { getJobLiveStatus } from '../utils/jobStatusHelper';
import { AppHeader } from '../components/common/AppHeader';
import { FilterPickerModal, PickerOption } from '../components/common/FilterPickerModal';
import { StatusBadge } from '../components/common/StatusBadge';

export const JobViewScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();

  const [jobs, setJobs] = useState<any[]>([]);
  const [allEmployees, setAllEmployees] = useState<EmployeeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filters (independent reset matching JobViewPage.tsx)
  const [search, setSearch] = useState('');
  const [jobTypeFilter, setJobTypeFilter] = useState('All');
  const [clientFilter, setClientFilter] = useState('All');
  const [employeeFilter, setEmployeeFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [activePicker, setActivePicker] = useState<
    'type' | 'client' | 'employee' | 'status' | null
  >(null);

  const loadJobs = useCallback(async (silentOrPull = false) => {
    try {
      if (silentOrPull) setRefreshing(true);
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

  useFocusEffect(
    useCallback(() => {
      loadJobs(jobs.length > 0);
    }, [loadJobs])
  );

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
      const company = (job.companyName || job.clientId?.businessName || '').toLowerCase();
      const clientName = (job.clientId?.name || '').toLowerCase();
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
        company.includes(q) ||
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

  const getCompanyInitials = (label: string) => {
    const words = label
      .replace(/[^a-zA-Z0-9\s]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (words.length >= 2) {
      return `${words[0][0]}${words[1][0]}`.toUpperCase();
    }
    return label.slice(0, 2).toUpperCase() || 'CA';
  };

  const getAvatarTheme = (seed: string) => {
    const palette = [
      { bg: colors.brandSoft, border: colors.brandBorder, text: colors.brandText, accent: colors.brand },
      { bg: colors.indigoBg, border: colors.indigoBorder, text: colors.indigo, accent: colors.indigo },
      { bg: colors.tealBg, border: colors.tealBorder, text: colors.teal, accent: colors.teal },
      { bg: colors.purpleBg, border: colors.purpleBorder, text: colors.purple, accent: colors.purple },
      { bg: colors.emeraldBg, border: colors.emeraldBorder, text: colors.emerald, accent: colors.emerald },
    ];
    let hash = 0;
    for (let i = 0; i < seed.length; i += 1) {
      hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
    }
    return palette[hash % palette.length];
  };

  const renderJobCard = ({ item: job }: { item: any }) => {
    const companyName =
      job.companyName || job.clientId?.businessName || job.clientId?.name || 'Client';
    const clientName = job.clientId?.name || '';
    const pan = job.clientId?.pan || '';
    const code = job.clientId?.clientCode || '';
    const liveStatus = getJobLiveStatus(job);
    const theme = getAvatarTheme(companyName);
    const initials = getCompanyInitials(companyName);

    return (
      <TouchableOpacity
        activeOpacity={0.78}
        onPress={() => navigation.navigate('JobDetails', { job, allEmployees })}
        style={[styles.jobCard, { backgroundColor: colors.card, borderColor: colors.border }]}
      >
        <View style={[styles.avatarBadge, { backgroundColor: theme.bg, borderColor: theme.border }]}>
          <Text style={[styles.avatarText, { color: theme.text }]}>{initials}</Text>
        </View>

        <View style={styles.cardBody}>
          <View style={styles.cardTopRow}>
            <Text numberOfLines={1} style={[styles.companyName, { color: colors.textPrimary }]}>
              {companyName}
            </Text>
            <View style={styles.statusWrap}>
              <StatusBadge label={liveStatus.label} tone={liveStatus.tone} showDot compact />
            </View>
          </View>

          {!!clientName && clientName !== companyName && (
            <View style={styles.clientSubRow}>
              <Ionicons name="person-outline" size={11.5} color={colors.textMuted} />
              <Text numberOfLines={1} style={[styles.clientSub, { color: colors.textSecondary }]}>
                {clientName}
              </Text>
            </View>
          )}

          <View style={styles.cardBottomRow}>
            <View
              style={[
                styles.panChip,
                { backgroundColor: colors.cardSecondary, borderColor: colors.border },
              ]}
            >
              <Ionicons name="card-outline" size={11.5} color={colors.textMuted} />
              <Text style={[styles.panLabel, { color: colors.textMuted }]}>
                {pan ? 'PAN' : code ? 'CODE' : 'PAN'}
              </Text>
              <Text style={[styles.panValue, { color: colors.textPrimary }]}>
                {pan || code || '—'}
              </Text>
            </View>

            <View
              style={[
                styles.arrowBox,
                { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder },
              ]}
            >
              <Ionicons name="chevron-forward" size={15} color={colors.brand} />
            </View>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.bg }]}>
      <AppHeader
        title="Job View"
        subtitle={`${filteredJobs.length} ${filteredJobs.length === 1 ? 'Job' : 'Jobs'} · Live Tracker`}
      />

      {/* Top Toolbar: Search + Export */}
      <View style={[styles.toolbar, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
        <View style={styles.searchRow}>
          <View style={[styles.searchBox, { backgroundColor: colors.bg, borderColor: colors.border }]}>
            <Ionicons name="search" size={16} color={colors.textMuted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search client, company, PAN, job..."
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

      {/* Main List */}
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.brand} />
          <Text style={[styles.centerText, { color: colors.textMuted }]}>Loading Job View...</Text>
        </View>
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
  listContent: { padding: 14, gap: 11, paddingBottom: 26 },
  jobCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 12,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  avatarBadge: {
    width: 48,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  cardBody: {
    flex: 1,
    gap: 6,
    minWidth: 0,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  companyName: {
    flex: 1,
    minWidth: 0,
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: -0.25,
  },
  statusWrap: {
    flexShrink: 0,
  },
  clientSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: -2,
  },
  clientSub: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
  },
  cardBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  panChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 8,
    borderWidth: 1,
  },
  panLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  panValue: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.4,
    fontVariant: ['tabular-nums'],
  },
  arrowBox: {
    width: 28,
    height: 28,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
});
