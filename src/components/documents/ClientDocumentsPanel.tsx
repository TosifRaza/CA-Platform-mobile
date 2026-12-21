import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import api from '../../services/api';
import { useTheme } from '../../context/ThemeContext';
import { ClientDocumentRecord, LocalUploadAsset } from '../../types';
import {
  buildUploadFormDataFile,
  downloadAndOpenDocument,
} from '../../utils/fileHelper';
import {
  captureImageFromCamera,
  pickFilesFromSystem,
  pickImagesFromGallery,
} from '../../utils/mediaPickerHelper';
import { StatusBadge } from '../common/StatusBadge';

interface ClientDocumentsPanelProps {
  clientId?: string;
  clientName?: string;
  requiredDocumentNames?: string[];
  allowQuickUpload?: boolean;
  showOtherDocs?: boolean;
  variant?: 'cards' | 'split-table';
  onRequestDocs?: () => void;
  onDocumentsChanged?: () => void;
  onOpenWhatsAppImport?: (clientId: string, presetDocName?: string) => void;
}

const normalizeName = (val?: string | null) => (val || '').trim().toLowerCase();

const getDocTitle = (doc: ClientDocumentRecord) =>
  doc.documentName || doc.categoryId?.name || doc.originalName || 'Document';

const isDocAvailable = (doc?: ClientDocumentRecord | null) =>
  Boolean(
    doc &&
      doc.availabilityStatus !== 'Not Available' &&
      (doc.filename || doc.originalName)
  );

export const ClientDocumentsPanel: React.FC<ClientDocumentsPanelProps> = ({
  clientId,
  clientName,
  requiredDocumentNames = [],
  allowQuickUpload = true,
  showOtherDocs = true,
  variant = 'cards',
  onRequestDocs,
  onDocumentsChanged,
  onOpenWhatsAppImport,
}) => {
  const { colors } = useTheme();
  const [docs, setDocs] = useState<ClientDocumentRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [showOtherList, setShowOtherList] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newDocName, setNewDocName] = useState('');
  const [newDocRemarks, setNewDocRemarks] = useState('');
  const [newDocFile, setNewDocFile] = useState<LocalUploadAsset | null>(null);
  const [addingDoc, setAddingDoc] = useState(false);

  const loadClientDocs = useCallback(async () => {
    if (!clientId) {
      setDocs([]);
      return;
    }
    try {
      setLoading(true);
      const res = await api.get(`/documents?clientId=${encodeURIComponent(clientId)}&limit=200`);
      setDocs(res.data?.data?.documents || []);
    } catch {
      setDocs([]);
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    loadClientDocs();
  }, [loadClientDocs]);

  const handleOpenOrDownload = async (doc: ClientDocumentRecord, mode: 'preview' | 'share') => {
    try {
      setOpeningId(doc._id);
      await downloadAndOpenDocument(
        doc._id,
        doc.originalName || getDocTitle(doc),
        doc.mimeType,
        mode
      );
    } catch (err: any) {
      Alert.alert('Document Error', err?.message || 'Could not open document file');
    } finally {
      setOpeningId(null);
    }
  };

  const uploadPickedAsset = async (
    asset: LocalUploadAsset,
    docName: string,
    existingDoc?: ClientDocumentRecord | null
  ) => {
    if (!clientId) return;
    const key = normalizeName(docName);
    try {
      setUploadingKey(key);
      const formData = new FormData();
      const filePart = await buildUploadFormDataFile(asset);
      formData.append('file', filePart);
      formData.append('availabilityStatus', 'Available');

      if (existingDoc?._id) {
        await api.put(`/documents/${existingDoc._id}`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      } else {
        formData.append('clientId', clientId);
        formData.append('documentName', docName);
        await api.post('/documents/upload', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      }

      Alert.alert('Uploaded', `"${docName}" uploaded to client vault.`);
      await loadClientDocs();
      onDocumentsChanged?.();
    } catch (err: any) {
      Alert.alert('Upload Failed', err?.response?.data?.message || 'Failed to upload document');
    } finally {
      setUploadingKey(null);
    }
  };

  const promptQuickUpload = (docName: string, existingDoc?: ClientDocumentRecord | null) => {
    if (!clientId) return;
    Alert.alert(`Upload "${docName}"`, 'Choose document source', [
      {
        text: 'Import from WhatsApp (WP)',
        onPress: () => onOpenWhatsAppImport?.(clientId, docName),
      },
      {
        text: 'Pick File (PDF / Doc)',
        onPress: async () => {
          const picked = await pickFilesFromSystem(false);
          if (picked[0]) await uploadPickedAsset(picked[0], docName, existingDoc);
        },
      },
      {
        text: 'Photo Gallery',
        onPress: async () => {
          const picked = await pickImagesFromGallery(false);
          if (picked[0]) await uploadPickedAsset(picked[0], docName, existingDoc);
        },
      },
      {
        text: 'Scan with Camera',
        onPress: async () => {
          const shot = await captureImageFromCamera();
          if (shot) await uploadPickedAsset(shot, docName, existingDoc);
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const handleAddNewDocument = async () => {
    if (!clientId) return;
    if (newDocName.trim().length < 2) {
      Alert.alert('Required', 'Please enter a document name.');
      return;
    }
    try {
      setAddingDoc(true);
      const formData = new FormData();
      formData.append('clientId', clientId);
      formData.append('documentName', newDocName.trim());
      if (newDocRemarks.trim()) formData.append('description', newDocRemarks.trim());
      if (newDocFile) {
        const filePart = await buildUploadFormDataFile(newDocFile);
        formData.append('file', filePart);
        formData.append('availabilityStatus', 'Available');
      } else {
        formData.append('availabilityStatus', 'Not Available');
      }

      await api.post('/documents/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      Alert.alert('Saved', `"${newDocName.trim()}" added to client vault.`);
      setNewDocName('');
      setNewDocRemarks('');
      setNewDocFile(null);
      setShowAddForm(false);
      await loadClientDocs();
      onDocumentsChanged?.();
    } catch (err: any) {
      Alert.alert('Failed', err?.response?.data?.message || 'Failed to add document');
    } finally {
      setAddingDoc(false);
    }
  };

  const clientDocByName = useMemo(() => {
    const map = new Map<string, ClientDocumentRecord>();
    for (const d of docs) {
      const key = normalizeName(getDocTitle(d));
      if (key && !map.has(key)) map.set(key, d);
      const catKey = normalizeName(d.categoryId?.name);
      if (catKey && !map.has(catKey)) map.set(catKey, d);
    }
    return map;
  }, [docs]);

  const uniqueRequired = useMemo(
    () => Array.from(new Set(requiredDocumentNames.map((n) => n.trim()).filter(Boolean))),
    [requiredDocumentNames]
  );

  const otherClientDocs = useMemo(() => {
    const reqSet = new Set(uniqueRequired.map((n) => normalizeName(n)));
    return docs.filter((d) => {
      const key1 = normalizeName(getDocTitle(d));
      const key2 = normalizeName(d.categoryId?.name);
      return !reqSet.has(key1) && !reqSet.has(key2);
    });
  }, [docs, uniqueRequired]);

  const availableCount = docs.filter((d) => isDocAvailable(d)).length;
  const notAvailableCount = docs.length - availableCount;

  const requiredStats = useMemo(() => {
    let ready = 0;
    let missing = 0;
    for (const reqName of uniqueRequired) {
      const match = clientDocByName.get(normalizeName(reqName));
      if (isDocAvailable(match)) ready += 1;
      else missing += 1;
    }
    return { ready, missing, total: uniqueRequired.length };
  }, [uniqueRequired, clientDocByName]);

  if (!clientId) return null;

  const pct =
    requiredStats.total > 0
      ? Math.round((requiredStats.ready / requiredStats.total) * 100)
      : docs.length > 0
      ? Math.round((availableCount / docs.length) * 100)
      : 0;

  if (variant === 'split-table') {
    const splitRows =
      uniqueRequired.length > 0
        ? uniqueRequired.map((reqName) => {
            const match = clientDocByName.get(normalizeName(reqName)) || null;
            return {
              key: reqName,
              name: reqName,
              available: isDocAvailable(match),
              matchedDoc: match,
            };
          })
        : docs.map((d) => ({
            key: d._id,
            name: getDocTitle(d),
            available: isDocAvailable(d),
            matchedDoc: d,
          }));

    const splitReadyCount = splitRows.filter((r) => r.available).length;
    const splitTotalCount = splitRows.length;
    const allReady = splitTotalCount > 0 && splitReadyCount === splitTotalCount;

    const renderSplitRow = (
      row: {
        key: string;
        name: string;
        available: boolean;
        matchedDoc: ClientDocumentRecord | null;
      },
      isLast: boolean
    ) => {
      const isUploading = uploadingKey === normalizeName(row.name);
      const isOpening = Boolean(row.matchedDoc && openingId === row.matchedDoc._id);
      return (
        <View
          key={row.key}
          style={[
            styles.docTableRow,
            !isLast && {
              borderBottomWidth: 1,
              borderBottomColor: colors.border,
            },
          ]}
        >
          {/* Left: Required Document (checkmark or X) */}
          <View style={styles.docTableCell}>
            <View style={styles.docSplitRow}>
              <Ionicons
                name={row.available ? 'checkmark-circle' : 'close-circle'}
                size={16}
                color={row.available ? colors.emerald : colors.rose}
                style={styles.docSplitIcon}
              />
              <View style={styles.docStatusTextWrap}>
                <Text style={[styles.docStatusName, { color: colors.textPrimary }]}>
                  {row.name}
                </Text>
              </View>
            </View>
          </View>

          <View style={[styles.docSplitDivider, { backgroundColor: colors.border }]} />

          {/* Right: Available Document preview OR Upload pill */}
          <View style={styles.docTableCell}>
            {row.available && row.matchedDoc ? (
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => handleOpenOrDownload(row.matchedDoc!, 'preview')}
                disabled={isOpening}
                style={styles.docSplitRow}
                hitSlop={4}
              >
                {isOpening ? (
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
                    {row.name}
                  </Text>
                  {row.matchedDoc.originalName ? (
                    <Text
                      numberOfLines={1}
                      style={[styles.docStatusSub, { color: colors.textMuted }]}
                    >
                      {row.matchedDoc.originalName}
                    </Text>
                  ) : null}
                </View>
              </TouchableOpacity>
            ) : allowQuickUpload ? (
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => promptQuickUpload(row.name, row.matchedDoc)}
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
                    <Ionicons name="cloud-upload-outline" size={14} color={colors.indigo} />
                    <Text style={[styles.docUploadPillText, { color: colors.indigo }]}>
                      Upload
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            ) : (
              <Text style={[styles.docStatusSub, { color: colors.textMuted }]}>Pending</Text>
            )}
          </View>
        </View>
      );
    };

    return (
      <View style={styles.splitOuterWrap}>
        <View
          style={[
            styles.splitCard,
            { backgroundColor: colors.cardSolid, borderColor: colors.border },
          ]}
        >
          <View style={styles.docsCardHeader}>
            <View style={[styles.docsHeaderBadge, { backgroundColor: colors.brandSoft }]}>
              <Ionicons name="document-text-outline" size={18} color={colors.brandText} />
            </View>
            <View style={styles.docsTitleWrap}>
              <Text style={[styles.docsSectionTitle, { color: colors.textPrimary }]}>
                Documents
              </Text>
              <Text style={[styles.docsSectionSub, { color: colors.textMuted }]}>
                {splitTotalCount > 0
                  ? `${splitReadyCount} of ${splitTotalCount} available`
                  : 'No required documents configured'}
              </Text>
            </View>
            {onRequestDocs && (
              <TouchableOpacity
                onPress={onRequestDocs}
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
            )}
          </View>

          {loading ? (
            <View style={styles.centerState}>
              <ActivityIndicator size="small" color={colors.brand} />
              <Text style={[styles.mutedText, { color: colors.textMuted }]}>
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
                    Required Document ({splitTotalCount})
                  </Text>
                </View>
                <View style={[styles.docSplitDivider, { backgroundColor: colors.border }]} />
                <View style={styles.docTableCell}>
                  <Text style={[styles.docSplitHeader, { color: colors.textSecondary }]}>
                    Available Document ({splitReadyCount})
                  </Text>
                </View>
              </View>

              {splitRows.length === 0 ? (
                <View style={styles.docEmptyRow}>
                  <Text style={[styles.mutedText, { color: colors.textMuted }]}>
                    No required documents assigned to this job.
                  </Text>
                </View>
              ) : (
                splitRows.map((row, idx) => renderSplitRow(row, idx === splitRows.length - 1))
              )}
            </View>
          )}

          {uniqueRequired.length > 0 && showOtherDocs && otherClientDocs.length > 0 && (
            <View style={styles.otherSection}>
              <TouchableOpacity
                onPress={() => setShowOtherList((v) => !v)}
                style={styles.otherToggle}
              >
                <Ionicons
                  name={showOtherList ? 'chevron-down' : 'chevron-forward'}
                  size={15}
                  color={colors.textMuted}
                />
                <Text style={[styles.otherToggleText, { color: colors.textSecondary }]}>
                  Other Vault Documents ({otherClientDocs.length})
                </Text>
              </TouchableOpacity>

              {showOtherList && (
                <View style={[styles.docSplitBox, { borderColor: colors.border }]}>
                  {otherClientDocs.map((doc, idx) =>
                    renderSplitRow(
                      {
                        key: doc._id,
                        name: getDocTitle(doc),
                        available: isDocAvailable(doc),
                        matchedDoc: doc,
                      },
                      idx === otherClientDocs.length - 1
                    )
                  )}
                </View>
              )}
            </View>
          )}
        </View>

        {splitTotalCount > 0 && (
          <View
            style={[
              styles.completionNoticeCard,
              allReady
                ? { backgroundColor: colors.emeraldBg, borderColor: colors.emeraldBorder }
                : { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder },
            ]}
          >
            <Ionicons
              name={allReady ? 'shield-checkmark' : 'information-circle'}
              size={20}
              color={allReady ? colors.emerald : colors.brandText}
            />
            <Text
              style={[
                styles.completionNoticeText,
                { color: allReady ? colors.emerald : colors.brandText },
              ]}
            >
              {allReady
                ? 'All required documents are uploaded and ready for this job.'
                : 'Please upload the missing documents to complete the job requirements.'}
            </Text>
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={[styles.panel, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.headerRow}>
        <View style={styles.headerTitleWrap}>
          <View style={[styles.iconBadge, { backgroundColor: colors.brandSoft }]}>
            <Ionicons name="folder-open" size={15} color={colors.brand} />
          </View>
          <View style={styles.flex}>
            <Text numberOfLines={1} style={[styles.panelTitle, { color: colors.textPrimary }]}>
              Client Documents{clientName ? ` · ${clientName}` : ''}
            </Text>
          </View>
        </View>

        <View style={styles.statsRow}>
          {requiredStats.total > 0 ? (
            <>
              <StatusBadge label={`${requiredStats.ready}/${requiredStats.total} Ready`} tone="emerald" compact />
              {requiredStats.missing > 0 && (
                <StatusBadge label={`${requiredStats.missing} Missing`} tone="rose" compact />
              )}
            </>
          ) : (
            <>
              <StatusBadge label={`${availableCount} Available`} tone="emerald" compact />
              {notAvailableCount > 0 && (
                <StatusBadge label={`${notAvailableCount} Pending`} tone="amber" compact />
              )}
            </>
          )}
        </View>
      </View>

      {/* Action Buttons Row */}
      {allowQuickUpload && (
        <View style={styles.actionRow}>
          <TouchableOpacity
            onPress={() => setShowAddForm((v) => !v)}
            style={[
              styles.smallActionBtn,
              { backgroundColor: colors.tealBg, borderColor: colors.tealBorder },
            ]}
          >
            <Ionicons name={showAddForm ? 'close' : 'add'} size={14} color={colors.teal} />
            <Text style={[styles.smallActionText, { color: colors.teal }]}>Add Doc</Text>
          </TouchableOpacity>

          {onOpenWhatsAppImport && (
            <TouchableOpacity
              onPress={() => onOpenWhatsAppImport(clientId)}
              style={[
                styles.smallActionBtn,
                { backgroundColor: colors.whatsappBg, borderColor: colors.whatsappBorder },
              ]}
            >
              <Ionicons name="logo-whatsapp" size={14} color={colors.whatsapp} />
              <Text style={[styles.smallActionText, { color: colors.whatsappDark }]}>
                Import from WP
              </Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Progress Bar */}
      {requiredStats.total > 0 && (
        <View style={[styles.progressTrack, { backgroundColor: colors.cardSecondary }]}>
          <View
            style={[
              styles.progressFill,
              {
                width: `${pct}%`,
                backgroundColor: pct === 100 ? '#10B981' : pct > 0 ? colors.brand : '#F43F5E',
              },
            ]}
          />
        </View>
      )}

      {/* Inline Add New Document Form */}
      {allowQuickUpload && showAddForm && (
        <View
          style={[
            styles.addForm,
            { backgroundColor: colors.bg, borderColor: colors.tealBorder },
          ]}
        >
          <Text style={[styles.addFormTitle, { color: colors.teal }]}>Add New Client Document</Text>
          <TextInput
            value={newDocName}
            onChangeText={setNewDocName}
            placeholder="Document Name (e.g. GSTR-2B, PAN Card) *"
            placeholderTextColor={colors.textMuted}
            style={[
              styles.input,
              { backgroundColor: colors.card, borderColor: colors.border, color: colors.textPrimary },
            ]}
          />
          <TextInput
            value={newDocRemarks}
            onChangeText={setNewDocRemarks}
            placeholder="Remarks / Notes (optional)"
            placeholderTextColor={colors.textMuted}
            style={[
              styles.input,
              { backgroundColor: colors.card, borderColor: colors.border, color: colors.textPrimary },
            ]}
          />
          <View style={styles.pickerBtnsRow}>
            <TouchableOpacity
              onPress={async () => {
                const picked = await pickFilesFromSystem(false);
                if (picked[0]) setNewDocFile(picked[0]);
              }}
              style={[styles.pickFileBtn, { borderColor: colors.tealBorder, backgroundColor: colors.card }]}
            >
              <Ionicons name="document-attach-outline" size={15} color={colors.teal} />
              <Text numberOfLines={1} style={[styles.pickFileText, { color: colors.textPrimary }]}>
                {newDocFile ? newDocFile.name : 'Attach File'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={async () => {
                const shot = await captureImageFromCamera();
                if (shot) setNewDocFile(shot);
              }}
              style={[styles.iconSquareBtn, { borderColor: colors.border, backgroundColor: colors.card }]}
            >
              <Ionicons name="camera-outline" size={17} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
          <TouchableOpacity
            onPress={handleAddNewDocument}
            disabled={addingDoc || newDocName.trim().length < 2}
            style={[
              styles.saveDocBtn,
              { backgroundColor: '#0D9488', opacity: addingDoc || newDocName.trim().length < 2 ? 0.55 : 1 },
            ]}
          >
            <Text style={styles.saveDocBtnText}>
              {addingDoc ? 'Saving...' : newDocFile ? 'Upload & Save' : 'Save as N/A'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator color={colors.brand} />
          <Text style={[styles.mutedText, { color: colors.textMuted }]}>Loading client vault...</Text>
        </View>
      ) : uniqueRequired.length === 0 && docs.length === 0 ? (
        <View style={[styles.emptyBox, { borderColor: colors.border }]}>
          <Text style={[styles.mutedText, { color: colors.textMuted }]}>
            No documents in this client&apos;s vault yet.
          </Text>
        </View>
      ) : (
        <View style={styles.list}>
          {uniqueRequired.map((reqName) => {
            const match = clientDocByName.get(normalizeName(reqName));
            const avail = isDocAvailable(match);
            const isRequested = Boolean(match && !avail && match.emailRequestedAt);
            const isNA = Boolean(match && !avail);
            const isUploading = uploadingKey === normalizeName(reqName);

            return (
              <View
                key={reqName}
                style={[
                  styles.docCard,
                  {
                    backgroundColor: colors.bg,
                    borderColor: avail
                      ? colors.emeraldBorder
                      : isRequested
                      ? colors.indigoBorder
                      : isNA
                      ? colors.amberBorder
                      : colors.border,
                  },
                ]}
              >
                <View style={styles.docCardInfo}>
                  <Text numberOfLines={1} style={[styles.docTitle, { color: colors.textPrimary }]}>
                    {reqName}
                  </Text>
                  {avail && match?.originalName ? (
                    <Text numberOfLines={1} style={[styles.docSub, { color: colors.textMuted }]}>
                      {match.originalName}
                    </Text>
                  ) : isNA && match?.description ? (
                    <Text numberOfLines={1} style={[styles.docSub, { color: colors.amber }]}>
                      {match.description}
                    </Text>
                  ) : null}
                </View>

                <View style={styles.docActions}>
                  {avail && match ? (
                    <>
                      <StatusBadge label="Ready" tone="emerald" compact />
                      <TouchableOpacity
                        onPress={() => handleOpenOrDownload(match, 'preview')}
                        disabled={openingId === match._id}
                        style={[styles.miniIconBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
                      >
                        <Ionicons name="eye-outline" size={15} color={colors.brand} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => handleOpenOrDownload(match, 'share')}
                        disabled={openingId === match._id}
                        style={[styles.miniIconBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
                      >
                        <Ionicons name="share-outline" size={15} color={colors.emerald} />
                      </TouchableOpacity>
                      {allowQuickUpload && (
                        <TouchableOpacity
                          onPress={() => promptQuickUpload(reqName, match)}
                          disabled={isUploading}
                          style={[styles.miniIconBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
                        >
                          {isUploading ? (
                            <ActivityIndicator size="small" color={colors.teal} />
                          ) : (
                            <Ionicons name="cloud-upload-outline" size={15} color={colors.teal} />
                          )}
                        </TouchableOpacity>
                      )}
                    </>
                  ) : (
                    <>
                      <StatusBadge
                        label={isRequested ? 'Requested' : isNA ? 'N/A' : 'Missing'}
                        tone={isRequested ? 'indigo' : isNA ? 'amber' : 'rose'}
                        compact
                      />
                      {allowQuickUpload && (
                        <TouchableOpacity
                          onPress={() => promptQuickUpload(reqName, match)}
                          disabled={isUploading}
                          style={[
                            styles.uploadChipBtn,
                            { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder },
                          ]}
                        >
                          {isUploading ? (
                            <ActivityIndicator size="small" color={colors.brand} />
                          ) : (
                            <>
                              <Ionicons name="cloud-upload-outline" size={13} color={colors.brand} />
                              <Text style={[styles.uploadChipText, { color: colors.brandText }]}>
                                Upload
                              </Text>
                            </>
                          )}
                        </TouchableOpacity>
                      )}
                    </>
                  )}
                </View>
              </View>
            );
          })}

          {showOtherDocs && otherClientDocs.length > 0 && (
            <View style={styles.otherSection}>
              {uniqueRequired.length > 0 && (
                <TouchableOpacity
                  onPress={() => setShowOtherList((v) => !v)}
                  style={styles.otherToggle}
                >
                  <Ionicons
                    name={showOtherList ? 'chevron-down' : 'chevron-forward'}
                    size={15}
                    color={colors.textMuted}
                  />
                  <Text style={[styles.otherToggleText, { color: colors.textSecondary }]}>
                    Other Vault Documents ({otherClientDocs.length})
                  </Text>
                </TouchableOpacity>
              )}

              {(uniqueRequired.length === 0 || showOtherList) &&
                otherClientDocs.map((doc) => {
                  const avail = isDocAvailable(doc);
                  const docTitle = getDocTitle(doc);
                  const isUploading = uploadingKey === normalizeName(docTitle);
                  return (
                    <View
                      key={doc._id}
                      style={[
                        styles.docCard,
                        { backgroundColor: colors.bg, borderColor: colors.border },
                      ]}
                    >
                      <View style={styles.docCardInfo}>
                        <Text numberOfLines={1} style={[styles.docTitle, { color: colors.textPrimary }]}>
                          {docTitle}
                        </Text>
                        {avail && doc.originalName ? (
                          <Text numberOfLines={1} style={[styles.docSub, { color: colors.textMuted }]}>
                            {doc.originalName}
                          </Text>
                        ) : doc.description ? (
                          <Text numberOfLines={1} style={[styles.docSub, { color: colors.amber }]}>
                            {doc.description}
                          </Text>
                        ) : null}
                      </View>
                      <View style={styles.docActions}>
                        <StatusBadge
                          label={avail ? 'Available' : 'N/A'}
                          tone={avail ? 'emerald' : 'amber'}
                          compact
                        />
                        {avail && (
                          <TouchableOpacity
                            onPress={() => handleOpenOrDownload(doc, 'preview')}
                            style={[styles.miniIconBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
                          >
                            <Ionicons name="eye-outline" size={15} color={colors.brand} />
                          </TouchableOpacity>
                        )}
                        {allowQuickUpload && (
                          <TouchableOpacity
                            onPress={() => promptQuickUpload(docTitle, doc)}
                            disabled={isUploading}
                            style={[styles.miniIconBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
                          >
                            <Ionicons name="cloud-upload-outline" size={15} color={colors.teal} />
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>
                  );
                })}
            </View>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  panel: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  headerRow: {
    gap: 8,
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBadge: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  panelTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  statsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  smallActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  smallActionText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  progressTrack: {
    height: 6,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  addForm: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  addFormTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 12.5,
  },
  pickerBtnsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  pickFileBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  pickFileText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  iconSquareBtn: {
    width: 40,
    borderWidth: 1,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveDocBtn: {
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  saveDocBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  centerState: {
    paddingVertical: 20,
    alignItems: 'center',
    gap: 8,
  },
  emptyBox: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 12,
    padding: 18,
    alignItems: 'center',
  },
  mutedText: {
    fontSize: 12.5,
  },
  list: {
    gap: 8,
  },
  docCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  docCardInfo: {
    gap: 2,
  },
  docTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  docSub: {
    fontSize: 11,
  },
  docActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  miniIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  uploadChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  otherSection: {
    marginTop: 4,
    gap: 8,
  },
  otherToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  otherToggleText: {
    fontSize: 12,
    fontWeight: '700',
  },
  splitOuterWrap: {
    gap: 12,
  },
  splitCard: {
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
  docsTitleWrap: {
    flex: 1,
    gap: 1,
  },
  docsSectionTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  docsSectionSub: {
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
    paddingVertical: 9,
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
    paddingVertical: 12,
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
});
