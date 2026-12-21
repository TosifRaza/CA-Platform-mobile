import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  ImageBackground,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useIsFocused, useNavigation } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { EmployeeItem, isAdminRole, normalizeJobType } from '../types';
import { getJobEmployees, getJobWorks } from '../utils/jobHelpers';
import { getJobLiveStatus, getToneColors } from '../utils/jobStatusHelper';
import { FilterPickerModal, PickerOption } from '../components/common/FilterPickerModal';
import { AddNewJobModal } from '../components/jobs/AddNewJobModal';

const CA_EMBLEM = require('../../assets/ca-emblem.png');
const JOBVIEW_HEADER_BG = require('../../assets/ca-jobview-header-bg.jpg');

export const JobViewScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const isFocused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { isDark, colors } = useTheme();
  const isAdminOrCA = isAdminRole(user?.role);

  const [jobs, setJobs] = useState<any[]>([]);
  const [allEmployees, setAllEmployees] = useState<EmployeeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Combined Multi-Filters (all filters work together simultaneously)
  const [search, setSearch] = useState('');
  const [jobTypeFilters, setJobTypeFilters] = useState<string[]>([]);
  const [clientFilters, setClientFilters] = useState<string[]>([]);
  const [employeeFilters, setEmployeeFilters] = useState<string[]>([]);
  const [statusFilters, setStatusFilters] = useState<string[]>([]);
  const [addJobOpen, setAddJobOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [activePicker, setActivePicker] = useState<
    'type' | 'client' | 'employee' | 'status' | null
  >(null);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);

  const activeFilterCount =
    (jobTypeFilters.length > 0 ? 1 : 0) +
    (clientFilters.length > 0 ? 1 : 0) +
    (employeeFilters.length > 0 ? 1 : 0) +
    (statusFilters.length > 0 ? 1 : 0);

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
        { value: 'Paused', label: 'Paused / On Hold' },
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

  const getStatusAvatarTheme = (tone: string) => {
    if (tone === 'emerald') {
      return { bg: colors.emeraldBg, icon: colors.emerald };
    }
    if (tone === 'amber') {
      return { bg: colors.amberBg, icon: colors.amber };
    }
    if (tone === 'rose') {
      return { bg: colors.roseBg, icon: colors.rose };
    }
    if (tone === 'purple' || tone === 'indigo') {
      return { bg: colors.indigoBg, icon: colors.indigo };
    }
    return { bg: colors.brandSoft, icon: isDark ? '#93C5FD' : '#0F2952' };
  };

  const unassignedJobsCount = useMemo(
    () =>
      filteredJobs.filter((j) => j.status === 'Unassigned' || getJobEmployees(j).length === 0)
        .length,
    [filteredJobs]
  );

  const summaryCardTitle = useMemo(() => {
    if (clientFilters.length === 1) {
      return clientOptions.find((c) => c.value === clientFilters[0])?.label || 'Selected Client';
    }
    if (filteredJobs.length > 0) {
      const uniqueNames = new Set(
        filteredJobs.map(
          (j) => j.companyName || j.clientId?.businessName || j.clientId?.name || 'Client'
        )
      );
      if (uniqueNames.size === 1) return Array.from(uniqueNames)[0];
    }
    return 'All Clients Overview';
  }, [clientFilters, clientOptions, filteredJobs]);

  const isFilteringUnassigned =
    statusFilters.length === 1 && statusFilters[0] === 'Unassigned';

  const renderJobCard = ({ item: job, index }: { item: any; index: number }) => {
    const companyName =
      job.companyName || job.clientId?.businessName || job.clientId?.name || 'Client';
    const liveStatus = getJobLiveStatus(job);
    const statusColors = getToneColors(liveStatus.tone, colors);
    const avatarTheme = getStatusAvatarTheme(liveStatus.tone);
    const displayJobType = normalizeJobType(job.jobType);
    const showJobTypeTag =
      displayJobType === 'In House' ||
      displayJobType === 'Outhouse' ||
      displayJobType === 'Others';
    const teamEmps = job.status === 'Unassigned' ? [] : getJobEmployees(job);
    const transfersCount = Array.isArray(job.switchHistory) ? job.switchHistory.length : 0;
    const canQuickAssign = isAdminOrCA && teamEmps.length === 0 && job.status !== 'Completed';
    const isLast = index === filteredJobs.length - 1;

    return (
      <TouchableOpacity
        activeOpacity={0.76}
        onPress={() => navigation.navigate('JobDetails', { job, allEmployees })}
        style={[
          styles.jobRow,
          {
            borderColor: isDark ? colors.border : '#D5E2F6',
          },
          !isLast && styles.jobRowGap,
        ]}
      >
        <View style={[styles.avatarCircle, { backgroundColor: avatarTheme.bg }]}>
          <Ionicons name="business" size={21} color={avatarTheme.icon} />
        </View>

        <View style={styles.rowBody}>
          <View style={styles.rowMainSplit}>
            <View style={styles.rowLeftCol}>
              <Text numberOfLines={1} style={[styles.companyName, { color: colors.textPrimary }]}>
                {companyName}
              </Text>
              <View style={styles.jobCodeLine}>
                <Text numberOfLines={1} style={[styles.jobCodeText, { color: colors.textMuted }]}>
                  {job.jobCode || 'JOB'}
                </Text>
                {showJobTypeTag && (
                  <Text
                    style={[
                      styles.jobTypeTagText,
                      {
                        color: colors.textSecondary,
                        borderColor: isDark ? colors.border : '#CBD5E1',
                      },
                    ]}
                  >
                    {displayJobType}
                  </Text>
                )}
              </View>
            </View>

            <View style={styles.rowRightCol}>
              <View style={styles.statusInline}>
                <View style={[styles.statusDot, { backgroundColor: statusColors.dot }]} />
                <Text numberOfLines={1} style={[styles.statusText, { color: colors.textSecondary }]}>
                  {liveStatus.label}
                </Text>
              </View>

              {(canQuickAssign || transfersCount > 0) && (
                <View style={styles.rowActionsLine}>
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
                        styles.actionPillBtn,
                        { borderColor: isDark ? colors.border : '#CBD5E1' },
                      ]}
                    >
                      <Ionicons
                        name="person-add-outline"
                        size={12}
                        color={colors.textSecondary}
                      />
                      <Text
                        style={[
                          styles.actionPillText,
                          { color: colors.textSecondary },
                        ]}
                      >
                        Assign
                      </Text>
                    </TouchableOpacity>
                  )}

                  {!canQuickAssign && transfersCount > 0 && (
                    <TouchableOpacity
                      onPress={(e) => {
                        e.stopPropagation?.();
                        navigation.navigate('JobDetails', {
                          job,
                          allEmployees,
                          initialTab: 'history',
                        });
                      }}
                      style={[
                        styles.actionPillBtn,
                        { borderColor: isDark ? colors.border : '#CBD5E1' },
                      ]}
                    >
                      <Ionicons
                        name="repeat"
                        size={12}
                        color={colors.textSecondary}
                      />
                      <Text
                        style={[
                          styles.actionPillText,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {transfersCount}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}
            </View>
          </View>
        </View>

        {isAdminOrCA && (
          <TouchableOpacity
            disabled={deletingId === job._id}
            hitSlop={8}
            onPress={(e) => {
              e.stopPropagation?.();
              handleDeleteJob(job);
            }}
            style={styles.deleteIconBtn}
            accessibilityLabel={`Delete ${job.jobCode || 'job'}`}
          >
            {deletingId === job._id ? (
              <ActivityIndicator size="small" color={colors.textMuted} />
            ) : (
              <Ionicons name="trash-outline" size={16} color={colors.textMuted} />
            )}
          </TouchableOpacity>
        )}

        <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.screen, { backgroundColor: isDark ? colors.bg : '#EAF1FD' }]}>
      {isFocused && <StatusBar style="light" />}

      {/* CA ProFlow Navy & Gold Chart Banner Header */}
      <View style={[styles.heroHeaderWrap, { backgroundColor: isDark ? '#0B1730' : '#0E244D' }]}>
        <ImageBackground
          source={JOBVIEW_HEADER_BG}
          resizeMode="cover"
          imageStyle={{ opacity: isDark ? 0.25 : 1 }}
        >
          <View
            style={[
              styles.heroHeaderContent,
              { paddingTop: Math.max(insets.top, 8) + 12 },
            ]}
          >
            <View style={styles.heroTopRow}>
              <View style={styles.heroBrandLeft}>
                <View style={styles.caMonogramCircle}>
                  <Image source={CA_EMBLEM} style={styles.caMonogramImage} resizeMode="contain" />
                </View>
                <View style={styles.heroTitleWrap}>
                  <Text numberOfLines={1} style={styles.heroTitle}>
                    Job View
                  </Text>
                  <Text numberOfLines={1} style={styles.heroSubtitle}>
                    {filteredJobs.length} {filteredJobs.length === 1 ? 'Job' : 'Jobs'} · Live Tracker
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.heroTaglineRow}>
              <Text style={styles.heroTaglineText}>Audit  •  Assurance  •  Compliance</Text>
            </View>
          </View>

          {/* Soft Feathered Fade into Unified Ice-Blue Surface */}
          {!isDark && (
            <View pointerEvents="none" style={styles.headerFadeOverlay}>
              <View style={[styles.headerFadeStep, { backgroundColor: 'rgba(234, 241, 253, 0.14)' }]} />
              <View style={[styles.headerFadeStep, { backgroundColor: 'rgba(234, 241, 253, 0.42)' }]} />
              <View style={[styles.headerFadeStep, { backgroundColor: 'rgba(234, 241, 253, 0.76)' }]} />
              <View style={[styles.headerFadeStep, { backgroundColor: '#EAF1FD' }]} />
            </View>
          )}
        </ImageBackground>
      </View>

      {/* Main Content over Unified Surface */}
      <View style={styles.flex}>
        {/* Search Bar + Single Unified Filter Trigger */}
        <View style={styles.searchFilterRow}>
          <View
            style={[
              styles.fullSearchWrap,
              {
                backgroundColor: isDark ? colors.cardSolid : 'rgba(255, 255, 255, 0.94)',
                borderColor:
                  search.length > 0
                    ? colors.brand
                    : isDark
                    ? colors.border
                    : '#CEE0F7',
              },
            ]}
          >
            <Ionicons
              name="search-outline"
              size={17}
              color={search.length > 0 ? colors.brand : colors.textMuted}
            />
            <TextInput
              value={search}
              onChangeText={setSearch}
              returnKeyType="search"
              placeholder="Search client, PAN, job..."
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              style={[styles.fullSearchInput, { color: colors.textPrimary }]}
            />
            {search.length > 0 && (
              <TouchableOpacity onPress={() => setSearch('')} hitSlop={8}>
                <Ionicons name="close-circle" size={17} color={colors.textMuted} />
              </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity
            onPress={() => setFilterSheetOpen(true)}
            activeOpacity={0.8}
            style={[
              styles.singleFilterBtn,
              {
                backgroundColor:
                  activeFilterCount > 0
                    ? isDark
                      ? '#1E3A8A'
                      : '#0F2952'
                    : isDark
                    ? colors.cardSolid
                    : 'rgba(255, 255, 255, 0.94)',
                borderColor:
                  activeFilterCount > 0
                    ? isDark
                      ? '#3B82F6'
                      : '#0F2952'
                    : isDark
                    ? colors.border
                    : '#CEE0F7',
              },
            ]}
          >
            <Ionicons
              name="options-outline"
              size={16}
              color={
                activeFilterCount > 0
                  ? '#FFFFFF'
                  : isDark
                  ? colors.textPrimary
                  : '#0F2952'
              }
            />
            <Text
              style={[
                styles.singleFilterText,
                {
                  color:
                    activeFilterCount > 0
                      ? '#FFFFFF'
                      : isDark
                      ? colors.textPrimary
                      : '#0F2952',
                },
              ]}
            >
              Filter
            </Text>
            {activeFilterCount > 0 && (
              <View style={styles.filterCountBadge}>
                <Text style={styles.filterCountText}>{activeFilterCount}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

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
            ListHeaderComponent={
              <View
                style={[
                  styles.summaryBannerCard,
                  {
                    backgroundColor: isDark ? colors.cardSolid : 'rgba(255, 255, 255, 0.94)',
                    borderColor: isDark ? colors.border : '#CEE0F7',
                  },
                ]}
              >
                <View style={styles.summaryGoldAccent} />
                <TouchableOpacity
                  activeOpacity={0.78}
                  onPress={() => setActivePicker('client')}
                  style={styles.summaryBannerMain}
                >
                  <View style={styles.summaryBriefcaseBox}>
                    <Ionicons
                      name="briefcase"
                      size={26}
                      color={isDark ? '#93C5FD' : '#0F2952'}
                    />
                  </View>
                  <View style={styles.summaryTextCol}>
                    <Text numberOfLines={1} style={[styles.summaryTitle, { color: colors.textPrimary }]}>
                      {summaryCardTitle}
                    </Text>
                    <View style={styles.summarySubRow}>
                      <Ionicons name="person" size={11.5} color={colors.textMuted} />
                      <Text numberOfLines={1} style={[styles.summarySubText, { color: colors.textSecondary }]}>
                        {filteredJobs.length} {filteredJobs.length === 1 ? 'Job' : 'Jobs'} · Live Tracker
                      </Text>
                    </View>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() =>
                    setStatusFilters(isFilteringUnassigned ? [] : ['Unassigned'])
                  }
                  style={[
                    styles.summaryStatusPill,
                    {
                      backgroundColor: isFilteringUnassigned ? colors.brandSoft : colors.slateBg,
                      borderColor: isFilteringUnassigned ? colors.brandBorder : colors.border,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.summaryStatusDot,
                      {
                        backgroundColor:
                          isFilteringUnassigned
                            ? colors.brand
                            : unassignedJobsCount > 0
                            ? colors.textMuted
                            : colors.emerald,
                      },
                    ]}
                  />
                  <Text
                    style={[
                      styles.summaryStatusText,
                      {
                        color: isFilteringUnassigned ? colors.brandText : colors.textSecondary,
                      },
                    ]}
                  >
                    {unassignedJobsCount > 0 ? `${unassignedJobsCount} Unassigned` : 'All Assigned'}
                  </Text>
                </TouchableOpacity>
              </View>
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
            style={[
              styles.fabBtn,
              { backgroundColor: isDark ? '#1E3A8A' : '#0F2952' },
            ]}
          >
            <Ionicons name="add" size={28} color="#FFFFFF" />
          </TouchableOpacity>
        )}
      </View>

      {filterSheetOpen && (
        <View style={styles.filterOverlay}>
          <Pressable
            style={styles.filterBackdrop}
            onPress={() => setFilterSheetOpen(false)}
          />
          <View
            style={[
              styles.filterSheet,
              {
                backgroundColor: isDark ? colors.cardSolid : '#FFFFFF',
                borderColor: isDark ? colors.border : '#D7E5FA',
                paddingBottom: Math.max(insets.bottom, 14) + 10,
              },
            ]}
          >
            <View style={styles.filterSheetHandle} />

            <View
              style={[
                styles.filterSheetHeader,
                { borderBottomColor: isDark ? colors.border : '#E5EEF9' },
              ]}
            >
              <View style={styles.filterSheetTitleWrap}>
                <Ionicons name="options-outline" size={18} color={colors.brand} />
                <Text style={[styles.filterSheetTitle, { color: colors.textPrimary }]}>
                  Filter Jobs
                </Text>
              </View>
              <TouchableOpacity onPress={() => setFilterSheetOpen(false)} hitSlop={10}>
                <Ionicons name="close" size={20} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            {[
              {
                key: 'type' as const,
                icon: 'grid-outline' as const,
                title: 'Job Type',
                value: activeTypeLabel,
                active: jobTypeFilters.length > 0,
              },
              {
                key: 'client' as const,
                icon: 'business-outline' as const,
                title: 'Client',
                value: activeClientLabel,
                active: clientFilters.length > 0,
              },
              {
                key: 'employee' as const,
                icon: 'people-outline' as const,
                title: 'Employee',
                value: activeEmpLabel,
                active: employeeFilters.length > 0,
              },
              {
                key: 'status' as const,
                icon: 'flag-outline' as const,
                title: 'Status',
                value: activeStatusLabel,
                active: statusFilters.length > 0,
              },
            ].map((row, idx, arr) => (
              <TouchableOpacity
                key={row.key}
                activeOpacity={0.7}
                onPress={() => setActivePicker(row.key)}
                style={[
                  styles.filterSheetRow,
                  idx < arr.length - 1 && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: isDark ? colors.border : '#E5EEF9',
                  },
                ]}
              >
                <View style={styles.filterSheetRowLeft}>
                  <Ionicons
                    name={row.icon}
                    size={17}
                    color={row.active ? colors.brand : colors.textSecondary}
                  />
                  <Text style={[styles.filterSheetRowLabel, { color: colors.textPrimary }]}>
                    {row.title}
                  </Text>
                </View>

                <View style={styles.filterSheetRowRight}>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.filterSheetRowVal,
                      {
                        color: row.active ? colors.brandText : colors.textSecondary,
                        fontWeight: row.active ? '700' : '500',
                      },
                    ]}
                  >
                    {row.value}
                  </Text>
                  <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                </View>
              </TouchableOpacity>
            ))}

            <View style={styles.filterSheetFooter}>
              <TouchableOpacity
                onPress={() => {
                  resetAllFilters();
                  setFilterSheetOpen(false);
                }}
                disabled={!hasActiveFilter}
                style={[
                  styles.filterSheetResetBtn,
                  {
                    borderColor: isDark ? colors.border : '#CEE0F7',
                    opacity: hasActiveFilter ? 1 : 0.45,
                  },
                ]}
              >
                <Text style={[styles.filterSheetResetText, { color: colors.textSecondary }]}>
                  Clear All
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setFilterSheetOpen(false)}
                style={[
                  styles.filterSheetApplyBtn,
                  { backgroundColor: isDark ? colors.brand : '#0F2952' },
                ]}
              >
                <Text style={styles.filterSheetApplyText}>
                  Done ({filteredJobs.length})
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}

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
  flex: { flex: 1 },
  heroHeaderWrap: {
    overflow: 'hidden',
  },
  heroHeaderContent: {
    paddingHorizontal: 14,
    paddingBottom: 21,
    gap: 8,
  },
  headerFadeOverlay: {
    height: 28,
  },
  headerFadeStep: {
    flex: 1,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  heroBrandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  caMonogramCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#D4AF37',
    overflow: 'hidden',
  },
  caMonogramImage: {
    width: 38,
    height: 38,
  },
  heroTitleWrap: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  heroTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  heroSubtitle: {
    fontSize: 12,
    fontWeight: '500',
    color: 'rgba(226, 232, 240, 0.88)',
  },
  heroTaglineRow: {
    marginLeft: 54,
  },
  heroTaglineText: {
    fontSize: 11.5,
    fontStyle: 'italic',
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: 0.4,
    textShadowColor: 'rgba(11, 23, 48, 0.95)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  searchFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 6,
  },
  fullSearchWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 9,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 5,
    elevation: 1,
  },
  fullSearchInput: {
    flex: 1,
    fontSize: 13.5,
    paddingVertical: 0,
  },
  singleFilterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 9.5,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 5,
    elevation: 1,
  },
  singleFilterText: {
    fontSize: 13,
    fontWeight: '700',
  },
  filterCountBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    backgroundColor: '#D4AF37',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterCountText: {
    color: '#0F2952',
    fontSize: 10.5,
    fontWeight: '800',
  },
  filterOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 50,
    justifyContent: 'flex-end',
  },
  filterBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(10, 22, 48, 0.42)',
  },
  filterSheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  filterSheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(148, 163, 184, 0.45)',
    alignSelf: 'center',
    marginBottom: 10,
  },
  filterSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  filterSheetTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  filterSheetTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  filterSheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    gap: 12,
  },
  filterSheetRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  filterSheetRowLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  filterSheetRowRight: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  filterSheetRowVal: {
    fontSize: 13,
    maxWidth: 180,
    textAlign: 'right',
  },
  filterSheetFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
  },
  filterSheetResetBtn: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterSheetResetText: {
    fontSize: 13,
    fontWeight: '700',
  },
  filterSheetApplyBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterSheetApplyText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },
  listContent: {
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 92,
  },
  summaryBannerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 8,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  summaryGoldAccent: {
    width: 4,
    alignSelf: 'stretch',
    backgroundColor: '#D4AF37',
  },
  summaryBannerMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 12,
    paddingVertical: 13,
  },
  summaryBriefcaseBox: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  summaryTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  summarySubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  summarySubText: {
    fontSize: 12,
    fontWeight: '500',
  },
  summaryStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginRight: 12,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  summaryStatusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  summaryStatusText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  jobRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 10,
    gap: 11,
    borderWidth: 1,
    borderRadius: 14,
  },
  jobRowGap: {
    marginBottom: 8,
  },
  avatarCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
  },
  rowMainSplit: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rowLeftCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  companyName: {
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: -0.25,
  },
  jobCodeLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  jobCodeText: {
    fontSize: 12.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  jobTypeTagText: {
    fontSize: 10.5,
    fontWeight: '600',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
    borderWidth: 1,
    overflow: 'hidden',
  },
  rowRightCol: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 5,
    flexShrink: 0,
  },
  statusInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 6.5,
    height: 6.5,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  rowActionsLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  actionPillText: {
    fontSize: 11,
    fontWeight: '600',
  },
  deleteIconBtn: {
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fabBtn: {
    position: 'absolute',
    right: 18,
    bottom: 18,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0F2952',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  centerText: { fontSize: 13 },
  emptyBox: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 32,
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  emptyTitle: { fontSize: 15, fontWeight: '700' },
});
