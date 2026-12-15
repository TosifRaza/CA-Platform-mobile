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
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { EmployeeItem, isAdminRole, normalizeJobType } from '../types';
import {
  getJobEmployees,
  getJobWorks,
} from '../utils/jobHelpers';
import { getEmployeeLiveStatus, getJobLiveStatus } from '../utils/jobStatusHelper';
import { AppHeader } from '../components/common/AppHeader';
import { FilterPickerModal, PickerOption } from '../components/common/FilterPickerModal';
import { ScreenBackground } from '../components/common/ScreenBackground';
import { StatusBadge } from '../components/common/StatusBadge';
import { AddNewJobModal } from '../components/jobs/AddNewJobModal';

export const JobViewScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const { colors } = useTheme();
  const isAdminOrCA = isAdminRole(user?.role);

  const [jobs, setJobs] = useState<any[]>([]);
  const [allEmployees, setAllEmployees] = useState<EmployeeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Combined Multi-Filters (all filters work together simultaneously)
  const [search, setSearch] = useState('');
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [jobTypeFilters, setJobTypeFilters] = useState<string[]>([]);
  const [clientFilters, setClientFilters] = useState<string[]>([]);
  const [employeeFilters, setEmployeeFilters] = useState<string[]>([]);
  const [statusFilters, setStatusFilters] = useState<string[]>([]);
  const [addJobOpen, setAddJobOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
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

  const handleFilterChangeValues = (
    kind: 'type' | 'client' | 'employee' | 'status',
    values: string[]
  ) => {
    if (kind === 'type') setJobTypeFilters(values);
    else if (kind === 'client') setClientFilters(values);
    else if (kind === 'employee') setEmployeeFilters(values);
    else setStatusFilters(values);
  };

  const hasActiveFilter =
    search.trim() !== '' ||
    jobTypeFilters.length > 0 ||
    clientFilters.length > 0 ||
    employeeFilters.length > 0 ||
    statusFilters.length > 0;

  const resetAllFilters = () => {
    setSearch('');
    setJobTypeFilters([]);
    setClientFilters([]);
    setEmployeeFilters([]);
    setStatusFilters([]);
  };

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs.filter((job) => {
      const normalizedType = normalizeJobType(job.jobType);
      if (jobTypeFilters.length > 0 && !jobTypeFilters.includes(normalizedType)) return false;

      if (statusFilters.length > 0 && !statusFilters.includes(job.status)) return false;

      if (employeeFilters.length > 0) {
        const matchEmp = getJobEmployees(job).some((e) =>
          employeeFilters.includes(String(e?._id || e?.id))
        );
        if (!matchEmp) return false;
      }

      if (clientFilters.length > 0) {
        const cid = String(job.clientId?._id || job.clientId?.id || job.clientId || '');
        if (!clientFilters.includes(cid)) return false;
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
  }, [
    jobs,
    search,
    jobTypeFilters,
    statusFilters,
    employeeFilters,
    clientFilters,
  ]);

  const handleDeleteJob = (job: any) => {
    const label = job.companyName || job.clientId?.businessName || job.clientId?.name || 'this client';
    Alert.alert(
      `Delete ${job.jobCode}?`,
      `This will permanently remove ${job.jobCode} for ${label} along with its transfer history.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Job',
          style: 'destructive',
          onPress: async () => {
            try {
              setDeletingId(job._id);
              await api.delete(`/jobs/${job._id}`);
              await loadJobs(true);
            } catch (err: any) {
              Alert.alert('Delete Failed', err?.response?.data?.message || 'Failed to delete job');
            } finally {
              setDeletingId(null);
            }
          },
        },
      ]
    );
  };

  const pickerConfig = useMemo((): {
    title: string;
    selectedValues: string[];
    options: PickerOption[];
  } => {
    if (activePicker === 'type') {
      return {
        title: 'Filter by Job Type',
        selectedValues: jobTypeFilters,
        options: [
          { value: 'All', label: 'All Types' },
          { value: 'Client Work', label: 'Client Work' },
          { value: 'In House', label: 'In House' },
          { value: 'Outhouse', label: 'Outhouse' },
          { value: 'Others', label: 'Others' },
        ],
      };
    }
    if (activePicker === 'client') {
      return {
        title: 'Filter by Client',
        selectedValues: clientFilters,
        options: [{ value: 'All', label: 'All Clients' }, ...clientOptions],
      };
    }
    if (activePicker === 'employee') {
      return {
        title: 'Filter by Employee',
        selectedValues: employeeFilters,
        options: [{ value: 'All', label: 'All Employees' }, ...employeeOptions],
      };
    }
    return {
      title: 'Filter by Status',
      selectedValues: statusFilters,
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
    jobTypeFilters,
    clientFilters,
    employeeFilters,
    statusFilters,
    clientOptions,
    employeeOptions,
  ]);

  const activeTypeLabel =
    jobTypeFilters.length === 0
      ? 'All Types'
      : jobTypeFilters.length === 1
      ? jobTypeFilters[0]
      : `${jobTypeFilters.length} Types`;

  const activeClientLabel =
    clientFilters.length === 0
      ? 'All Clients'
      : clientFilters.length === 1
      ? clientOptions.find((c) => c.value === clientFilters[0])?.label || '1 Client'
      : `${clientFilters.length} Clients`;

  const activeEmpLabel =
    employeeFilters.length === 0
      ? 'All Employees'
      : employeeFilters.length === 1
      ? employeeOptions.find((e) => e.value === employeeFilters[0])?.label || '1 Employee'
      : `${employeeFilters.length} Employees`;

  const activeStatusLabel =
    statusFilters.length === 0
      ? 'All Statuses'
      : statusFilters.length === 1
      ? statusFilters[0]
      : `${statusFilters.length} Statuses`;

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
    const liveStatus = getJobLiveStatus(job);
    const theme = getAvatarTheme(companyName);
    const displayJobType = normalizeJobType(job.jobType);
    const showJobTypeTag =
      displayJobType === 'In House' ||
      displayJobType === 'Outhouse' ||
      displayJobType === 'Others';
    const jobTypeTone =
      displayJobType === 'In House'
        ? 'purple'
        : displayJobType === 'Outhouse'
        ? 'amber'
        : 'slate';
    const teamEmps = job.status === 'Unassigned' ? [] : getJobEmployees(job);
    const assignList: any[] = Array.isArray(job.employeeAssignments)
      ? job.employeeAssignments
      : [];
    const teamStatusCounts = new Map<string, { count: number; color: string }>();
    for (const emp of teamEmps) {
      const eid = String(emp?._id || emp?.id || '');
      const rec = assignList.find(
        (a: any) => String(a.employeeId?._id || a.employeeId) === eid && a.isActive !== false
      );
      const empLive = getEmployeeLiveStatus(rec, true);
      const key = empLive.shortLabel;
      const dotColor =
        empLive.tone === 'emerald'
          ? '#10B981'
          : empLive.tone === 'rose'
          ? '#F43F5E'
          : empLive.tone === 'blue'
          ? '#2563EB'
          : empLive.tone === 'indigo'
          ? '#6366F1'
          : empLive.tone === 'purple'
          ? '#8B5CF6'
          : '#F59E0B';
      const prev = teamStatusCounts.get(key);
      if (prev) prev.count += 1;
      else teamStatusCounts.set(key, { count: 1, color: dotColor });
    }
    const transfersCount = Array.isArray(job.switchHistory) ? job.switchHistory.length : 0;
    const canQuickAssign = isAdminOrCA && teamEmps.length === 0 && job.status !== 'Completed';

    return (
      <TouchableOpacity
        activeOpacity={0.78}
        onPress={() => navigation.navigate('JobDetails', { job, allEmployees })}
        style={[styles.jobCard, { backgroundColor: colors.card, borderColor: colors.border }]}
      >
        <View style={[styles.avatarBadge, { backgroundColor: theme.bg, borderColor: theme.border }]}>
          <Ionicons name="business" size={20} color={theme.text} />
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

          {/* Team Avatars, Live Summary & Transfer Count */}
          <View style={styles.teamSummaryRow}>
            {teamEmps.length > 0 ? (
              <View style={styles.teamLeftWrap}>
                <View style={styles.miniAvatarStack}>
                  {teamEmps.slice(0, 3).map((emp: any, idx: number) => (
                    <View
                      key={String(emp?._id || emp?.id || idx)}
                      style={[
                        styles.miniAvatar,
                        {
                          backgroundColor: colors.brandSoft,
                          borderColor: colors.brandBorder,
                          marginLeft: idx === 0 ? 0 : -4,
                        },
                      ]}
                    >
                      <Text style={[styles.miniAvatarText, { color: colors.brandText }]}>
                        {(emp?.name || 'E').charAt(0).toUpperCase()}
                      </Text>
                    </View>
                  ))}
                  {teamEmps.length > 3 && (
                    <View
                      style={[
                        styles.miniAvatar,
                        {
                          backgroundColor: colors.cardSecondary,
                          borderColor: colors.border,
                          marginLeft: -4,
                        },
                      ]}
                    >
                      <Text style={[styles.miniAvatarText, { color: colors.textSecondary }]}>
                        +{teamEmps.length - 3}
                      </Text>
                    </View>
                  )}
                </View>

                <View style={styles.teamStatusList}>
                  {Array.from(teamStatusCounts.entries()).map(([lbl, info]) => (
                    <View key={lbl} style={styles.teamStatusItem}>
                      <View style={[styles.teamDot, { backgroundColor: info.color }]} />
                      <Text style={[styles.teamStatusText, { color: colors.textSecondary }]}>
                        {info.count} {lbl}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : (
              <Text style={[styles.unassignedText, { color: colors.textMuted }]}>
                Unassigned
              </Text>
            )}

            {transfersCount > 0 && (
              <View
                style={[
                  styles.transferCountChip,
                  { backgroundColor: colors.purpleBg, borderColor: colors.purpleBorder },
                ]}
              >
                <Ionicons name="repeat" size={11} color={colors.purple} />
                <Text style={[styles.transferCountText, { color: colors.purple }]}>
                  {transfersCount}
                </Text>
              </View>
            )}
          </View>

          <View style={styles.cardBottomRow}>
            <View style={styles.cardBottomLeft}>
              <View
                style={[
                  styles.panChip,
                  { backgroundColor: colors.cardSecondary, borderColor: colors.border },
                ]}
              >
                <Ionicons name="briefcase-outline" size={10} color={colors.textMuted} />
                <Text numberOfLines={1} style={[styles.panValue, { color: colors.textPrimary }]}>
                  {job.jobCode || 'JOB'}
                </Text>
              </View>
              {showJobTypeTag && (
                <StatusBadge label={displayJobType} tone={jobTypeTone} compact />
              )}
            </View>

            <View style={styles.cardRightActions}>
              {canQuickAssign && (
                <TouchableOpacity
                  onPress={(e) => {
                    e.stopPropagation?.();
                    navigation.navigate('JobDetails', {
                      job,
                      allEmployees,
                      initialTab: 'team',
                      openAssignInitially: true,
                    });
                  }}
                  style={[
                    styles.quickAssignBtn,
                    { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder },
                  ]}
                >
                  <Ionicons name="person-add-outline" size={10.5} color={colors.brand} />
                  <Text style={[styles.quickAssignText, { color: colors.brandText }]}>
                    Assign
                  </Text>
                </TouchableOpacity>
              )}
              {isAdminOrCA && (
                <TouchableOpacity
                  disabled={deletingId === job._id}
                  onPress={(e) => {
                    e.stopPropagation?.();
                    handleDeleteJob(job);
                  }}
                  style={[
                    styles.deleteBtn,
                    { backgroundColor: colors.roseBg, borderColor: colors.roseBorder },
                  ]}
                >
                  <Ionicons name="trash-outline" size={12} color={colors.rose} />
                </TouchableOpacity>
              )}
              <View
                style={[
                  styles.arrowBox,
                  { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder },
                ]}
              >
                <Ionicons name="chevron-forward" size={13.5} color={colors.brand} />
              </View>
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
        rightContent={
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => setSearchExpanded(true)}
            accessibilityLabel="Search jobs"
            style={[
              styles.headerSearchPill,
              {
                backgroundColor: colors.bg,
                borderColor: search.length > 0 ? colors.brand : colors.border,
              },
            ]}
          >
            <Ionicons
              name="search"
              size={14}
              color={search.length > 0 ? colors.brand : colors.textMuted}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.headerSearchText,
                { color: search.length > 0 ? colors.textPrimary : colors.textMuted },
              ]}
            >
              {search.length > 0 ? search : 'Search...'}
            </Text>
            {search.length > 0 && (
              <TouchableOpacity
                onPress={(e) => {
                  e.stopPropagation();
                  setSearch('');
                }}
                hitSlop={8}
              >
                <Ionicons name="close-circle" size={15} color={colors.textMuted} />
              </TouchableOpacity>
            )}
          </TouchableOpacity>
        }
        fullWidthContent={
          searchExpanded ? (
            <View style={styles.expandedSearchRow}>
              <TouchableOpacity
                onPress={() => setSearchExpanded(false)}
                accessibilityLabel="Close search"
                style={[
                  styles.backSearchBtn,
                  { backgroundColor: colors.bg, borderColor: colors.border },
                ]}
              >
                <Ionicons name="arrow-back" size={17} color={colors.textPrimary} />
              </TouchableOpacity>

              <View
                style={[
                  styles.searchBox,
                  { backgroundColor: colors.bg, borderColor: colors.brand },
                ]}
              >
                <Ionicons name="search" size={15} color={colors.brand} />
                <TextInput
                  autoFocus
                  value={search}
                  onChangeText={setSearch}
                  returnKeyType="search"
                  onSubmitEditing={() => setSearchExpanded(false)}
                  placeholder="Search client, company, PAN, job..."
                  placeholderTextColor={colors.textMuted}
                  style={[styles.searchInput, { color: colors.textPrimary }]}
                />
                {search.length > 0 && (
                  <TouchableOpacity onPress={() => setSearch('')} hitSlop={8}>
                    <Ionicons name="close-circle" size={16} color={colors.textMuted} />
                  </TouchableOpacity>
                )}
              </View>
            </View>
          ) : undefined
        }
      />

      {/* Top Toolbar: Multi-Filters */}
      <View style={[styles.toolbar, { backgroundColor: colors.cardSolid, borderBottomColor: colors.border }]}>
        {/* Horizontal Filter Pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterPills}
        >
          {hasActiveFilter && (
            <TouchableOpacity
              onPress={resetAllFilters}
              style={[styles.filterChip, { backgroundColor: colors.roseBg, borderColor: colors.roseBorder }]}
            >
              <Ionicons name="close" size={13} color={colors.rose} />
              <Text style={[styles.filterChipText, { color: colors.rose }]}>Clear</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            onPress={() => setActivePicker('type')}
            style={[
              styles.filterChip,
              {
                backgroundColor: jobTypeFilters.length > 0 ? colors.brandSoft : colors.bg,
                borderColor: jobTypeFilters.length > 0 ? colors.brand : colors.border,
              },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.filterChipText,
                { color: jobTypeFilters.length > 0 ? colors.brandText : colors.textSecondary },
              ]}
            >
              {activeTypeLabel}
            </Text>
            <Ionicons name="chevron-down" size={13} color={colors.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setActivePicker('client')}
            style={[
              styles.filterChip,
              {
                backgroundColor: clientFilters.length > 0 ? colors.brandSoft : colors.bg,
                borderColor: clientFilters.length > 0 ? colors.brand : colors.border,
              },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.filterChipText,
                { color: clientFilters.length > 0 ? colors.brandText : colors.textSecondary },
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
                backgroundColor: employeeFilters.length > 0 ? colors.brandSoft : colors.bg,
                borderColor: employeeFilters.length > 0 ? colors.brand : colors.border,
              },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.filterChipText,
                { color: employeeFilters.length > 0 ? colors.brandText : colors.textSecondary },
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
                backgroundColor: statusFilters.length > 0 ? colors.brandSoft : colors.bg,
                borderColor: statusFilters.length > 0 ? colors.brand : colors.border,
              },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.filterChipText,
                { color: statusFilters.length > 0 ? colors.brandText : colors.textSecondary },
              ]}
            >
              {activeStatusLabel}
            </Text>
            <Ionicons name="chevron-down" size={13} color={colors.textMuted} />
          </TouchableOpacity>
        </ScrollView>
      </View>

      {/* Main List */}
      <ScreenBackground>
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

        {isAdminOrCA && (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => setAddJobOpen(true)}
            accessibilityLabel="Add New Job"
            style={[styles.fabBtn, { backgroundColor: colors.brand }]}
          >
            <Ionicons name="add" size={28} color="#FFFFFF" />
          </TouchableOpacity>
        )}
      </ScreenBackground>

      <FilterPickerModal
        visible={Boolean(activePicker)}
        title={pickerConfig.title}
        options={pickerConfig.options}
        multiSelect
        selectedValues={pickerConfig.selectedValues}
        onChangeValues={(vals) =>
          activePicker && handleFilterChangeValues(activePicker, vals)
        }
        onClose={() => setActivePicker(null)}
      />

      <AddNewJobModal
        visible={addJobOpen}
        onClose={() => setAddJobOpen(false)}
        onCreated={() => loadJobs(true)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  toolbar: {
    borderBottomWidth: 1,
    paddingTop: 9,
    paddingBottom: 9,
  },
  headerSearchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    width: 152,
    height: 36,
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 10,
  },
  headerSearchText: { flex: 1, fontSize: 12.5, fontWeight: '500' },
  expandedSearchRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  backSearchBtn: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 36,
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 10,
  },
  searchInput: { flex: 1, fontSize: 13, padding: 0 },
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
  listContent: { padding: 14, gap: 11, paddingBottom: 96 },
  fabBtn: {
    position: 'absolute',
    right: 18,
    bottom: 18,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#1E3A8A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 6,
  },
  jobCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 13,
    gap: 10,
  },
  avatarBadge: {
    width: 44,
    height: 44,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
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
    gap: 6,
  },
  cardBottomLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flex: 1,
    minWidth: 0,
  },
  cardRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  quickAssignBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6.5,
    paddingVertical: 3,
    borderRadius: 7,
    borderWidth: 1,
  },
  quickAssignText: {
    fontSize: 10,
    fontWeight: '700',
  },
  teamSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  teamLeftWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  miniAvatarStack: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  miniAvatar: {
    width: 22,
    height: 22,
    borderRadius: 999,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniAvatarText: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  teamStatusList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  teamStatusItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  teamDot: {
    width: 6,
    height: 6,
    borderRadius: 999,
  },
  teamStatusText: {
    fontSize: 11,
    fontWeight: '600',
  },
  unassignedText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  transferCountChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 999,
    borderWidth: 1,
  },
  transferCountText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  deleteBtn: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  panChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 7,
    borderWidth: 1,
    maxWidth: '100%',
    flexShrink: 1,
  },
  panLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  panValue: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.1,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  arrowBox: {
    width: 24,
    height: 24,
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
