import React, { useEffect, useMemo, useState } from 'react';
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
import {
  ClientItem,
  DocumentTypeOption,
  LocalUploadAsset,
} from '../../types';
import {
  buildUploadFormDataFile,
  formatFileSize,
  toDocumentCode,
} from '../../utils/fileHelper';
import {
  captureImageFromCamera,
  pickFilesFromSystem,
  pickImagesFromGallery,
} from '../../utils/mediaPickerHelper';
import { FilterPickerModal, PickerOption } from '../common/FilterPickerModal';

interface ExistingClientDoc {
  _id: string;
  categoryId?: { _id: string; name: string } | null;
  documentName?: string;
  availabilityStatus?: 'Available' | 'Not Available';
}

interface DraftRow {
  categoryId: string;
  documentName: string;
  mode: 'upload' | 'not_available';
  file: LocalUploadAsset | null;
  remarks: string;
}

interface AddDocumentsModalProps {
  visible: boolean;
  onClose: () => void;
  clients: ClientItem[];
  docTypes: DocumentTypeOption[];
  initialClientId?: string;
  onSaved: (clientId: string) => void;
  onDocTypeCreated?: (newType: DocumentTypeOption) => void;
}

export const AddDocumentsModal: React.FC<AddDocumentsModalProps> = ({
  visible,
  onClose,
  clients,
  docTypes,
  initialClientId = '',
  onSaved,
  onDocTypeCreated,
}) => {
  const { colors } = useTheme();
  const [clientId, setClientId] = useState(initialClientId);
  const [clientPickerOpen, setClientPickerOpen] = useState(false);
  const [docSearch, setDocSearch] = useState('');
  const [existingDocs, setExistingDocs] = useState<ExistingClientDoc[]>([]);
  const [draftRows, setDraftRows] = useState<DraftRow[]>([]);
  const [saving, setSaving] = useState(false);

  const [showQuickAddType, setShowQuickAddType] = useState(false);
  const [quickTypeName, setQuickTypeName] = useState('');
  const [creatingType, setCreatingType] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setClientId(initialClientId || '');
    setDocSearch('');
    setDraftRows([]);
    setShowQuickAddType(false);
    setQuickTypeName('');
  }, [visible, initialClientId]);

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

  const existingKeys = useMemo(() => {
    const set = new Set<string>();
    for (const d of existingDocs) {
      if (d.categoryId?._id) set.add(String(d.categoryId._id));
      if (d.documentName) set.add(d.documentName.trim().toLowerCase());
    }
    return set;
  }, [existingDocs]);

  const clientOptions: PickerOption[] = useMemo(
    () =>
      clients.map((c) => ({
        value: c._id,
        label: c.businessName || c.name,
        subtitle: [c.pan ? `PAN: ${c.pan}` : null, c.clientCode].filter(Boolean).join(' · '),
      })),
    [clients]
  );

  const selectedClient = useMemo(
    () => clients.find((c) => c._id === clientId) || null,
    [clients, clientId]
  );

  const filteredDocTypes = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    if (!q) return docTypes;
    return docTypes.filter((d) => d.name.toLowerCase().includes(q));
  }, [docTypes, docSearch]);

  const toggleDocType = (opt: DocumentTypeOption) => {
    if (existingKeys.has(String(opt._id)) || existingKeys.has(opt.name.trim().toLowerCase())) {
      Alert.alert('Already Added', `"${opt.name}" is already in this client's vault.`);
      return;
    }
    setDraftRows((prev) => {
      const exists = prev.some((r) => r.categoryId === opt._id);
      if (exists) return prev.filter((r) => r.categoryId !== opt._id);
      return [
        ...prev,
        {
          categoryId: opt._id,
          documentName: opt.name,
          mode: 'upload',
          file: null,
          remarks: '',
        },
      ];
    });
  };

  const updateRow = (categoryId: string, patch: Partial<DraftRow>) => {
    setDraftRows((prev) =>
      prev.map((row) => (row.categoryId === categoryId ? { ...row, ...patch } : row))
    );
  };

  const pickFileForRow = (categoryId: string) => {
    Alert.alert('Attach File', 'Choose source', [
      {
        text: 'Pick File (PDF / Doc)',
        onPress: async () => {
          const res = await pickFilesFromSystem(false);
          if (res[0]) updateRow(categoryId, { file: res[0], mode: 'upload' });
        },
      },
      {
        text: 'Photo Gallery',
        onPress: async () => {
          const res = await pickImagesFromGallery(false);
          if (res[0]) updateRow(categoryId, { file: res[0], mode: 'upload' });
        },
      },
      {
        text: 'Scan with Camera',
        onPress: async () => {
          const shot = await captureImageFromCamera();
          if (shot) updateRow(categoryId, { file: shot, mode: 'upload' });
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const handleQuickCreateType = async () => {
    const trimmed = quickTypeName.trim();
    if (!trimmed) return;
    try {
      setCreatingType(true);
      const res = await api.post('/document-categories', {
        name: trimmed,
        code: toDocumentCode(trimmed),
      });
      const created: DocumentTypeOption | undefined = res.data?.data;
      if (created) {
        onDocTypeCreated?.(created);
        setDraftRows((prev) => [
          ...prev,
          {
            categoryId: created._id,
            documentName: created.name,
            mode: 'upload',
            file: null,
            remarks: '',
          },
        ]);
      }
      setQuickTypeName('');
      setShowQuickAddType(false);
    } catch (error: any) {
      Alert.alert('Failed', error?.response?.data?.message || 'Could not create document type');
    } finally {
      setCreatingType(false);
    }
  };

  const handleSubmit = async () => {
    if (!clientId) {
      Alert.alert('Select Client', 'Please select a client first.');
      return;
    }
    if (draftRows.length === 0) {
      Alert.alert('Select Documents', 'Choose at least one document type.');
      return;
    }

    try {
      setSaving(true);
      let uploaded = 0;
      let notAvail = 0;

      for (const row of draftRows) {
        const formData = new FormData();
        formData.append('clientId', clientId);
        formData.append('categoryId', row.categoryId);
        formData.append('documentName', row.documentName);
        if (row.remarks.trim()) {
          formData.append('description', row.remarks.trim());
        }
        if (row.mode === 'upload' && row.file) {
          const filePart = await buildUploadFormDataFile(row.file);
          formData.append('availabilityStatus', 'Available');
          formData.append('file', filePart);
          uploaded += 1;
        } else {
          formData.append('availabilityStatus', 'Not Available');
          formData.append('internalCheckStatus', 'Pending');
          notAvail += 1;
        }

        await api.post('/documents/upload', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      }

      const summary: string[] = [];
      if (uploaded > 0) summary.push(`${uploaded} uploaded`);
      if (notAvail > 0) summary.push(`${notAvail} marked Not Available`);
      Alert.alert('Saved to Vault', `Completed: ${summary.join(', ')}.`);
      onSaved(clientId);
      onClose();
    } catch (error: any) {
      Alert.alert('Save Failed', error?.response?.data?.message || 'Failed to save documents');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <View style={[styles.header, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
          <View style={styles.headerLeft}>
            <View style={[styles.iconBox, { backgroundColor: colors.brandSoft }]}>
              <Ionicons name="cloud-upload" size={20} color={colors.brand} />
            </View>
            <View style={styles.flex}>
              <Text style={[styles.title, { color: colors.textPrimary }]}>
                Upload Documents to Vault
              </Text>
              <Text numberOfLines={1} style={[styles.sub, { color: colors.textMuted }]}>
                {selectedClient
                  ? `${selectedClient.businessName || selectedClient.name}${selectedClient.pan ? ` (${selectedClient.pan})` : ''}`
                  : 'Select client and document types'}
              </Text>
            </View>
          </View>
          <TouchableOpacity onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={24} color={colors.textMuted} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {/* Client Selector */}
          <View style={styles.section}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>Client *</Text>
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
                  ? selectedClient.businessName || selectedClient.name
                  : '-- Choose a Client --'}
              </Text>
              <Ionicons name="chevron-down" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          {/* Document Types Multi-Select */}
          <View style={styles.section}>
            <View style={styles.rowBetween}>
              <Text style={[styles.label, { color: colors.textPrimary }]}>
                Document Types * ({draftRows.length} selected)
              </Text>
              <TouchableOpacity onPress={() => setShowQuickAddType((v) => !v)}>
                <Text style={[styles.linkText, { color: colors.brand }]}>
                  {showQuickAddType ? 'Close' : '+ New Type'}
                </Text>
              </TouchableOpacity>
            </View>

            {showQuickAddType && (
              <View style={[styles.quickAddRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <TextInput
                  value={quickTypeName}
                  onChangeText={setQuickTypeName}
                  placeholder="New document type name..."
                  placeholderTextColor={colors.textMuted}
                  style={[styles.quickInput, { color: colors.textPrimary }]}
                />
                <TouchableOpacity
                  onPress={handleQuickCreateType}
                  disabled={creatingType || !quickTypeName.trim()}
                  style={[styles.quickBtn, { backgroundColor: colors.brand }]}
                >
                  <Text style={styles.quickBtnText}>{creatingType ? '...' : 'Add'}</Text>
                </TouchableOpacity>
              </View>
            )}

            <View style={[styles.searchBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Ionicons name="search" size={15} color={colors.textMuted} />
              <TextInput
                value={docSearch}
                onChangeText={setDocSearch}
                placeholder="Search document types (PAN, GST, Bank)..."
                placeholderTextColor={colors.textMuted}
                style={[styles.searchInput, { color: colors.textPrimary }]}
              />
            </View>

            <View style={styles.typeChipsWrap}>
              {filteredDocTypes.map((opt) => {
                const alreadyInVault =
                  existingKeys.has(String(opt._id)) ||
                  existingKeys.has(opt.name.trim().toLowerCase());
                const selected = draftRows.some((r) => r.categoryId === opt._id);
                return (
                  <TouchableOpacity
                    key={opt._id}
                    onPress={() => toggleDocType(opt)}
                    disabled={alreadyInVault}
                    style={[
                      styles.typeChip,
                      {
                        backgroundColor: alreadyInVault
                          ? colors.emeraldBg
                          : selected
                          ? colors.brand
                          : colors.card,
                        borderColor: alreadyInVault
                          ? colors.emeraldBorder
                          : selected
                          ? colors.brand
                          : colors.border,
                        opacity: alreadyInVault ? 0.75 : 1,
                      },
                    ]}
                  >
                    <Ionicons
                      name={
                        alreadyInVault
                          ? 'checkmark-done'
                          : selected
                          ? 'checkbox'
                          : 'square-outline'
                      }
                      size={14}
                      color={
                        alreadyInVault
                          ? colors.emerald
                          : selected
                          ? '#FFFFFF'
                          : colors.textMuted
                      }
                    />
                    <Text
                      style={[
                        styles.typeChipText,
                        {
                          color: alreadyInVault
                            ? colors.emerald
                            : selected
                            ? '#FFFFFF'
                            : colors.textPrimary,
                        },
                      ]}
                    >
                      {opt.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Draft Rows Config */}
          {draftRows.map((row) => (
            <View
              key={row.categoryId}
              style={[styles.draftCard, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <View style={styles.rowBetween}>
                <Text style={[styles.draftTitle, { color: colors.textPrimary }]}>
                  {row.documentName}
                </Text>
                <TouchableOpacity
                  onPress={() =>
                    setDraftRows((prev) => prev.filter((r) => r.categoryId !== row.categoryId))
                  }
                >
                  <Ionicons name="trash-outline" size={17} color={colors.rose} />
                </TouchableOpacity>
              </View>

              <View style={styles.modeRow}>
                <TouchableOpacity
                  onPress={() => updateRow(row.categoryId, { mode: 'upload' })}
                  style={[
                    styles.modePill,
                    {
                      backgroundColor: row.mode === 'upload' ? colors.brandSoft : colors.bg,
                      borderColor: row.mode === 'upload' ? colors.brand : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.modePillText,
                      { color: row.mode === 'upload' ? colors.brandText : colors.textSecondary },
                    ]}
                  >
                    Upload File
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => updateRow(row.categoryId, { mode: 'not_available', file: null })}
                  style={[
                    styles.modePill,
                    {
                      backgroundColor: row.mode === 'not_available' ? colors.amberBg : colors.bg,
                      borderColor: row.mode === 'not_available' ? colors.amber : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.modePillText,
                      { color: row.mode === 'not_available' ? colors.amber : colors.textSecondary },
                    ]}
                  >
                    Mark Not Available
                  </Text>
                </TouchableOpacity>
              </View>

              {row.mode === 'upload' && (
                <TouchableOpacity
                  onPress={() => pickFileForRow(row.categoryId)}
                  style={[
                    styles.attachBox,
                    { backgroundColor: colors.bg, borderColor: colors.brandBorder },
                  ]}
                >
                  <Ionicons name="attach" size={16} color={colors.brand} />
                  <Text numberOfLines={1} style={[styles.attachText, { color: colors.textPrimary }]}>
                    {row.file
                      ? `${row.file.name} (${formatFileSize(row.file.size)})`
                      : 'Tap to pick PDF, Image, Excel, Word, or Camera'}
                  </Text>
                </TouchableOpacity>
              )}

              <TextInput
                value={row.remarks}
                onChangeText={(txt) => updateRow(row.categoryId, { remarks: txt })}
                placeholder="Optional remarks..."
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.remarksInput,
                  { backgroundColor: colors.bg, borderColor: colors.border, color: colors.textPrimary },
                ]}
              />
            </View>
          ))}
        </ScrollView>

        <View style={[styles.footer, { backgroundColor: colors.card, borderTopColor: colors.border }]}>
          <TouchableOpacity
            onPress={onClose}
            style={[styles.cancelBtn, { borderColor: colors.border }]}
          >
            <Text style={[styles.cancelText, { color: colors.textSecondary }]}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleSubmit}
            disabled={saving || !clientId || draftRows.length === 0}
            style={[
              styles.saveBtn,
              {
                backgroundColor: colors.brand,
                opacity: saving || !clientId || draftRows.length === 0 ? 0.5 : 1,
              },
            ]}
          >
            {saving ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.saveText}>
                Save {draftRows.length > 0 ? `(${draftRows.length})` : ''} to Vault
              </Text>
            )}
          </TouchableOpacity>
        </View>

        <FilterPickerModal
          visible={clientPickerOpen}
          title="Select Client"
          options={clientOptions}
          selectedValue={clientId}
          onSelect={(val) => {
            setClientId(val);
            setDraftRows([]);
          }}
          onClose={() => setClientPickerOpen(false)}
          searchPlaceholder="Search client by name, PAN, or code..."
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
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 16, fontWeight: '800' },
  sub: { fontSize: 12, marginTop: 1 },
  body: { padding: 16, gap: 16, paddingBottom: 30 },
  section: { gap: 8 },
  label: { fontSize: 13, fontWeight: '700' },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  linkText: { fontSize: 12.5, fontWeight: '700' },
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
  quickAddRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    padding: 6,
    gap: 8,
  },
  quickInput: { flex: 1, fontSize: 13, paddingHorizontal: 8, paddingVertical: 6 },
  quickBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 9 },
  quickBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  searchInput: { flex: 1, fontSize: 13, padding: 0 },
  typeChipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  typeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  typeChipText: { fontSize: 12, fontWeight: '700' },
  draftCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 13,
    gap: 10,
  },
  draftTitle: { fontSize: 14, fontWeight: '800' },
  modeRow: { flexDirection: 'row', gap: 8 },
  modePill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  modePillText: { fontSize: 12, fontWeight: '700' },
  attachBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  attachText: { flex: 1, fontSize: 12.5, fontWeight: '600' },
  remarksInput: {
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 12.5,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    padding: 16,
    borderTopWidth: 1,
  },
  cancelBtn: {
    paddingHorizontal: 18,
    paddingVertical: 13,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
  },
  cancelText: { fontSize: 13.5, fontWeight: '700' },
  saveBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 13,
    alignItems: 'center',
  },
  saveText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '700' },
});
