import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  ClientDocumentRecord,
  ClientItem,
  DocumentTypeOption,
  isAdminRole,
  LocalUploadAsset,
} from '../types';
import {
  downloadAndOpenDocument,
  formatDate,
  formatFileSize,
} from '../utils/fileHelper';
import { AppHeader } from '../components/common/AppHeader';
import { FilterPickerModal, PickerOption } from '../components/common/FilterPickerModal';
import { ScreenBackground } from '../components/common/ScreenBackground';
import { StatusBadge } from '../components/common/StatusBadge';
import { AddDocumentsModal } from '../components/documents/AddDocumentsModal';
import {
  DocTypeModal,
  EditDocModal,
  EmailRequestModal,
  getClientDisplayName,
  getDocDisplayName,
  UploadDocFileModal,
} from '../components/documents/DocumentActionModals';
import { WhatsAppImportModal } from '../components/documents/WhatsAppImportModal';

type WorkflowStage = 'All' | 'available' | 'not_available' | 'ready_to_request' | 'requested';

const PAGE_SIZE = 20;

const normalizeDocName = (val?: string | null) => (val || '').trim().toLowerCase();

const getWorkflowState = (
  doc: ClientDocumentRecord
): 'available' | 'pending_check' | 'ready_to_request' | 'requested' => {
  const isAvailable =
    doc.availabilityStatus !== 'Not Available' && Boolean(doc.filename || doc.originalName);
  if (isAvailable) return 'available';
  if (doc.emailRequestedAt) return 'requested';
  if (doc.internalCheckStatus === 'Not Available Internally') return 'ready_to_request';
  return 'pending_check';
};

interface DocumentsScreenProps {
  wpLaunchSignal?: {
    nonce: number;
    clientId?: string;
    presetDocName?: string;
    sharedAssets?: LocalUploadAsset[];
  } | null;
  onClearSharedAssets?: () => void;
}

export const DocumentsScreen: React.FC<DocumentsScreenProps> = ({
  wpLaunchSignal,
  onClearSharedAssets,
}) => {
  const { user } = useAuth();
  const { colors } = useTheme();
  const isAdmin = isAdminRole(user?.role);

  const [activeTab, setActiveTab] = useState<'vault' | 'types'>('vault');
  const [topBarHeight, setTopBarHeight] = useState(58);
  const [headerHeight, setHeaderHeight] = useState(isAdmin ? 202 : 144);
  const [scrollResetKey, setScrollResetKey] = useState(0);

  const flatListRef = useRef<FlatList<ClientDocumentRecord>>(null);
  const scrollY = useRef(new Animated.Value(0)).current;

  const topSpan = isAdmin ? Math.max(1, topBarHeight) : 0;

  const clampedScrollY = useMemo(
    () =>
      scrollY.interpolate({
        inputRange: [0, 1],
        outputRange: [0, 1],
        extrapolateLeft: 'clamp',
      }),
    [scrollY]
  );

  const headerShift = useMemo(
    () => Animated.diffClamp(clampedScrollY, 0, Math.max(1, topSpan)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clampedScrollY, topSpan, scrollResetKey]
  );

  const headerMotion = useMemo(() => {
    if (topSpan > 0) {
      const topBarAndPinnedTranslate = headerShift.interpolate({
        inputRange: [0, topSpan],
        outputRange: [0, -topSpan],
        extrapolate: 'clamp',
      });
      return {
        topBarTranslateY: topBarAndPinnedTranslate,
        topBarOpacity: headerShift.interpolate({
          inputRange: [0, topSpan * 0.72, topSpan],
          outputRange: [1, 0.2, 0],
          extrapolate: 'clamp',
        }),
        pinnedTranslateY: topBarAndPinnedTranslate,
      };
    }

    return {
      topBarTranslateY: 0,
      topBarOpacity: 1,
      pinnedTranslateY: 0,
    };
  }, [headerShift, topSpan]);

  const maybeCollapsedRef = useRef(false);

  const expandHeaderOnly = useCallback(() => {
    maybeCollapsedRef.current = false;
    scrollY.setValue(0);
    setScrollResetKey((k) => k + 1);
  }, [scrollY]);

  const resetScrollAndHeader = useCallback(() => {
    flatListRef.current?.scrollToOffset({ offset: 0, animated: false });
    expandHeaderOnly();
  }, [expandHeaderOnly]);

  const handleNativeScrollListener = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = e.nativeEvent.contentOffset.y;
      if (y > 4) {
        maybeCollapsedRef.current = true;
      } else if (y <= 1 && maybeCollapsedRef.current) {
        expandHeaderOnly();
      }
    },
    [expandHeaderOnly]
  );

  const syncHeaderOnScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (e.nativeEvent.contentOffset.y <= 6 && maybeCollapsedRef.current) {
        expandHeaderOnly();
      }
    },
    [expandHeaderOnly]
  );

  const [clients, setClients] = useState<ClientItem[]>([]);
  const [docTypes, setDocTypes] = useState<DocumentTypeOption[]>([]);
  const [loadingDocTypes, setLoadingDocTypes] = useState(true);

  const [selectedClientId, setSelectedClientId] = useState('');
  const [clientPickerOpen, setClientPickerOpen] = useState(false);

  const [realClientDocs, setRealClientDocs] = useState<ClientDocumentRecord[]>([]);
  const [requiredDocNames, setRequiredDocNames] = useState<string[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(1);

  const [filterCategoryId, setFilterCategoryId] = useState('All');
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  const [workflowStage, setWorkflowStage] = useState<WorkflowStage>('All');

  // Modals
  const [addDocsOpen, setAddDocsOpen] = useState(false);
  const [wpImportOpen, setWpImportOpen] = useState(false);
  const [wpPresetDocName, setWpPresetDocName] = useState('');
  const [wpInitialClientId, setWpInitialClientId] = useState('');

  const [uploadDoc, setUploadDoc] = useState<ClientDocumentRecord | null>(null);
  const [editDoc, setEditDoc] = useState<ClientDocumentRecord | null>(null);
  const [emailDoc, setEmailDoc] = useState<ClientDocumentRecord | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);

  // Document Types tab
  const [typeModalOpen, setTypeModalOpen] = useState(false);
  const [editingType, setEditingType] = useState<DocumentTypeOption | null>(null);

  useEffect(() => {
    if (!wpLaunchSignal) return;
    setActiveTab('vault');
    if (wpLaunchSignal.clientId !== undefined) {
      setWpInitialClientId(wpLaunchSignal.clientId || selectedClientId);
    } else {
      setWpInitialClientId(selectedClientId);
    }
    setWpPresetDocName(wpLaunchSignal.presetDocName || '');
    setWpImportOpen(true);
  }, [wpLaunchSignal?.nonce]);

  const loadDocTypes = useCallback(async () => {
    try {
      setLoadingDocTypes(true);
      const res = await api.get('/document-categories');
      setDocTypes(res.data?.data || []);
    } catch {
      // ignore
    } finally {
      setLoadingDocTypes(false);
    }
  }, []);

  useEffect(() => {
    loadDocTypes();
    api
      .get('/clients?limit=1000')
      .then((res) => setClients(res.data?.data?.clients || []))
      .catch(() => setClients([]));
  }, [loadDocTypes]);

  const loadDocuments = useCallback(
    async (isPull = false) => {
      if (!selectedClientId) {
        setRealClientDocs([]);
        setRequiredDocNames([]);
        setLoadingDocs(false);
        setRefreshing(false);
        return;
      }

      try {
        if (isPull) {
          expandHeaderOnly();
          setRefreshing(true);
        } else {
          setLoadingDocs(true);
        }

        const [docsRes, mappingsRes, jobsRes] = await Promise.all([
          api.get(`/documents?clientId=${encodeURIComponent(selectedClientId)}&limit=500`),
          api
            .get(`/client-work-mappings?clientId=${encodeURIComponent(selectedClientId)}&limit=100`)
            .catch(() => null),
          api
            .get(`/jobs?clientId=${encodeURIComponent(selectedClientId)}&limit=100`)
            .catch(() => null),
        ]);

        const docs: ClientDocumentRecord[] = docsRes.data?.data?.documents || [];
        const reqMap = new Map<string, string>();
        const pushReqName = (raw?: string | null) => {
          const clean = (raw || '').trim();
          if (!clean) return;
          const key = clean.toLowerCase();
          if (!reqMap.has(key)) reqMap.set(key, clean);
        };

        const mappings = mappingsRes?.data?.data?.mappings || mappingsRes?.data?.data || [];
        if (Array.isArray(mappings)) {
          for (const m of mappings) {
            if (Array.isArray(m?.works)) {
              for (const w of m.works) {
                if (Array.isArray(w?.defaultDocuments)) {
                  for (const d of w.defaultDocuments) pushReqName(d);
                }
              }
            }
          }
        }

        const jobs = jobsRes?.data?.data?.jobs || [];
        if (Array.isArray(jobs)) {
          for (const j of jobs) {
            if (Array.isArray(j?.works)) {
              for (const w of j.works) {
                if (Array.isArray(w?.defaultDocuments)) {
                  for (const d of w.defaultDocuments) pushReqName(d);
                }
              }
            }
            if (Array.isArray(j?.workMasterId?.defaultDocuments)) {
              for (const d of j.workMasterId.defaultDocuments) pushReqName(d);
            }
          }
        }

        setRealClientDocs(docs);
        setRequiredDocNames(Array.from(reqMap.values()));
      } catch (err: any) {
        Alert.alert('Error', err?.response?.data?.message || 'Could not load documents');
      } finally {
        setLoadingDocs(false);
        setRefreshing(false);
      }
    },
    [selectedClientId]
  );

  useEffect(() => {
    resetScrollAndHeader();
  }, [activeTab, selectedClientId, filterCategoryId, workflowStage, resetScrollAndHeader]);

  useEffect(() => {
    if (activeTab === 'vault') {
      loadDocuments();
    }
  }, [activeTab, loadDocuments]);

  const selectedClientObj = useMemo(
    () => clients.find((c) => c._id === selectedClientId) || null,
    [clients, selectedClientId]
  );

  const mergedClientDocs: ClientDocumentRecord[] = useMemo(() => {
    if (!selectedClientId) return [];
    const existingNames = new Set<string>();
    for (const d of realClientDocs) {
      const k1 = normalizeDocName(d.documentName);
      const k2 = normalizeDocName(d.categoryId?.name);
      if (k1) existingNames.add(k1);
      if (k2) existingNames.add(k2);
    }

    const clientRef = selectedClientObj
      ? {
          _id: selectedClientObj._id,
          name: selectedClientObj.name,
          businessName: selectedClientObj.businessName,
          clientCode: selectedClientObj.clientCode,
          pan: selectedClientObj.pan,
          email: selectedClientObj.email,
          mobile: selectedClientObj.mobile,
        }
      : { _id: selectedClientId, name: 'Client' };

    const missingVirtual: ClientDocumentRecord[] = requiredDocNames
      .filter((reqName) => !existingNames.has(normalizeDocName(reqName)))
      .map((reqName) => ({
        _id: `required:${reqName}`,
        clientId: clientRef,
        documentName: reqName,
        availabilityStatus: 'Not Available',
        internalCheckStatus: null,
        emailRequestedAt: null,
        description: 'Required for client work · Upload pending',
        isVirtualMissing: true,
      }));

    return [...realClientDocs, ...missingVirtual];
  }, [selectedClientId, selectedClientObj, realClientDocs, requiredDocNames]);

  const categoryScopedDocs = useMemo(() => {
    if (filterCategoryId === 'All') return mergedClientDocs;
    const selectedTypeName = normalizeDocName(
      docTypes.find((d) => d._id === filterCategoryId)?.name
    );
    return mergedClientDocs.filter(
      (doc) =>
        doc.categoryId?._id === filterCategoryId ||
        (Boolean(selectedTypeName) && normalizeDocName(getDocDisplayName(doc)) === selectedTypeName)
    );
  }, [mergedClientDocs, filterCategoryId, docTypes]);

  const stats = useMemo(() => {
    let available = 0;
    let pendingCheck = 0;
    let readyToRequest = 0;
    let requested = 0;
    for (const doc of categoryScopedDocs) {
      const st = getWorkflowState(doc);
      if (st === 'available') available += 1;
      else if (st === 'requested') requested += 1;
      else if (st === 'ready_to_request') readyToRequest += 1;
      else pendingCheck += 1;
    }
    const total = categoryScopedDocs.length;
    return {
      total,
      filteredTotal: total,
      available,
      notAvailable: total - available,
      pendingCheck,
      readyToRequest,
      requested,
    };
  }, [categoryScopedDocs]);

  const filteredDocuments = useMemo(() => {
    if (workflowStage === 'All') return categoryScopedDocs;
    if (workflowStage === 'available') {
      return categoryScopedDocs.filter((d) => getWorkflowState(d) === 'available');
    }
    if (workflowStage === 'not_available') {
      return categoryScopedDocs.filter((d) => getWorkflowState(d) !== 'available');
    }
    if (workflowStage === 'ready_to_request') {
      return categoryScopedDocs.filter((d) => getWorkflowState(d) === 'ready_to_request');
    }
    if (workflowStage === 'requested') {
      return categoryScopedDocs.filter((d) => getWorkflowState(d) === 'requested');
    }
    return categoryScopedDocs;
  }, [categoryScopedDocs, workflowStage]);

  const totalPages = Math.max(1, Math.ceil(filteredDocuments.length / PAGE_SIZE));
  const documents = useMemo(
    () => filteredDocuments.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filteredDocuments, page]
  );

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const clientPickerOptions: PickerOption[] = useMemo(
    () => [
      ...(selectedClientId
        ? [{ value: '', label: 'Clear Client Selection', subtitle: 'Hide client documents' }]
        : []),
      ...clients.map((c) => ({
        value: c._id,
        label: c.businessName || c.name,
        subtitle: [c.pan ? `PAN: ${c.pan}` : null, c.clientCode].filter(Boolean).join(' · '),
      })),
    ],
    [clients, selectedClientId]
  );

  const categoryPickerOptions: PickerOption[] = useMemo(
    () => [
      { value: 'All', label: 'All Document Types' },
      ...docTypes.map((d) => ({ value: d._id, label: d.name, subtitle: d.code })),
    ],
    [docTypes]
  );

  const completionPct =
    stats.total > 0 ? Math.round((stats.available / stats.total) * 100) : 0;

  const headerSubtitle = useMemo(() => {
    if (activeTab === 'types') {
      return `${docTypes.length} ${docTypes.length === 1 ? 'Type' : 'Types'} · Document Master`;
    }
    if (selectedClientObj) {
      const clientLabel = selectedClientObj.businessName || selectedClientObj.name;
      return `${clientLabel} · ${stats.available}/${stats.total} Ready`;
    }
    return `${clients.length} ${clients.length === 1 ? 'Client' : 'Clients'} · Document Vault`;
  }, [activeTab, docTypes.length, selectedClientObj, stats.available, stats.total, clients.length]);

  const handleOpenOrShare = async (doc: ClientDocumentRecord, mode: 'preview' | 'share') => {
    try {
      setOpeningId(doc._id);
      await downloadAndOpenDocument(
        doc._id,
        doc.originalName || getDocDisplayName(doc),
        doc.mimeType,
        mode
      );
    } catch (err: any) {
      Alert.alert('File Error', err?.message || 'Could not open document file');
    } finally {
      setOpeningId(null);
    }
  };

  const handleCheckInternally = (doc: ClientDocumentRecord) => {
    Alert.alert(
      'Confirm Internal Check',
      `Confirmed that "${getDocDisplayName(doc)}" for ${getClientDisplayName(doc.clientId)} is not available in office records?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm',
          onPress: async () => {
            try {
              await api.put(`/documents/${doc._id}`, {
                internalCheckStatus: 'Not Available Internally',
              });
              await loadDocuments();
            } catch (err: any) {
              Alert.alert('Failed', err?.response?.data?.message || 'Could not update status');
            }
          },
        },
      ]
    );
  };

  const handleDeleteDoc = (doc: ClientDocumentRecord) => {
    Alert.alert(
      'Delete Document Record',
      `Delete "${getDocDisplayName(doc)}" for ${getClientDisplayName(doc.clientId)}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/documents/${doc._id}`);
              await loadDocuments();
            } catch (err: any) {
              Alert.alert('Failed', err?.response?.data?.message || 'Could not delete document');
            }
          },
        },
      ]
    );
  };

  const handleDeleteDocType = (dt: DocumentTypeOption) => {
    Alert.alert('Delete Document Type', `Remove "${dt.name}" from Document Types?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/document-categories/${dt._id}`);
            await loadDocTypes();
          } catch (err: any) {
            Alert.alert('Failed', err?.response?.data?.message || 'Could not delete document type');
          }
        },
      },
    ]);
  };

  const renderDocCard = ({ item: doc }: { item: ClientDocumentRecord }) => {
    const stage = getWorkflowState(doc);
    const stageBadge =
      stage === 'available'
        ? { label: 'Available', tone: 'emerald' as const }
        : doc.isVirtualMissing
        ? { label: 'Missing', tone: 'rose' as const }
        : stage === 'requested'
        ? { label: 'Requested', tone: 'indigo' as const }
        : stage === 'ready_to_request'
        ? { label: 'Ready to Email', tone: 'rose' as const }
        : { label: 'Pending Check', tone: 'amber' as const };

    return (
      <View style={[styles.docCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.docTop}>
          <View
            style={[
              styles.docIcon,
              {
                backgroundColor:
                  stage === 'available'
                    ? colors.emeraldBg
                    : stage === 'requested'
                    ? colors.indigoBg
                    : colors.amberBg,
              },
            ]}
          >
            <Ionicons
              name="document-text"
              size={18}
              color={
                stage === 'available'
                  ? colors.emerald
                  : stage === 'requested'
                  ? colors.indigo
                  : colors.amber
              }
            />
          </View>
          <View style={styles.flex}>
            <Text numberOfLines={1} style={[styles.docTitle, { color: colors.textPrimary }]}>
              {getDocDisplayName(doc)}
            </Text>
            {stage === 'available' ? (
              <Text numberOfLines={1} style={[styles.docMeta, { color: colors.textMuted }]}>
                {doc.originalName || doc.filename} · {formatFileSize(doc.fileSize)}
                {doc.description ? ` · ${doc.description}` : ''}
              </Text>
            ) : (
              <Text numberOfLines={1} style={[styles.docMeta, { color: colors.textMuted }]}>
                {doc.description || 'No file uploaded yet'}
              </Text>
            )}
          </View>
          <StatusBadge label={stageBadge.label} tone={stageBadge.tone} compact />
        </View>

        <View style={styles.docSubRow}>
          {!selectedClientId && (
            <TouchableOpacity
              onPress={() => {
                if (doc.clientId?._id) {
                  setSelectedClientId(doc.clientId._id);
                  setPage(1);
                }
              }}
              style={[styles.clientTag, { backgroundColor: colors.bg, borderColor: colors.border }]}
            >
              <Ionicons name="business-outline" size={12} color={colors.brand} />
              <Text numberOfLines={1} style={[styles.clientTagText, { color: colors.brandText }]}>
                {getClientDisplayName(doc.clientId)}
              </Text>
            </TouchableOpacity>
          )}
          <Text style={[styles.dateText, { color: colors.textMuted }]}>
            {formatDate(doc.updatedAt || doc.createdAt)}
            {doc.uploadedBy?.name ? ` · ${doc.uploadedBy.name}` : ''}
          </Text>
        </View>

        <View style={[styles.docActionBar, { borderTopColor: colors.border }]}>
          {stage === 'available' && (
            <>
              <TouchableOpacity
                onPress={() => handleOpenOrShare(doc, 'preview')}
                disabled={openingId === doc._id}
                style={[styles.pillBtn, { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder }]}
              >
                <Ionicons name="eye-outline" size={14} color={colors.brand} />
                <Text style={[styles.pillBtnText, { color: colors.brandText }]}>Open</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => handleOpenOrShare(doc, 'share')}
                disabled={openingId === doc._id}
                style={[styles.pillBtn, { backgroundColor: colors.emeraldBg, borderColor: colors.emeraldBorder }]}
              >
                <Ionicons name="share-outline" size={14} color={colors.emerald} />
                <Text style={[styles.pillBtnText, { color: colors.emerald }]}>Share</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setUploadDoc(doc)}
                style={[styles.iconAction, { backgroundColor: colors.bg, borderColor: colors.border }]}
              >
                <Ionicons name="cloud-upload-outline" size={15} color={colors.brand} />
              </TouchableOpacity>
            </>
          )}

          {stage === 'pending_check' && !doc.isVirtualMissing && (
            <>
              <TouchableOpacity
                onPress={() => handleCheckInternally(doc)}
                style={[styles.pillBtn, { backgroundColor: colors.indigoBg, borderColor: colors.indigoBorder }]}
              >
                <Ionicons name="checkmark-done-outline" size={14} color={colors.indigo} />
                <Text style={[styles.pillBtnText, { color: colors.indigo }]}>Verify</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setUploadDoc(doc)}
                style={[styles.pillBtn, { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder }]}
              >
                <Ionicons name="cloud-upload-outline" size={14} color={colors.brand} />
                <Text style={[styles.pillBtnText, { color: colors.brandText }]}>Upload</Text>
              </TouchableOpacity>
            </>
          )}

          {doc.isVirtualMissing && (
            <>
              <TouchableOpacity
                onPress={() => setUploadDoc(doc)}
                style={[styles.pillBtn, { backgroundColor: colors.brand, borderColor: colors.brand }]}
              >
                <Ionicons name="cloud-upload-outline" size={14} color="#FFFFFF" />
                <Text style={[styles.pillBtnText, { color: '#FFFFFF' }]}>Upload</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setWpInitialClientId(doc.clientId?._id || selectedClientId);
                  setWpPresetDocName(getDocDisplayName(doc));
                  setWpImportOpen(true);
                }}
                style={[styles.pillBtn, { backgroundColor: colors.whatsappBg, borderColor: colors.whatsappBorder }]}
              >
                <Ionicons name="logo-whatsapp" size={14} color={colors.whatsappDark} />
                <Text style={[styles.pillBtnText, { color: colors.whatsappDark }]}>Import WP</Text>
              </TouchableOpacity>
            </>
          )}

          {stage === 'ready_to_request' && (
            <>
              <TouchableOpacity
                onPress={() => setEmailDoc(doc)}
                style={[styles.pillBtn, { backgroundColor: colors.brand, borderColor: colors.brand }]}
              >
                <Ionicons name="mail-outline" size={14} color="#FFFFFF" />
                <Text style={[styles.pillBtnText, { color: '#FFFFFF' }]}>Email</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setUploadDoc(doc)}
                style={[styles.pillBtn, { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder }]}
              >
                <Ionicons name="cloud-upload-outline" size={14} color={colors.brand} />
                <Text style={[styles.pillBtnText, { color: colors.brandText }]}>Upload</Text>
              </TouchableOpacity>
            </>
          )}

          {stage === 'requested' && (
            <>
              <TouchableOpacity
                onPress={() => setUploadDoc(doc)}
                style={[styles.pillBtn, { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder }]}
              >
                <Ionicons name="cloud-upload-outline" size={14} color={colors.brand} />
                <Text style={[styles.pillBtnText, { color: colors.brandText }]}>Upload</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setEmailDoc(doc)}
                style={[styles.iconAction, { backgroundColor: colors.indigoBg, borderColor: colors.indigoBorder }]}
              >
                <Ionicons name="mail-outline" size={15} color={colors.indigo} />
              </TouchableOpacity>
            </>
          )}

          {!doc.isVirtualMissing && (
            <>
              <TouchableOpacity
                onPress={() => setEditDoc(doc)}
                style={[styles.iconAction, { backgroundColor: colors.bg, borderColor: colors.border }]}
              >
                <Ionicons name="create-outline" size={15} color={colors.textSecondary} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => handleDeleteDoc(doc)}
                style={[styles.iconAction, { backgroundColor: colors.roseBg, borderColor: colors.roseBorder }]}
              >
                <Ionicons name="trash-outline" size={15} color={colors.rose} />
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    );
  };

  const renderSegmentedTabs = () => (
    <View style={[styles.tabSwitcher, { backgroundColor: colors.bg, borderColor: colors.border }]}>
      <TouchableOpacity
        onPress={() => setActiveTab('vault')}
        style={[styles.subTab, activeTab === 'vault' && { backgroundColor: colors.brand }]}
      >
        <Ionicons
          name="folder-outline"
          size={14}
          color={activeTab === 'vault' ? '#FFFFFF' : colors.textSecondary}
        />
        <Text
          style={[
            styles.subTabText,
            { color: activeTab === 'vault' ? '#FFFFFF' : colors.textSecondary },
          ]}
        >
          Client Vault
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() => setActiveTab('types')}
        style={[styles.subTab, activeTab === 'types' && { backgroundColor: colors.brand }]}
      >
        <Ionicons
          name="layers-outline"
          size={14}
          color={activeTab === 'types' ? '#FFFFFF' : colors.textSecondary}
        />
        <Text
          style={[
            styles.subTabText,
            { color: activeTab === 'types' ? '#FFFFFF' : colors.textSecondary },
          ]}
        >
          Document Types ({docTypes.length})
        </Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <View style={[styles.screen, { backgroundColor: colors.bg }]}>
      <AppHeader
        title="Documents"
        subtitle={headerSubtitle}
        icon="folder-open"
        rightContent={
          activeTab === 'vault' ? (
            <>
              <TouchableOpacity
                onPress={() => setAddDocsOpen(true)}
                accessibilityLabel="Upload Documents"
                style={[styles.headerCtaBtn, { backgroundColor: colors.brand }]}
              >
                <Ionicons name="cloud-upload-outline" size={14} color="#FFFFFF" />
                <Text style={styles.headerCtaText}>Upload</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  setWpInitialClientId(selectedClientId);
                  setWpPresetDocName('');
                  setWpImportOpen(true);
                }}
                accessibilityLabel="Import from WP"
                style={[styles.headerCtaBtn, { backgroundColor: colors.whatsappDark }]}
              >
                <Ionicons name="logo-whatsapp" size={14} color="#FFFFFF" />
                <Text style={styles.headerCtaText}>WP</Text>
              </TouchableOpacity>
            </>
          ) : undefined
        }
      />

      {activeTab === 'types' ? (
        <View style={styles.bodyClip}>
          {/* Segmented Sub-tabs (Admin) */}
          {isAdmin && (
            <View style={[styles.topBar, { backgroundColor: colors.cardSolid, borderBottomColor: colors.border }]}>
              {renderSegmentedTabs()}
            </View>
          )}

          <ScreenBackground>
            <View style={[styles.typeToolbar, { backgroundColor: colors.cardSolid, borderBottomColor: colors.border }]}>
            <Text style={[styles.typeToolbarTitle, { color: colors.textSecondary }]}>
              Configured Document Types ({docTypes.length})
            </Text>
            <TouchableOpacity
              onPress={() => {
                setEditingType(null);
                setTypeModalOpen(true);
              }}
              style={[styles.addTypeBtn, { backgroundColor: colors.brand }]}
            >
              <Ionicons name="add" size={18} color="#FFFFFF" />
              <Text style={styles.addTypeBtnText}>Add Type</Text>
            </TouchableOpacity>
          </View>

          {loadingDocTypes ? (
            <View style={styles.center}>
              <ActivityIndicator size="large" color={colors.brand} />
            </View>
          ) : (
            <FlatList
              data={docTypes}
              keyExtractor={(item) => item._id}
              contentContainerStyle={styles.listContent}
              renderItem={({ item }) => (
                <View style={[styles.typeCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <View style={[styles.docIcon, { backgroundColor: colors.brandSoft }]}>
                    <Ionicons name="document-text-outline" size={17} color={colors.brand} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={[styles.docTitle, { color: colors.textPrimary }]}>{item.name}</Text>
                    {!!item.createdAt && (
                      <Text style={[styles.docMeta, { color: colors.textMuted }]}>
                        Added {formatDate(item.createdAt)}
                      </Text>
                    )}
                  </View>
                  <TouchableOpacity
                    onPress={() => {
                      setEditingType(item);
                      setTypeModalOpen(true);
                    }}
                    style={[styles.iconAction, { backgroundColor: colors.bg, borderColor: colors.border }]}
                  >
                    <Ionicons name="create-outline" size={15} color={colors.textSecondary} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleDeleteDocType(item)}
                    style={[styles.iconAction, { backgroundColor: colors.roseBg, borderColor: colors.roseBorder }]}
                  >
                    <Ionicons name="trash-outline" size={15} color={colors.rose} />
                  </TouchableOpacity>
                </View>
              )}
            />
          )}
          </ScreenBackground>
        </View>
      ) : (
        <ScreenBackground style={styles.bodyClip}>
          {/* Smooth 60fps UI-Thread Collapsing Header */}
          <View
            style={styles.overlayHeader}
            pointerEvents="box-none"
            onLayout={(e) => {
              const nextH = Math.round(e.nativeEvent.layout.height);
              if (nextH > 0 && Math.abs(nextH - headerHeight) > 1) {
                setHeaderHeight(nextH);
              }
            }}
          >
            {/* Segmented Sub-tabs (Image 3 part — slides away first) */}
            {isAdmin && (
              <Animated.View
                onLayout={(e) => {
                  const nextH = Math.round(e.nativeEvent.layout.height);
                  if (nextH > 0 && Math.abs(nextH - topBarHeight) > 1) {
                    setTopBarHeight(nextH);
                  }
                }}
                style={[
                  styles.topBar,
                  {
                    backgroundColor: colors.cardSolid,
                    borderBottomColor: colors.border,
                    zIndex: 1,
                    opacity: headerMotion.topBarOpacity,
                    transform: [{ translateY: headerMotion.topBarTranslateY }],
                  },
                ]}
              >
                {renderSegmentedTabs()}
              </Animated.View>
            )}

            {/* Pinned Client & Category Selector Row + Progress Bar + Stage Filter Pills */}
            <Animated.View
              style={[
                styles.lowerPinnedWrap,
                {
                  backgroundColor: colors.cardSolid,
                  borderBottomColor: colors.border,
                  zIndex: 3,
                  transform: [{ translateY: headerMotion.pinnedTranslateY }],
                },
              ]}
            >
              <View style={styles.folderRow}>
                <TouchableOpacity
                  onPress={() => setClientPickerOpen(true)}
                  style={[styles.folderBtn, { backgroundColor: colors.bg, borderColor: colors.border }]}
                >
                  <Ionicons name="folder-open" size={16} color={colors.brand} />
                  <Text numberOfLines={1} style={[styles.folderBtnText, { color: colors.textPrimary }]}>
                    {selectedClientObj
                      ? selectedClientObj.businessName || selectedClientObj.name
                      : 'Select Client'}
                  </Text>
                  <Ionicons name="chevron-down" size={15} color={colors.textMuted} />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setCategoryPickerOpen(true)}
                  style={[styles.typeFilterBtn, { backgroundColor: colors.bg, borderColor: colors.border }]}
                >
                  <Text numberOfLines={1} style={[styles.typeFilterText, { color: colors.textSecondary }]}>
                    {filterCategoryId === 'All'
                      ? 'All Types'
                      : docTypes.find((d) => d._id === filterCategoryId)?.name || 'Type'}
                  </Text>
                  <Ionicons name="chevron-down" size={14} color={colors.textMuted} />
                </TouchableOpacity>
              </View>

              {selectedClientObj && stats.total > 0 && (
                <View style={[styles.readyBarWrap, { backgroundColor: colors.bg, borderColor: colors.border }]}>
                  <View style={styles.readyTextRow}>
                    <Text style={[styles.readyLabel, { color: colors.textSecondary }]}>
                      Vault Ready ({stats.available}/{stats.total})
                    </Text>
                    <Text style={[styles.readyPct, { color: colors.emerald }]}>{completionPct}%</Text>
                  </View>
                  <View style={[styles.progressTrack, { backgroundColor: colors.cardSecondary }]}>
                    <View style={[styles.progressFill, { width: `${completionPct}%` }]} />
                  </View>
                </View>
              )}

              {Boolean(selectedClientId) && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.stagePills}
                >
                  {(
                    [
                      { key: 'All', label: `All (${stats.total})` },
                      { key: 'available', label: `Uploaded (${stats.available})` },
                      { key: 'not_available', label: `Pending to Upload (${stats.notAvailable})` },
                      { key: 'ready_to_request', label: `Ready to Email (${stats.readyToRequest})` },
                      { key: 'requested', label: `Requested (${stats.requested})` },
                    ] as { key: WorkflowStage; label: string }[]
                  ).map((pill) => {
                    const active = workflowStage === pill.key;
                    return (
                      <TouchableOpacity
                        key={pill.key}
                        onPress={() => {
                          setWorkflowStage(pill.key);
                          setPage(1);
                        }}
                        style={[
                          styles.stagePill,
                          {
                            backgroundColor: active ? colors.brand : colors.bg,
                            borderColor: active ? colors.brand : colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.stagePillText,
                            { color: active ? '#FFFFFF' : colors.textSecondary },
                          ]}
                        >
                          {pill.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              )}
            </Animated.View>
          </View>

          {!selectedClientId ? (
            <View style={[styles.listContent, { paddingTop: headerHeight + 14 }]}>
              <View style={[styles.emptyBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Ionicons name="folder-open-outline" size={38} color={colors.brand} />
                <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
                  Select a Client First
                </Text>
                <Text style={[styles.emptyDesc, { color: colors.textMuted }]}>
                  Choose a client to view their All, Uploaded, and Pending to Upload documents.
                </Text>
                <TouchableOpacity
                  onPress={() => setClientPickerOpen(true)}
                  style={[styles.selectClientCta, { backgroundColor: colors.brand }]}
                >
                  <Ionicons name="business-outline" size={16} color="#FFFFFF" />
                  <Text style={styles.ctaText}>Select Client</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : loadingDocs ? (
            <View style={[styles.center, { paddingTop: headerHeight }]}>
              <ActivityIndicator size="large" color={colors.brand} />
              <Text style={[styles.docMeta, { color: colors.textMuted }]}>Loading vault...</Text>
            </View>
          ) : (
            <Animated.FlatList
              ref={flatListRef}
              data={documents}
              keyExtractor={(item) => item._id}
              renderItem={renderDocCard}
              contentContainerStyle={[styles.listContent, { paddingTop: headerHeight + 12 }]}
              onScroll={Animated.event(
                [{ nativeEvent: { contentOffset: { y: scrollY } } }],
                {
                  useNativeDriver: true,
                  listener: handleNativeScrollListener,
                }
              )}
              onScrollEndDrag={syncHeaderOnScrollEnd}
              onMomentumScrollEnd={syncHeaderOnScrollEnd}
              scrollEventThrottle={16}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={() => loadDocuments(true)}
                  progressViewOffset={headerHeight}
                />
              }
              ListEmptyComponent={
                <View style={[styles.emptyBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Ionicons name="folder-open-outline" size={34} color={colors.textMuted} />
                  <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
                    No documents found
                  </Text>
                  <Text style={[styles.emptyDesc, { color: colors.textMuted }]}>
                    Tap Upload Documents or Import from WP to add client files.
                  </Text>
                </View>
              }
              ListFooterComponent={
                totalPages > 1 ? (
                  <View style={styles.paginationRow}>
                    <TouchableOpacity
                      disabled={page <= 1}
                      onPress={() => setPage((p) => Math.max(1, p - 1))}
                      style={[
                        styles.pageBtn,
                        { backgroundColor: colors.card, borderColor: colors.border, opacity: page <= 1 ? 0.45 : 1 },
                      ]}
                    >
                      <Text style={[styles.pageBtnText, { color: colors.textPrimary }]}>Previous</Text>
                    </TouchableOpacity>
                    <Text style={[styles.pageInfo, { color: colors.textSecondary }]}>
                      Page {page} of {totalPages}
                    </Text>
                    <TouchableOpacity
                      disabled={page >= totalPages}
                      onPress={() => setPage((p) => Math.min(totalPages, p + 1))}
                      style={[
                        styles.pageBtn,
                        {
                          backgroundColor: colors.card,
                          borderColor: colors.border,
                          opacity: page >= totalPages ? 0.45 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.pageBtnText, { color: colors.textPrimary }]}>Next</Text>
                    </TouchableOpacity>
                  </View>
                ) : undefined
              }
            />
          )}
        </ScreenBackground>
      )}

      {/* Pickers & Modals */}
      <FilterPickerModal
        visible={clientPickerOpen}
        title="Select Client Folder"
        options={clientPickerOptions}
        selectedValue={selectedClientId}
        onSelect={(val) => {
          setSelectedClientId(val);
          setWorkflowStage('All');
          setPage(1);
        }}
        onClose={() => setClientPickerOpen(false)}
        searchPlaceholder="Filter clients or PAN..."
      />

      <FilterPickerModal
        visible={categoryPickerOpen}
        title="Filter Document Type"
        options={categoryPickerOptions}
        selectedValue={filterCategoryId}
        onSelect={(val) => {
          setFilterCategoryId(val);
          setPage(1);
        }}
        onClose={() => setCategoryPickerOpen(false)}
      />

      <AddDocumentsModal
        visible={addDocsOpen}
        onClose={() => setAddDocsOpen(false)}
        clients={clients}
        docTypes={docTypes}
        initialClientId={selectedClientId}
        onDocTypeCreated={(created) => setDocTypes((prev) => [...prev, created])}
        onSaved={(savedClientId) => {
          if (!selectedClientId && savedClientId) {
            setSelectedClientId(savedClientId);
            setPage(1);
          } else {
            loadDocuments();
          }
        }}
      />

      <WhatsAppImportModal
        visible={wpImportOpen}
        onClose={() => setWpImportOpen(false)}
        clients={clients}
        docTypes={docTypes}
        initialClientId={wpInitialClientId || selectedClientId}
        presetDocName={wpPresetDocName}
        incomingSharedAssets={wpLaunchSignal?.sharedAssets || []}
        onClearIncomingShare={onClearSharedAssets}
        onImported={(savedClientId) => {
          if (!selectedClientId && savedClientId) {
            setSelectedClientId(savedClientId);
            setPage(1);
          } else {
            loadDocuments();
          }
        }}
      />

      <UploadDocFileModal
        doc={uploadDoc}
        onClose={() => setUploadDoc(null)}
        onSaved={loadDocuments}
        onImportFromWhatsApp={(target) => {
          setWpInitialClientId(target.clientId?._id || selectedClientId);
          setWpPresetDocName(getDocDisplayName(target));
          setWpImportOpen(true);
        }}
      />

      <EditDocModal doc={editDoc} onClose={() => setEditDoc(null)} onSaved={loadDocuments} />
      <EmailRequestModal doc={emailDoc} onClose={() => setEmailDoc(null)} onSent={loadDocuments} />

      <DocTypeModal
        visible={typeModalOpen}
        editing={editingType}
        onClose={() => setTypeModalOpen(false)}
        onSaved={loadDocTypes}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1 },
  bodyClip: { flex: 1, overflow: 'hidden' },
  overlayHeader: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  topBar: {
    borderBottomWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  tabSwitcher: {
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: 1,
    padding: 3,
    gap: 4,
  },
  subTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 9,
  },
  subTabText: { fontSize: 12.5, fontWeight: '700' },
  lowerPinnedWrap: {
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    gap: 9,
  },
  headerCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    height: 34,
    borderRadius: 10,
  },
  headerCtaText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  ctaText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  folderRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  folderBtn: {
    flex: 1.4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  folderBtnText: { flex: 1, fontSize: 12.5, fontWeight: '700' },
  typeFilterBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  typeFilterText: { flex: 1, fontSize: 12, fontWeight: '600', marginRight: 4 },
  readyBarWrap: { borderRadius: 11, borderWidth: 1, padding: 9, gap: 5 },
  readyTextRow: { flexDirection: 'row', justifyContent: 'space-between' },
  readyLabel: { fontSize: 11.5, fontWeight: '700' },
  readyPct: { fontSize: 11.5, fontWeight: '800' },
  progressTrack: { height: 5, borderRadius: 999, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: '#10B981', borderRadius: 999 },
  stagePills: { gap: 7 },
  stagePill: {
    paddingHorizontal: 11,
    paddingVertical: 6.5,
    borderRadius: 999,
    borderWidth: 1,
  },
  stagePillText: { fontSize: 11.5, fontWeight: '700' },
  listContent: { padding: 14, gap: 11, paddingBottom: 28 },
  docCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 13,
    gap: 9,
  },
  docTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  docIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  docTitle: { fontSize: 14, fontWeight: '800' },
  docMeta: { fontSize: 11.5, marginTop: 2 },
  docSubRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  clientTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    maxWidth: '65%',
  },
  clientTagText: { fontSize: 11.5, fontWeight: '700' },
  dateText: { fontSize: 11 },
  docActionBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 7,
    paddingTop: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6.5,
    borderRadius: 9,
    borderWidth: 1,
  },
  pillBtnText: { fontSize: 11.5, fontWeight: '700' },
  iconAction: {
    width: 32,
    height: 32,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    padding: 12,
    borderBottomWidth: 1,
  },
  typeToolbarTitle: { fontSize: 12.5, fontWeight: '700' },
  addTypeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    height: 38,
    borderRadius: 11,
  },
  addTypeBtnText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '700' },
  typeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  emptyBox: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 28,
    alignItems: 'center',
    gap: 7,
    marginTop: 18,
  },
  emptyTitle: { fontSize: 15, fontWeight: '700' },
  emptyDesc: { fontSize: 12.5, textAlign: 'center' },
  selectClientCta: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 11,
  },
  paginationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  pageBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  pageBtnText: { fontSize: 12.5, fontWeight: '700' },
  pageInfo: { fontSize: 12, fontWeight: '700' },
});
