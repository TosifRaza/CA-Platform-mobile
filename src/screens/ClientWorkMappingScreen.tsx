import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  ImageBackground,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { ClientDocumentRecord, isAdminRole, LocalUploadAsset } from '../types';
import { FilterPickerModal, PickerOption } from '../components/common/FilterPickerModal';
import { StatusBadge } from '../components/common/StatusBadge';
import { QuickAddMappingModal } from '../components/jobs/QuickAddMappingModal';
import { buildUploadFormDataFile, downloadAndOpenDocument } from '../utils/fileHelper';
import {
  captureImageFromCamera,
  pickFilesFromSystem,
  pickImagesFromGallery,
} from '../utils/mediaPickerHelper';

const MAPPING_HEADER_BG = require('../../assets/ca-mapping-header-bg.jpg');
const CA_EMBLEM = require('../../assets/ca-emblem.png');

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

const getInitials = (name?: string): string =>
  (name || 'E')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('') || 'E';

const normalizeDocName = (val?: string | null): string => (val || '').trim().toLowerCase();

const getClientDocTitle = (doc: ClientDocumentRecord): string =>
  doc.documentName || doc.categoryId?.name || doc.originalName || 'Document';

const isClientDocAvailable = (doc?: ClientDocumentRecord | null): boolean =>
  Boolean(
    doc &&
      doc.availabilityStatus !== 'Not Available' &&
      (doc.filename || doc.originalName)
  );

export const ClientWorkMappingScreen: React.FC = () => {
  const { user } = useAuth();
  const { isDark, colors } = useTheme();
  const insets = useSafeAreaInsets();
  const isAdminOrCA = isAdminRole(user?.role);

  const [mappings, setMappings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [search, setSearch] = useState('');
  const [clientFilter, setClientFilter] = useState('');
  const [clientFilterOpen, setClientFilterOpen] = useState(false);

  // Selected Mapping Detail Page
  const [selectedMappingId, setSelectedMappingId] = useState<string | null>(null);
  const [worksExpanded, setWorksExpanded] = useState(false);

  // Create / Edit Mapping Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingMapping, setEditingMapping] = useState<any | null>(null);

  // Action busy states
  const [convertingId, setConvertingId] = useState<string | null>(null);

  // Client Vault documents for Selected Mapping Detail
  const [clientDocs, setClientDocs] = useState<ClientDocumentRecord[]>([]);
  const [loadingClientDocs, setLoadingClientDocs] = useState(false);
  const [uploadingDocKey, setUploadingDocKey] = useState<string | null>(null);
  const [openingDocId, setOpeningDocId] = useState<string | null>(null);
  const [uploadSheetTarget, setUploadSheetTarget] = useState<{
    docName: string;
    existingDoc?: ClientDocumentRecord | null;
  } | null>(null);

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

  const selectedMappingClientId = useMemo(() => {
    if (!selectedMapping) return '';
    const c = selectedMapping.clientId;
    return typeof c === 'object' ? String(c?._id || c?.id || '') : String(c || '');
  }, [selectedMapping]);

  const loadSelectedClientDocs = useCallback(async (clientId: string) => {
    if (!clientId) {
      setClientDocs([]);
      return;
    }
    try {
      setLoadingClientDocs(true);
      const res = await api.get(`/documents?clientId=${encodeURIComponent(clientId)}&limit=200`);
      setClientDocs(res.data?.data?.documents || []);
    } catch {
      setClientDocs([]);
    } finally {
      setLoadingClientDocs(false);
    }
  }, []);

  useEffect(() => {
    setWorksExpanded(false);
    if (selectedMappingClientId) {
      void loadSelectedClientDocs(selectedMappingClientId);
    } else {
      setClientDocs([]);
    }
  }, [selectedMappingClientId, selectedMappingId, loadSelectedClientDocs]);

  const clientDocByName = useMemo(() => {
    const map = new Map<string, ClientDocumentRecord>();
    for (const d of clientDocs) {
      const key = normalizeDocName(getClientDocTitle(d));
      if (key && !map.has(key)) map.set(key, d);
      const catKey = normalizeDocName(d.categoryId?.name);
      if (catKey && !map.has(catKey)) map.set(catKey, d);
    }
    return map;
  }, [clientDocs]);

  const requiredDocsList = useMemo(() => {
    if (!selectedMapping) return [];
    const seen = new Map<string, string>();
    for (const w of selectedMapping.works || []) {
      for (const docName of Array.isArray(w?.defaultDocuments) ? w.defaultDocuments : []) {
        const clean = String(docName || '').trim();
        const key = normalizeDocName(clean);
        if (key && !seen.has(key)) seen.set(key, clean);
      }
    }
    for (const item of Array.isArray(selectedMapping.requestedDocuments)
      ? selectedMapping.requestedDocuments
      : []) {
      const raw = typeof item === 'string' ? item : item?.name || item?.documentName || '';
      const clean = String(raw || '').trim();
      const key = normalizeDocName(clean);
      if (key && !seen.has(key)) seen.set(key, clean);
    }
    return Array.from(seen.values()).map((name) => {
      const match = clientDocByName.get(normalizeDocName(name));
      return {
        name,
        available: isClientDocAvailable(match),
        matchedDoc: match || null,
      };
    });
  }, [selectedMapping, clientDocByName]);

  const requiredReadyCount = useMemo(
    () => requiredDocsList.filter((d) => d.available).length,
    [requiredDocsList]
  );

  const uploadPickedDocAsset = async (
    asset: LocalUploadAsset,
    docName: string,
    existingDoc?: ClientDocumentRecord | null
  ) => {
    if (!selectedMappingClientId) return;
    const key = normalizeDocName(docName);
    try {
      setUploadingDocKey(key);
      const formData = new FormData();
      const filePart = await buildUploadFormDataFile(asset);
      formData.append('file', filePart);
      formData.append('availabilityStatus', 'Available');

      if (existingDoc?._id) {
        await api.put(`/documents/${existingDoc._id}`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      } else {
        formData.append('clientId', selectedMappingClientId);
        formData.append('documentName', docName);
        await api.post('/documents/upload', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      }

      Alert.alert('Uploaded', `"${docName}" uploaded to client vault.`);
      await loadSelectedClientDocs(selectedMappingClientId);
    } catch (err: any) {
      Alert.alert('Upload Failed', err?.response?.data?.message || 'Failed to upload document');
    } finally {
      setUploadingDocKey(null);
    }
  };

  const promptQuickDocUpload = (docName: string, existingDoc?: ClientDocumentRecord | null) => {
    if (!selectedMappingClientId) return;
    setUploadSheetTarget({ docName, existingDoc });
  };

  const handleUploadSourceSelect = async (source: 'camera' | 'gallery' | 'file') => {
    if (!uploadSheetTarget) return;
    const { docName, existingDoc } = uploadSheetTarget;
    setUploadSheetTarget(null);

    if (source === 'camera') {
      const shot = await captureImageFromCamera();
      if (shot) await uploadPickedDocAsset(shot, docName, existingDoc);
    } else if (source === 'gallery') {
      const picked = await pickImagesFromGallery(false);
      if (picked[0]) await uploadPickedDocAsset(picked[0], docName, existingDoc);
    } else {
      const picked = await pickFilesFromSystem(false);
      if (picked[0]) await uploadPickedDocAsset(picked[0], docName, existingDoc);
    }
  };

  const handlePreviewClientDoc = async (doc: ClientDocumentRecord) => {
    try {
      setOpeningDocId(doc._id);
      await downloadAndOpenDocument(
        doc._id,
        doc.originalName || getClientDocTitle(doc),
        doc.mimeType,
        'preview'
      );
    } catch (err: any) {
      Alert.alert('Document Error', err?.message || 'Could not open document file');
    } finally {
      setOpeningDocId(null);
    }
  };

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

  // Clean, flat Mapping Row (matching Job View row style)
  const renderMappingCard = ({ item, index }: { item: any; index: number }) => {
    const clientTitle =
      item.companyName || item.clientId?.businessName || item.clientId?.name || 'Client';
    const fyLabel = getFinancialYearLabel(item);
    const worksCount = Array.isArray(item.works)
      ? item.works.length
      : Array.isArray(item.workMasterIds)
      ? item.workMasterIds.length
      : 0;
    const jobsCount = Number(item.jobsCount || 0);
    const isLast = index === filteredMappings.length - 1;
    const dateLabel = formatShortDate(item.workGivenDate || item.createdAt);
    const workLabel = `${worksCount} Work${worksCount === 1 ? '' : 's'}`;

    return (
      <TouchableOpacity
        activeOpacity={0.76}
        onPress={() => setSelectedMappingId(String(item._id))}
        style={[
          styles.mappingFlatRow,
          !isLast && {
            borderBottomWidth: 1,
            borderBottomColor: isDark ? colors.border : '#D5E2F6',
          },
        ]}
      >
        <View
          style={[
            styles.cardIconCircle,
            {
              backgroundColor:
                jobsCount > 0
                  ? isDark
                    ? colors.brandSoft
                    : '#D6E6FD'
                  : colors.amberBg,
            },
          ]}
        >
          <Ionicons
            name="layers"
            size={20}
            color={
              jobsCount > 0
                ? isDark
                  ? colors.brandText
                  : '#1E3A8A'
                : colors.amber
            }
          />
        </View>

        <View style={styles.compactCardBody}>
          <Text numberOfLines={1} style={[styles.clientTitle, { color: colors.textPrimary }]}>
            {clientTitle}
          </Text>
          <Text numberOfLines={1} style={[styles.metaLineText, { color: colors.textSecondary }]}>
            {[dateLabel, fyLabel, workLabel].filter(Boolean).join(' · ')}
          </Text>
        </View>

        <View style={styles.rowRightMeta}>
          <StatusBadge
            label={
              jobsCount > 0
                ? jobsCount === 1
                  ? 'Job'
                  : `${jobsCount} Jobs`
                : 'Pending'
            }
            tone={jobsCount > 0 ? 'emerald' : 'amber'}
            showDot
            compact
          />
          <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.screen, { backgroundColor: isDark ? colors.bg : '#EAF1FD' }]}>
      {/* CA ProFlow Header Banner (Calculator/Charts + Gold & Navy Wave + CA Emblem) */}
      <View style={[styles.mappingHeaderWrap, { backgroundColor: isDark ? colors.cardSolid : '#EAF1FD' }]}>
        <ImageBackground
          source={MAPPING_HEADER_BG}
          resizeMode="cover"
          imageStyle={{ opacity: isDark ? 0.14 : 1 }}
        >
          <SafeAreaView edges={['top']}>
            <View style={styles.mappingHeaderRow}>
              <View style={styles.mappingHeaderLeft}>
                <View style={styles.caBadgeCircle}>
                  <Image source={CA_EMBLEM} style={styles.caBadgeImage} resizeMode="contain" />
                </View>
                <View
                  style={[
                    styles.headerBrandDivider,
                    { backgroundColor: isDark ? colors.border : '#CBD5E1' },
                  ]}
                />
                <View style={styles.mappingHeaderTitles}>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.mappingHeaderTitle,
                      { color: isDark ? colors.textPrimary : '#0F2952' },
                    ]}
                  >
                    Client Work Mapping
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.mappingHeaderSub,
                      { color: isDark ? colors.textSecondary : '#475569' },
                    ]}
                  >
                    Manage &amp; Track Client Jobs
                  </Text>
                </View>
              </View>

              {isAdminOrCA && (
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={openCreateModal}
                  style={styles.newBtn}
                >
                  <Ionicons name="add" size={16} color="#FFFFFF" />
                  <Text style={styles.newBtnText}>New</Text>
                </TouchableOpacity>
              )}
            </View>
          </SafeAreaView>

          {/* Soft Feathered Bottom Fade into Screen Surface */}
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

      <View
        style={[
          styles.roundedSheetBody,
          { backgroundColor: isDark ? colors.bg : '#EAF1FD' },
        ]}
      >
        {/* Search & Client Filter Bar */}
        <View style={styles.filterBar}>
          <View
            style={[
              styles.searchWrap,
              {
                backgroundColor: isDark ? colors.cardSolid : 'rgba(255, 255, 255, 0.92)',
                borderColor: isDark ? colors.border : '#CEE0F7',
              },
            ]}
          >
            <Ionicons name="search-outline" size={16} color={colors.textMuted} />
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
                backgroundColor: clientFilter
                  ? colors.brandSoft
                  : isDark
                  ? colors.cardSolid
                  : 'rgba(255, 255, 255, 0.92)',
                borderColor: clientFilter
                  ? colors.brandBorder
                  : isDark
                  ? colors.border
                  : '#CEE0F7',
              },
            ]}
          >
            <Ionicons
              name="business-outline"
              size={14}
              color={clientFilter ? colors.brandText : colors.textPrimary}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.filterChipText,
                { color: clientFilter ? colors.brandText : colors.textPrimary },
              ]}
            >
              {selectedClientLabel}
            </Text>
            <Ionicons
              name="chevron-down"
              size={13}
              color={clientFilter ? colors.brandText : colors.textSecondary}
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
      </View>

      {/* Mapping Detail Page (Opened when clicking a mapping card) */}
      <Modal
        visible={Boolean(selectedMapping)}
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setSelectedMappingId(null)}
      >
        <View
          style={[
            styles.detailModalSafe,
            { backgroundColor: colors.bg, paddingBottom: insets.bottom },
          ]}
        >
          <StatusBar style="light" />

          {/* Sticky CA ProFlow Navy-Blue Header (covers status bar + stays pinned) */}
          <View
            style={[
              styles.heroBanner,
              {
                backgroundColor: isDark ? '#0F172A' : '#1E3A8A',
                paddingTop: Math.max(insets.top, 8) + 4,
              },
            ]}
          >
            <View style={styles.heroHeaderRow}>
              <TouchableOpacity
                onPress={() => setSelectedMappingId(null)}
                style={styles.heroCircleBtn}
                accessibilityLabel="Back"
              >
                <Ionicons name="arrow-back" size={18} color="#FFFFFF" />
              </TouchableOpacity>

              <View style={styles.heroTitleGroup}>
                <View style={styles.heroBrandBadge}>
                  <Ionicons name="business" size={17} color="#1E3A8A" />
                </View>
                <Text numberOfLines={1} style={styles.heroTitle}>
                  {selectedMapping?.companyName ||
                    selectedMapping?.clientId?.businessName ||
                    selectedMapping?.clientId?.name ||
                    'Mapping Details'}
                </Text>
              </View>

              <TouchableOpacity
                onPress={() => {
                  void loadMappings(true);
                  if (selectedMappingClientId) {
                    void loadSelectedClientDocs(selectedMappingClientId);
                  }
                }}
                style={styles.heroCircleBtn}
                accessibilityLabel="Refresh"
              >
                <Ionicons name="refresh" size={17} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.detailScroll}
            showsVerticalScrollIndicator={false}
          >
            {/* Navy overlap strip behind top of floating card */}
            <View
              style={[
                styles.heroExtension,
                { backgroundColor: isDark ? '#0F172A' : '#1E3A8A' },
              ]}
            />

            {selectedMapping && (
              <View style={styles.detailBodyWrap}>
                {/* Floating Client & Mapping Summary Card */}
                <View
                  style={[
                    styles.floatingSummaryCard,
                    { backgroundColor: colors.cardSolid, borderColor: colors.border },
                  ]}
                >
                  <View style={[styles.summaryAccentBar, { backgroundColor: colors.brand }]} />
                  <View style={styles.summaryCardInner}>
                    <View style={[styles.summaryIconCircle, { backgroundColor: colors.brandSoft }]}>
                      <Ionicons name="briefcase-outline" size={20} color={colors.brandText} />
                    </View>

                    <View style={styles.overviewInfo}>
                      <Text style={[styles.overviewLabel, { color: colors.textMuted }]}>
                        Client &amp; Mapping Summary
                      </Text>
                      <Text numberOfLines={1} style={[styles.overviewTitle, { color: colors.textPrimary }]}>
                        {selectedMapping.companyName ||
                          selectedMapping.clientId?.businessName ||
                          selectedMapping.clientId?.name}
                      </Text>
                      <View style={styles.summaryDateRow}>
                        <Ionicons name="calendar-outline" size={12} color={colors.textMuted} />
                        <Text style={[styles.overviewMeta, { color: colors.textSecondary }]}>
                          Given: {formatShortDate(selectedMapping.workGivenDate || selectedMapping.createdAt)}
                          {getFinancialYearLabel(selectedMapping)
                            ? ` · ${getFinancialYearLabel(selectedMapping)}`
                            : ''}
                        </Text>
                      </View>
                    </View>

                    <StatusBadge
                      label={
                        Number(selectedMapping.jobsCount || 0) > 0
                          ? `${selectedMapping.jobsCount} Job${selectedMapping.jobsCount === 1 ? '' : 's'}`
                          : 'Pending'
                      }
                      tone={Number(selectedMapping.jobsCount || 0) > 0 ? 'emerald' : 'amber'}
                      compact
                    />
                  </View>
                </View>

                {/* Clean Action Strip: Sync Jobs | Edit */}
                {isAdminOrCA && (
                  <View
                    style={[
                      styles.actionStripCard,
                      { backgroundColor: colors.cardSolid, borderColor: colors.border },
                    ]}
                  >
                    <TouchableOpacity
                      disabled={convertingId === selectedMapping._id}
                      onPress={() => handleConvertToJobs(selectedMapping)}
                      style={[
                        styles.actionStripBtn,
                        { opacity: convertingId === selectedMapping._id ? 0.5 : 1 },
                      ]}
                      hitSlop={4}
                    >
                      {convertingId === selectedMapping._id ? (
                        <ActivityIndicator size="small" color={colors.brand} />
                      ) : (
                        <>
                          <Ionicons name="briefcase-outline" size={16} color={colors.brandText} />
                          <Text style={[styles.actionStripText, { color: colors.textPrimary }]}>
                            {Number(selectedMapping.jobsCount || 0) > 0
                              ? 'Sync Jobs'
                              : 'Create Jobs'}
                          </Text>
                        </>
                      )}
                    </TouchableOpacity>

                    <View style={[styles.actionStripDivider, { backgroundColor: colors.border }]} />

                    <TouchableOpacity
                      onPress={() => openEditModal(selectedMapping)}
                      style={styles.actionStripBtn}
                      hitSlop={4}
                      accessibilityLabel="Edit Mapping"
                    >
                      <Ionicons name="create-outline" size={16} color={colors.brandText} />
                      <Text style={[styles.actionStripText, { color: colors.textPrimary }]}>
                        Edit
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                {/* CA Blue Mapped Works Banner */}
                {(() => {
                  const mappedWorks: any[] = selectedMapping.works || [];
                  const firstWork = mappedWorks[0];
                  const firstJobCode = firstWork?.linkedJob?.jobCode;
                  const firstEmployees: any[] = Array.isArray(firstWork?.assignedEmployees)
                    ? firstWork.assignedEmployees
                    : [];
                  const singleAssigneeLabel =
                    mappedWorks.length === 1
                      ? firstEmployees.length === 0
                        ? 'Unassigned'
                        : firstEmployees.length === 1
                        ? firstEmployees[0].name
                        : `${firstEmployees.length} Assigned`
                      : `${mappedWorks.length} Works`;
                  const showExpandedWorks = mappedWorks.length > 1 || worksExpanded;

                  return (
                    <View style={styles.mappedSectionWrap}>
                      <TouchableOpacity
                        activeOpacity={0.85}
                        disabled={mappedWorks.length === 0}
                        onPress={() => setWorksExpanded((v) => !v)}
                        style={[
                          styles.mappedBanner,
                          {
                            backgroundColor: isDark ? '#1E3A8A' : '#2563EB',
                            borderBottomLeftRadius: showExpandedWorks && mappedWorks.length > 0 ? 0 : 16,
                            borderBottomRightRadius: showExpandedWorks && mappedWorks.length > 0 ? 0 : 16,
                          },
                        ]}
                      >
                        <View style={styles.mappedBannerIcon}>
                          <Ionicons name="folder-open" size={19} color="#FBBF24" />
                        </View>
                        <View style={styles.mappedBannerBody}>
                          <Text style={styles.mappedBannerTitle}>
                            Mapped Works ({mappedWorks.length})
                          </Text>
                          <Text numberOfLines={2} style={styles.mappedBannerSub}>
                            {mappedWorks.length === 0
                              ? 'No works mapped yet'
                              : mappedWorks.length === 1
                              ? `${firstWork?.workName || 'Work'}${firstJobCode ? ` · ${firstJobCode}` : ''}`
                              : mappedWorks.map((w) => w.workName).filter(Boolean).join(', ')}
                          </Text>
                        </View>
                        {mappedWorks.length > 0 && (
                          <View style={styles.mappedBannerRight}>
                            <View style={styles.mappedAssigneeBadge}>
                              <Ionicons name="person-outline" size={12} color="#FFFFFF" />
                              <Text numberOfLines={1} style={styles.mappedAssigneeText}>
                                {singleAssigneeLabel}
                              </Text>
                            </View>
                            <Ionicons
                              name={showExpandedWorks ? 'chevron-down' : 'chevron-forward'}
                              size={16}
                              color="rgba(255,255,255,0.85)"
                            />
                          </View>
                        )}
                      </TouchableOpacity>

                      {showExpandedWorks && mappedWorks.length > 0 && (
                        <View
                          style={[
                            styles.mappedExpandedCard,
                            { backgroundColor: colors.cardSolid, borderColor: colors.border },
                          ]}
                        >
                          {mappedWorks.map((w: any, idx: number) => {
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
                            const isLast = idx === mappedWorks.length - 1;

                            return (
                              <View
                                key={`${selectedMapping._id}-${w._id || idx}`}
                                style={[
                                  styles.workEmployeeRow,
                                  !isLast && { borderBottomWidth: 1, borderBottomColor: colors.border },
                                ]}
                              >
                                <View style={styles.workInfoCol}>
                                  <View style={styles.workNameRow}>
                                    {isCompleted && (
                                      <Ionicons
                                        name="checkmark-circle"
                                        size={14}
                                        color={colors.emerald}
                                      />
                                    )}
                                    <Text
                                      numberOfLines={2}
                                      style={[styles.workTitleText, { color: colors.textPrimary }]}
                                    >
                                      {w.workName || 'Work'}
                                    </Text>
                                  </View>
                                  <Text
                                    numberOfLines={1}
                                    style={[styles.workJobMeta, { color: colors.textMuted }]}
                                  >
                                    {linkedJob?.jobCode
                                      ? `${linkedJob.jobCode}${linkedJob.status ? ` · ${linkedJob.status}` : ''}`
                                      : 'Not converted to job yet'}
                                  </Text>
                                </View>

                                <View style={styles.workEmployeeCol}>
                                  {assignedEmployees.length === 0 ? (
                                    <View style={styles.unassignedRow}>
                                      <Ionicons
                                        name="person-outline"
                                        size={13}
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
                                      <View key={String(emp._id)} style={styles.assignedEmpRow}>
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
                                            style={[styles.empNameText, { color: colors.textPrimary }]}
                                          >
                                            {emp.name}
                                          </Text>
                                          <Text
                                            numberOfLines={1}
                                            style={[styles.empStatusText, { color: colors.textMuted }]}
                                          >
                                            {emp.workStatus || emp.jobStatus || 'Assigned'}
                                          </Text>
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
                  );
                })()}

                {/* Clean Documents Card */}
                <View
                  style={[
                    styles.detailCard,
                    { backgroundColor: colors.cardSolid, borderColor: colors.border },
                  ]}
                >
                  <View style={styles.docsCardHeader}>
                    <View style={[styles.docsHeaderBadge, { backgroundColor: colors.brandSoft }]}>
                      <Ionicons name="document-text-outline" size={18} color={colors.brandText} />
                    </View>
                    <View style={styles.sectionTitleWrap}>
                      <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                        Documents
                      </Text>
                      <Text style={[styles.sectionSub, { color: colors.textMuted }]}>
                        {requiredDocsList.length > 0
                          ? `${requiredReadyCount} of ${requiredDocsList.length} available`
                          : 'No required documents configured'}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => openDocRequestModal(selectedMapping)}
                      style={[
                        styles.requestDocsPill,
                        { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder },
                      ]}
                      hitSlop={4}
                    >
                      <Ionicons name="mail-outline" size={14} color={colors.brandText} />
                      <Text style={[styles.requestDocsPillText, { color: colors.brandText }]}>
                        Request Docs
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {loadingClientDocs ? (
                    <View style={styles.docLoadingBox}>
                      <ActivityIndicator size="small" color={colors.brand} />
                      <Text style={[styles.docEmptyText, { color: colors.textMuted }]}>
                        Checking client documents...
                      </Text>
                    </View>
                  ) : (
                    <View style={[styles.docSplitBox, { borderColor: colors.border }]}>
                      <View
                        style={[
                          styles.docTableRow,
                          styles.docTableHeaderRow,
                          { backgroundColor: colors.bg, borderBottomColor: colors.border },
                        ]}
                      >
                        <View style={styles.docTableCell}>
                          <Text style={[styles.docSplitHeader, { color: colors.textSecondary }]}>
                            Required Document ({requiredDocsList.length})
                          </Text>
                        </View>
                        <View style={[styles.docSplitDivider, { backgroundColor: colors.border }]} />
                        <View style={styles.docTableCell}>
                          <Text style={[styles.docSplitHeader, { color: colors.textSecondary }]}>
                            Available Document ({requiredReadyCount})
                          </Text>
                        </View>
                      </View>

                      {requiredDocsList.length === 0 ? (
                        <View style={styles.docEmptyRow}>
                          <Text style={[styles.docEmptyText, { color: colors.textMuted }]}>
                            No required documents assigned to this work.
                          </Text>
                        </View>
                      ) : (
                        requiredDocsList.map((doc, idx) => {
                          const isUploading = uploadingDocKey === normalizeDocName(doc.name);
                          const isLast = idx === requiredDocsList.length - 1;
                          return (
                            <View
                              key={doc.name}
                              style={[
                                styles.docTableRow,
                                !isLast && {
                                  borderBottomWidth: 1,
                                  borderBottomColor: colors.border,
                                },
                              ]}
                            >
                              {/* Left: Required Document (✓ or ✕) */}
                              <View style={styles.docTableCell}>
                                <View style={styles.docSplitRow}>
                                  <Ionicons
                                    name={doc.available ? 'checkmark-circle' : 'close-circle'}
                                    size={16}
                                    color={doc.available ? colors.emerald : colors.rose}
                                    style={styles.docSplitIcon}
                                  />
                                  <View style={styles.docStatusTextWrap}>
                                    <Text style={[styles.docStatusName, { color: colors.textPrimary }]}>
                                      {doc.name}
                                    </Text>
                                  </View>
                                </View>
                              </View>

                              <View style={[styles.docSplitDivider, { backgroundColor: colors.border }]} />

                              {/* Right: Available (only if assigned & available) OR Upload pill */}
                              <View style={styles.docTableCell}>
                                {doc.available && doc.matchedDoc ? (
                                  <TouchableOpacity
                                    activeOpacity={0.7}
                                    onPress={() => void handlePreviewClientDoc(doc.matchedDoc!)}
                                    disabled={openingDocId === doc.matchedDoc._id}
                                    style={styles.docSplitRow}
                                    hitSlop={4}
                                  >
                                    {openingDocId === doc.matchedDoc._id ? (
                                      <ActivityIndicator
                                        size="small"
                                        color={colors.emerald}
                                        style={styles.docSplitIcon}
                                      />
                                    ) : (
                                      <Ionicons
                                        name="checkmark-circle"
                                        size={16}
                                        color={colors.emerald}
                                        style={styles.docSplitIcon}
                                      />
                                    )}
                                    <View style={styles.docStatusTextWrap}>
                                      <Text style={[styles.docStatusName, { color: colors.textPrimary }]}>
                                        {doc.name}
                                      </Text>
                                      {doc.matchedDoc.originalName ? (
                                        <Text
                                          numberOfLines={1}
                                          style={[styles.docStatusSub, { color: colors.textMuted }]}
                                        >
                                          {doc.matchedDoc.originalName}
                                        </Text>
                                      ) : null}
                                    </View>
                                  </TouchableOpacity>
                                ) : (
                                  <TouchableOpacity
                                    activeOpacity={0.75}
                                    onPress={() => promptQuickDocUpload(doc.name, doc.matchedDoc)}
                                    disabled={isUploading}
                                    style={[
                                      styles.docUploadPillBtn,
                                      { backgroundColor: colors.indigoBg, borderColor: colors.indigoBorder },
                                    ]}
                                    hitSlop={4}
                                  >
                                    {isUploading ? (
                                      <ActivityIndicator size="small" color={colors.indigo} />
                                    ) : (
                                      <>
                                        <Ionicons
                                          name="cloud-upload-outline"
                                          size={14}
                                          color={colors.indigo}
                                        />
                                        <Text style={[styles.docUploadPillText, { color: colors.indigo }]}>
                                          Upload
                                        </Text>
                                      </>
                                    )}
                                  </TouchableOpacity>
                                )}
                              </View>
                            </View>
                          );
                        })
                      )}
                    </View>
                  )}
                </View>

                {/* Bottom Mapping Completion Notice */}
                {requiredDocsList.length > 0 && (
                  <View
                    style={[
                      styles.completionNoticeCard,
                      requiredReadyCount === requiredDocsList.length
                        ? { backgroundColor: colors.emeraldBg, borderColor: colors.emeraldBorder }
                        : { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder },
                    ]}
                  >
                    <Ionicons
                      name={
                        requiredReadyCount === requiredDocsList.length
                          ? 'shield-checkmark'
                          : 'information-circle'
                      }
                      size={20}
                      color={
                        requiredReadyCount === requiredDocsList.length
                          ? colors.emerald
                          : colors.brandText
                      }
                    />
                    <Text
                      style={[
                        styles.completionNoticeText,
                        {
                          color:
                            requiredReadyCount === requiredDocsList.length
                              ? colors.emerald
                              : colors.brandText,
                        },
                      ]}
                    >
                      {requiredReadyCount === requiredDocsList.length
                        ? 'All required documents are uploaded and ready for this mapping.'
                        : 'Please upload the missing documents to complete the mapping process.'}
                    </Text>
                  </View>
                )}
              </View>
            )}
          </ScrollView>

          {/* Professional Upload Source Bottom Sheet */}
          {uploadSheetTarget && (
            <View style={styles.uploadSheetOverlay}>
              <Pressable
                style={styles.uploadSheetBackdrop}
                onPress={() => setUploadSheetTarget(null)}
              />
              <View
                style={[
                  styles.uploadSheetCard,
                  { backgroundColor: colors.cardSolid, borderColor: colors.border },
                ]}
              >
                <View style={[styles.uploadSheetHandle, { backgroundColor: colors.border }]} />

                <View style={styles.uploadSheetHeader}>
                  <View style={[styles.uploadSheetHeaderIcon, { backgroundColor: colors.brandSoft }]}>
                    <Ionicons name="cloud-upload-outline" size={20} color={colors.brandText} />
                  </View>
                  <View style={styles.uploadSheetHeaderText}>
                    <Text style={[styles.uploadSheetTitle, { color: colors.textPrimary }]}>
                      Upload Document
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[styles.uploadSheetSubtitle, { color: colors.textSecondary }]}
                    >
                      For: {uploadSheetTarget.docName}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => setUploadSheetTarget(null)}
                    style={[
                      styles.uploadSheetCloseBtn,
                      { backgroundColor: colors.cardSecondary, borderColor: colors.border },
                    ]}
                    accessibilityLabel="Close upload sheet"
                  >
                    <Ionicons name="close" size={17} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>

                <View style={styles.uploadSheetOptions}>
                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() => void handleUploadSourceSelect('camera')}
                    style={[
                      styles.uploadOptionRow,
                      { backgroundColor: colors.bg, borderColor: colors.border },
                    ]}
                  >
                    <View
                      style={[
                        styles.uploadOptionIcon,
                        { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder },
                      ]}
                    >
                      <Ionicons name="camera-outline" size={20} color={colors.brandText} />
                    </View>
                    <View style={styles.uploadOptionBody}>
                      <Text style={[styles.uploadOptionTitle, { color: colors.textPrimary }]}>
                        Scan with Camera
                      </Text>
                      <Text style={[styles.uploadOptionDesc, { color: colors.textMuted }]}>
                        Capture a photo of the physical document
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={17} color={colors.textMuted} />
                  </TouchableOpacity>

                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() => void handleUploadSourceSelect('gallery')}
                    style={[
                      styles.uploadOptionRow,
                      { backgroundColor: colors.bg, borderColor: colors.border },
                    ]}
                  >
                    <View
                      style={[
                        styles.uploadOptionIcon,
                        { backgroundColor: colors.indigoBg, borderColor: colors.indigoBorder },
                      ]}
                    >
                      <Ionicons name="images-outline" size={20} color={colors.indigo} />
                    </View>
                    <View style={styles.uploadOptionBody}>
                      <Text style={[styles.uploadOptionTitle, { color: colors.textPrimary }]}>
                        Photo Gallery
                      </Text>
                      <Text style={[styles.uploadOptionDesc, { color: colors.textMuted }]}>
                        Choose an existing image from your device
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={17} color={colors.textMuted} />
                  </TouchableOpacity>

                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() => void handleUploadSourceSelect('file')}
                    style={[
                      styles.uploadOptionRow,
                      { backgroundColor: colors.bg, borderColor: colors.border },
                    ]}
                  >
                    <View
                      style={[
                        styles.uploadOptionIcon,
                        { backgroundColor: colors.emeraldBg, borderColor: colors.emeraldBorder },
                      ]}
                    >
                      <Ionicons name="document-attach-outline" size={20} color={colors.emerald} />
                    </View>
                    <View style={styles.uploadOptionBody}>
                      <Text style={[styles.uploadOptionTitle, { color: colors.textPrimary }]}>
                        Browse Files (PDF / Doc)
                      </Text>
                      <Text style={[styles.uploadOptionDesc, { color: colors.textMuted }]}>
                        Select a PDF, Word, Excel, or image file
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={17} color={colors.textMuted} />
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() => setUploadSheetTarget(null)}
                  style={[
                    styles.uploadSheetCancelBtn,
                    { backgroundColor: colors.cardSecondary, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.uploadSheetCancelText, { color: colors.textSecondary }]}>
                    Cancel
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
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
                {activeDocMapping?.companyName ||
                  activeDocMapping?.clientId?.businessName ||
                  activeDocMapping?.clientId?.name}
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
  mappingHeaderWrap: {
    overflow: 'hidden',
  },
  mappingHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 16,
    paddingBottom: 42,
    gap: 10,
  },
  headerFadeOverlay: {
    height: 28,
  },
  headerFadeStep: {
    flex: 1,
  },
  mappingHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    flex: 1,
    minWidth: 0,
  },
  caBadgeCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: 'rgba(147, 197, 253, 0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: '#0F2952',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 5,
    elevation: 3,
  },
  caBadgeImage: {
    width: 42,
    height: 42,
  },
  headerBrandDivider: {
    width: 1,
    height: 30,
  },
  mappingHeaderTitles: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  mappingHeaderTitle: {
    fontSize: 17.5,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  mappingHeaderSub: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  roundedSheetBody: {
    flex: 1,
  },
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#1D4ED8',
    paddingHorizontal: 15,
    paddingVertical: 8.5,
    borderRadius: 999,
    shadowColor: '#1D4ED8',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.22,
    shadowRadius: 5,
    elevation: 3,
  },
  newBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  filterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 6,
  },
  searchWrap: {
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
  searchInput: {
    flex: 1,
    fontSize: 13,
    paddingVertical: 0,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 9,
    maxWidth: 142,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 5,
    elevation: 1,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
  },
  listContent: {
    paddingHorizontal: 15,
    paddingTop: 4,
    paddingBottom: 28,
  },
  mappingFlatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 13,
    paddingHorizontal: 2,
  },
  cardIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactCardBody: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  clientTitle: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  metaLineText: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  rowRightMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  detailModalSafe: { flex: 1 },
  detailScroll: {
    paddingBottom: 34,
  },
  heroBanner: {
    paddingHorizontal: 14,
    paddingTop: 4,
    paddingBottom: 8,
  },
  heroExtension: {
    height: 30,
  },
  heroHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 6,
  },
  heroCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitleGroup: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  heroBrandBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    fontSize: 16.5,
    fontWeight: '800',
    color: '#FFFFFF',
    flexShrink: 1,
  },
  detailBodyWrap: {
    paddingHorizontal: 14,
    gap: 12,
    marginTop: -26,
  },
  floatingSummaryCard: {
    flexDirection: 'row',
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 4,
  },
  summaryAccentBar: {
    width: 4,
  },
  summaryCardInner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 13,
    paddingVertical: 14,
  },
  summaryIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overviewInfo: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  overviewLabel: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  overviewTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  summaryDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  overviewMeta: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  actionStripCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  actionStripBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 2,
    paddingHorizontal: 4,
  },
  actionStripText: {
    fontSize: 13,
    fontWeight: '700',
  },
  actionStripDivider: {
    width: 1,
    height: 18,
    marginHorizontal: 14,
  },
  mappedSectionWrap: {
    borderRadius: 16,
    shadowColor: '#1E3A8A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 3,
  },
  mappedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 16,
  },
  mappedBannerIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mappedBannerBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  mappedBannerTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  mappedBannerSub: {
    fontSize: 11.5,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.88)',
  },
  mappedBannerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  mappedAssigneeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderColor: 'rgba(255,255,255,0.32)',
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    maxWidth: 112,
  },
  mappedAssigneeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  mappedExpandedCard: {
    borderWidth: 1,
    borderTopWidth: 0,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
    paddingHorizontal: 13,
    paddingVertical: 4,
  },
  detailCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    gap: 12,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  docsCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  docsHeaderBadge: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitleWrap: {
    flex: 1,
    gap: 1,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  sectionSub: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  requestDocsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  requestDocsPillText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  workEmployeeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
  },
  workInfoCol: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  workNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  workTitleText: {
    flex: 1,
    minWidth: 0,
    fontSize: 13.5,
    fontWeight: '700',
  },
  workJobMeta: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  workEmployeeCol: {
    alignItems: 'flex-end',
    gap: 4,
    maxWidth: '46%',
  },
  assignedEmpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  empMiniAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empMiniAvatarText: {
    fontSize: 10,
    fontWeight: '800',
  },
  empNameCol: {
    gap: 1,
    alignItems: 'flex-start',
    maxWidth: 116,
  },
  empNameText: {
    fontSize: 12,
    fontWeight: '700',
  },
  empStatusText: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  unassignedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  unassignedEmpText: {
    fontSize: 12,
    fontWeight: '500',
  },
  docUploadPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  docUploadPillText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  completionNoticeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  completionNoticeText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  docLoadingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  docSplitBox: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
  },
  docTableRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  docTableHeaderRow: {
    borderBottomWidth: 1,
  },
  docTableCell: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 10,
    paddingVertical: 8,
    justifyContent: 'center',
  },
  docSplitHeader: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  docSplitDivider: {
    width: 1,
    alignSelf: 'stretch',
  },
  docEmptyRow: {
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  docSplitRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  docSplitIcon: {
    marginTop: 1,
  },
  docStatusTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  docStatusName: {
    fontSize: 12,
    fontWeight: '600',
  },
  docStatusSub: {
    fontSize: 10.5,
    fontWeight: '500',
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
  uploadSheetOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'flex-end',
    zIndex: 50,
  },
  uploadSheetBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
  },
  uploadSheetCard: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 20,
    gap: 14,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 14,
  },
  uploadSheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 999,
    alignSelf: 'center',
    marginBottom: 2,
  },
  uploadSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  uploadSheetHeaderIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadSheetHeaderText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  uploadSheetTitle: {
    fontSize: 15.5,
    fontWeight: '800',
  },
  uploadSheetSubtitle: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  uploadSheetCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadSheetOptions: {
    gap: 9,
  },
  uploadOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  uploadOptionIcon: {
    width: 40,
    height: 40,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadOptionBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  uploadOptionTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  uploadOptionDesc: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  uploadSheetCancelBtn: {
    paddingVertical: 12,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadSheetCancelText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
});
