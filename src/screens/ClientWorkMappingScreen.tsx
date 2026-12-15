import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { isAdminRole } from '../types';
import { AppHeader } from '../components/common/AppHeader';
import { FilterPickerModal, PickerOption } from '../components/common/FilterPickerModal';
import { ScreenBackground } from '../components/common/ScreenBackground';
import { StatusBadge } from '../components/common/StatusBadge';
import { WorkPathBadge } from '../components/common/WorkPathBadge';
import { QuickAddMappingModal } from '../components/jobs/QuickAddMappingModal';
import { StatusTone } from '../utils/jobStatusHelper';

const formatShortDate = (raw?: string | null): string => {
  if (!raw) return '-';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const getFinancialYearLabel = (mapping: any): string => {
  if (mapping?.financialYearId?.yearName) {
    return `FY ${String(mapping.financialYearId.yearName).replace(/^FY\s*/i, '')}`;
  }
  const years = Array.from(
    new Set(
      (mapping?.works || [])
        .map((w: any) => w?.taxId?.applicableFinancialYear)
        .filter(Boolean)
    )
  );
  if (years.length > 0) {
    return years.map((y) => `FY ${String(y).replace(/^FY\s*/i, '')}`).join(', ');
  }
  return '';
};

const getStatusTone = (status?: string): StatusTone => {
  const s = String(status || '').toLowerCase();
  if (s === 'completed' || s === 'accepted' || s === 'filed') return 'emerald';
  if (s === 'working' || s === 'in progress' || s === 'started') return 'blue';
  if (s === 'rejected' || s === 'blocked') return 'rose';
  if (s === 'under review' || s === 'submitted') return 'purple';
  return 'amber';
};

const getInitials = (name?: string): string =>
  (name || 'E')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('') || 'E';

export const ClientWorkMappingScreen: React.FC = () => {
  const { user } = useAuth();
  const { colors } = useTheme();
  const isAdminOrCA = isAdminRole(user?.role);

  const [mappings, setMappings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [search, setSearch] = useState('');
  const [clientFilter, setClientFilter] = useState('');
  const [clientFilterOpen, setClientFilterOpen] = useState(false);

  // Selected Mapping Detail Page
  const [selectedMappingId, setSelectedMappingId] = useState<string | null>(null);

  // Create / Edit Mapping Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingMapping, setEditingMapping] = useState<any | null>(null);

  // Action busy states
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Document Request Modal (within Detail page or standalone)
  const [activeDocMapping, setActiveDocMapping] = useState<any | null>(null);
  const [checkedDocs, setCheckedDocs] = useState<string[]>([]);
  const [docCustomMessage, setDocCustomMessage] = useState('');
  const [sendingDocs, setSendingDocs] = useState(false);

  const loadMappings = useCallback(async (isPull = false) => {
    try {
      if (isPull) setRefreshing(true);
      else setLoading(true);
      const res = await api.get('/client-work-mappings?limit=100');
      setMappings(res.data?.data?.mappings || []);
    } catch (err: any) {
      Alert.alert(
        'Load Failed',
        err?.response?.data?.message || 'Failed to load Client Work Mappings'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadMappings(mappings.length > 0);
    }, [loadMappings])
  );

  const selectedMapping = useMemo(
    () => mappings.find((m) => String(m._id) === String(selectedMappingId)) || null,
    [mappings, selectedMappingId]
  );

  const clientOptions: PickerOption[] = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of mappings) {
      const c = m.clientId;
      const id = c?._id || c?.id || (typeof c === 'string' ? c : '');
      const label = m.companyName || c?.businessName || c?.name || '';
      if (id && label) map.set(String(id), label);
    }
    return Array.from(map.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [mappings]);

  const filteredMappings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mappings.filter((m) => {
      const cId =
        typeof m.clientId === 'object' ? m.clientId?._id || m.clientId?.id : m.clientId;
      if (clientFilter && String(cId || '') !== clientFilter) return false;
      if (!q) return true;
      const clientName = (m.clientId?.name || '').toLowerCase();
      const bizName = (m.clientId?.businessName || '').toLowerCase();
      const compName = (m.companyName || '').toLowerCase();
      const code = (m.mappingCode || '').toLowerCase();
      const workNames = (m.works || [])
        .map((w: any) => String(w?.workName || '').toLowerCase())
        .join(' ');
      return (
        clientName.includes(q) ||
        bizName.includes(q) ||
        compName.includes(q) ||
        code.includes(q) ||
        workNames.includes(q)
      );
    });
  }, [mappings, search, clientFilter]);

  const openCreateModal = () => {
    setEditingMapping(null);
    setFormOpen(true);
  };

  const openEditModal = (mapping: any) => {
    setEditingMapping(mapping);
    setFormOpen(true);
  };

  const handleConvertToJobs = (mapping: any) => {
    const displayName =
      mapping.companyName || mapping.clientId?.businessName || mapping.clientId?.name || 'Client';
    Alert.alert(
      'Convert to Jobs',
      `Create jobs from ${mapping.mappingCode} for ${displayName}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Create Jobs',
          onPress: async () => {
            try {
              setConvertingId(mapping._id);
              const res = await api.post(`/client-work-mappings/${mapping._id}/convert-to-jobs`);
              Alert.alert('Jobs Created', res.data?.message || 'Jobs created from mapping.');
              await loadMappings(true);
            } catch (err: any) {
              Alert.alert(
                'Conversion Failed',
                err?.response?.data?.message || 'Could not convert mapping to jobs.'
              );
            } finally {
              setConvertingId(null);
            }
          },
        },
      ]
    );
  };

  const handleDeleteMapping = (mapping: any) => {
    Alert.alert(
      'Delete Mapping',
      `Delete ${mapping.mappingCode}? Mappings linked to jobs cannot be deleted.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              setDeletingId(mapping._id);
              await api.delete(`/client-work-mappings/${mapping._id}`);
              if (String(selectedMappingId) === String(mapping._id)) {
                setSelectedMappingId(null);
              }
              Alert.alert('Deleted', `${mapping.mappingCode} deleted.`);
              await loadMappings(true);
            } catch (err: any) {
              Alert.alert(
                'Delete Failed',
                err?.response?.data?.message || 'Cannot delete this mapping.'
              );
            } finally {
              setDeletingId(null);
            }
          },
        },
      ]
    );
  };

  const openDocRequestModal = (mapping: any) => {
    setActiveDocMapping(mapping);
    setCheckedDocs(
      Array.isArray(mapping.requestedDocuments) ? [...mapping.requestedDocuments] : []
    );
    setDocCustomMessage('');
  };

  const allModalDocs = useMemo(() => {
    if (!activeDocMapping) return [];
    const works = activeDocMapping.works || [];
    return Array.from(
      new Set<string>(
        works.flatMap((w: any) =>
          Array.isArray(w.defaultDocuments) ? w.defaultDocuments : []
        )
      )
    );
  }, [activeDocMapping]);

  const toggleDocCheckbox = (docName: string) => {
    setCheckedDocs((prev) =>
      prev.includes(docName) ? prev.filter((d) => d !== docName) : [...prev, docName]
    );
  };

  const handleSendDocRequest = async () => {
    if (!activeDocMapping) return;
    if (checkedDocs.length === 0) {
      Alert.alert('Required', 'Please select at least one document.');
      return;
    }
    try {
      setSendingDocs(true);
      const res = await api.post(
        `/client-work-mappings/${activeDocMapping._id}/request-documents`,
        {
          documents: checkedDocs,
          customMessage: docCustomMessage.trim(),
        }
      );
      Alert.alert('Document Request Saved', res.data?.message || 'Document request saved.');
      setActiveDocMapping(null);
      await loadMappings(true);
    } catch (err: any) {
      Alert.alert(
        'Failed',
        err?.response?.data?.message || 'Could not save document request.'
      );
    } finally {
      setSendingDocs(false);
    }
  };

  const selectedClientLabel = useMemo(() => {
    if (!clientFilter) return 'All Clients';
    return clientOptions.find((o) => o.value === clientFilter)?.label || 'Client';
  }, [clientFilter, clientOptions]);

  // Clean, clickable compact Mapping Card
  const renderMappingCard = ({ item }: { item: any }) => {
    const clientTitle =
      item.companyName || item.clientId?.businessName || item.clientId?.name || 'Client';
    const fyLabel = getFinancialYearLabel(item);
    const worksCount = Array.isArray(item.works)
      ? item.works.length
      : Array.isArray(item.workMasterIds)
      ? item.workMasterIds.length
      : 0;
    const jobsCount = Number(item.jobsCount || 0);

    return (
      <TouchableOpacity
        activeOpacity={0.76}
        onPress={() => setSelectedMappingId(String(item._id))}
        style={[
          styles.compactCard,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        <View style={[styles.cardIconBox, { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder }]}>
          <Ionicons name="layers-outline" size={20} color={colors.brandText} />
        </View>

        <View style={styles.compactCardBody}>
          <View style={styles.compactTopRow}>
            <Text numberOfLines={1} style={[styles.clientTitle, { color: colors.textPrimary }]}>
              {clientTitle}
            </Text>
            <StatusBadge
              label={jobsCount > 0 ? `${jobsCount} Job${jobsCount === 1 ? '' : 's'}` : 'Pending'}
              tone={jobsCount > 0 ? 'emerald' : 'amber'}
              compact
            />
          </View>

          <Text numberOfLines={1} style={[styles.compactSubText, { color: colors.brandText }]}>
            {item.mappingCode}
          </Text>

          <View style={styles.compactMetaRow}>
            <Text style={[styles.metaMuted, { color: colors.textSecondary }]}>
              {formatShortDate(item.workGivenDate || item.createdAt)}
            </Text>
            {!!fyLabel && (
              <>
                <Text style={[styles.dot, { color: colors.textMuted }]}>·</Text>
                <Text style={[styles.metaMuted, { color: colors.indigo }]}>{fyLabel}</Text>
              </>
            )}
            <Text style={[styles.dot, { color: colors.textMuted }]}>·</Text>
            <Text style={[styles.metaMuted, { color: colors.textMuted }]}>
              {worksCount} Work{worksCount === 1 ? '' : 's'}
            </Text>
          </View>
        </View>

        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.bg }]}>
      <AppHeader
        title="Client Work Mapping"
        subtitle={`${filteredMappings.length} mapping${filteredMappings.length === 1 ? '' : 's'}`}
        icon="layers"
        rightContent={
          isAdminOrCA ? (
            <TouchableOpacity
              onPress={openCreateModal}
              style={[styles.newBtn, { backgroundColor: colors.brand }]}
            >
              <Ionicons name="add" size={16} color="#FFFFFF" />
              <Text style={styles.newBtnText}>New</Text>
            </TouchableOpacity>
          ) : undefined
        }
      />

      <ScreenBackground>
        {/* Search & Client Filter Bar */}
        <View
          style={[
            styles.filterBar,
            { backgroundColor: colors.cardSolid, borderBottomColor: colors.border },
          ]}
        >
          <View
            style={[
              styles.searchWrap,
              { backgroundColor: colors.bg, borderColor: colors.border },
            ]}
          >
            <Ionicons name="search-outline" size={15} color={colors.textMuted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search client, code or work..."
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              style={[styles.searchInput, { color: colors.textPrimary }]}
            />
            {search.length > 0 && (
              <TouchableOpacity onPress={() => setSearch('')}>
                <Ionicons name="close-circle" size={15} color={colors.textMuted} />
              </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity
            onPress={() => setClientFilterOpen(true)}
            style={[
              styles.filterChip,
              {
                backgroundColor: clientFilter ? colors.brandSoft : colors.bg,
                borderColor: clientFilter ? colors.brandBorder : colors.border,
              },
            ]}
          >
            <Ionicons
              name="business-outline"
              size={14}
              color={clientFilter ? colors.brandText : colors.textSecondary}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.filterChipText,
                { color: clientFilter ? colors.brandText : colors.textSecondary },
              ]}
            >
              {selectedClientLabel}
            </Text>
            <Ionicons
              name="chevron-down"
              size={13}
              color={clientFilter ? colors.brandText : colors.textMuted}
            />
          </TouchableOpacity>
        </View>

        {loading && mappings.length === 0 ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={colors.brand} />
            <Text style={[styles.helperText, { color: colors.textMuted }]}>
              Loading client work mappings...
            </Text>
          </View>
        ) : (
          <FlatList
            data={filteredMappings}
            keyExtractor={(item) => String(item._id)}
            renderItem={renderMappingCard}
            contentContainerStyle={styles.listContent}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => void loadMappings(true)}
                tintColor={colors.brand}
              />
            }
            ListEmptyComponent={
              <View style={styles.centerBox}>
                <Ionicons name="layers-outline" size={40} color={colors.textMuted} />
                <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
                  No Client Work Mappings
                </Text>
                <Text style={[styles.helperText, { color: colors.textMuted }]}>
                  {search || clientFilter
                    ? 'Try clearing your search or client filter.'
                    : 'Tap "+ New" to map works for a client.'}
                </Text>
              </View>
            }
          />
        )}
      </ScreenBackground>

      {/* Mapping Detail Page (Opened when clicking a mapping card) */}
      <Modal
        visible={Boolean(selectedMapping)}
        animationType="slide"
        onRequestClose={() => setSelectedMappingId(null)}
      >
        <SafeAreaView
          edges={['top', 'bottom']}
          style={[styles.detailModalSafe, { backgroundColor: colors.bg }]}
        >
          <View
            style={[
              styles.detailHeader,
              { backgroundColor: colors.cardSolid, borderBottomColor: colors.border },
            ]}
          >
            <TouchableOpacity
              onPress={() => setSelectedMappingId(null)}
              style={[
                styles.headerIconBtn,
                { backgroundColor: colors.cardSecondary, borderColor: colors.border },
              ]}
              accessibilityLabel="Back"
            >
              <Ionicons name="arrow-back" size={18} color={colors.textPrimary} />
            </TouchableOpacity>
            <View style={styles.detailHeaderBody}>
              <Text numberOfLines={1} style={[styles.detailHeaderTitle, { color: colors.textPrimary }]}>
                {selectedMapping?.companyName ||
                  selectedMapping?.clientId?.businessName ||
                  selectedMapping?.clientId?.name ||
                  'Mapping Details'}
              </Text>
              <Text numberOfLines={1} style={[styles.detailHeaderSub, { color: colors.textMuted }]}>
                {selectedMapping?.mappingCode || ''}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => void loadMappings(true)}
              style={[
                styles.headerIconBtn,
                { backgroundColor: colors.cardSecondary, borderColor: colors.border },
              ]}
              accessibilityLabel="Refresh"
            >
              <Ionicons name="refresh" size={17} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>

          <ScreenBackground>
            {selectedMapping && (
              <ScrollView
                contentContainerStyle={styles.detailScroll}
                showsVerticalScrollIndicator={false}
              >
                {/* Overview & Actions Card */}
                <View
                  style={[
                    styles.detailCard,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                >
                  <View style={styles.overviewTop}>
                    <View style={styles.overviewInfo}>
                      <Text style={[styles.overviewLabel, { color: colors.textMuted }]}>
                        Client &amp; Mapping Summary
                      </Text>
                      <Text style={[styles.overviewTitle, { color: colors.textPrimary }]}>
                        {selectedMapping.companyName ||
                          selectedMapping.clientId?.businessName ||
                          selectedMapping.clientId?.name}
                      </Text>
                      <Text style={[styles.overviewMeta, { color: colors.textSecondary }]}>
                        Given: {formatShortDate(selectedMapping.workGivenDate || selectedMapping.createdAt)}
                        {getFinancialYearLabel(selectedMapping)
                          ? ` · ${getFinancialYearLabel(selectedMapping)}`
                          : ''}
                      </Text>
                    </View>
                    <StatusBadge
                      label={
                        Number(selectedMapping.jobsCount || 0) > 0
                          ? `${selectedMapping.jobsCount} Job${selectedMapping.jobsCount === 1 ? '' : 's'}`
                          : 'Pending Jobs'
                      }
                      tone={Number(selectedMapping.jobsCount || 0) > 0 ? 'emerald' : 'amber'}
                      compact
                    />
                  </View>

                  {Array.isArray(selectedMapping.requestedDocuments) &&
                    selectedMapping.requestedDocuments.length > 0 && (
                      <View
                        style={[
                          styles.docPill,
                          { backgroundColor: colors.indigoBg, borderColor: colors.indigoBorder },
                        ]}
                      >
                        <Ionicons name="mail-outline" size={12} color={colors.indigo} />
                        <Text style={[styles.docPillText, { color: colors.indigo }]}>
                          Docs Requested ({selectedMapping.requestedDocuments.length})
                        </Text>
                      </View>
                    )}

                  {/* Quick Actions */}
                  <View style={[styles.actionRow, { borderTopColor: colors.border }]}>
                    <TouchableOpacity
                      onPress={() => openDocRequestModal(selectedMapping)}
                      style={[
                        styles.actionBtn,
                        { backgroundColor: colors.indigoBg, borderColor: colors.indigoBorder },
                      ]}
                    >
                      <Ionicons name="document-text-outline" size={14} color={colors.indigo} />
                      <Text style={[styles.actionBtnText, { color: colors.indigo }]}>
                        Request Docs
                      </Text>
                    </TouchableOpacity>

                    {isAdminOrCA && (
                      <>
                        <TouchableOpacity
                          disabled={convertingId === selectedMapping._id}
                          onPress={() => handleConvertToJobs(selectedMapping)}
                          style={[
                            styles.actionBtn,
                            {
                              backgroundColor: colors.emeraldBg,
                              borderColor: colors.emeraldBorder,
                              opacity: convertingId === selectedMapping._id ? 0.6 : 1,
                            },
                          ]}
                        >
                          {convertingId === selectedMapping._id ? (
                            <ActivityIndicator size="small" color={colors.emerald} />
                          ) : (
                            <>
                              <Ionicons name="briefcase-outline" size={14} color={colors.emerald} />
                              <Text style={[styles.actionBtnText, { color: colors.emerald }]}>
                                {Number(selectedMapping.jobsCount || 0) > 0
                                  ? 'Sync Jobs'
                                  : 'Create Jobs'}
                              </Text>
                            </>
                          )}
                        </TouchableOpacity>

                        <TouchableOpacity
                          onPress={() => openEditModal(selectedMapping)}
                          style={[
                            styles.iconActionBtn,
                            { backgroundColor: colors.cardSecondary, borderColor: colors.border },
                          ]}
                          accessibilityLabel="Edit Mapping"
                        >
                          <Ionicons name="create-outline" size={16} color={colors.brandText} />
                        </TouchableOpacity>

                        <TouchableOpacity
                          disabled={deletingId === selectedMapping._id}
                          onPress={() => handleDeleteMapping(selectedMapping)}
                          style={[
                            styles.iconActionBtn,
                            { backgroundColor: colors.roseBg, borderColor: colors.roseBorder },
                          ]}
                          accessibilityLabel="Delete Mapping"
                        >
                          {deletingId === selectedMapping._id ? (
                            <ActivityIndicator size="small" color={colors.rose} />
                          ) : (
                            <Ionicons name="trash-outline" size={16} color={colors.rose} />
                          )}
                        </TouchableOpacity>
                      </>
                    )}
                  </View>
                </View>

                {/* All Works in One Place + Assigned Employee Next to Each Work */}
                <View
                  style={[
                    styles.detailCard,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                >
                  <View style={styles.sectionHeaderRow}>
                    <View style={[styles.sectionIconBox, { backgroundColor: colors.brandSoft }]}>
                      <Ionicons name="briefcase-outline" size={16} color={colors.brandText} />
                    </View>
                    <View style={styles.sectionTitleWrap}>
                      <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                        Mapped Works ({(selectedMapping.works || []).length})
                      </Text>
                      <Text style={[styles.sectionSub, { color: colors.textMuted }]}>
                        All works and the employee assigned to each work
                      </Text>
                    </View>
                  </View>

                  {(selectedMapping.works || []).length === 0 ? (
                    <Text style={[styles.emptyWorksText, { color: colors.textMuted }]}>
                      No works found in this mapping.
                    </Text>
                  ) : (
                    <View style={styles.workRowsList}>
                      {(selectedMapping.works || []).map((w: any, idx: number) => {
                        const completedSet = new Set(
                          Array.isArray(selectedMapping.completedWorkMasterIds)
                            ? selectedMapping.completedWorkMasterIds.map(String)
                            : []
                        );
                        const isCompleted = completedSet.has(String(w._id));
                        const assignedEmployees: any[] = Array.isArray(w.assignedEmployees)
                          ? w.assignedEmployees
                          : [];
                        const linkedJob = w.linkedJob;

                        return (
                          <View
                            key={`${selectedMapping._id}-${w._id || idx}`}
                            style={[
                              styles.workEmployeeRow,
                              { backgroundColor: colors.bg, borderColor: colors.border },
                            ]}
                          >
                            {/* Left: Work Info */}
                            <View style={styles.workInfoCol}>
                              <WorkPathBadge
                                workName={w.workName || 'Work'}
                                variant={isCompleted ? 'emerald' : 'blue'}
                                completed={isCompleted}
                              />
                              <Text
                                numberOfLines={1}
                                style={[styles.workJobMeta, { color: colors.textMuted }]}
                              >
                                {linkedJob?.jobCode
                                  ? `${linkedJob.jobCode} · ${linkedJob.status}`
                                  : 'Not converted to job yet'}
                              </Text>
                            </View>

                            {/* Right (beside work): Employee working on this work */}
                            <View style={styles.workEmployeeCol}>
                              {assignedEmployees.length === 0 ? (
                                <View
                                  style={[
                                    styles.unassignedEmpPill,
                                    {
                                      backgroundColor: colors.cardSecondary,
                                      borderColor: colors.border,
                                    },
                                  ]}
                                >
                                  <Ionicons
                                    name="person-outline"
                                    size={12}
                                    color={colors.textMuted}
                                  />
                                  <Text
                                    style={[styles.unassignedEmpText, { color: colors.textMuted }]}
                                  >
                                    Unassigned
                                  </Text>
                                </View>
                              ) : (
                                assignedEmployees.map((emp: any) => (
                                  <View
                                    key={String(emp._id)}
                                    style={[
                                      styles.assignedEmpPill,
                                      {
                                        backgroundColor: colors.card,
                                        borderColor: colors.border,
                                      },
                                    ]}
                                  >
                                    <View
                                      style={[
                                        styles.empMiniAvatar,
                                        { backgroundColor: colors.brandSoft },
                                      ]}
                                    >
                                      <Text
                                        style={[
                                          styles.empMiniAvatarText,
                                          { color: colors.brandText },
                                        ]}
                                      >
                                        {getInitials(emp.name)}
                                      </Text>
                                    </View>
                                    <View style={styles.empNameCol}>
                                      <Text
                                        numberOfLines={1}
                                        style={[
                                          styles.empNameText,
                                          { color: colors.textPrimary },
                                        ]}
                                      >
                                        {emp.name}
                                      </Text>
                                      <StatusBadge
                                        label={emp.workStatus || emp.jobStatus || 'Assigned'}
                                        tone={getStatusTone(emp.workStatus || emp.jobStatus)}
                                        compact
                                      />
                                    </View>
                                  </View>
                                ))
                              )}
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  )}
                </View>
              </ScrollView>
            )}
          </ScreenBackground>
        </SafeAreaView>
      </Modal>

      {/* Create / Edit Client Work Mapping Modal */}
      <QuickAddMappingModal
        visible={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingMapping(null);
        }}
        onCreated={async () => {
          await loadMappings(true);
        }}
        editingMapping={editingMapping}
        existingMappings={mappings}
      />

      {/* Client Filter Modal */}
      <FilterPickerModal
        visible={clientFilterOpen}
        title="Filter by Client"
        options={[{ value: '', label: 'All Clients' }, ...clientOptions]}
        selectedValue={clientFilter}
        onSelect={(val) => setClientFilter(val)}
        onClose={() => setClientFilterOpen(false)}
      />

      {/* Required Documents & Email Request Modal */}
      <Modal
        visible={Boolean(activeDocMapping)}
        animationType="slide"
        onRequestClose={() => setActiveDocMapping(null)}
      >
        <SafeAreaView
          edges={['top', 'bottom']}
          style={[styles.docModalSafe, { backgroundColor: colors.bg }]}
        >
          <View
            style={[
              styles.docModalHeader,
              { backgroundColor: colors.cardSolid, borderBottomColor: colors.border },
            ]}
          >
            <TouchableOpacity
              onPress={() => setActiveDocMapping(null)}
              style={[
                styles.headerIconBtn,
                { backgroundColor: colors.cardSecondary, borderColor: colors.border },
              ]}
            >
              <Ionicons name="arrow-back" size={18} color={colors.textPrimary} />
            </TouchableOpacity>
            <View style={styles.docModalTitleWrap}>
              <Text numberOfLines={1} style={[styles.docModalTitle, { color: colors.textPrimary }]}>
                Request Documents
              </Text>
              <Text numberOfLines={1} style={[styles.docModalSub, { color: colors.textMuted }]}>
                {activeDocMapping?.companyName || activeDocMapping?.clientId?.name} ·{' '}
                {activeDocMapping?.mappingCode}
              </Text>
            </View>
          </View>

          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.flex}
          >
            <ScrollView
              contentContainerStyle={styles.docModalScroll}
              keyboardShouldPersistTaps="handled"
            >
              <View
                style={[
                  styles.docInfoBox,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.docInfoLabel, { color: colors.textMuted }]}>Client Email</Text>
                <Text style={[styles.docInfoVal, { color: colors.textPrimary }]}>
                  {activeDocMapping?.clientId?.email || 'No email saved on client'}
                </Text>
              </View>

              <View style={styles.docHeaderRow}>
                <Text style={[styles.docSectionTitle, { color: colors.textPrimary }]}>
                  Select Documents ({checkedDocs.length})
                </Text>
                {allModalDocs.length > 0 && (
                  <View style={styles.docQuickBtns}>
                    <TouchableOpacity onPress={() => setCheckedDocs(allModalDocs)}>
                      <Text style={[styles.docQuickText, { color: colors.brand }]}>Select All</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => setCheckedDocs([])}>
                      <Text style={[styles.docQuickText, { color: colors.rose }]}>Clear</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>

              {(activeDocMapping?.works || []).map((w: any, idx: number) => {
                const workDocs: string[] = Array.isArray(w.defaultDocuments)
                  ? w.defaultDocuments
                  : [];
                return (
                  <View
                    key={`${w._id || idx}`}
                    style={[
                      styles.docWorkCard,
                      { backgroundColor: colors.card, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.docWorkName, { color: colors.textPrimary }]}>
                      {w.workName}
                    </Text>
                    {workDocs.length === 0 ? (
                      <Text style={[styles.docEmptyText, { color: colors.textMuted }]}>
                        No required documents configured in Work Master.
                      </Text>
                    ) : (
                      <View style={styles.docCheckList}>
                        {workDocs.map((docName) => {
                          const checked = checkedDocs.includes(docName);
                          return (
                            <TouchableOpacity
                              key={`${w._id}-${docName}`}
                              onPress={() => toggleDocCheckbox(docName)}
                              style={[
                                styles.docCheckRow,
                                {
                                  backgroundColor: checked ? colors.brandSoft : colors.bg,
                                  borderColor: checked ? colors.brandBorder : colors.border,
                                },
                              ]}
                            >
                              <Ionicons
                                name={checked ? 'checkbox' : 'square-outline'}
                                size={18}
                                color={checked ? colors.brand : colors.textMuted}
                              />
                              <Text style={[styles.docCheckLabel, { color: colors.textPrimary }]}>
                                {docName}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    )}
                  </View>
                );
              })}

              <View style={styles.noteField}>
                <Text style={[styles.docSectionTitle, { color: colors.textPrimary }]}>
                  Note for Client Email (Optional)
                </Text>
                <TextInput
                  value={docCustomMessage}
                  onChangeText={setDocCustomMessage}
                  multiline
                  numberOfLines={3}
                  placeholder="e.g. Please share these documents by Friday."
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.noteInput,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.border,
                      color: colors.textPrimary,
                    },
                  ]}
                />
              </View>
            </ScrollView>

            <View
              style={[
                styles.docModalFooter,
                { backgroundColor: colors.cardSolid, borderTopColor: colors.border },
              ]}
            >
              <TouchableOpacity
                onPress={() => setActiveDocMapping(null)}
                style={[
                  styles.docCancelBtn,
                  { backgroundColor: colors.cardSecondary, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.docCancelText, { color: colors.textSecondary }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={sendingDocs || checkedDocs.length === 0}
                onPress={() => void handleSendDocRequest()}
                style={[
                  styles.docSendBtn,
                  {
                    backgroundColor: colors.brand,
                    opacity: sendingDocs || checkedDocs.length === 0 ? 0.55 : 1,
                  },
                ]}
              >
                {sendingDocs ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="mail-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.docSendText}>Save &amp; Request Docs</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
  },
  newBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  filterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  searchWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 12.5,
    paddingVertical: 0,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 10,
    paddingVertical: 8,
    maxWidth: 135,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
  },
  listContent: {
    padding: 12,
    gap: 10,
    paddingBottom: 28,
  },
  compactCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderRadius: 16,
    borderWidth: 1,
    padding: 13,
  },
  cardIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactCardBody: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  compactTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  clientTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 14.5,
    fontWeight: '800',
  },
  compactSubText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  compactMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },
  metaMuted: {
    fontSize: 11,
    fontWeight: '600',
  },
  dot: {
    fontSize: 11,
  },
  detailModalSafe: { flex: 1 },
  detailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
  },
  detailHeaderBody: { flex: 1, minWidth: 0, gap: 1 },
  detailHeaderTitle: { fontSize: 16, fontWeight: '800' },
  detailHeaderSub: { fontSize: 11.5, fontWeight: '600' },
  detailScroll: {
    padding: 14,
    gap: 12,
    paddingBottom: 32,
  },
  detailCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  overviewTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  overviewInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  overviewLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  overviewTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  overviewMeta: {
    fontSize: 12,
    fontWeight: '600',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sectionIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitleWrap: {
    flex: 1,
    gap: 1,
  },
  sectionTitle: {
    fontSize: 14.5,
    fontWeight: '800',
  },
  sectionSub: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  workRowsList: {
    gap: 9,
  },
  workEmployeeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 11,
    borderRadius: 13,
    borderWidth: 1,
  },
  workInfoCol: {
    flex: 1,
    minWidth: 0,
    gap: 5,
  },
  workJobMeta: {
    fontSize: 11,
    fontWeight: '600',
  },
  workEmployeeCol: {
    alignItems: 'flex-end',
    gap: 5,
    maxWidth: '48%',
  },
  assignedEmpPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 11,
    borderWidth: 1,
  },
  empMiniAvatar: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empMiniAvatarText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  empNameCol: {
    gap: 2,
    alignItems: 'flex-start',
    maxWidth: 112,
  },
  empNameText: {
    fontSize: 12,
    fontWeight: '700',
  },
  unassignedEmpPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  unassignedEmpText: {
    fontSize: 11,
    fontWeight: '700',
  },
  emptyWorksText: {
    fontSize: 12,
    fontStyle: 'italic',
  },
  docPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  docPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  actionBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  iconActionBtn: {
    width: 35,
    height: 35,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 24,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 15.5,
    fontWeight: '800',
  },
  helperText: {
    fontSize: 12.5,
    textAlign: 'center',
  },
  docModalSafe: { flex: 1 },
  docModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  docModalTitleWrap: { flex: 1, minWidth: 0, gap: 1 },
  docModalTitle: { fontSize: 16, fontWeight: '800' },
  docModalSub: { fontSize: 11.5, fontWeight: '500' },
  docModalScroll: { padding: 14, gap: 12, paddingBottom: 28 },
  docInfoBox: { borderRadius: 12, borderWidth: 1, padding: 12, gap: 3 },
  docInfoLabel: { fontSize: 11, fontWeight: '700' },
  docInfoVal: { fontSize: 13.5, fontWeight: '700' },
  docHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  docSectionTitle: { fontSize: 13, fontWeight: '800' },
  docQuickBtns: { flexDirection: 'row', gap: 12 },
  docQuickText: { fontSize: 12, fontWeight: '700' },
  docWorkCard: { borderRadius: 14, borderWidth: 1, padding: 12, gap: 8 },
  docWorkName: { fontSize: 13.5, fontWeight: '800' },
  docEmptyText: { fontSize: 12, fontStyle: 'italic' },
  docCheckList: { gap: 6 },
  docCheckRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  docCheckLabel: { flex: 1, fontSize: 12.5, fontWeight: '600' },
  noteField: { gap: 6 },
  noteInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    minHeight: 74,
    textAlignVertical: 'top',
  },
  docModalFooter: {
    flexDirection: 'row',
    gap: 10,
    padding: 14,
    borderTopWidth: 1,
  },
  docCancelBtn: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  docCancelText: { fontSize: 13, fontWeight: '700' },
  docSendBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
  },
  docSendText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
});
