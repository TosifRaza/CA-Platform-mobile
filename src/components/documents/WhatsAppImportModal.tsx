import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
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
import {
  ClientDocumentRecord,
  ClientItem,
  DocumentTypeOption,
  LocalUploadAsset,
} from '../../types';
import {
  buildUploadFormDataFile,
  formatFileSize,
} from '../../utils/fileHelper';
import {
  clearSavedWhatsAppFolder,
  pickFilesFromSystem,
  pickFromWhatsAppFolderSAF,
  pickImagesFromGallery,
} from '../../utils/mediaPickerHelper';
import { FilterPickerModal, PickerOption } from '../common/FilterPickerModal';
import { StatusBadge } from '../common/StatusBadge';

interface ImportFileDraft {
  id: string;
  asset: LocalUploadAsset;
  categoryId: string;
  documentName: string;
  remarks: string;
}

interface WhatsAppImportModalProps {
  visible: boolean;
  onClose: () => void;
  clients: ClientItem[];
  docTypes: DocumentTypeOption[];
  initialClientId?: string;
  presetDocName?: string;
  incomingSharedAssets?: LocalUploadAsset[];
  onClearIncomingShare?: () => void;
  onImported: (clientId: string) => void;
}

const guessDocTypeFromFileName = (
  fileName: string,
  docTypes: DocumentTypeOption[]
): DocumentTypeOption | null => {
  const clean = fileName.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (!clean) return null;
  for (const dt of docTypes) {
    const dtName = dt.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (dtName && (clean.includes(dtName) || dtName.includes(clean))) {
      return dt;
    }
    const tokens = dtName.split(' ').filter((t) => t.length >= 3);
    if (tokens.length > 0 && tokens.some((t) => clean.includes(t))) {
      return dt;
    }
  }
  return null;
};

export const WhatsAppImportModal: React.FC<WhatsAppImportModalProps> = ({
  visible,
  onClose,
  clients,
  docTypes,
  initialClientId = '',
  presetDocName = '',
  incomingSharedAssets = [],
  onClearIncomingShare,
  onImported,
}) => {
  const { colors } = useTheme();
  const [clientId, setClientId] = useState(initialClientId);
  const [clientPickerOpen, setClientPickerOpen] = useState(false);

  const [existingDocs, setExistingDocs] = useState<ClientDocumentRecord[]>([]);
  const [drafts, setDrafts] = useState<ImportFileDraft[]>([]);
  const [activeDocTypeRowId, setActiveDocTypeRowId] = useState<string | null>(null);

  // WhatsApp folder browser list (via Android SAF)
  const [wpFolderName, setWpFolderName] = useState<string | null>(null);
  const [wpFolderFiles, setWpFolderFiles] = useState<LocalUploadAsset[]>([]);
  const [loadingWpFolder, setLoadingWpFolder] = useState(false);

  const [uploading, setUploading] = useState(false);

  const buildDraftsFromAssets = (assets: LocalUploadAsset[]): ImportFileDraft[] =>
    assets.map((asset, idx) => {
      const matched = presetDocName
        ? docTypes.find(
            (dt) => dt.name.trim().toLowerCase() === presetDocName.trim().toLowerCase()
          ) || null
        : guessDocTypeFromFileName(asset.name, docTypes);
      const baseName = asset.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
      return {
        id: `${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
        asset,
        categoryId: matched?._id || '',
        documentName: presetDocName || matched?.name || baseName || asset.name,
        remarks: 'Imported from WhatsApp',
      };
    });

  useEffect(() => {
    if (!visible) return;
    setClientId(initialClientId || '');
    setWpFolderName(null);
    setWpFolderFiles([]);
    if (incomingSharedAssets.length > 0) {
      setDrafts(buildDraftsFromAssets(incomingSharedAssets));
    } else {
      setDrafts([]);
    }
  }, [visible, initialClientId, presetDocName, incomingSharedAssets.length]);

  useEffect(() => {
    if (!visible || !clientId) {
      setExistingDocs([]);
      return;
    }
    let cancelled = false;
    api
      .get(`/documents?clientId=${encodeURIComponent(clientId)}&limit=1000`)
      .then((res) => {
        if (!cancelled) setExistingDocs(res.data?.data?.documents || []);
      })
      .catch(() => {
        if (!cancelled) setExistingDocs([]);
      });
    return () => {
      cancelled = true;
    };
  }, [visible, clientId]);

  const selectedClient = useMemo(
    () => clients.find((c) => c._id === clientId) || null,
    [clients, clientId]
  );

  const clientOptions: PickerOption[] = useMemo(
    () =>
      clients.map((c) => ({
        value: c._id,
        label: c.businessName || c.name,
        subtitle: [c.pan ? `PAN: ${c.pan}` : null, c.clientCode].filter(Boolean).join(' · '),
      })),
    [clients]
  );

  const docTypeOptions: PickerOption[] = useMemo(
    () => [
      { value: '', label: 'Custom Document Name', subtitle: 'Type your own document title' },
      ...docTypes.map((d) => ({
        value: d._id,
        label: d.name,
        subtitle: d.code,
      })),
    ],
    [docTypes]
  );

  const findExistingMatch = (draft: ImportFileDraft): ClientDocumentRecord | null => {
    const targetName = draft.documentName.trim().toLowerCase();
    return (
      existingDocs.find((item) => {
        if (draft.categoryId && item.categoryId?._id === draft.categoryId) return true;
        if (targetName && (item.documentName || '').trim().toLowerCase() === targetName) {
          return true;
        }
        return false;
      }) || null
    );
  };

  const appendAssets = (assets: LocalUploadAsset[]) => {
    if (!assets.length) return;
    setDrafts((prev) => [...prev, ...buildDraftsFromAssets(assets)]);
  };

  const handleBrowseWhatsAppFolder = async (forcePick = false) => {
    if (Platform.OS === 'web') {
      const picked = await pickFilesFromSystem(true);
      appendAssets(picked);
      return;
    }
    try {
      setLoadingWpFolder(true);
      const res = await pickFromWhatsAppFolderSAF(forcePick);
      if (!res) return;
      setWpFolderName(res.folderName);
      setWpFolderFiles(res.files);
      if (res.files.length === 0) {
        Alert.alert(
          'No Supported Files Found',
          `No PDF, Image, Excel, Word, CSV, or ZIP files were found in "${res.folderName}". Tip: Select "Android > media > com.whatsapp > WhatsApp > Media > WhatsApp Documents" (or "WhatsApp Images").`
        );
      }
    } catch (err: any) {
      Alert.alert(
        'Folder Access Info',
        err?.message ||
          'Could not open folder. You can also use "Pick WhatsApp File" or Share directly from WhatsApp.'
      );
    } finally {
      setLoadingWpFolder(false);
    }
  };

  const handlePickWhatsAppImages = async () => {
    const assets = await pickImagesFromGallery(true, 'whatsapp');
    appendAssets(assets);
  };

  const handlePickWhatsAppFiles = async () => {
    const assets = await pickFilesFromSystem(true);
    appendAssets(assets.map((a) => ({ ...a, source: 'whatsapp' })));
  };

  const updateDraft = (id: string, patch: Partial<ImportFileDraft>) => {
    setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  };

  const handleUploadAll = async () => {
    if (!clientId) {
      Alert.alert('Select Client', 'Please choose a client first.');
      setClientPickerOpen(true);
      return;
    }
    if (drafts.length === 0) {
      Alert.alert('No Files Selected', 'Pick or share at least one WhatsApp document first.');
      return;
    }

    try {
      setUploading(true);
      let createdCount = 0;
      let updatedCount = 0;

      for (const draft of drafts) {
        const cleanDocName = draft.documentName.trim() || draft.asset.name;
        const formData = new FormData();
        const filePart = await buildUploadFormDataFile(draft.asset);
        formData.append('file', filePart);
        formData.append('availabilityStatus', 'Available');
        formData.append('documentName', cleanDocName);
        if (draft.categoryId) formData.append('categoryId', draft.categoryId);
        if (draft.remarks.trim()) formData.append('description', draft.remarks.trim());

        const existingMatch = findExistingMatch(draft);
        if (existingMatch?._id) {
          await api.put(`/documents/${existingMatch._id}`, formData, {
            headers: { 'Content-Type': 'multipart/form-data' },
          });
          updatedCount += 1;
        } else {
          formData.append('clientId', clientId);
          await api.post('/documents/upload', formData, {
            headers: { 'Content-Type': 'multipart/form-data' },
          });
          createdCount += 1;
        }
      }

      const parts: string[] = [];
      if (createdCount > 0) parts.push(`${createdCount} imported`);
      if (updatedCount > 0) parts.push(`${updatedCount} existing record(s) updated`);
      Alert.alert('WhatsApp Import Complete', `${parts.join(', ')} into client vault.`);
      onClearIncomingShare?.();
      onImported(clientId);
      onClose();
    } catch (err: any) {
      Alert.alert(
        'Import Failed',
        err?.response?.data?.message || err?.message || 'Could not upload WhatsApp document(s)'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleCancel = () => {
    if (incomingSharedAssets.length > 0) {
      onClearIncomingShare?.();
    }
    onClose();
  };

  const activeDraftForType = drafts.find((d) => d.id === activeDocTypeRowId) || null;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleCancel}>
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        {/* Header */}
        <View style={[styles.header, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
          <View style={styles.headerLeft}>
            <View style={[styles.wpIconBox, { backgroundColor: colors.whatsappBg, borderColor: colors.whatsappBorder }]}>
              <Ionicons name="logo-whatsapp" size={22} color={colors.whatsapp} />
            </View>
            <View style={styles.flex}>
              <Text style={[styles.title, { color: colors.textPrimary }]}>
                Import Document from WhatsApp
              </Text>
              <Text numberOfLines={1} style={[styles.sub, { color: colors.textMuted }]}>
                {incomingSharedAssets.length > 0
                  ? `${incomingSharedAssets.length} file(s) received from WhatsApp Share`
                  : 'Select WhatsApp PDFs, photos, or folder files'}
              </Text>
            </View>
          </View>
          <TouchableOpacity onPress={handleCancel} hitSlop={10}>
            <Ionicons name="close" size={24} color={colors.textMuted} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {/* Client Selector */}
          <View style={styles.section}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>Target Client Vault *</Text>
            <TouchableOpacity
              onPress={() => setClientPickerOpen(true)}
              style={[styles.selectBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.selectText,
                  { color: selectedClient ? colors.textPrimary : colors.textMuted },
                ]}
              >
                {selectedClient
                  ? `${selectedClient.businessName || selectedClient.name}${selectedClient.pan ? ` (${selectedClient.pan})` : ''}`
                  : '-- Choose a Client --'}
              </Text>
              <Ionicons name="chevron-down" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          {/* 3 WhatsApp Import Source Cards */}
          <View style={styles.section}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>
              Pick from WhatsApp
            </Text>

            <View style={styles.sourceGrid}>
              <TouchableOpacity
                onPress={() => handleBrowseWhatsAppFolder(false)}
                disabled={loadingWpFolder}
                style={[
                  styles.sourceCard,
                  { backgroundColor: colors.whatsappBg, borderColor: colors.whatsappBorder },
                ]}
              >
                {loadingWpFolder ? (
                  <ActivityIndicator color={colors.whatsapp} />
                ) : (
                  <Ionicons name="folder-open" size={22} color={colors.whatsapp} />
                )}
                <Text style={[styles.sourceTitle, { color: colors.whatsappDark }]}>
                  WhatsApp Folder
                </Text>
                <Text style={[styles.sourceDesc, { color: colors.textSecondary }]}>
                  Browse WhatsApp Documents / Media
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handlePickWhatsAppFiles}
                style={[
                  styles.sourceCard,
                  { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder },
                ]}
              >
                <Ionicons name="document-text" size={22} color={colors.brand} />
                <Text style={[styles.sourceTitle, { color: colors.brandText }]}>
                  WhatsApp PDFs / Docs
                </Text>
                <Text style={[styles.sourceDesc, { color: colors.textSecondary }]}>
                  Pick downloaded files (multi-select)
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handlePickWhatsAppImages}
                style={[
                  styles.sourceCard,
                  { backgroundColor: colors.purpleBg, borderColor: colors.purpleBorder },
                ]}
              >
                <Ionicons name="images" size={22} color={colors.purple} />
                <Text style={[styles.sourceTitle, { color: colors.purple }]}>
                  WhatsApp Images
                </Text>
                <Text style={[styles.sourceDesc, { color: colors.textSecondary }]}>
                  Open Albums → WhatsApp Images
                </Text>
              </TouchableOpacity>
            </View>

            <View style={[styles.tipBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Ionicons name="share-social-outline" size={16} color={colors.whatsapp} />
              <Text style={[styles.tipText, { color: colors.textSecondary }]}>
                Tip: In native Android builds, you can also tap{' '}
                <Text style={{ fontWeight: '700', color: colors.textPrimary }}>
                  Share → CA ProFlow
                </Text>{' '}
                directly inside any WhatsApp chat to pre-load documents here!
              </Text>
            </View>
          </View>

          {/* Listed Files from SAF WhatsApp Folder */}
          {wpFolderName && (
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.rowBetween}>
                <Text style={[styles.folderTitle, { color: colors.textPrimary }]}>
                  {wpFolderName} ({wpFolderFiles.length} files)
                </Text>
                <TouchableOpacity
                  onPress={async () => {
                    await clearSavedWhatsAppFolder();
                    handleBrowseWhatsAppFolder(true);
                  }}
                >
                  <Text style={[styles.changeFolderText, { color: colors.brand }]}>
                    Change Folder
                  </Text>
                </TouchableOpacity>
              </View>

              {wpFolderFiles.slice(0, 25).map((f, i) => {
                const alreadyPicked = drafts.some((d) => d.asset.uri === f.uri);
                return (
                  <TouchableOpacity
                    key={`${f.uri}_${i}`}
                    onPress={() => {
                      if (!alreadyPicked) appendAssets([f]);
                    }}
                    style={[
                      styles.wpFileRow,
                      {
                        backgroundColor: alreadyPicked ? colors.whatsappBg : colors.bg,
                        borderColor: alreadyPicked ? colors.whatsappBorder : colors.border,
                      },
                    ]}
                  >
                    <Ionicons
                      name={alreadyPicked ? 'checkmark-circle' : 'add-circle-outline'}
                      size={18}
                      color={alreadyPicked ? colors.whatsapp : colors.brand}
                    />
                    <View style={styles.flex}>
                      <Text numberOfLines={1} style={[styles.wpFileName, { color: colors.textPrimary }]}>
                        {f.name}
                      </Text>
                      <Text style={[styles.wpFileSize, { color: colors.textMuted }]}>
                        {formatFileSize(f.size)} · {f.mimeType}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {/* Selected Import Queue */}
          <View style={styles.section}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>
              Files Ready to Upload ({drafts.length})
            </Text>

            {drafts.length === 0 ? (
              <View style={[styles.emptyBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Ionicons name="logo-whatsapp" size={30} color={colors.whatsapp} />
                <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
                  No WhatsApp files queued yet
                </Text>
                <Text style={[styles.emptyDesc, { color: colors.textMuted }]}>
                  Use one of the WhatsApp import options above to select PDFs, images, or Excel/Word documents.
                </Text>
              </View>
            ) : (
              drafts.map((draft) => {
                const existingMatch = clientId ? findExistingMatch(draft) : null;
                return (
                  <View
                    key={draft.id}
                    style={[styles.draftCard, { backgroundColor: colors.card, borderColor: colors.border }]}
                  >
                    <View style={styles.rowBetween}>
                      <View style={styles.fileChip}>
                        <Ionicons name="logo-whatsapp" size={14} color={colors.whatsapp} />
                        <Text numberOfLines={1} style={[styles.fileName, { color: colors.textPrimary }]}>
                          {draft.asset.name}
                        </Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => setDrafts((prev) => prev.filter((d) => d.id !== draft.id))}
                      >
                        <Ionicons name="trash-outline" size={17} color={colors.rose} />
                      </TouchableOpacity>
                    </View>

                    <Text style={[styles.fileMeta, { color: colors.textMuted }]}>
                      {formatFileSize(draft.asset.size)} · {draft.asset.mimeType}
                    </Text>

                    {existingMatch && (
                      <StatusBadge
                        label={`Updates existing "${existingMatch.documentName || draft.documentName}"`}
                        tone="blue"
                        compact
                      />
                    )}

                    <TouchableOpacity
                      onPress={() => setActiveDocTypeRowId(draft.id)}
                      style={[
                        styles.typeSelectBtn,
                        { backgroundColor: colors.bg, borderColor: colors.border },
                      ]}
                    >
                      <Text style={[styles.typeSelectLabel, { color: colors.textMuted }]}>
                        Document Type:
                      </Text>
                      <Text numberOfLines={1} style={[styles.typeSelectVal, { color: colors.textPrimary }]}>
                        {docTypes.find((dt) => dt._id === draft.categoryId)?.name ||
                          'Custom Document Name'}
                      </Text>
                      <Ionicons name="chevron-down" size={15} color={colors.textMuted} />
                    </TouchableOpacity>

                    <TextInput
                      value={draft.documentName}
                      onChangeText={(txt) => updateDraft(draft.id, { documentName: txt })}
                      placeholder="Document Name (e.g. GSTR-2B, Bank Statement) *"
                      placeholderTextColor={colors.textMuted}
                      style={[
                        styles.input,
                        { backgroundColor: colors.bg, borderColor: colors.border, color: colors.textPrimary },
                      ]}
                    />

                    <TextInput
                      value={draft.remarks}
                      onChangeText={(txt) => updateDraft(draft.id, { remarks: txt })}
                      placeholder="Remarks (optional)"
                      placeholderTextColor={colors.textMuted}
                      style={[
                        styles.input,
                        { backgroundColor: colors.bg, borderColor: colors.border, color: colors.textPrimary },
                      ]}
                    />
                  </View>
                );
              })
            )}
          </View>
        </ScrollView>

        <View style={[styles.footer, { backgroundColor: colors.card, borderTopColor: colors.border }]}>
          <TouchableOpacity
            onPress={handleCancel}
            style={[styles.cancelBtn, { borderColor: colors.border }]}
          >
            <Text style={[styles.cancelText, { color: colors.textSecondary }]}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleUploadAll}
            disabled={uploading || !clientId || drafts.length === 0}
            style={[
              styles.importBtn,
              {
                backgroundColor: colors.whatsappDark,
                opacity: uploading || !clientId || drafts.length === 0 ? 0.5 : 1,
              },
            ]}
          >
            {uploading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="cloud-upload" size={17} color="#FFFFFF" />
                <Text style={styles.importText}>
                  Import {drafts.length > 0 ? `(${drafts.length})` : ''} to Vault
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        <FilterPickerModal
          visible={clientPickerOpen}
          title="Select Target Client"
          options={clientOptions}
          selectedValue={clientId}
          onSelect={setClientId}
          onClose={() => setClientPickerOpen(false)}
          searchPlaceholder="Search client by name, PAN, or code..."
        />

        <FilterPickerModal
          visible={Boolean(activeDocTypeRowId)}
          title="Select Document Type"
          options={docTypeOptions}
          selectedValue={activeDraftForType?.categoryId || ''}
          onSelect={(val) => {
            if (!activeDocTypeRowId) return;
            const matched = docTypes.find((dt) => dt._id === val);
            updateDraft(activeDocTypeRowId, {
              categoryId: val,
              ...(matched ? { documentName: matched.name } : {}),
            });
          }}
          onClose={() => setActiveDocTypeRowId(null)}
          searchPlaceholder="Search document type..."
        />
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    gap: 10,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  wpIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 16, fontWeight: '800' },
  sub: { fontSize: 12, marginTop: 1 },
  body: { padding: 16, gap: 16, paddingBottom: 32 },
  section: { gap: 9 },
  label: { fontSize: 13, fontWeight: '700' },
  selectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  selectText: { flex: 1, fontSize: 13.5, fontWeight: '600', marginRight: 8 },
  sourceGrid: { flexDirection: 'row', gap: 8 },
  sourceCard: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    padding: 11,
    gap: 5,
    alignItems: 'flex-start',
  },
  sourceTitle: { fontSize: 12, fontWeight: '800', marginTop: 2 },
  sourceDesc: { fontSize: 10.5, lineHeight: 14 },
  tipBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    padding: 11,
  },
  tipText: { flex: 1, fontSize: 11.5, lineHeight: 17 },
  card: { borderRadius: 16, borderWidth: 1, padding: 13, gap: 9 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  folderTitle: { fontSize: 13, fontWeight: '700', flex: 1 },
  changeFolderText: { fontSize: 12, fontWeight: '700' },
  wpFileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderRadius: 11,
    borderWidth: 1,
    padding: 10,
  },
  wpFileName: { fontSize: 12.5, fontWeight: '700' },
  wpFileSize: { fontSize: 11 },
  emptyBox: {
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    padding: 24,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: { fontSize: 14, fontWeight: '700', marginTop: 4 },
  emptyDesc: { fontSize: 12, textAlign: 'center', lineHeight: 18 },
  draftCard: { borderRadius: 16, borderWidth: 1, padding: 13, gap: 9 },
  fileChip: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  fileName: { fontSize: 13.5, fontWeight: '800', flex: 1 },
  fileMeta: { fontSize: 11.5 },
  typeSelectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  typeSelectLabel: { fontSize: 12, fontWeight: '600' },
  typeSelectVal: { flex: 1, fontSize: 12.5, fontWeight: '700' },
  input: {
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 9.5,
    fontSize: 13,
  },
  footer: { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1 },
  cancelBtn: {
    paddingHorizontal: 18,
    paddingVertical: 13,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
  },
  cancelText: { fontSize: 13.5, fontWeight: '700' },
  importBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 13,
    borderRadius: 13,
  },
  importText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '700' },
});
